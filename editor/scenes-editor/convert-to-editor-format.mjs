// convert-to-editor-format.mjs
// ============================================================================
// Hồi Ức Thiên Tuyệt — PlayCanvas: scene JSON cũ (editor/scenes/<map>/, dạng
// tối thiểu mà SceneParser đọc được) -> file ĐÚNG DẠNG SCENE CỦA EDITOR
// (editor/scenes-editor/<map>/<map>.scene.json).
//
// CĂN CỨ — Editor và Engine dùng CHUNG 1 dạng document scene (không có 2 dạng
// riêng). Bằng chứng (xem editor/scenes-editor/README.md):
//  - engine/src/framework/parsers/scene.js (main): SceneParser.parse(data)
//    đọc data.entities dạng dict keyed by resource_id, mỗi entity có
//    name/resource_id/parent/children/position/rotation/scale/enabled/tags/
//    components — đúng dạng file cũ.
//  - engine/src/scene/scene.js applySettings(settings): đọc settings.physics
//    + settings.render với đúng các key file cũ đã có.
//  - Component system _properties (engine main):
//      render: src/framework/components/render/system.js
//      light:  src/framework/components/light/component.js
//      camera: src/framework/components/camera/system.js
//  - Default thật của từng property được ĐO từ Engine 2.24.4 chạy thật
//    (editor/scenes-editor/dump-component-defaults.mjs -> defaults.json),
//    không đoán: file cũ chỉ ghi 3-7 key/component, file Editor thật ghi đủ
//    bộ property với default — vòng này bổ sung đúng các key đó, giá trị
//    không đổi chỗ nào file cũ đã ghi.
//  - Editor không có nút upload file .scene.json: file này là document mà
//    Editor lưu (realtime sharedb) và bản publish tải về (<sceneId>.json).
//    Import vào Editor bằng script editor/scenes-editor/import-scene-into-editor.js
//    (submitOp thay toàn bộ document, hoặc dựng từng entity như đường B cũ).
//
// Chạy: node editor/scenes-editor/convert-to-editor-format.mjs [--map bang-nguyen|hoa-son|all]
// Kiểm: node editor/scenes-editor/validate-editor-scene.mjs
//       node editor/scenes-editor/test-load-editor-scene.mjs
// ============================================================================
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const EDITOR = join(HERE, '..');
const SRC = join(EDITOR, 'scenes');
const OUT = join(HERE);
const DEFAULTS = JSON.parse(readFileSync(join(HERE, 'defaults.json'), 'utf8'));

const MAPS = { 'bang-nguyen': 'Băng Nguyên', 'hoa-son': 'Rừng Trúc Hoa Sơn' };
const round = (n) => Math.round(n * 1000) / 1000;

// --- thứ tự key đúng _properties của engine (để file giống Editor ghi) --------
const RENDER_ORDER = ['asset', 'materialAssets', 'castShadows', 'shadowCascadeMask',
  'receiveShadows', 'clippingPlanes', 'clipIntersection', 'castShadowsLightmap',
  'lightmapped', 'lightmapSizeMultiplier', 'renderStyle', 'type', 'layers',
  'isStatic', 'batchGroupId', 'rootBone', 'enabled'];
const LIGHT_ORDER = ['type', 'color', 'intensity', 'luminance', 'shape', 'affectSpecularity',
  'castShadows', 'shadowDistance', 'shadowBounds', 'shadowIntensity', 'shadowResolution',
  'shadowBias', 'numCascades', 'cascadeBlend', 'bakeNumSamples', 'bakeArea',
  'cascadeDistribution', 'normalOffsetBias', 'range', 'innerConeAngle', 'outerConeAngle',
  'falloffMode', 'shadowType', 'vsmBlurSize', 'vsmBlurMode', 'vsmBias', 'cookieAsset',
  'cookie', 'cookieIntensity', 'cookieFalloff', 'cookieChannel', 'cookieAngle',
  'cookieScale', 'cookieOffset', 'shadowUpdateMode', 'mask', 'affectDynamic',
  'affectLightmapped', 'bake', 'bakeDir', 'isStatic', 'layers', 'penumbraSize',
  'penumbraFalloff', 'shadowSamples', 'shadowBlockerSamples', 'volumetricScattering', 'enabled'];
const CAMERA_ORDER = ['aspectRatioMode', 'clearColor', 'clearColorBuffer', 'clearDepth',
  'clearDepthBuffer', 'clearStencilBuffer', 'clipIntersection', 'clippingPlanes',
  'renderSceneColorMap', 'renderSceneDepthMap', 'sceneColorMapMipmaps',
  'sceneColorMapMipmapFilter', 'cullFaces', 'farClip', 'flipFaces', 'fog', 'fov',
  'frustumCulling', 'horizontalFov', 'layers', 'renderTarget', 'nearClip', 'orthoHeight',
  'projection', 'projectionOffset', 'priority', 'rect', 'reverseZ', 'scissorRect',
  'aperture', 'shutter', 'sensitivity', 'gammaCorrection', 'toneMapping', 'enabled'];

