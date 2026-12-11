// remap-material-ids.mjs
// Đổi id tạm (1001+...) trong file create-entities sang id thật mà MCP server
// đã cấp khi chạy create_assets.
// Dùng:
//   node editor/mcp/remap-material-ids.mjs <map>.create-entities.json <create-assets-output.json> [out.json]
// Trong đó <create-assets-output.json> là JSON mà tool create_assets trả về
// (mảng asset-summary, mỗi phần tử có `id` + `name`). Map theo TÊN material
// (mat-1001, mat-1002, ...) — tên là duy nhất trong 1 map.
// Nếu không đưa out.json: ghi đè file entities (in-place).
// Chạy thử (không cần server thật):
//   node editor/mcp/remap-material-ids.mjs editor/mcp/bang-nguyen/bang-nguyen.create-entities.json /tmp/fake-assets.json
import { readFileSync, writeFileSync } from 'node:fs';

export function remap(entitiesPayload, assetsOutput) {
  const byName = new Map();
  const list = Array.isArray(assetsOutput) ? assetsOutput : assetsOutput.assets || [];
  for (const a of list) {
    if (a && a.name !== undefined && a.id !== undefined) byName.set(a.name, a.id);
  }
  let replaced = 0, missing = new Set();
  const walk = (e) => {
    const ra = e?.components?.render?.materialAssets;
    if (Array.isArray(ra)) {
      e.components.render.materialAssets = ra.map((tmpId) => {
        // id tạm -> tên material qua materials-map.json (mat-<tmpId>)
        const name = `mat-${tmpId}`;
        if (byName.has(name)) { replaced++; return byName.get(name); }
        missing.add(name);
        return tmpId;
      });
    }
    (e.children || []).forEach(walk);
  };
  for (const { entity } of entitiesPayload.entities || []) walk(entity);
  return { payload: entitiesPayload, replaced, missing: [...missing] };
}

const [,, inFile, assetsFile, outFile] = process.argv;
if (inFile && assetsFile) {
  const payload = JSON.parse(readFileSync(inFile, 'utf8'));
  const assets = JSON.parse(readFileSync(assetsFile, 'utf8'));
  const { payload: out, replaced, missing } = remap(payload, assets);
  if (missing.length) {
    console.error('THIẾU id thật cho material:', missing.join(', '));
    process.exit(1);
  }
  writeFileSync(outFile || inFile, JSON.stringify(out, null, 2));
  console.log(`OK: đã remap ${replaced} materialAssets -> ${outFile || inFile}`);
}
