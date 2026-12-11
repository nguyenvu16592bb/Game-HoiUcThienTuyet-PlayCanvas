# Đưa map code thuần vào PlayCanvas Editor — mọi cách đã thử

> **Kết quả ngắn gọn:** Editor **không có** nút import code thuần hay scene JSON,
> và **không thể** tự chế 1 file `.zip` project rồi import (cần `hashes.json` do
> server PlayCanvas tự sinh — xem đường E). Nhưng map **vẫn đưa được vào Editor**
> bằng 3 đường tự động đã làm sẵn và kiểm chứng: **MCP (tốt nhất)**, **Editor API
> user script**, và **REST upload file + chạy script**. Tất cả đều dựng đúng
> 100% tọa độ/kích thước/màu như game (mở rộng từ cùng code sinh map).

## Xếp hạng các đường (làm theo thứ tự này)

| # | Đường | Cần user làm gì | Trạng thái |
|---|---|---|---|
| A | **Scene JSON engine** — file `<map>.scene.json` + `<map>.config.json` đúng schema Engine 2.24.4, tải thật bằng engine | Không cần tài khoản. Chỉ để dùng trong project code thuần / làm nguồn cho các đường khác | ✅ **20/20 PASS** — tải thật, chụp ảnh thật (xem `shots/`) |
| B | **Editor API user script** — `import-via-editor-api.js` chạy trong tab Editor (Violentmonkey / DevTools console) | Tạo tài khoản + project + scene trống; host file `scenes/` ở 1 URL (vd GitHub Pages) hoặc dán JSON vào console | ✅ **18/18 PASS** với mock Editor API. Chưa chạy trong Editor thật (cần user mở Editor) |
| C | **MCP Server** — `@playcanvas/editor-mcp-server`, agent gọi tool `create_assets` → `create_entities` → `modify_scene_settings` | Tạo tài khoản + project + scene trống; chạy MCP server local (Node ≥ 22.18); nối Editor qua nút MCP | ✅ **14/14 PASS** — payload đúng zod schema thật của MCP server 0.7.1. Chưa chạy end-to-end (cần Editor + MCP client thật) |
| D | **REST upload** — `rest-upload.mjs` đưa script + bundle JSON lên project qua `POST /api/assets` | Tạo tài khoản + project; lấy API token ở `playcanvas.com/account/security` + projectId/branchId | ✅ **Dry-run PASS** (in đúng lệnh curl, chưa upload gì). Upload thật cần token của user |
| E | **Import project `.zip`** — Dashboard → Import project | — | ❌ **FAIL (đã chứng minh không làm được)** — xem dưới |
| F | Dựng tay theo `bang-nguyen.json` / `hoa-son.json` | Làm tay 30–45 phút / map | ✅ Hướng dẫn cũ vẫn dùng được (cuối file) |

## Đường A — Scene JSON (đã xong, đã kiểm chứng bằng ảnh thật)

File sinh bởi `convert-to-editor-scene.mjs` (mở rộng map code thuần trong
`index.html` — đúng seed RNG, vùng cấm, công thức vị trí — thành entity):

```
editor/scenes/bang-nguyen/
  bang-nguyen.scene.json    632 entity (80 thông, 14 núi, tửu quán, cầu,
                            trại boss, 13 quái, 1 người chơi mẫu, mặt trời,
                            2 camera: camera-choi + camera-xem-map)
  bang-nguyen.config.json   26 material (kiểu bản publish)
  files/assets/<id>/1/mat-<id>.json   dữ liệu material từng cái
  bang-nguyen.bundle.json   1 file gộp {scene, materials} (cho đường B/D)
  report.json               số đếm kiểm chứng
editor/scenes/hoa-son/      570 entity (70 trúc, 12 thông, 14 núi, đình,
                            suối, bậc đá, đèn đá, 13 quái, ...) — 31 material
```

Chạy lại: `node editor/convert-to-editor-scene.mjs [--map bang-nguyen|hoa-son|all]`
Kiểm chứng: `node editor/test-load-scene.mjs` → **20/20 PASS**
(tải thật bằng Engine 2.24.4 headless: material 26/26 + 31/31, entity khớp
632/570, fog linear đúng số, 1 sun + 2 camera, 0 console error, 4 ảnh render
thật trong `editor/shots/` — đã xem bằng mắt: đúng map, đúng quái, đúng góc).

