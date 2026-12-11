// test-bookmarklet-mock.mjs — kiểm bookmarklet + userscript bằng dữ liệu THẬT
// tải từ GitHub Pages (bundle + import script), chạy với mock Editor API
// (realtime submitOp + assets.createMaterial). Không cần Editor thật.
// Chạy: node editor/scenes-editor/test/test-bookmarklet-mock.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCENES = join(HERE, '..');
const PAGES = 'https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${String(detail).slice(0, 160)}`);
}

function mockEditor(existingEntities = 5) {
  let nextId = 5000; const ops = []; const createdMaterials = [];
  const curEntities = {};
  for (let i = 0; i < existingEntities; i++) curEntities[`e${i}`] = { name: i === 0 ? 'Root' : `old-${i}` };
  return {
    ops, createdMaterials,
    api: { globals: {
      realtime: { scenes: { current: {
        data: { name: 'empty', settings: {}, entities: curEntities },
        submitOp(op) { ops.push(op); },
        whenNothingPending(cb) { cb(); },
      } } },
      assets: { async createMaterial({ name, data }) {
        const id = nextId++; createdMaterials.push({ id, name, data });
        return { get: (k) => (k === 'id' ? id : undefined), id };
      } },
      entities: { create() { throw new Error('không dùng đường entities trong test này'); } },
    } },
    settings: { scene: { set() {} } },
  };
}

// --- C1: bookmarklet — fetch bundle + script từ Pages, eval với mock editor ---
{
  const bundleRes = await fetch(`${PAGES}/scenes/bang-nguyen/bang-nguyen.bundle.json`);
  check('bookmarklet: bundle Băng Nguyên trên Pages 200', bundleRes.ok, bundleRes.status);
  const bundle = await bundleRes.json();
  check('bookmarklet: bundle 632 entity / 26 material', Object.keys(bundle.scene.entities).length === 632 && bundle.materials.length === 26,
    `${Object.keys(bundle.scene.entities).length} entity, ${bundle.materials.length} material`);
  const scriptRes = await fetch(`${PAGES}/scenes-editor/import-scene-into-editor.js`);
  check('bookmarklet: import script trên Pages 200', scriptRes.ok, scriptRes.status);
  const scriptText = await scriptRes.text();
  check('bookmarklet: script có SCENE_BASE_URL rỗng (bookmarklet tự gán HUTT_EDITOR_SCENE)', scriptText.includes("var SCENE_BASE_URL = '';"));
  // mô phỏng đúng 3 bước bookmarklet: HUTT_FORCE + gán bundle + eval script
  const ed = mockEditor(5);
  globalThis.window = { HUTT_FORCE: 1, editor: ed, HUTT_EDITOR_SCENE: bundle.scene, HUTT_MATERIALS: bundle.materials };
  globalThis.editor = ed;
  eval(scriptText);
  await new Promise((r) => setTimeout(r, 200));
  check('bookmarklet: wholesale submitOp 1 lần, 632 entity', ed.ops.length === 1 && Object.keys(ed.ops[0].oi.entities).length === 632,
    `ops=${ed.ops.length} entity=${ed.ops.length ? Object.keys(ed.ops[0].oi.entities).length : 0}`);
  check('bookmarklet: tạo đủ 26 material', ed.createdMaterials.length === 26, `${ed.createdMaterials.length}`);
  check('bookmarklet: materialAssets remap hết (không còn id 1001)', (() => {
    const doc = ed.ops[0].oi; let left = 0;
    for (const e of Object.values(doc.entities)) for (const id of (e.components?.render?.materialAssets || [])) if (id >= 1001 && id <= 1026) left++;
    return left === 0;
  })(), '');
  delete globalThis.window; delete globalThis.editor;
}

// --- C2: userscript — syntax + nội dung + tự chạy khi window.editor xuất hiện ---
{
  const us = readFileSync(join(SCENES, 'hutt-import-bang-nguyen.user.js'), 'utf8');
  check('userscript: SCENE_BASE_URL trỏ GitHub Pages bang-nguyen', us.includes("https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes-editor/bang-nguyen/"));
  check('userscript: gán sẵn HUTT_FORCE = 1', us.includes('global.HUTT_FORCE = 1'));
  check('userscript: chờ editor load (poll 500ms, tối đa 60s)', us.includes('setInterval') && us.includes('tries > 120'));
  check('userscript: có nút nổi Import Băng Nguyên / Hoa Sơn', us.includes('Import Băng Nguyên') && us.includes('Import Hoa Sơn'));
  check('userscript: có hiển thị trạng thái (huttStatus)', us.includes('hutt-import-status'));
  check('userscript: gọi runInBrowser với map', us.includes("runInBrowser(global.HUTT_MAP || 'bang-nguyen')") && us.includes("runInBrowser(pair[1])"));
  // chạy thật userscript với mock editor + mock document tối thiểu
  const ed = mockEditor(5);
  const els = {};
  const fakeEl = () => ({ style: {}, textContent: '', appendChild() {}, onclick: null });
  globalThis.window = { editor: ed, HUTT_MAP: 'bang-nguyen' };
  globalThis.editor = ed;
  globalThis.document = {
    body: { appendChild(el) { els[el.id || 'x'] = el; } },
    getElementById: (id) => els[id] || null,
    createElement: () => fakeEl(),
  };
  // userscript dùng `window` làm global param; require qua eval trong context này
  const { createRequire } = await import('node:module');
  // chạy bằng vm với window/document làm global
  const vm = await import('node:vm');
  const ctx = vm.createContext({ ...globalThis, window: globalThis.window, document: globalThis.document, editor: ed, console, setInterval, clearInterval, setTimeout });
  ctx.window.editor = ed; ctx.window.HUTT_MAP = 'bang-nguyen';
  vm.runInContext(us, ctx);
  await new Promise((r) => setTimeout(r, 15000)); // fetchScene tải 28 file từ Pages
  check('userscript: tự chạy khi editor load — submitOp 1 lần, 632 entity', ed.ops.length === 1 && Object.keys(ed.ops[0].oi.entities).length === 632,
    `ops=${ed.ops.length}`);
  check('userscript: tạo đủ 26 material', ed.createdMaterials.length === 26, `${ed.createdMaterials.length}`);
  delete globalThis.window; delete globalThis.editor; delete globalThis.document;
}

const fails = results.filter((r) => !r.ok).length;
console.log(`\nTỔNG: ${results.length - fails}/${results.length} PASS`);
process.exit(fails ? 1 : 0);
