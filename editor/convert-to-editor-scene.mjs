// convert-to-editor-scene.mjs
// ============================================================================
// Hồi Ức Thiên Tuyệt — PlayCanvas: code thuần  ->  scene JSON cho Editor/engine
//
// Mở rộng map code thuần (playcanvas-client/index.html — buildBangNguyen /
// buildHoaSon / makeHumanoid / makeDeer / makeWolf / addPine / addBamboo /
// addMountains, dùng đúng seed RNG + vùng cấm + công thức như game) thành file
// scene đúng schema PlayCanvas Engine 2.24.4 mà SceneParser đọc được
// (xem: node_modules engine src framework/parsers/scene.js + scene/scene.js
//  applySettings — mọi key settings.render đều phải có mặt).
//
// Đầu ra (mỗi map) trong editor/scenes/<map>/:
//   <map>.scene.json        — entities map keyed by resource_id + settings
//   <map>.config.json       — assets (material) kiểu bản publish: mỗi material
//                             là 1 file JSON riêng dưới files/assets/<id>/1/
//   files/assets/<id>/1/mat-<id>.json — dữ liệu material (diffuse/metalness/
//                             gloss/emissive/emissiveIntensity) mà
//                             JsonStandardMaterialParser.parse() đọc
//   report.json             — số đếm để kiểm chứng (entity/material/cây/núi/quái)
//
// Chạy:  node editor/convert-to-editor-scene.mjs [--map bang-nguyen|hoa-son|all]
// Kiểm:  node editor/test-load-scene.mjs  (tải thật bằng engine 2.24.4 headless)
//
// Những gì KHÔNG có trong scene JSON (ghi rõ, không giấu):
//  - Canvas texture procedural (snow/grass/wood): ground/tavern/cầu dùng màu
//    phẳng thay thế. Texture là asset runtime, muốn đẹp phải tạo lại asset
//    texture trong Editor rồi gán vào material.
//  - Tuyết rơi/lá rơi (100 sphere random, animation runtime) — không phải map tĩnh.
//  - HP bar quái (đổi theo HP lúc chơi) — không phải map tĩnh.
//  - Chat/skill/joystick/HUD — đó là logic game, không nằm trong scene map.
// ============================================================================
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT = join(HERE, '..');
const OUT = join(HERE, 'scenes');

// --- đọc map gọn để đối chiếu (fog/sky/spawn/boss/quái) với code game --------
function loadCompact(map) {
  return JSON.parse(readFileSync(join(HERE, `${map}.json`), 'utf8'));
}