// Các key runtime/không serialize được trong defaults.json -> bỏ khi ghi file.
const DROP = new Set(['material', 'meshInstances', 'aspectRatio', 'calculateProjection',
  'calculateTransform']);
// Color 4 số (dump thêm alpha) -> giữ 3 số như file cũ/Editor ghi (alpha mặc định 1).
function color3(v) { return Array.isArray(v) ? v.slice(0, 3).map(round) : v; }

function orderProps(order, values) {
  const out = {};
  for (const k of order) {
    if (DROP.has(k)) continue;
    if (values[k] === undefined) continue;
    out[k] = values[k];
  }
  return out;
}

function convertComponent(kind, old) {
  const d = DEFAULTS[kind];
  if (kind === 'render') {
    const v = { ...d };
    delete v.material; delete v.meshInstances;
    Object.assign(v, old); // giá trị cũ thắng (type/materialAssets/castShadows/receiveShadows)
    v.materialAssets = old.materialAssets.slice();
    // Editor serialize clippingPlanes dạng null (cloneComponent: assigned ?? null),
    // còn runtime lúc mới tạo giữ [] — file Editor dùng null.
    v.clippingPlanes = null;
    return orderProps(RENDER_ORDER, v);
  }
  if (kind === 'light') {
    const v = { ...d };
    Object.assign(v, old);
    v.color = color3(old.color ?? d.color);
    return orderProps(LIGHT_ORDER, v);
  }
  if (kind === 'camera') {
    const v = { ...d };
    Object.assign(v, old);
    v.clearColor = old.clearColor.slice();
    v.clippingPlanes = null; // như render: Editor serialize dạng null
    return orderProps(CAMERA_ORDER, v);
  }
  return old; // component lạ: giữ nguyên (Editor cũng giữ nguyên khi không hiểu)
}

function convert(map) {
  const srcDir = join(SRC, map);
  const scene = JSON.parse(readFileSync(join(srcDir, `${map}.scene.json`), 'utf8'));
  const cfg = JSON.parse(readFileSync(join(srcDir, `${map}.config.json`), 'utf8'));
  const outDir = join(OUT, map);
  mkdirSync(outDir, { recursive: true });

  let addedKeys = 0;
  const entities = {};
  for (const [guid, e] of Object.entries(scene.entities)) {
    const comps = {};
    for (const [kind, data] of Object.entries(e.components || {})) {
      const before = Object.keys(data).length;
      comps[kind] = convertComponent(kind, data);
      addedKeys += Object.keys(comps[kind]).length - before;
    }
    entities[guid] = {
      name: e.name,
      resource_id: e.resource_id,
      parent: e.parent,
      children: e.children.slice(),
      position: e.position.map(round),
      rotation: e.rotation.map(round),
      scale: e.scale.map(round),
      enabled: e.enabled !== false,
      tags: (e.tags || []).slice(),
      components: comps,
    };
  }
  // settings: giữ nguyên mọi giá trị cũ + skyboxLuminance (default mà
  // Scene.applySettings dùng khi thiếu: render.skyboxLuminance ?? 20000).
  const settings = JSON.parse(JSON.stringify(scene.settings));
  settings.render.skyboxLuminance = 20000;

  const doc = { name: scene.name, settings, entities };
  writeFileSync(join(outDir, `${map}.scene.json`), JSON.stringify(doc, null, 2) + '\n');

  // config kiểu bản publish + manifest của vòng này (giữ nguyên assets cũ)
  const outCfg = {
    ...cfg,
    format: 'playcanvas-editor-scene/1',
    engine: '2.24.4',
    editorScene: `${map}.scene.json`,
    scene: `${map}.scene.json`,
  };
  writeFileSync(join(outDir, `${map}.config.json`), JSON.stringify(outCfg, null, 2) + '\n');

  // copy file material (files/assets/<id>/1/mat-<id>.json) để thư mục tự chứa
  const srcFiles = join(srcDir, 'files');
  if (existsSync(srcFiles)) cpSync(srcFiles, join(outDir, 'files'), { recursive: true });

  const counts = { entities: Object.keys(entities).length,
    render: 0, light: 0, camera: 0 };
  for (const e of Object.values(entities)) {
    if (e.components.render) counts.render++;
    if (e.components.light) counts.light++;
    if (e.components.camera) counts.camera++;
  }
  const report = { map, label: MAPS[map], format: 'playcanvas-editor-scene/1',
    engine: '2.24.4', ...counts, materials: cfg.assets.length,
    componentKeysAdded: addedKeys,
    bytes: Buffer.byteLength(JSON.stringify(doc)),
    source: `editor/scenes/${map}/${map}.scene.json` };
  writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`${map}: entities=${counts.entities} render=${counts.render} light=${counts.light} camera=${counts.camera} materials=${cfg.assets.length} keysAdded=${addedKeys} bytes=${report.bytes}`);
  return report;
}

const arg = process.argv.find((a) => a.startsWith('--map='));
const only = arg ? arg.slice(6) : 'all';
const maps = only === 'all' ? Object.keys(MAPS) : [only];
for (const m of maps) {
  if (!MAPS[m]) { console.error('map không có:', m); process.exit(1); }
  convert(m);
}
console.log('XONG convert-to-editor-format');
