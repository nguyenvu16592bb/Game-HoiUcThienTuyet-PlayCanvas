# Import map Băng Nguyên / Hoa Sơn từ GitHub vào PlayCanvas Editor — MỌI CÁCH

Mục tiêu: đưa map vào scene **2699619**, project **Hoi Uc Thien Tuyet (1687887)**,
tài khoản **cumit1101**. Dữ liệu đã đẩy GitHub Pages (kiểm 200):
`https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/`

| File trên Pages | Nội dung | Kiểm |
|---|---|---|
| `scenes-editor/bang-nguyen/bang-nguyen.scene.json` | 632 entity | 200 |
| `scenes-editor/bang-nguyen/bang-nguyen.config.json` + `files/assets/<id>/1/mat-<id>.json` | 26 material | 200 |
| `scenes/bang-nguyen/bang-nguyen.bundle.json` | {scene, materials} gộp | 200, 632/26 |
| `scenes/hoa-son/hoa-son.bundle.json` | {scene, materials} gộp | 200, 570/31 |
| `scenes-editor/import-scene-into-editor.js` | script import wholesale | 200 |
| `mcp/bang-nguyen/bang-nguyen.create-{assets,entities}.json` | payload MCP | 200 |

Chung cho mọi cách: **thay toàn bộ scene** (user đã chọn) — `HUTT_FORCE=1`
vì scene hiện có 5 entity mặc định (Root > Camera, Light, Box, Plane).
Chạy 2 lần sẽ ghi đè lần 2, không tạo trùng.

## Cách A — Userscript Violentmonkey (KHUYÊN DÙNG, không cần DevTools) ✅ đã chứng minh bằng mock

File: `scenes-editor/hutt-import-bang-nguyen.user.js` (15.646 B, `node --check` OK).
`SCENE_BASE_URL` đã trỏ sẵn GitHub Pages, `HUTT_FORCE=1` gán sẵn, chờ
`window.editor` load (poll 500 ms, tối đa 60 s) rồi tự chạy, có nút nổi
“🌨 Import Băng Nguyên / ⛰ Import Hoa Sơn” góc phải + ô trạng thái để chạy lại.

Cài (1 lần, trên Chrome máy tính; điện thoại dùng Firefox Android + Violentmonkey):
1. Cài extension Violentmonkey.
2. Mở file userscript (từ repo sau lần đẩy sau, hoặc copy nội dung vào
   Violentmonkey → New → paste) → Install.
3. Mở Editor scene 2699619 — script tự import. Kiểm Hierarchy: 632 entity, 26 material.

Kiểm chứng: `node editor/scenes-editor/test/test-bookmarklet-mock.mjs` —
userscript chạy thật trong vm với mock Editor API + fetch thật từ Pages:
submitOp 1 lần, 632 entity, 26 material, 0 lỗi.

## Cách B — DevTools Console (đã có từ trước) ✅ đã chứng minh bằng mock 29/29

Dán 3 lệnh vào Console của tab Editor (Chrome máy tính, F12):
```js
window.HUTT_FORCE = 1;
const b = await (await fetch('https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes/bang-nguyen/bang-nguyen.bundle.json')).json();
window.HUTT_EDITOR_SCENE = b.scene; window.HUTT_MATERIALS = b.materials;
const s = await (await fetch('https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes-editor/import-scene-into-editor.js')).text(); eval(s);
```
Kiểm chứng: `node editor/scenes-editor/test-import-editor-scene.mjs` — **29/29 PASS**
(mock Editor API: wholesale 1 op, đủ entity/material/settings, remap hết, fallback đủ số).
**Hạn chế đã biết:** trình duyệt điện thoại không mở được DevTools — đó là lý do
cần các cách còn lại. Cách này vẫn là đường dự phòng nhanh nhất trên máy tính.

## Cách C — Bookmarklet (không cần DevTools, không cần cài extension) ✅ đã chứng minh bằng mock

File hướng dẫn + link kéo-thả: `scenes-editor/bookmarklet.html`.
Bookmarklet 1 đoạn, **464 ký tự** (vừa thanh địa chỉ, không cần tách 2 đoạn):
```js
javascript:window.HUTT_FORCE=1;fetch('https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes/bang-nguyen/bang-nguyen.bundle.json').then(r=>r.json()).then(b=>{window.HUTT_EDITOR_SCENE=b.scene;window.HUTT_MATERIALS=b.materials;return fetch('https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes-editor/import-scene-into-editor.js').then(r=>r.text())}).then(s=>eval(s)).catch(e=>alert('HUTT import lỗi: '+e.message))
```
Dùng: kéo link trong `bookmarklet.html` vào thanh bookmark (máy tính), hoặc
trên điện thoại thêm vào dấu trang rồi gõ tên bookmark vào thanh địa chỉ khi
đang ở tab Editor. Dự phòng 2 đoạn (318 + 169 ký tự) có trong file HTML.
Hoa Sơn: đổi `bang-nguyen` → `hoa-son` trong cả 2 URL (570 entity, 31 material).

Kiểm chứng: cùng test mock như cách A — fetch bundle + script thật từ Pages,
eval với mock Editor API: submitOp 1 lần, 632 entity, 26 material, remap hết, 0 lỗi.
**15/15 PASS** cho cả bookmarklet + userscript (`test-bookmarklet-mock.mjs`).

