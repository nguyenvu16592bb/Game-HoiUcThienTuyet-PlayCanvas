// hutt-protocol.mjs — JS codec for the HUTT-raylib binary protocol.
// Talks DIRECTLY to the raylib server's WebSocket proxy (no bridge/gateway).
//
// Wire format (from ~/workspace/hutt-raylib/Shared/Protocol/protocol.hpp/.cpp):
//   [1 byte MsgTag][cereal BinaryOutputArchive payload]
// cereal binary archive layout (verified against the real server, 2026-12-10):
//   u8/bool = 1 byte, u32/i32 = 4 bytes LE, f32 = 4 bytes LE,
//   string  = u64 LE byte-length + UTF-8 bytes,
//   vector  = u64 LE element-count + elements in order,
//   enum with uint8_t underlying type = 1 byte.
// No type names / no schema are stored in the payload — field ORDER is the
// schema, so this file must stay in lock-step with protocol.hpp.
// Works in both Node (node:test / live WS test) and the browser client
// (imported as an ES module from index.html).
export const MsgTag = { Hello: 1, Input: 2, ChatIn: 3, Welcome: 11, Snapshot: 12, ChatOut: 13 };
export const ClassId = { VoDang: 0, ThieuLam: 1, NgaMi: 2 };
export const MonsterKind = { TuanLoc: 0, SoiBang: 1, BossThanhHieu: 2 };
export const CLASS_NAMES = ['Võ Đang', 'Thiếu Lâm', 'Nga Mi'];
export const SKILL_NAMES = [
  ['Kiếm Khí', 'Thái Cực Hộ Thể', 'Vạn Kiếm'],
  ['La Hán Quyền', 'Kim Chung Tráo', 'Sư Tử Hống'],
  ['Phi Hoa Kiếm', 'Liên Hoa Hồi Xuân', 'Băng Tâm'],
];
export const MONSTER_NAMES = ['Tuần lộc', 'Sói băng nguyên', 'Thanh Hiếu Sư Thái'];

class Writer {
  constructor() { this.bytes = []; }
  u8(v) { this.bytes.push(v & 0xff); }
  bool(v) { this.bytes.push(v ? 1 : 0); }
  u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); this.bytes.push(...b); }
  i32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v | 0, true); this.bytes.push(...b); }
  f32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); this.bytes.push(...b); }
  u64(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); this.bytes.push(...b); }
  str(s) { const e = new TextEncoder().encode(s ?? ''); this.u64(e.length); this.bytes.push(...e); }
  vec3(v) { this.f32(v.x); this.f32(v.y); this.f32(v.z); }
  finish(tag) { return new Uint8Array([tag, ...this.bytes]); }
}

class Reader {
  constructor(buf) { this.dv = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0, buf.byteLength ?? buf.length); this.o = 0; }
  u8() { return this.dv.getUint8(this.o++); }
  bool() { return this.u8() !== 0; }
  u32() { const v = this.dv.getUint32(this.o, true); this.o += 4; return v; }
  i32() { const v = this.dv.getInt32(this.o, true); this.o += 4; return v; }
  f32() { const v = this.dv.getFloat32(this.o, true); this.o += 4; return v; }
  u64() { const v = this.dv.getBigUint64(this.o, true); this.o += 8; return Number(v); }
  str() { const n = this.u64(); const s = new TextDecoder().decode(new Uint8Array(this.dv.buffer, this.dv.byteOffset + this.o, n)); this.o += n; return s; }
  vec3() { return { x: this.f32(), y: this.f32(), z: this.f32() }; }
  get done() { return this.o >= this.dv.byteLength; }
}

function readPlayerState(r) {
  return {
    id: r.u32(), name: r.str(), cls: r.u8(), level: r.u8(), pos: r.vec3(),
    yaw: r.f32(), hp: r.i32(), maxHp: r.i32(), mp: r.i32(), maxMp: r.i32(),
    flying: r.bool(), anim: r.u8(),
  };
}
function readMonsterState(r) {
  return { id: r.u32(), kind: r.u8(), level: r.u8(), pos: r.vec3(), hp: r.i32(), maxHp: r.i32(), alive: r.bool() };
}
function readSkillEvent(r) {
  return { casterId: r.u32(), slot: r.u8(), origin: r.vec3(), target: r.vec3(), damage: r.i32(), targetId: r.u32() };
}

// ---- Client -> Server (encode) ----
export function encodeHello(name, cls) {
  const w = new Writer(); w.str(name); w.u8(cls); return w.finish(MsgTag.Hello);
}
export function encodeInput({ tick = 0, moveX = 0, moveZ = 0, yaw = 0, jump = false, fly = false, skill = 0 }) {
  const w = new Writer(); w.u32(tick); w.f32(moveX); w.f32(moveZ); w.f32(yaw); w.bool(jump); w.bool(fly); w.u8(skill);
  return w.finish(MsgTag.Input);
}
export function encodeChatIn(text) {
  const w = new Writer(); w.str(text); return w.finish(MsgTag.ChatIn);
}

// ---- Server -> Client (decode; buf = full frame incl. tag byte) ----
export function decodeFrame(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.length < 1) throw new Error('empty frame');
  const tag = bytes[0];
  const r = new Reader(bytes.subarray(1));
  if (tag === MsgTag.Welcome) return { tag, msg: { playerId: r.u32(), spawn: r.vec3() } };
  if (tag === MsgTag.ChatOut) return { tag, msg: { senderId: r.u32(), senderName: r.str(), text: r.str() } };
  if (tag === MsgTag.Snapshot) {
    const tick = r.u32();
    const readVec = (fn) => { const n = r.u64(); const out = []; for (let i = 0; i < n; i++) out.push(fn(r)); return out; };
    return { tag, msg: { tick, players: readVec(readPlayerState), monsters: readVec(readMonsterState), skillEvents: readVec(readSkillEvent) } };
  }
  throw new Error('unknown tag ' + tag);
}
