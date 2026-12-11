// Codec unit test for playcanvas-client/hutt-protocol.mjs (copy of threejs codec).
// Run: node test/codec-unit.mjs
import assert from 'node:assert';
import { encodeHello, encodeInput, encodeChatIn, decodeFrame, MsgTag } from '../hutt-protocol.mjs';

let n = 0;
function ok(name, fn) { fn(); n++; console.log('PASS', name); }
class WriterShim {
  constructor() { this.bytes = []; }
  u8(v) { this.bytes.push(v & 0xff); }
  bool(v) { this.bytes.push(v ? 1 : 0); }
  u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); this.bytes.push(...b); }
  i32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v | 0, true); this.bytes.push(...b); }
  f32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); this.bytes.push(...b); }
  u64(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); this.bytes.push(...b); }
  str(s) { const e = new TextEncoder().encode(s ?? ''); this.u64(e.length); this.bytes.push(...e); }
}

ok('Hello round-trip', () => {
  const b = encodeHello('HiepKhach', 0);
  assert.equal(b[0], MsgTag.Hello);
  // decode Hello manually: str + u8
  const dv = new DataView(b.buffer, 1);
  const len = Number(dv.getBigUint64(0, true));
  assert.equal(new TextDecoder().decode(new Uint8Array(b.buffer, 9, len)), 'HiepKhach');
  assert.equal(b[9 + len], 0);
});
ok('Input round-trip (bytes)', () => {
  const b = encodeInput({ tick: 7, moveX: 0.5, moveZ: -1, yaw: 3.14, jump: true, fly: false, skill: 2 });
  assert.equal(b[0], MsgTag.Input);
  assert.equal(new DataView(b.buffer, 1).getUint32(0, true), 7);
});
ok('ChatIn round-trip', () => {
  const b = encodeChatIn('/setname Moi');
  assert.equal(b[0], MsgTag.ChatIn);
});
ok('Welcome decode', () => {
  const w = new WriterShim(); w.u32(3); w.f32(0); w.f32(0); w.f32(24);
  const f = decodeFrame(new Uint8Array([MsgTag.Welcome, ...w.bytes]));
  assert.equal(f.msg.playerId, 3); assert.equal(f.msg.spawn.z, 24);
});
ok('Snapshot decode (13 monsters, boss 12000)', () => {
  const w = new WriterShim(); w.u32(42);
  w.u64(1); // 1 player
  w.u32(1); w.str('Test'); w.u8(0); w.u8(1); w.f32(0); w.f32(0); w.f32(24); w.f32(3.14);
  w.i32(1000); w.i32(1000); w.i32(500); w.i32(500); w.bool(false); w.u8(0);
  w.u64(13); // 13 monsters
  for (let i = 0; i < 13; i++) {
    w.u32(100 + i); w.u8(i === 12 ? 2 : i % 2); w.u8(i === 12 ? 100 : 90);
    w.f32(i); w.f32(0); w.f32(-i); w.i32(i === 12 ? 12000 : 900); w.i32(i === 12 ? 12000 : 900); w.bool(true);
  }
  w.u64(0); // 0 skill events
  const f = decodeFrame(new Uint8Array([MsgTag.Snapshot, ...w.bytes]));
  assert.equal(f.msg.players.length, 1);
  assert.equal(f.msg.monsters.length, 13);
  assert.equal(f.msg.monsters[12].hp, 12000);
});
ok('ChatOut decode', () => {
  const w = new WriterShim(); w.u32(2); w.str('He thong'); w.str('Ten moi: WsTest');
  const f = decodeFrame(new Uint8Array([MsgTag.ChatOut, ...w.bytes]));
  assert.equal(f.msg.senderName, 'He thong'); assert.equal(f.msg.text, 'Ten moi: WsTest');
});
console.log(`codec-unit: ${n}/6 PASS`);
