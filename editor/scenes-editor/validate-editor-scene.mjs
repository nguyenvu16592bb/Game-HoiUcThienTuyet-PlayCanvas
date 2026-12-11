// validate-editor-scene.mjs
// Kiểm chứng file scene đúng dạng Editor (editor/scenes-editor/<map>/):
//  1. top-level đúng {name, settings, entities}; entities là dict keyed by guid
//  2. guid == resource_id; đúng 1 root (parent null); parent/children nhất quán
//     2 chiều; không cycle; mọi children đều tồn tại
//  3. entity đủ position/rotation/scale [x,y,z], enabled boolean, tags array
//  4. component key nằm trong _properties của engine (render/light/camera) + enabled
//  5. settings đủ key mà Scene.applySettings đọc (engine main src/scene/scene.js)
//  6. số lượng khớp report.json của file cũ (entities/render/light/camera/material)
//  7. so với file cũ: cùng tập GUID, cùng position/rotation/scale/material/settings
//     — chỉ khác ở các key component mới thêm + skyboxLuminance
//  8. kích thước < 16 MB (giới hạn scene của Editor; cảnh báo ở 14 MB)
// Chạy: node editor/scenes-editor/validate-editor-scene.mjs [--map bang-nguyen|hoa-son|all]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const EDITOR = join(HERE, '..');
const DEFAULTS = JSON.parse(readFileSync(join(HERE, 'defaults.json'), 'utf8'));
const MAPS = ['bang-nguyen', 'hoa-son'];