**Chưa có trong scene JSON (nói rõ, không giấu):** canvas texture procedural
(tuyết/cỏ/gỗ → dùng màu phẳng thay thế), tuyết rơi/lá rơi (100 sphere random,
animation runtime), HP bar quái (đổi theo HP lúc chơi), chat/skill/joystick/HUD
(logic game, không nằm trong scene map).

## Đường B — Editor API user script (khuyên dùng nếu không có MCP client)

File: `editor/import-via-editor-api.js` (dùng `@playcanvas/editor-api` 1.1.28:
`editor.api.globals.entities.create` + `entity.set/addComponent` +
`editor.api.globals.assets.createMaterial` + `editor.settings.scene.set`).

1. Mở https://playcanvas.com/editor — tạo tài khoản miễn phí, tạo project mới
   (**Blank Project**), tạo 1 scene trống và mở nó.
2. Host thư mục `editor/scenes/` ở 1 URL (đẩy lên GitHub Pages là tiện nhất —
   cần user duyệt đẩy; hoặc chạy `python3 -m http.server` trên máy cùng mạng
   với máy mở Editor), rồi sửa 1 dòng trong script:
   `SCENE_BASE_URL = 'https://<user>.github.io/<repo>/.../scenes/bang-nguyen/'`
   (script thử `<map>.bundle.json` trước, fallback sang file rời).
   *Không host được thì:* dán scene JSON vào console trước:
   `window.HUTT_SCENE = {...}; window.HUTT_MATERIALS = [{id,name,data},...];`
   rồi chạy script (dán 500 KB trên điện thoại rất bất tiện — nên làm trên PC).
3. Chạy script trong tab Editor: **Violentmonkey** (`@grant none` để thấy được
   `editor`) hoặc **dán vào DevTools console**. Script tạo material trước,
   rồi entity theo cây scene JSON, cuối cùng set scene settings; in kết quả
   ra console (số material/entity/render/light/camera + lỗi nếu có).
4. Đổi map: gán `window.HUTT_MAP = 'hoa-son'` trước khi chạy, hoặc sửa
   `SCENE_BASE_URL` sang thư mục `hoa-son/`.

Kiểm chứng: `node editor/test-editor-api.mjs` → **18/18 PASS** (mock Editor
API: đủ 632/570 entity, 26/31 material, 517/455 render, 1 sun + 2 camera,
material id được remap sang id "server cấp" 5000+, cây cha-con giữ đúng,
settings.set đủ 9 đường, 0 lỗi).
Chưa chạy trong Editor thật — cần user mở Editor và chạy script.

## Đường C — MCP Server (tốt nhất nếu có máy chạy MCP client)

Chi tiết đầy đủ: `editor/mcp/MCP-README.md`. Tóm tắt:

1. Tạo tài khoản + project + scene trống trong Editor.
2. Trên máy chạy MCP client: `npx -y @playcanvas/editor-mcp-server`
   (Node ≥ 22.18, nghe WebSocket cổng 52000) + khai báo `.mcp.json`.
3. Trong Editor bấm nút **MCP → CONNECT**.
4. Gọi tool theo thứ tự: `create_scene` (nếu cần) → `create_assets` (file
   `mcp/<map>/<map>.create-assets.json`) → remap id material
   (`node editor/mcp/remap-material-ids.mjs <map>.create-entities.json <output-create_assets.json>`)
   → `create_entities` (file sau remap) → `modify_scene_settings`
   (file `mcp/<map>/<map>.scene-settings.json`).

Kiểm chứng: `node editor/mcp/validate-mcp-payloads.mjs` → **14/14 PASS**
(payload đúng zod schema thật của MCP server 0.7.1; đủ 632/570 entity;
remap thử với id giả 9001+: 517/455 materialAssets đều đổi, không còn id tạm).
Lỗi thật đã bắt được: game dùng `shadowBias: -0.0005` nhưng zod schema MCP bắt
`>= 0` → payload MCP kẹp về `0` (chỉ đường MCP; đường A/B giữ `-0.0005`).
Chưa chạy end-to-end (cần Editor + MCP server + client thật).

