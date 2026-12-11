// rest-upload.mjs
// Đưa file import map lên PlayCanvas project qua REST API (đường D).
// REST API KHÔNG có endpoint tạo scene — đường này chỉ UPLOAD FILE lên project
// (script + dữ liệu map dạng json asset); sau đó vẫn chạy script Editor API
// (đường B) trong Editor để dựng entity. Xem editor/README-EDITOR.md.
//
// Upload gì (mỗi map):
//   1. hutt-import-map.js        — bản copy của import-via-editor-api.js
//                                  (asset type: script)
//   2. <map>.bundle.json         — 1 file duy nhất chứa {scene, materials}
//                                  (asset type: json; sinh từ scenes/<map>/)
// Endpoint (docs 2026-12-11):
//   POST https://playcanvas.com/api/assets   (multipart/form-data)
//   fields: name, projectId, branchId, parent?, preload, file
//   header: Authorization: Bearer <token>  — token lấy ở
//           playcanvas.com/account/security (Security tab), token tạo trước
//           05/11/2026 đã hết hạn ngày 19/11/2026.
//   response 201: {id, name, type, ...}
//
// Dùng:
//   node editor/rest-upload.mjs --map bang-nguyen --dry-run   (mặc định khi
//          thiếu env: chỉ in lệnh curl, KHÔNG gọi mạng, exit 0)
//   PC_TOKEN=... PC_PROJECT_ID=... PC_BRANCH_ID=... \
//     node editor/rest-upload.mjs --map all
// Token KHÔNG được in ra log, KHÔNG lưu vào file nào.
// Chạy: node editor/rest-upload.mjs --map <bang-nguyen|hoa-son|all> [--dry-run]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client/editor';
const API = 'https://playcanvas.com/api/assets';

function buildBundle(map) {
  const scene = JSON.parse(readFileSync(join(ROOT, 'scenes', map, `${map}.scene.json`), 'utf8'));
  const cfg = JSON.parse(readFileSync(join(ROOT, 'scenes', map, `${map}.config.json`), 'utf8'));
  const materials = cfg.assets.map((a) => ({
    id: a.id, name: a.name,
    data: JSON.parse(readFileSync(join(ROOT, 'scenes', map, a.file.url), 'utf8')),
  }));
  const bundle = { map, label: cfg.label, scene, materials };
  const path = join(ROOT, 'scenes', map, `${map}.bundle.json`);
  writeFileSync(path, JSON.stringify(bundle));
  return { path, size: JSON.stringify(bundle).length, materials: materials.length, entities: Object.keys(scene.entities).length };
}

function curlCmd(file, name, projectId, branchId) {
  return `curl -H "Authorization: Bearer $PC_TOKEN" -X POST ` +
    `-F 'name=${name}' -F 'projectId=${projectId}' -F 'branchId=${branchId}' ` +
    `-F 'preload=true' -F 'file=@${file}' "${API}"`;
}

async function uploadOne(file, name, projectId, branchId, token) {
  const form = new FormData();
  form.append('name', name);
  form.append('projectId', String(projectId));
  form.append('branchId', String(branchId));
  form.append('preload', 'true');
  form.append('file', new File([readFileSync(file)], name.split('/').pop()));
  const res = await fetch(API, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const body = await res.text();
  if (res.status === 201) {
    const j = JSON.parse(body);
    console.log(`  OK ${name} -> asset id ${j.id} (${j.type})`);
    return j.id;
  }
  const hint = { 401: 'token sai/hết hạn (lấy token mới ở playcanvas.com/account/security)',
    403: 'token không có quyền project này', 404: 'project không tồn tại',
    429: 'vượt rate limit assets (60/phút free) — đợi rồi chạy lại' }[res.status] || '';
  throw new Error(`upload ${name} FAIL HTTP ${res.status} ${hint} — ${body.slice(0, 200)}`);
}

const args = process.argv.slice(2);
const mapEq = args.find((a) => a.startsWith('--map='))?.slice(6);
const mapIdx = args.indexOf('--map');
const mapArg = mapEq || (mapIdx >= 0 ? args[mapIdx + 1] : null) || 'bang-nguyen';
const maps = mapArg === 'all' ? ['bang-nguyen', 'hoa-son'] : [mapArg];
const dryRun = args.includes('--dry-run') ||
  !(process.env.PC_TOKEN && process.env.PC_PROJECT_ID && process.env.PC_BRANCH_ID);

if (dryRun && !args.includes('--dry-run')) {
  console.log('DRY-RUN (thiếu PC_TOKEN/PC_PROJECT_ID/PC_BRANCH_ID — không gọi mạng).');
  console.log('Để upload thật: PC_TOKEN=... PC_PROJECT_ID=... PC_BRANCH_ID=... node editor/rest-upload.mjs --map <map>');
}
const projectId = process.env.PC_PROJECT_ID || '<PROJECT_ID>';
const branchId = process.env.PC_BRANCH_ID || '<BRANCH_ID>';

for (const map of maps) {
  const b = buildBundle(map);
  console.log(`\n${map}: bundle ${b.entities} entity, ${b.materials} material, ${Math.round(b.size / 1024)} KB -> scenes/${map}/${map}.bundle.json`);
  const files = [
    { file: join(ROOT, 'import-via-editor-api.js'), name: 'hutt-import-map.js' },
    { file: b.path, name: `${map}.bundle.json` },
  ];
  for (const f of files) {
    if (dryRun) {
      console.log('  [dry-run] ' + curlCmd(f.file, f.name, projectId, branchId));
    } else {
      await uploadOne(f.file, f.name, projectId, branchId, process.env.PC_TOKEN);
      await new Promise((r) => setTimeout(r, 1200)); // tránh rate limit
    }
  }
}
console.log(dryRun
  ? '\nDRY-RUN xong: chưa upload gì. Sau khi upload thật, mở Editor -> Assets sẽ thấy 2 file trên -> chạy hutt-import-map.js theo README-EDITOR (đường B).'
  : '\nXONG: file đã lên project. Mở Editor -> Assets sẽ thấy file -> chạy theo README-EDITOR (đường B).');
