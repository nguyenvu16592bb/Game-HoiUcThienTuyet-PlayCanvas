// test-editor-api.mjs
// Kiểm chứng import-via-editor-api.js bằng mock Editor API (không cần tài khoản
// PlayCanvas, không cần mở Editor thật):
//  - builder tạo đủ entity/material/render/light/camera như report.json
//  - material id trong scene JSON (1001...) được remap sang id "server cấp"
//    (mock cấp 5000+ — khác hẳn id cũ, để bắt lỗi quên remap)
//  - cây cha-con giữ đúng, settings.set đủ 9 đường dẫn
//  - 0 lỗi
// Chạy: node editor/test-editor-api.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildMapInEditor } = require('./import-via-editor-api.js');
const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client/editor';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${String(detail).slice(0, 200)}`);
}

function makeMock() {
  const calls = { materials: [], entities: [], settings: [] };
  let nextId = 5000; // id "server cấp", khác hẳn 1001+ trong scene JSON
  const knownSettings = new Set(['physics.gravity', 'render.fog', 'render.fog_color',
    'render.fog_start', 'render.fog_end', 'render.global_ambient',
    'render.gamma_correction', 'render.tonemapping', 'render.exposure']);
  return {
    calls,
    api: {
      assets: {
        createMaterial: async ({ name, data }) => {
          const id = nextId++;
          calls.materials.push({ name, data, id });
          return { id, get: (k) => (k === 'id' ? id : undefined) };
        },
      },
      entities: {
        create: ({ name, parent }) => {
          const ent = { name, parent: parent || null, sets: {}, components: {} };
          ent.set = (path, value) => { ent.sets[path] = value; return true; };
          ent.addComponent = (comp, data) => { ent.components[comp] = data; };
          calls.entities.push(ent);
          return ent;
        },
      },
      settings: {
        scene: {
          set: (path, value) => {
            calls.settings.push({ path, value });
            return knownSettings.has(path);
          },
        },
      },
    },
  };
}

for (const map of ['bang-nguyen', 'hoa-son']) {
  const scene = JSON.parse(readFileSync(join(ROOT, 'scenes', map, `${map}.scene.json`), 'utf8'));
  const cfg = JSON.parse(readFileSync(join(ROOT, 'scenes', map, `${map}.config.json`), 'utf8'));
  const report = JSON.parse(readFileSync(join(ROOT, 'scenes', map, 'report.json'), 'utf8'));
  const materials = cfg.assets.map((a) => ({
    id: a.id, name: a.name,
    data: JSON.parse(readFileSync(join(ROOT, 'scenes', map, a.file.url), 'utf8')),
  }));
  const { api, calls } = makeMock();
  const out = await buildMapInEditor(api, scene, materials);

  const expectRenders = Object.values(scene.entities).filter((e) => e.components.render).length;
  check(`${map}: mock 0 lỗi`, out.errors.length === 0, out.errors.slice(0, 2).join(' | '));
  check(`${map}: entity khớp report`, out.entitiesCreated === report.entities, `${out.entitiesCreated} vs ${report.entities}`);
  check(`${map}: material khớp config`, out.materialsCreated === cfg.assets.length, `${out.materialsCreated} vs ${cfg.assets.length}`);
  check(`${map}: render khớp scene JSON`, out.renders === expectRenders, `${out.renders} vs ${expectRenders}`);
  check(`${map}: 1 sun + 2 camera`, out.lights === 1 && out.cameras === 2, `light=${out.lights} camera=${out.cameras}`);
  check(`${map}: materialAssets remap sang id mới`, calls.entities.every((e) =>
    !e.components.render || e.components.render.materialAssets.every((id) => id >= 5000)),
    'còn id 1001+ chưa remap' );
  check(`${map}: cây cha-con giữ đúng`, calls.entities.filter((e) => e.parent).length ===
    Object.values(scene.entities).filter((e) => e.parent).length, 'số entity có parent lệch');
  check(`${map}: settings.set đủ 9 đường`, calls.settings.length === 9, `${calls.settings.length} đường`);
  check(`${map}: fog setting đúng số`, calls.settings.find((s) => s.path === 'render.fog_start')?.value === report.fog.start &&
    calls.settings.find((s) => s.path === 'render.fog_end')?.value === report.fog.end,
    JSON.stringify(calls.settings.filter((s) => s.path.startsWith('render.fog'))));
}

const fails = results.filter((r) => !r.ok);
console.log(`\nTỔNG: ${results.length - fails.length}/${results.length} PASS${fails.length ? ` — ${fails.length} FAIL` : ''}`);
process.exit(fails.length ? 1 : 0);