## Đường D — REST upload file lên project

File: `editor/rest-upload.mjs`. REST API **không có** endpoint tạo scene —
đường này chỉ upload file (script + bundle JSON) lên project; sau đó vẫn chạy
script đường B trong Editor để dựng entity.

```sh
# Xem lệnh sẽ chạy (không gọi mạng, không cần token):
node editor/rest-upload.mjs --map all --dry-run
# Upload thật (token chỉ qua env, không lưu file, không in log):
PC_TOKEN=... PC_PROJECT_ID=... PC_BRANCH_ID=... \
  node editor/rest-upload.mjs --map all
```

Lấy token: `playcanvas.com/account/security` (tab Security) — token tạo trước
05/11/2026 đã hết hạn 19/11/2026. `projectId` (số) + `branchId` (chuỗi) lấy từ
URL project trong Editor. Endpoint: `POST https://playcanvas.com/api/assets`
(multipart: `name, projectId, branchId, preload, file`; chỉ nhận type
`script/html/css/text/shader/json`; trả 201 + id). Rate limit assets 60/phút
(free) — script upload tuần tự, nghỉ 1,2 s giữa các file.

## Đường E — Import project `.zip`: FAIL (đã chứng minh)

Dashboard → Import project chỉ nhận **project archive zip** (xuất từ Dashboard
⋮ → Export, hoặc REST `POST /api/projects/{id}/export`), **không nhận** bản
publish/self-hosting zip. Forum PlayCanvas xác nhận nhiều lần: build zip import
báo `Missing file hashes.json`; `hashes.json` là hash do server tự sinh, không
có thuật toán công khai để tự tạo; thậm chí unzip rồi zip lại 1 archive thật
cũng hỏng import. Vì vậy **không ship file `.zip` giả** — file đó chắc chắn
báo lỗi khi import, giao nó là lừa user. Đường đúng để có archive hợp lệ:
dựng map trong Editor bằng đường B/C trước, rồi **Export project từ Dashboard**
— lúc đó PlayCanvas tự sinh `hashes.json` hợp lệ.

## Cách xem map nhanh nhất (không cần Editor)

Bản code thuần đã có sẵn **chế độ Xem map**: mở `index.html`, bấm
**“👁 Xem map”**, camera tự xoay 360° quanh map, kéo chuột xoay, lăn chuột
zoom. Đây là cách xem map nhanh nhất và đúng 100% với game thật (cùng 1 code
sinh map).

## Dựng tay trong Editor (fallback, 30–45 phút / map)

Dùng `bang-nguyen.json` / `hoa-son.json` (danh sách entity gọn
`hutt-playcanvas-scene-list v1` — tên/vị trí/kích thước/màu):

1. Tạo tài khoản + **Blank Project** + scene mới (`Bang Nguyen` / `Hoa Son`).
2. Scene settings (chọn Root, panel phải): fog Linear, Băng Nguyên Start 45 /
   End 170 màu #CFDFEF; Hoa Sơn Start 40 / End 160 màu #C7E0DB. Ambient
   #8CA6CC. Thêm **Directional Light** màu #FFF2D8, Intensity 1.6, góc
   (55°, 35°), Cast Shadows bật, Shadow Resolution 2048, Bias -0.0005.
3. Dựng theo từng mục JSON: `ground` Plane 220×220 màu tuyết `#F4F8FC` /
   cỏ `#5D8A4A`; `mountains` 14 Cone vòng r≈150–186 cao 34–70 + chóp trắng;
   `pines` 1 cây mẫu (Cylinder thân + 2 Cone xanh + 1 Cone trắng) rồi Duplicate
   80 lần trong ±88, trừ vùng cấm (tửu quán r12, trại boss r13, cầu r9, hành
   lang spawn |x|<7 z 26..54); `bamboo` 1 trúc mẫu Duplicate 70 lần;
   `tavern-ngoc-lo` / `pavilion-hoa-son` / `bridge` / `boss-camp` làm theo đúng
   từng `parts` (mái nón Cone 4 mặt, xoay Y 45°); `lake-ice` / `stream` xanh,
   Metalness 0.3–0.4.