// --- guid xác định (ổn định qua các lần chạy) --------------------------------
function guid(map, path) {
  const h = createHash('sha1').update(`${map}:${path}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

// --- RNG y hệt game: LCG (seed*16807)%2147483647 -----------------------------
function makeRnd(seed0) {
  let seed = seed0;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// --- lookAt -> euler degrees (thứ tự YXZ như PlayCanvas) ----------------------
// forward f = normalize(to - from); rx = asin(f.y); ry = atan2(-f.x, -f.z)
function lookAtEuler(from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const fx = dx / len, fy = dy / len, fz = dz / len;
  const rx = (Math.asin(Math.max(-1, Math.min(1, fy))) * 180) / Math.PI;
  const ry = (Math.atan2(-fx, -fz) * 180) / Math.PI;
  return [round(rx), round(ry), 0];
}
const round = (n) => Math.round(n * 1000) / 1000;

// ============================================================================
// Builder: tạo entity tree + material registry (không phụ thuộc engine)
// ============================================================================
class SceneBuilder {
  constructor(map, compact) {
    this.map = map;
    this.compact = compact;
    this.entities = {}; // guid -> entity object
    this.materials = new Map(); // key -> {id, name, data}
    this.nextMatId = 1001;
    this.counts = { entity: 0, pine: 0, bamboo: 0, mountain: 0, monster: 0 };
    this.rootGuid = null;
  }

  // -- material: mat([r,g,b], {metal, gloss, emissive, ei, map}) như game -----
  //    map (canvas texture) bị bỏ qua -> màu phẳng (ghi chú ở đầu file).
  mat(rgb, opts = {}) {
    const data = { diffuse: rgb.map(round) };
    if (opts.metal) data.metalness = opts.metal;
    if (opts.gloss) data.gloss = opts.gloss;
    if (opts.emissive) data.emissive = opts.emissive.map(round);
    if (opts.ei) data.emissiveIntensity = opts.ei;
    const key = JSON.stringify(data);
    if (!this.materials.has(key)) {
      const id = this.nextMatId++;
      this.materials.set(key, { id, name: `mat-${id}`, data });
    }
    return this.materials.get(key).id;
  }

  // -- entity ------------------------------------------------------------------
  ent(path, name, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], parent = null, tags = [] } = {}) {
    const id = guid(this.map, path);
    if (this.entities[id]) throw new Error(`guid trùng: ${path}`);
    const e = {
      name, resource_id: id, parent, children: [],
      position: pos.map(round), rotation: rot.map(round), scale: scale.map(round),
      enabled: true, tags, components: {},
    };
    this.entities[id] = e;
    this.counts.entity++;
    if (parent) this.entities[parent].children.push(id);
    return id;
  }

  group(path, name, parent, pos = [0, 0, 0], rot = [0, 0, 0]) {
    return this.ent(path, name, { parent, pos, rot, tags: ['map'] });
  }

  // -- primitive y hệt helper box/cyl/cone/sph trong index.html ----------------
  //    box: scale [w,h,d]; cyl: scale [rTop*2, h, rBot*2]; cone: [r*2,h,r*2];
  //    sph: [r*2,r*2,r*2]. Game dùng component 'model' (legacy); scene JSON
  //    dùng 'render' (chuẩn 2.x, Editor tạo đúng loại này).
  prim(parent, path, type, name, scale, pos, matId, { rot = [0, 0, 0], cast = true, receive = true } = {}) {
    const id = this.ent(path, name, { parent, pos, rot, scale });
    this.entities[id].components.render = {
      type, materialAssets: [matId], castShadows: cast, receiveShadows: receive,
    };
    return id;
  }
  box(p, path, w, h, d, matId, x, y, z, shadow = true, rot = [0, 0, 0]) {
    return this.prim(p, path, 'box', 'box', [w, h, d], [x, y, z], matId, { rot, cast: shadow });
  }
  cyl(p, path, rTop, rBot, h, matId, x, y, z, shadow = true, rot = [0, 0, 0]) {
    return this.prim(p, path, 'cylinder', 'cyl', [rTop * 2, h, rBot * 2], [x, y, z], matId, { rot, cast: shadow });
  }
  cone(p, path, r, h, matId, x, y, z, shadow = true, rot = [0, 0, 0], scaleOverride = null) {
    return this.prim(p, path, 'cone', 'cone', scaleOverride || [r * 2, h, r * 2], [x, y, z], matId, { rot, cast: shadow });
  }
  sph(p, path, r, matId, x, y, z, shadow = true) {
    return this.prim(p, path, 'sphere', 'sph', [r * 2, r * 2, r * 2], [x, y, z], matId, { cast: shadow });
  }

  // -- nhân vật / quái (y hệt makeHumanoid/makeDeer/makeWolf) ------------------
  makeHumanoid(path, name, color, isBoss = false) {
    const s = isBoss ? 1.5 : 1;
    const g = this.group(path, name, this.rootGuid);
    const m = this.mat(color, { gloss: 0.1 });
    const skin = this.mat([0.95, 0.78, 0.61], { gloss: 0.2 });
    const hat = this.mat([0.13, 0.13, 0.15]);
    const blade = this.mat([0.87, 0.9, 0.93], { metal: 0.85, gloss: 0.7 });
    const guard = this.mat([0.42, 0.29, 0.12]);
    this.cyl(g, `${path}/robe`, 0.34 * s, 0.5 * s, 1.15 * s, m, 0, 0.58 * s, 0);
    this.box(g, `${path}/chest`, 0.62 * s, 0.55 * s, 0.36 * s, m, 0, 1.35 * s, 0);
    this.sph(g, `${path}/head`, 0.26 * s, skin, 0, 1.85 * s, 0);
    this.cone(g, `${path}/hat`, 0.3 * s, 0.35 * s, hat, 0, 2.08 * s, 0);
    this.box(g, `${path}/armL`, 0.16 * s, 0.62 * s, 0.16 * s, m, -0.42 * s, 1.32 * s, 0);
    this.box(g, `${path}/armR`, 0.16 * s, 0.62 * s, 0.16 * s, m, 0.42 * s, 1.32 * s, 0);
    this.box(g, `${path}/blade`, 0.07 * s, 1.05 * s, 0.02 * s, blade, 0.48 * s, 1.35 * s, 0.15 * s);
    this.box(g, `${path}/guard`, 0.16 * s, 0.08 * s, 0.06 * s, guard, 0.48 * s, 0.85 * s, 0.15 * s);
    return g;
  }
  makeDeer(path, name, tint) {
    const g = this.group(path, name, this.rootGuid);
    const m = this.mat(tint || [0.6, 0.42, 0.25]);
    const dark = this.mat([0.48, 0.32, 0.19]);
    const leg = this.mat([0.23, 0.16, 0.09]);
    this.box(g, `${path}/body`, 1.5, 0.8, 0.6, m, 0, 1.05, 0);
    this.box(g, `${path}/head`, 0.45, 0.5, 0.45, m, 0.9, 1.55, 0);
    this.box(g, `${path}/muzzle`, 0.35, 0.22, 0.3, dark, 1.2, 1.42, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      this.cyl(g, `${path}/antler-${sx}-${sz}`, 0.04, 0.06, 0.8, leg, 0.85, 2.0, sz * 0.16, true, [0, 0, sx * 20]);
    for (const [lx, lz] of [[-0.55, -0.2], [-0.55, 0.2], [0.55, -0.2], [0.55, 0.2]])
      this.cyl(g, `${path}/leg-${lx}-${lz}`, 0.07, 0.07, 0.75, dark, lx, 0.38, lz);
    return g;
  }
  makeWolf(path, name, tint) {
    const g = this.group(path, name, this.rootGuid);
    const m = this.mat(tint || [0.49, 0.54, 0.63]);
    const head = this.mat(tint ? [tint[0] * 0.85, tint[1] * 0.85, tint[2] * 0.85] : [0.43, 0.49, 0.58]);
    const dark = this.mat([0.35, 0.42, 0.5]);
    this.box(g, `${path}/body`, 1.35, 0.62, 0.5, m, 0, 0.85, 0);
    this.box(g, `${path}/head`, 0.5, 0.42, 0.42, head, 0.82, 1.15, 0);
    for (const sz of [-0.14, 0.14])
      this.cone(g, `${path}/ear-${sz}`, 0.11, 0.28, dark, 0.7, 1.45, sz);
    this.cone(g, `${path}/tail`, 0.16, 0.8, dark, -0.95, 0.95, 0, true, [0, 0, 70]);
    for (const [lx, lz] of [[-0.5, -0.16], [-0.5, 0.16], [0.5, -0.16], [0.5, 0.16]])
      this.cyl(g, `${path}/leg-${lx}-${lz}`, 0.06, 0.06, 0.55, dark, lx, 0.28, lz);
    return g;
  }

  // -- cây / núi ----------------------------------------------------------------
  addPine(path, name, x, z, s) {
    const g = this.group(path, name, this.rootGuid, [x, 0, z]);
    this.cyl(g, `${path}/trunk`, 0.22 * s, 0.3 * s, 1.6 * s, this.mat([0.36, 0.23, 0.13]), 0, 0.8 * s, 0);
    this.cone(g, `${path}/canopy-low`, 1.7 * s, 2.6 * s, this.mat([0.12, 0.42, 0.23]), 0, 2.4 * s, 0);
    this.cone(g, `${path}/canopy-mid`, 1.2 * s, 2 * s, this.mat([0.16, 0.49, 0.27]), 0, 3.7 * s, 0);
    this.cone(g, `${path}/snow-cap`, 0.85 * s, 0.9 * s, this.mat([1, 1, 1]), 0, 4.7 * s, 0);
    this.counts.pine++;
    return g;
  }
  addBamboo(path, name, x, z, s) {
    const g = this.group(path, name, this.rootGuid, [x, 0, z]);
    this.cyl(g, `${path}/stalk`, 0.09 * s, 0.11 * s, 6 * s, this.mat([0.25, 0.55, 0.25]), 0, 3 * s, 0);
    this.cone(g, `${path}/leaves-low`, 0.9 * s, 1.6 * s, this.mat([0.2, 0.5, 0.22]), 0, 6.4 * s, 0);
    this.cone(g, `${path}/leaves-top`, 0.6 * s, 1.2 * s, this.mat([0.3, 0.62, 0.28]), 0, 7.2 * s, 0);
    this.counts.bamboo++;
    return g;
  }
  addMountains(snowy) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2, r = 150 + (i % 3) * 18, h = 34 + (i % 4) * 12;
      const x = round(Math.cos(a) * r), z = round(Math.sin(a) * r);
      const g = this.group(`mountain-${i}`, `mountain-${i}`, this.rootGuid, [x, 0, z]);
      this.cone(g, `mountain-${i}/rock`, 26, h, this.mat(snowy ? [0.56, 0.66, 0.75] : [0.45, 0.5, 0.48]), 0, h / 2 - 2, 0);
      this.cone(g, `mountain-${i}/snow-cap`, 11, h * 0.35, this.mat([1, 1, 1]), 0, h - h * 0.17, 0);
      this.counts.mountain++;
    }
  }

  // -- map Băng Nguyên (y hệt buildBangNguyen) ----------------------------------
  buildBangNguyen() {
    const snow = this.mat([0.96, 0.97, 0.99]); // ground phẳng thay snowTex
    const wood = this.mat([0.48, 0.32, 0.19]); // thay woodTex (#7a5230)
    const g = this.ent('ground', 'ground', { parent: this.rootGuid, scale: [220, 1, 220] });
    this.entities[g].components.render = { type: 'plane', materialAssets: [snow], castShadows: false, receiveShadows: true };
    // hồ băng (62,-8)
    this.cyl(this.rootGuid, 'ice-lake', 16, 16, 0.1, this.mat([0.62, 0.83, 0.91], { metal: 0.4, gloss: 0.8 }), 62, 0.05, -8, false);
    this.addMountains(true);
    let seed = 1337; const rnd = makeRnd(seed);
    const blocked = (x, z) => (Math.hypot(x - 14, z - 40) < 12) || (Math.hypot(x, z + 60) < 13) ||
      (Math.hypot(x - 30, z) < 9) || (Math.abs(x) < 7 && z > 26 && z < 54);
    let placed = 0, guard = 0;
    while (placed < 80 && guard++ < 900) {
      const x = (rnd() * 2 - 1) * 88, z = (rnd() * 2 - 1) * 88;
      if (blocked(x, z)) continue;
      this.addPine(`pine-${placed}`, `pine-${String(placed).padStart(3, '0')}`, round(x), round(z), round(0.8 + rnd() * 0.9)); placed++;
    }
    // Ngọc Lộ Quán (14,40)
    const tav = this.group('tavern', 'tavern-ngoc-lo-quan', this.rootGuid, [14, 0, 40]);
    this.box(tav, 'tavern/wall', 12, 4.5, 8, wood, 0, 2.25, 0);
    this.cone(tav, 'tavern/roof', 8.6, 3.2, this.mat([0.29, 0.18, 0.1]), 0, 6, 0, true, [0, 45, 0], [9.9, 3.2, 7.3]);
    this.cone(tav, 'tavern/snow-roof', 8.8, 1.1, this.mat([1, 1, 1]), 0, 7.1, 0, true, [0, 45, 0], [10.1, 1.1, 7.5]);
    this.box(tav, 'tavern/sign', 4.4, 1, 0.2, this.mat([0.54, 0.12, 0.12]), 0, 4.6, 4.15);
    this.box(tav, 'tavern/door', 2.2, 3.2, 0.2, this.mat([0.18, 0.1, 0.05]), 0, 1.6, 4.05);
    for (const sx of [-1, 1])
      this.sph(tav, `tavern/lantern-${sx}`, 0.45, this.mat([1, 0.33, 0.2], { emissive: [0.67, 0.13, 0], ei: 0.9 }), sx * 3.4, 3.4, 4.3);
    // cầu gỗ (30,0)
    const br = this.group('bridge', 'bridge', this.rootGuid, [30, 0, 0]);
    for (let i = 0; i < 7; i++)
      this.box(br, `bridge/plank-${i}`, 3.4, 0.18, 1.1, wood, 0, round(0.5 + Math.sin((i / 6) * Math.PI) * 0.9), round(-3.6 + i * 1.2));
    for (const sx of [-1.7, 1.7])
      this.box(br, `bridge/rail-${sx}`, 0.15, 0.9, 7.6, this.mat([0.36, 0.23, 0.13]), sx, 1.3, 0);
    // trại boss (0,-60)
    const camp = this.group('camp', 'camp-boss', this.rootGuid, [0, 0, -60]);
    for (let i = 0; i < 9; i++)
      this.cyl(camp, `camp/post-${i}`, 0.18, 0.22, 2.6, this.mat([0.29, 0.18, 0.1]), -8 + i * 2, 1.3, 0);
    this.box(camp, 'camp/rail', 17, 0.25, 0.25, this.mat([0.36, 0.23, 0.13]), 0, 1.9, 0);
    for (const sx of [-9, 9]) {
      this.cyl(camp, `camp/torch-pole-${sx}`, 0.25, 0.3, 2.2, this.mat([0.23, 0.23, 0.23]), sx, 1.1, 1.5);
      this.cone(camp, `camp/torch-${sx}`, 0.5, 1, this.mat([1, 0.47, 0.13], { emissive: [1, 0.27, 0], ei: 1.4 }), sx, 2.6, 1.5);
    }
    this.box(camp, 'camp/stone', 3, 2, 3, this.mat([0.54, 0.58, 0.63]), 0, 1, -3);
  }

  // -- map Hoa Sơn (y hệt buildHoaSon) -------------------------------------------
  buildHoaSon() {
    const grass = this.mat([0.36, 0.54, 0.29]); // ground phẳng thay grassTex
    const g = this.ent('ground', 'ground', { parent: this.rootGuid, scale: [220, 1, 220] });
    this.entities[g].components.render = { type: 'plane', materialAssets: [grass], castShadows: false, receiveShadows: true };
    this.addMountains(false);
    let seed = 2026; const rnd = makeRnd(seed);
    const blocked = (x, z) => (Math.hypot(x, z + 60) < 14) || (Math.abs(x) < 6 && z > -10 && z < 42);
    let placed = 0, guard = 0;
    while (placed < 70 && guard++ < 900) {
      const x = (rnd() * 2 - 1) * 88, z = (rnd() * 2 - 1) * 88;
      if (blocked(x, z)) continue;
      this.addBamboo(`bamboo-${placed}`, `bamboo-${String(placed).padStart(3, '0')}`, round(x), round(z), round(0.8 + rnd() * 0.7)); placed++;
    }
    for (let i = 0; i < 12; i++)
      this.addPine(`pine-mix-${i}`, `pine-mix-${i}`, -70 + i * 13, -70 + (i % 3) * 20, 0.9);
    this.box(this.rootGuid, 'stream', 6, 0.08, 60, this.mat([0.45, 0.75, 0.9], { metal: 0.3, gloss: 0.8 }), 55, 0.04, 0, false);
    for (let i = 0; i < 10; i++)
      this.box(this.rootGuid, `step-${i}`, 5, 0.3, 1.6, this.mat([0.55, 0.58, 0.6]), 0, 0.15, -6 - i * 4.5, false);
    const pav = this.group('pavilion', 'pavilion-hoa-son', this.rootGuid, [0, 0, -60]);
    this.box(pav, 'pavilion/platform', 14, 1, 12, this.mat([0.55, 0.55, 0.55]), 0, 0.5, 0);
    for (const [px, pz] of [[-5, -4], [5, -4], [-5, 4], [5, 4]])
      this.cyl(pav, `pavilion/pillar-${px}-${pz}`, 0.3, 0.35, 5, this.mat([0.55, 0.15, 0.12]), px, 3.5, pz);
    this.cone(pav, 'pavilion/roof', 9.5, 3.5, this.mat([0.75, 0.2, 0.15]), 0, 7.5, 0, true, [0, 45, 0], [11, 3.5, 9.5]);
    this.box(pav, 'pavilion/sign', 4, 1, 0.2, this.mat([0.85, 0.7, 0.2]), 0, 5, 6.1);
    for (const sx of [-1, 1])
      this.sph(pav, `pavilion/lantern-${sx}`, 0.45, this.mat([1, 0.33, 0.2], { emissive: [0.67, 0.13, 0], ei: 0.9 }), sx * 3.4, 4, 6.2);
    for (const [lx, lz] of [[-4, -10], [4, -20], [-4, -30], [4, -40]]) {
      this.box(this.rootGuid, `stone-lantern-${lx}-${lz}/base`, 0.8, 1.2, 0.8, this.mat([0.6, 0.62, 0.65]), lx, 0.6, lz);
      this.sph(this.rootGuid, `stone-lantern-${lx}-${lz}/lamp`, 0.35, this.mat([1, 0.8, 0.4], { emissive: [1, 0.5, 0.1], ei: 0.8 }), lx, 1.5, lz);
    }
    for (const [rx, rz, s] of [[-80, -40, 8], [75, -70, 10], [-70, 60, 7], [80, 50, 9]])
      this.box(this.rootGuid, `cliff-${rx}-${rz}`, s, s * 0.8, s, this.mat([0.5, 0.52, 0.5]), rx, s * 0.4, rz);
  }

  // -- quái + người chơi --------------------------------------------------------
  // Vị trí quái lấy đúng công thức MAPS trong index.html (JSON gọn chỉ ghi
  // nhóm + khoảng spawn dạng chuỗi, không ghi từng tọa độ). Đối chiếu: tổng
  // quái phải = 13, nhóm kind/level/hp phải khớp JSON gọn.
  buildActors() {
    const c = this.compact;
    const isHoaSon = this.map === 'hoa-son';
    // công thức vị trí trong MAPS (index.html):
    //   bang-nguyen: hươu x=-30+i*12, z=-20+(i%3)*15; sói x=10+i*10, z=20-(i%3)*12
    //   hoa-son:     hổ  x=-28+i*11, z=-18+(i%3)*14; khỉ x=8+i*10,  z=22-(i%3)*12
    //   boss cả 2 map: (0,-60)
    const posFor = (kind, i) => {
      if (kind === 2) return [0, -60];
      if (isHoaSon) return kind === 1 ? [-28 + i * 11, -18 + (i % 3) * 14] : [8 + i * 10, 22 - (i % 3) * 12];
      return kind === 1 ? [10 + i * 10, 20 - (i % 3) * 12] : [-30 + i * 12, -20 + (i % 3) * 15];
    };
    const names = isHoaSon ? ['Khi Nui', 'Ho Hoa Son', 'Hoa Son Chuong Mon'] : ['Tuan loc', 'Soi bang nguyen', 'Thanh Hieu Su Thai'];
    let total = 0;
    for (const grp of c.monsters) {
      total += grp.count;
      for (let i = 0; i < grp.count; i++) {
        const kind = grp.kind;
        const slug = kind === 2 ? `boss-${names[2].toLowerCase().replace(/ /g, '-')}`
          : `${names[kind].toLowerCase().replace(/ /g, '-')}-${i + 1}`;
        let g;
        if (isHoaSon) {
          if (kind === 2) g = this.makeHumanoid(`monster-${total - grp.count + i}`, slug, [0.92, 0.92, 0.88], true);
          else if (kind === 1) g = this.makeWolf(`monster-${total - grp.count + i}`, slug, [0.85, 0.5, 0.15]);
          else g = this.makeDeer(`monster-${total - grp.count + i}`, slug, [0.45, 0.4, 0.35]);
        } else {
          if (kind === 2) g = this.makeHumanoid(`monster-${total - grp.count + i}`, slug, [0.55, 0.2, 0.65], true);
          else if (kind === 1) g = this.makeWolf(`monster-${total - grp.count + i}`, slug);
          else g = this.makeDeer(`monster-${total - grp.count + i}`, slug);
        }
        const [mx, mz] = posFor(kind, i);
        const e = this.entities[g];
        e.position = [mx, 0, mz];
        e.tags = ['monster', `lv${grp.level}`, `hp${grp.hp}`];
        this.counts.monster++;
      }
    }
    if (total !== 13) throw new Error(`${this.map}: tổng quái ${total} != 13 (JSON gọn sai?)`);
    // người chơi mẫu (Võ Đang) ở spawn — để xem tỉ lệ trong Editor
    const p = this.makeHumanoid('player', 'nguoi-choi-vo-dang', [0.25, 0.44, 0.85]);
    this.entities[p].position = [...c.playerSpawn];
    this.entities[p].tags = ['player'];
  }

  // -- mặt trời + 2 camera -------------------------------------------------------
  buildLightsCameras() {
    const c = this.compact;
    const sun = this.ent('sun', 'sun', { parent: this.rootGuid, rot: c.sun.euler });
    this.entities[sun].components.light = {
      type: 'directional', color: c.sun.color, intensity: c.sun.intensity,
      castShadows: true, shadowResolution: c.sun.shadowResolution,
      shadowBias: c.sun.shadowBias, shadowDistance: 150,
    };
    // camera chơi: đúng góc game lúc spawn (yaw PI, cách 9m, cao 3.4m)
    const playPos = [0, 3.4, 15];
    const camPlay = this.ent('camera-choi', 'camera-choi', {
      parent: this.rootGuid, pos: playPos, rot: lookAtEuler(playPos, [0, 1.6, 24]),
    });
    this.entities[camPlay].components.camera = {
      fov: 58, nearClip: 0.1, farClip: 400, clearColor: [...c.sky, 1],
    };
    // camera xem map: góc orbit như nút "Xem map" (viewAngle 0.6, r 75, h 48)
    const viewPos = [round(Math.sin(0.6) * 75), 48, round(Math.cos(0.6) * 75)];
    const camView = this.ent('camera-xem-map', 'camera-xem-map', {
      parent: this.rootGuid, pos: viewPos, rot: lookAtEuler(viewPos, [0, 0, -10]),
    });
    this.entities[camView].components.camera = {
      fov: 58, nearClip: 0.1, farClip: 400, clearColor: [...c.sky, 1],
    };
  }

  build() {
    this.rootGuid = this.ent(`map-${this.map}`, `map-${this.map}`, { tags: ['map', 'hutt'] });
    if (this.map === 'hoa-son') this.buildHoaSon(); else this.buildBangNguyen();
    this.buildActors();
    this.buildLightsCameras();
    const c = this.compact;
    return {
      name: this.map,
      settings: {
        physics: { gravity: [0, -9.8, 0] },
        render: {
          fog: c.fog.type, fog_color: c.fog.color, fog_density: 0.01,
          fog_start: c.fog.start, fog_end: c.fog.end,
          global_ambient: [0.55, 0.65, 0.8], ambientLuminance: 0,
          gamma_correction: 1, tonemapping: 3, exposure: 1,
          skyType: 'infinite', skybox: null, skyboxIntensity: 1, skyboxMip: 0,
          lightmapSizeMultiplier: 1, lightmapMaxResolution: 2048, lightmapMode: 1,
          clusteredLightingEnabled: false,
        },
      },
      entities: this.entities,
    };
  }
}

// ============================================================================
// Ghi file
// ============================================================================
function convert(map) {
  const compact = loadCompact(map);
  const b = new SceneBuilder(map, compact);
  const scene = b.build();
  const dir = join(OUT, map);
  mkdirSync(join(dir, 'files'), { recursive: true });

  // scene JSON
  writeFileSync(join(dir, `${map}.scene.json`), JSON.stringify(scene, null, 2));
  // material files + config
  const assets = [];
  for (const { id, name, data } of [...b.materials.values()].sort((a, z) => a.id - z.id)) {
    const fileDir = join(dir, 'files', 'assets', String(id), '1');
    mkdirSync(fileDir, { recursive: true });
    writeFileSync(join(fileDir, `mat-${id}.json`), JSON.stringify(data, null, 2));
    assets.push({
      id, name, type: 'material',
      file: { url: `files/assets/${id}/1/mat-${id}.json`, filename: `mat-${id}.json` },
      data: { name },
    });
  }
  writeFileSync(join(dir, `${map}.config.json`), JSON.stringify({
    name: map, label: compact.label,
    scene: `${map}.scene.json`,
    assets,
  }, null, 2));
  const report = {
    map, label: compact.label,
    entities: b.counts.entity,
    materials: b.materials.size,
    pines: b.counts.pine, bamboo: b.counts.bamboo,
    mountains: b.counts.mountain, monsters: b.counts.monster,
    fog: { start: compact.fog.start, end: compact.fog.end, color: compact.fog.color },
    sky: compact.sky, spawn: compact.playerSpawn, boss: compact.monsters.find((m) => m.kind === 2)?.name,
  };
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`${map}: entities=${report.entities} materials=${report.materials} ` +
    `pine=${report.pines} bamboo=${report.bamboo} mountains=${report.mountains} monsters=${report.monsters}`);
  return report;
}

const arg = process.argv.find((a) => a.startsWith('--map='))?.slice(6) || 'all';
const maps = arg === 'all' ? ['bang-nguyen', 'hoa-son'] : [arg];
for (const m of maps) convert(m);
console.log('OK -> editor/scenes/<map>/{<map>.scene.json, <map>.config.json, files/assets/.../mat-<id>.json, report.json}');
