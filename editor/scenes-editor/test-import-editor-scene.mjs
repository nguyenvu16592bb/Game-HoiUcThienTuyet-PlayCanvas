// test-import-editor-scene.mjs
// Kiểm chứng import-scene-into-editor.js bằng mock Editor API (không cần
// Editor thật): mock realtime scene (data/submitOp/whenNothingPending),
// mock assets.createMaterial (cấp id 5000+), mock entities/settings cho
// đường fallback. Kiểm:
//  - wholesale: submitOp gọi đúng 1 lần, op thay toàn bộ document (p: []),
//    document có đủ entity/material/settings, materialAssets đã remap
//  - guard: scene đã có nội dung -> từ chối ghi đè (trừ khi HUTT_FORCE)
//  - fallback entities: tạo đủ entity/render/light/camera, settings đủ 9 đường
// Chạy: node editor/scenes-editor/test-import-editor-scene.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const { importWholesale, importEntities, remapSceneMaterials } =
  require(join(HERE, 'import-scene-into-editor.js'));

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 200) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${String(detail).slice(0, 160)}`);
}

function loadMap(map) {
  const scene = JSON.parse(readFileSync(join(HERE, map, `${map}.scene.json`), 'utf8'));
  const cfg = JSON.parse(readFileSync(join(HERE, map, `${map}.config.json`), 'utf8'));
  const materials = cfg.assets.map((a) => ({
    id: a.id, name: a.name,
    data: JSON.parse(readFileSync(join(HERE, map, a.file.url), 'utf8')),
  }));
  return { scene, materials };
}

function mockEditor({ existingEntities = 1 } = {}) {
  let nextId = 5000;
  const ops = [];
  const createdMaterials = [];
  const createdEntities = [];
  const settingsSet = [];
  // scene trống của Editor: chỉ có 1 entity Root
  const curEntities = {};
  for (let i = 0; i < existingEntities; i++) {
    curEntities[`root-${i}`] = { name: i === 0 ? 'Root' : `old-${i}` };
  }
  const api = {
    realtime: { scenes: { current: {
      data: { name: 'empty', settings: {}, entities: curEntities },
      submitOp(op) { ops.push(op); },
      whenNothingPending(cb) { cb(); },
    } } },
    assets: { async createMaterial({ name, data }) {
      const id = nextId++;
      createdMaterials.push({ id, name, data });
      return { get: (k) => (k === 'id' ? id : undefined), id };
    } },
    entities: { create({ name, parent }) {
      const ent = { name, parent, _sets: {}, _comps: {},
        set(k, v) { this._sets[k] = v; },
        addComponent(kind, data) { this._comps[kind] = data; } };
      createdEntities.push(ent);
      return ent;
    } },
    settings: { scene: { set(path, value) { settingsSet.push([path, value]); return true; } } },
  };
  return { api, ops, createdMaterials, createdEntities, settingsSet };
}

for (const map of ['bang-nguyen', 'hoa-son']) {
  const { scene, materials } = loadMap(map);
  const expectEnt = Object.keys(scene.entities).length;

  // --- wholesale trên scene trống ---
  const mock = mockEditor({ existingEntities: 1 });
  const out = await importWholesale(mock.api, scene, materials);
  check(`${map}: wholesale 0 lỗi`, out.errors.length === 0, out.errors.join(' | '));
  check(`${map}: wholesale tạo đủ material`, out.materialsCreated === materials.length,
    `${out.materialsCreated}/${materials.length}`);
  check(`${map}: submitOp gọi đúng 1 lần`, mock.ops.length === 1, `${mock.ops.length} lần`);
  const op = mock.ops[0] || {};
  check(`${map}: op thay toàn bộ document`, Array.isArray(op.p) && op.p.length === 0 && op.oi && typeof op.oi === 'object',
    `p=${JSON.stringify(op.p)}`);
  const doc = op.oi || {};
  check(`${map}: document đủ entity`, Object.keys(doc.entities || {}).length === expectEnt,
    `${Object.keys(doc.entities || {}).length}/${expectEnt}`);
  check(`${map}: document giữ settings`, doc.settings?.render?.fog === scene.settings.render.fog &&
    doc.settings?.render?.fog_start === scene.settings.render.fog_start, `fog=${doc.settings?.render?.fog}`);
  check(`${map}: document giữ tên scene`, doc.name === map, String(doc.name));
  // materialAssets trong document đã remap sang id 5000+
  let remapped = 0, unmapped = 0;
  for (const e of Object.values(doc.entities || {})) {
    for (const id of (e.components?.render?.materialAssets || [])) {
      if (id >= 5000) remapped++; else unmapped++;
    }
  }
  check(`${map}: materialAssets đã remap`, unmapped === 0 && remapped > 0, `remapped=${remapped} unmapped=${unmapped}`);
  // file gốc không bị sửa (remap làm trên deep copy)
  const origHasTemp = Object.values(scene.entities).some((e) =>
    (e.components?.render?.materialAssets || []).some((id) => id < 5000));
  check(`${map}: file scene gốc không đổi`, origHasTemp, 'id tạm 1001.. còn nguyên');

  // --- guard: scene đã có nội dung thì từ chối ---
  const mockFull = mockEditor({ existingEntities: 5 });
  const outGuard = await importWholesale(mockFull.api, scene, materials);
  check(`${map}: từ chối ghi đè scene có nội dung`, outGuard.errors.length > 0 && mockFull.ops.length === 0,
    outGuard.errors[0] || 'không lỗi');

  // --- fallback entities ---
  const mock2 = mockEditor({ existingEntities: 1 });
  const out2 = await importEntities(mock2.api, scene, materials);
  const renders = mock2.createdEntities.filter((e) => e._comps.render).length;
  const lights = mock2.createdEntities.filter((e) => e._comps.light).length;
  const cams = mock2.createdEntities.filter((e) => e._comps.camera).length;
  check(`${map}: fallback tạo đủ entity`, out2.entitiesCreated === expectEnt, `${out2.entitiesCreated}/${expectEnt}`);
  check(`${map}: fallback render/light/camera`, renders > 400 && lights === 1 && cams === 2,
    `render=${renders} light=${lights} camera=${cams}`);
  check(`${map}: fallback settings đủ 9 đường`, mock2.settingsSet.length === 9, `${mock2.settingsSet.length} đường`);
  check(`${map}: fallback 0 lỗi`, out2.errors.length === 0, out2.errors.join(' | '));
}

// --- remap thuần: id không có trong materials thì giữ nguyên + đếm missing ---
const { scene } = loadMap('bang-nguyen');
const { doc, remapped, missing } = remapSceneMaterials(scene, { 'id:1001': 5001 });
check('remap: chỉ remap id có trong map', remapped > 0 && missing > 0, `remapped=${remapped} missing=${missing}`);

const fails = results.filter((r) => !r.ok);
console.log(`\nTỔNG: ${results.length - fails.length}/${results.length} PASS${fails.length ? ' — FAIL: ' + fails.map((f) => f.name).join(', ') : ''}`);
process.exit(fails.length ? 1 : 0);