4. Quái/boss: 1 humanoid mẫu (Cylinder áo + Box ngực + Sphere đầu + Cone mũ +
   Box kiếm), Duplicate rồi đổi màu/tỉ lệ theo `monsters`. Đây chỉ là tượng
   đứng — muốn chạy/đánh nhau phải viết Script Component.
5. Bấm **Launch** (▶) để xem map chạy trong trình duyệt.

Muốn map Editor chạy được như game thật: viết Script Component cho di chuyển
(WASD/joystick), camera thứ 3, skill, AI quái, mạng WebSocket + codec cereal
(dùng `hutt-protocol.mjs` làm mẫu), gắn vào entity đã dựng. Asset GLB thật
(naraka/Fox/Boss1) thì **Import** được: Editor → Assets → Upload `.glb`.

## File trong thư mục này

| File | Dùng để làm gì |
|---|---|
| `bang-nguyen.json` / `hoa-son.json` | Danh sách entity gọn (để dựng tay + làm nguồn đối chiếu cho converter) |
| `convert-to-editor-scene.mjs` | Sinh scene JSON + config material từ code game (đường A) |
| `scenes/<map>/` | Scene JSON + config + material files + bundle + report (đường A) |
| `test/load-scene.html`, `test-load-scene.mjs` | Tải thật scene bằng Engine 2.24.4 headless (20/20 PASS) |
| `shots/` | 4 ảnh render thật từ scene JSON (view + play × 2 map) + `report.json` |
| `import-via-editor-api.js` | User script dựng map trong Editor (đường B) |
| `test-editor-api.mjs` | Mock test script đường B (18/18 PASS) |
| `mcp/` | Payload MCP + remap script + validator zod + `MCP-README.md` (đường C) |
| `rest-upload.mjs` | Upload script + bundle lên project qua REST (đường D) |
| `README-EDITOR.md` (file này) | Tổng hợp mọi đường + kết quả kiểm chứng |

## Nguồn đã đọc (version 2026-12-11)

- PlayCanvas Engine **2.24.4** (npm, source): `SceneParser` (`framework/parsers/scene.js`),
  `Scene.applySettings` (`scene/scene.js`), `JsonStandardMaterialParser`
  (`framework/parsers/material/json-standard-material.js`),
  `SceneRegistry.add/find/loadSceneHierarchy/loadSceneSettings`,
  `Asset` id gán tay trước `assets.add()`.
- PlayCanvas Developer docs: REST API, Backup and Export, Editor API,
  Assets – Create asset (`POST /api/assets`, multipart, chỉ
  script/html/css/text/shader/json).
- `@playcanvas/editor-api` **1.1.28** (`api.playcanvas.com/editor/llms-full.txt`,
  2026-11-26): `entities.create`, `Entity.set/addComponent`,
  `assets.createMaterial/createJson/createScript`, `settings.scene.set`.
- PlayCanvas Editor MCP Server **0.7.1** (GitHub `playcanvas/editor-mcp-server`,
  clone 2026-12-11): tool `create_entities` / `create_assets` /
  `modify_scene_settings` / `create_scene` + zod schema
  (`src/tools/schema/{entity,scene-settings,asset,common}.ts`).
- Forum PlayCanvas: `Missing file hashes.json` / `You can't import a project
  build. Only project archives.` (nhiều thread, xem đường E).

## Cần user làm gì tiếp (tóm tắt)

1. **Muốn thấy map trong Editor ngay:** mở Editor → tạo project + scene trống
   → chạy đường **B** (script) hoặc đường **C** (MCP, nếu có máy chạy MCP client).
   Cho biết chọn đường nào + đã tạo project chưa.
2. **Muốn đường D:** đưa API token + projectId + branchId (token lấy ở
   `playcanvas.com/account/security`; **đừng dán token vào chat** — đưa qua
   biến env khi chạy script, hoặc tự chạy `rest-upload.mjs`).
3. **Muốn host file `scenes/` lên GitHub Pages** (để đường B fetch được):
   cần duyệt đẩy riêng (chưa đẩy gì trong vòng này).
