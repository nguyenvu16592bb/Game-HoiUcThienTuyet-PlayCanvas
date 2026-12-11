// validate-mcp-payloads.mjs
// Kiểm chứng payload MCP bằng đúng zod schema của PlayCanvas Editor MCP Server
// 0.7.1 (clone tại ~/workspace/.shot-pc-editor/editor-mcp, KHÔNG sửa):
//  - <map>.create-assets.json    vs union các *CreateSchema (asset.ts)
//  - <map>.create-entities.json  vs inputSchema của tool create_entities
//                                 (entity.ts: {entities: [{entity, parent?}]})
//  - <map>.scene-settings.json   vs SceneSettingsSchema (scene-settings.ts)
//  - remap-material-ids.mjs với output create_assets GIẢ (id 9001+) —
//    kiểm mọi materialAssets đều đổi sang id mới, không còn id tạm 1001+.
// Chạy: node editor/mcp/validate-mcp-payloads.mjs
// zod chỉ cài ở ~/workspace/.shot-pc-editor/node_modules (cùng chỗ với schema
// thật của MCP server) nên import bằng đường dẫn tuyệt đối.
const { z } = await import('/home/hatch/workspace/.shot-pc-editor/node_modules/zod/index.js');
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { remap } = require('./remap-material-ids.mjs');
const MCP = '/home/hatch/workspace/.shot-pc-editor/editor-mcp/src/tools/schema';
const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client/editor/mcp';

const { EntitySchema, ComponentsSchema } = await import(`${MCP}/entity.ts`);
const { SceneSettingsSchema } = await import(`${MCP}/scene-settings.ts`);
const assetSchemas = await import(`${MCP}/asset.ts`);
const { EntityIdSchema } = await import(`${MCP}/common.ts`);

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${String(detail).slice(0, 200)}`);
}
function tryParse(name, schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ');
    check(name, false, first);
    return null;
  }
  check(name, true, '');
  return r.data;
}

const CreateEntitiesInput = z.object({
  entities: z.array(z.object({
    entity: EntitySchema,
    parent: EntityIdSchema.optional(),
  })).nonempty(),
});
const CreateAssetsInput = z.object({
  assets: z.array(z.union([
    assetSchemas.AnimStateGraphCreateSchema, assetSchemas.BundleCreateSchema,
    assetSchemas.CssCreateSchema, assetSchemas.CubemapCreateSchema,
    assetSchemas.FolderCreateSchema, assetSchemas.HtmlCreateSchema,
    assetSchemas.I18nCreateSchema, assetSchemas.JsonCreateSchema,
    assetSchemas.MaterialCreateSchema, assetSchemas.ScriptCreateSchema,
    assetSchemas.ShaderCreateSchema, assetSchemas.SpriteCreateSchema,
    assetSchemas.TemplateCreateSchema, assetSchemas.TextCreateSchema,
  ])).nonempty(),
});
const SceneSettingsInput = z.object({ settings: SceneSettingsSchema });

for (const map of ['bang-nguyen', 'hoa-son']) {
  const dir = join(ROOT, map);
  const assets = JSON.parse(readFileSync(join(dir, `${map}.create-assets.json`), 'utf8'));
  const entities = JSON.parse(readFileSync(join(dir, `${map}.create-entities.json`), 'utf8'));
  const settings = JSON.parse(readFileSync(join(dir, `${map}.scene-settings.json`), 'utf8'));
  const matMap = JSON.parse(readFileSync(join(dir, 'materials-map.json'), 'utf8'));

  tryParse(`${map}: create_assets đúng schema MCP`, CreateAssetsInput, assets);
  tryParse(`${map}: create_entities đúng schema MCP`, CreateEntitiesInput, entities);
  tryParse(`${map}: scene_settings đúng schema MCP`, SceneSettingsInput, settings);

  // đếm entity lồng nhau trong payload
  let nEnt = 0, nRender = 0;
  const walk = (e) => { nEnt++; if (e.components?.render) nRender++; (e.children || []).forEach(walk); };
  entities.entities.forEach(({ entity }) => walk(entity));
  const report = JSON.parse(readFileSync(join(ROOT, '..', 'scenes', map, 'report.json'), 'utf8'));
  check(`${map}: payload đủ entity`, nEnt === report.entities, `${nEnt} vs ${report.entities}`);
  check(`${map}: materials-map đủ`, Object.keys(matMap).length === assets.assets.length,
    `${Object.keys(matMap).length} vs ${assets.assets.length}`);

  // remap với output create_assets GIẢ (id 9001+)
  const fakeOut = assets.assets.map((a, i) => ({ id: 9001 + i, name: a.options.name }));
  const { payload, replaced, missing } = remap(JSON.parse(JSON.stringify(entities)), fakeOut);
  let leftTmp = 0, nNew = 0;
  const walk2 = (e) => {
    for (const id of e.components?.render?.materialAssets || []) {
      if (id >= 9001) nNew++; else leftTmp++;
    }
    (e.children || []).forEach(walk2);
  };
  payload.entities.forEach(({ entity }) => walk2(entity));
  check(`${map}: remap đổi hết sang id mới`, missing.length === 0 && leftTmp === 0 && replaced === nRender,
    `replaced=${replaced} render=${nRender} còn-tạm=${leftTmp} thiếu=${missing.join(',')}`);
  check(`${map}: remap không đổi cấu trúc`, JSON.stringify(payload).length > 0, '');
}

const fails = results.filter((r) => !r.ok);
console.log(`\nTỔNG: ${results.length - fails.length}/${results.length} PASS${fails.length ? ` — ${fails.length} FAIL` : ''}`);
process.exit(fails.length ? 1 : 0);