const RENDER_KEYS = new Set(Object.keys(DEFAULTS.render).filter((k) => !['material', 'meshInstances'].includes(k)));
const LIGHT_KEYS = new Set(Object.keys(DEFAULTS.light));
const CAMERA_KEYS = new Set(Object.keys(DEFAULTS.camera).filter((k) => !['aspectRatio', 'calculateProjection', 'calculateTransform'].includes(k)));
const ALLOWED = { render: RENDER_KEYS, light: LIGHT_KEYS, camera: CAMERA_KEYS };
const REQUIRED_RENDER_SETTINGS = ['fog', 'fog_color', 'fog_density', 'fog_start', 'fog_end',
  'global_ambient', 'ambientLuminance', 'lightmapSizeMultiplier', 'lightmapMaxResolution',
  'lightmapMode', 'exposure', 'skyboxIntensity', 'skyboxMip', 'clusteredLightingEnabled'];

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 200) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${String(detail).slice(0, 160)}`);
}
const isNum3 = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

function validate(map) {
  const dir = join(HERE, map);
  const doc = JSON.parse(readFileSync(join(dir, `${map}.scene.json`), 'utf8'));
  const old = JSON.parse(readFileSync(join(EDITOR, 'scenes', map, `${map}.scene.json`), 'utf8'));
  const oldReport = JSON.parse(readFileSync(join(EDITOR, 'scenes', map, 'report.json'), 'utf8'));
  const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
  const cfg = JSON.parse(readFileSync(join(dir, `${map}.config.json`), 'utf8'));
  const p = (n) => `${map}/${n}`;

  check(p('top-level keys'), JSON.stringify(Object.keys(doc).sort()) === '["entities","name","settings"]', Object.keys(doc).join(','));
  check(p('name khớp'), doc.name === map, doc.name);
  check(p('settings.physics.gravity'), Array.isArray(doc.settings?.physics?.gravity), JSON.stringify(doc.settings?.physics?.gravity));
  const missing = REQUIRED_RENDER_SETTINGS.filter((k) => doc.settings?.render?.[k] === undefined);
  check(p('settings.render đủ key applySettings'), missing.length === 0, missing.join(',') || 'đủ');
  check(p('skyboxLuminance'), doc.settings.render.skyboxLuminance === 20000, String(doc.settings.render.skyboxLuminance));

  const ents = doc.entities;
  check(p('entities là dict'), ents && typeof ents === 'object' && !Array.isArray(ents), typeof ents);
  const guids = Object.keys(ents);
  let badGuid = 0, roots = 0, badPrs = 0, badComp = 0, badChild = 0;
  let nRender = 0, nLight = 0, nCamera = 0;
  const seen = new Set();
  for (const [g, e] of Object.entries(ents)) {
    if (e.resource_id !== g) badGuid++;
    if (e.parent === null) roots++;
    if (!isNum3(e.position) || !isNum3(e.rotation) || !isNum3(e.scale)) badPrs++;
    if (typeof e.enabled !== 'boolean' || !Array.isArray(e.tags)) badPrs++;
    for (const [kind, data] of Object.entries(e.components || {})) {
      if (ALLOWED[kind]) {
        for (const k of Object.keys(data)) if (!ALLOWED[kind].has(k)) badComp++;
        if (kind === 'render') { nRender++; if (!Array.isArray(data.materialAssets) || !data.materialAssets.length) badComp++; }
        if (kind === 'light') nLight++;
        if (kind === 'camera') nCamera++;
      }
    }
    for (const c of e.children || []) {
      if (!ents[c] || ents[c].parent !== g) badChild++;
    }
    seen.add(g);
  }
  check(p('guid == resource_id'), badGuid === 0, `${badGuid} lệch`);
  check(p('đúng 1 root'), roots === 1, `${roots} root`);
  check(p('position/rotation/scale/enabled/tags'), badPrs === 0, `${badPrs} lỗi`);
  check(p('component key trong _properties'), badComp === 0, `${badComp} key lạ`);
  check(p('parent/children nhất quán'), badChild === 0, `${badChild} lệch`);
  // cycle: đi từ root theo children, phải thăm đúng hết entity
  const rootGuid = guids.find((g) => ents[g].parent === null);
  const stack = [rootGuid]; const visited = new Set();
  while (stack.length) {
    const g = stack.pop();
    if (visited.has(g)) continue;
    visited.add(g);
    for (const c of ents[g].children || []) stack.push(c);
  }
  check(p('không cycle, thăm hết từ root'), visited.size === guids.length, `${visited.size}/${guids.length}`);

  check(p('số entity khớp file cũ'), guids.length === oldReport.entities, `${guids.length} vs ${oldReport.entities}`);
  const oldRender = Object.values(old.entities).filter((e) => e.components?.render).length;
  check(p('số render/light/camera khớp'), nRender === oldRender && nLight === 1 && nCamera === 2,
    `render ${nRender}/${oldRender} light ${nLight} camera ${nCamera}`);
  check(p('số material khớp config'), cfg.assets.length === oldReport.materials, `${cfg.assets.length}`);

  // diff với file cũ: cùng GUID, cùng PRS/material/settings (trừ key mới)
  let diffGuid = 0, diffPrs = 0, diffVal = 0;
  for (const g of Object.keys(old.entities)) {
    if (!ents[g]) { diffGuid++; continue; }
    const a = old.entities[g], b = ents[g];
    if (JSON.stringify(a.position) !== JSON.stringify(b.position) ||
        JSON.stringify(a.rotation) !== JSON.stringify(b.rotation) ||
        JSON.stringify(a.scale) !== JSON.stringify(b.scale) ||
        JSON.stringify(a.children) !== JSON.stringify(b.children) ||
        a.parent !== b.parent || a.name !== b.name) diffPrs++;
    for (const [kind, data] of Object.entries(a.components || {})) {
      for (const [k, v] of Object.entries(data)) {
        if (JSON.stringify(b.components[kind]?.[k]) !== JSON.stringify(v)) diffVal++;
      }
    }
  }
  check(p('cùng tập GUID'), diffGuid === 0, `${diffGuid} thiếu`);
  check(p('PRS/cây/name không đổi'), diffPrs === 0, `${diffPrs} đổi`);
  check(p('giá trị component cũ không đổi'), diffVal === 0, `${diffVal} đổi`);
  const oldSettings = JSON.parse(JSON.stringify(old.settings));
  const newSettings = JSON.parse(JSON.stringify(doc.settings));
  delete newSettings.render.skyboxLuminance;
  check(p('settings cũ không đổi'), JSON.stringify(oldSettings) === JSON.stringify(newSettings), 'chỉ thêm skyboxLuminance');

  const bytes = Buffer.byteLength(JSON.stringify(doc));
  check(p('kích thước < 16MB (giới hạn Editor)'), bytes < 16 * 1024 * 1024, `${(bytes / 1024).toFixed(0)} KB`);
  check(p('kích thước < 14MB (ngưỡng cảnh báo)'), bytes < 14 * 1024 * 1024, `${(bytes / 1024).toFixed(0)} KB`);
  check(p('report.json khớp'), report.entities === guids.length && report.render === nRender, JSON.stringify(report));
}

const arg = process.argv.find((a) => a.startsWith('--map='));
const only = arg ? arg.slice(6) : 'all';
for (const m of (only === 'all' ? MAPS : [only])) validate(m);
const fails = results.filter((r) => !r.ok);
console.log(`\nTỔNG: ${results.length - fails.length}/${results.length} PASS${fails.length ? ' — FAIL: ' + fails.map((f) => f.name).join(', ') : ''}`);
process.exit(fails.length ? 1 : 0);
