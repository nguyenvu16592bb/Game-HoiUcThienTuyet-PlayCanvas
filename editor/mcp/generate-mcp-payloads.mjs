// generate-mcp-payloads.mjs
// Sinh payload cho PlayCanvas Editor MCP Server (@playcanvas/editor-mcp-server
// 0.7.1) từ cùng scene JSON mà convert-to-editor-scene.mjs đã sinh — 1 nguồn
// sự thật duy nhất, không viết tay lại tọa độ.
// Đầu ra trong editor/mcp/<map>/:
//   <map>.create-assets.json     — input tool `create_assets` (material trước)
//   <map>.create-entities.json   — input tool `create_entities` (entity sau)
//   <map>.scene-settings.json    — input tool `modify_scene_settings`
//   materials-map.json           — bảng id tạm (1001+...) -> tên material,
//                                  để remap sau khi create_assets trả id thật
// Chạy: node editor/mcp/generate-mcp-payloads.mjs
// Kiểm: node editor/mcp/validate-mcp-payloads.mjs  (zod schema thật của MCP server)
// Dùng: xem MCP-README.md trong cùng thư mục.
// LƯU Ý: materialAssets trong create-entities dùng id TẠM 1001+ (trùng id trong
// config) — MCP server cấp id thật khi create_assets, phải chạy
//   node editor/mcp/remap-material-ids.mjs <map>.create-entities.json <output-cua-create_assets.json>
// trước khi gọi create_entities. Xem MCP-README.md.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client/editor';
const OUT = join(ROOT, 'mcp');

function toMcpEntity(scene, guid, out) {
  const src = scene.entities[guid];
  const e = { name: src.name };
  if (src.enabled !== true) e.enabled = src.enabled;
  if (src.tags && src.tags.length) e.tags = src.tags;
  if (src.position) e.position = src.position;
  if (src.rotation) e.rotation = src.rotation;
  if (src.scale) e.scale = src.scale;
  const comp = src.components || {};
  const components = {};
  if (comp.render) {
    components.render = {
      type: comp.render.type,
      materialAssets: comp.render.materialAssets || [],
      castShadows: !!comp.render.castShadows,
      receiveShadows: comp.render.receiveShadows !== false,
    };
  }
  if (comp.light) {
    // MCP LightSchema bắt shadowBias >= 0, còn game dùng -0.0005 (engine và
    // Editor chấp nhận số âm). Payload MCP kẹp về 0 — khác biệt thị giác
    // không đáng kể (chỉ chống shadow acne). Scene JSON (đường A) và script
    // Editor API (đường B) giữ nguyên -0.0005.
    const light = { ...comp.light };
    if (typeof light.shadowBias === 'number' && light.shadowBias < 0) light.shadowBias = 0;
    components.light = light;
  }
  if (comp.camera) components.camera = comp.camera;
  if (Object.keys(components).length) e.components = components;
  if (src.children && src.children.length) e.children = src.children.map((c) => toMcpEntity(scene, c, out));
  return e;
}

for (const map of ['bang-nguyen', 'hoa-son']) {
  const dir = join(OUT, map);
  mkdirSync(dir, { recursive: true });
  const scene = JSON.parse(readFileSync(join(ROOT, 'scenes', map, `${map}.scene.json`), 'utf8'));
  const cfg = JSON.parse(readFileSync(join(ROOT, 'scenes', map, `${map}.config.json`), 'utf8'));

  // 1) create_assets — material
  const materials = cfg.assets.map((a) => ({
    id: a.id, name: a.name,
    data: JSON.parse(readFileSync(join(ROOT, 'scenes', map, a.file.url), 'utf8')),
  }));
  const createAssets = {
    assets: materials.map((m) => ({ type: 'material', options: { name: m.name, data: m.data } })),
  };
  writeFileSync(join(dir, `${map}.create-assets.json`), JSON.stringify(createAssets, null, 2));

  // 2) create_entities — cây entity lồng nhau (root = map-<map>)
  const roots = Object.values(scene.entities).filter((e) => !e.parent);
  if (roots.length !== 1) throw new Error(`${map}: expect 1 root, got ${roots.length}`);
  const createEntities = { entities: [{ entity: toMcpEntity(scene, roots[0].resource_id) }] };
  writeFileSync(join(dir, `${map}.create-entities.json`), JSON.stringify(createEntities, null, 2));

  // 3) modify_scene_settings — đúng SceneSettingsSchema của MCP server
  const r = scene.settings.render;
  const sceneSettings = {
    settings: {
      physics: { gravity: scene.settings.physics.gravity },
      render: {
        fog: r.fog, fog_start: r.fog_start, fog_end: r.fog_end, fog_color: r.fog_color,
        global_ambient: r.global_ambient, gamma_correction: r.gamma_correction,
        tonemapping: r.tonemapping, exposure: r.exposure,
      },
    },
  };
  writeFileSync(join(dir, `${map}.scene-settings.json`), JSON.stringify(sceneSettings, null, 2));

  // 4) bảng map id tạm -> tên material (để remap)
  const matMap = {};
  for (const m of materials) matMap[m.id] = m.name;
  writeFileSync(join(dir, 'materials-map.json'), JSON.stringify(matMap, null, 2));

  const nEnt = Object.keys(scene.entities).length;
  console.log(`${map}: create_assets=${materials.length} material, create_entities=1 root/${nEnt} entity, scene-settings OK`);
}
console.log('OK -> editor/mcp/<map>/{<map>.create-assets.json, <map>.create-entities.json, <map>.scene-settings.json, materials-map.json}');