## Cách D — MCP Server của PlayCanvas Editor (không cần DevTools, không cần token) ⚠️ lý thuyết đã validate, chưa chạy Editor thật

File: `editor/mcp/mcp-import-client.mjs` (Node ≥ 22.18, chạy trên MÁY TÍNH).
Luồng: client JSON-RPC/stdin → `npx -y @playcanvas/editor-mcp-server`
→ WebSocket :52000 → Editor đang mở. Cần: Editor mở scene 2699619 + bấm nút
**MCP → CONNECT** trong Editor trước.
```sh
node editor/mcp/mcp-import-client.mjs --map bang-nguyen --dry-run   # kiểm với server giả
node editor/mcp/mcp-import-client.mjs --map bang-nguyen              # chạy thật
```
Thứ tự tool: `create_assets` (26) → remap id tạm → `create_entities` (632)
→ `modify_scene_settings`. Payload lấy từ GitHub Pages (mặc định) hoặc `--local`.

Kiểm chứng:
- `node editor/mcp/validate-mcp-payloads.mjs` — **14/14 PASS** (đúng zod schema
  thật của `@playcanvas/editor-mcp-server` 0.7.1: create_assets/create_entities/
  scene_settings, remap 517/455 materialAssets).
- `mcp-import-client.mjs --dry-run` — **PASS cả 2 map**: bang-nguyen remap
  517/517, tạo 632 entity; hoa-son remap 455/455, tạo 570 entity; exit 0
  (cả `--local` lẫn tải payload từ Pages).
- Chưa chạy Editor thật: cần PC có Node + Editor đang mở + MCP CONNECT —
  không chạy được trên điện thoại (điện thoại không chạy được npx/MCP server local).
- Lưu ý: MCP server 0.7.1 có ~130 tool (theo npm.io), gồm `create_scene` —
  nhưng client này dùng scene trống đã mở sẵn, không tạo scene mới.

## Cách E — REST API upload file (chỉ đưa file lên, VẪN cần cách B) ⚠️ dry-run

File: `editor/rest-upload.mjs`. REST **KHÔNG có endpoint tạo scene** —
chỉ `POST https://playcanvas.com/api/assets` (upload file, cần token ở
`playcanvas.com/account/security`). Đường này chỉ upload 2 file
(`hutt-import-map.js` + `<map>.bundle.json`) lên project, rồi vẫn chạy script
trong Editor (cách B). Cần user cấp token — **không tự tạo token**.
`node editor/rest-upload.mjs --map bang-nguyen --dry-run` in lệnh curl, không gọi mạng.

## Cách F — PlayCanvas CLI bên thứ 3 `playcanvas-tools` ❌ không tạo được scene

`yushimatenjin/playcanvas-cli` (`npx playcanvas-tools`): chỉ có
`init/download/upload/archive/sw/webp`. `upload` chỉ upload 1 file từ URL lên
1 thư mục trong project (cần token), **không tạo entity/scene**. `download`/
`archive` tải project dạng .zip do server tạo — không dùng để import map.
Kết luận: không phải đường import, chỉ ghi để khỏi thử lại.
`npm create playcanvas@latest` cũng vậy — chỉ scaffold project Engine thuần
(Vite), không liên quan tới project Editor trên playcanvas.com.

## Cách G — Nhúng Editor qua iframe / gọi Editor API từ trang khác ❌ không khả thi

Editor chạy ở `playcanvas.com/editor` với phiên đăng nhập + sharedb realtime;
không có API public cho trang ngoài gọi vào, iframe bị chặn bởi
same-origin + phiên đăng nhập. Không có cách “mở Editor trong iframe rồi chọc API”.

## Cách H — File project .zip ❌ đã chứng minh không được

PlayCanvas chỉ nhận .zip do chính server PlayCanvas tạo (chứa `hashes.json`
do server ký). .zip tự chế đã chứng minh không import được. Không thử lại.

## Bảng tóm tắt

| Cách | Cần DevTools? | Cần PC? | Cần token? | Đã chứng minh |
|---|---|---|---|---|
| A Userscript | Không | Có (cài 1 lần) / Firefox Android | Không | Mock 15/15 (kèm C) |
| B Console | Có | Có | Không | Mock 29/29 |
| C Bookmarklet | Không | Không | Không | Mock 15/15 (kèm A) |
| D MCP client | Không | Có (Node + Editor mở + MCP CONNECT) | Không | Payload 14/14 + dry-run 2 map |
| E REST upload | Không (nhưng vẫn cần B sau đó) | Có | Có (user cấp) | Dry-run (in curl) |
| F CLI bên thứ 3 | — | — | Có | Không tạo được scene |
| G iframe | — | — | — | Không khả thi |
| H .zip tự chế | — | — | — | Đã chứng minh không được |

**Thứ tự thử khi user chỉ có điện thoại:** C (bookmarklet) → A (Violentmonkey
trên Firefox Android) → D (cần PC) → B (cần Chrome máy tính).
**File mới trong vòng này (chưa đẩy GitHub):** `scenes-editor/hutt-import-bang-nguyen.user.js`,
`scenes-editor/import-loader.js`, `scenes-editor/bookmarklet.html`,
`scenes-editor/test/test-bookmarklet-mock.mjs`, `mcp/mcp-import-client.mjs`,
`ALL-WAYS-IMPORT.md` (file này).
