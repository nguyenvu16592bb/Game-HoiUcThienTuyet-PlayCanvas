# Import map Hồi Ức Thiên Tuyệt vào PlayCanvas Editor qua MCP Server

Đường này KHÔNG cần host file, KHÔNG cần API token: một MCP client (Claude
Desktop / VS Code / agent hỗ trợ MCP) nói chuyện trực tiếp với PlayCanvas
Editor đang mở trên trình duyệt qua WebSocket, và gọi tool để dựng map.

## Cần chuẩn bị (user làm)

1. **Tài khoản PlayCanvas + 1 project trống, 1 scene trống đang mở** trong
   Editor (https://playcanvas.com/editor). Không cần tạo asset gì trước.
2. **Node.js ≥ 22.18** trên máy chạy MCP client (PC; trên điện thoại thì dùng
   máy nào chạy được MCP client — Editor MCP Server chạy local).
3. **Cài MCP server** (1 lần):
   ```sh
   npx -y @playcanvas/editor-mcp-server
   ```
   Mặc định nghe WebSocket ở cổng **52000**.
4. **Nối Editor với MCP server:** trong Editor, bấm nút **MCP** (góc phải)
   → **CONNECT** (không cần extension trình duyệt ở bản mới).
5. **Khai báo MCP server cho client** (ví dụ `.mcp.json`):
   ```json
   {
     "mcpServers": {
       "playcanvas-editor": {
         "command": "npx",
         "args": ["-y", "@playcanvas/editor-mcp-server"]
       }
     }
   }
   ```

## Thứ tự gọi tool (quan trọng — làm đúng thứ tự này)

Làm cho 1 map (ví dụ `bang-nguyen`; Hoa Sơn giống hệt, đổi tên file):

1. **`create_scene`** (nếu chưa có scene trống): tạo scene mới, mở nó.
   Hoặc mở scene trống đã có sẵn trong Editor.
2. **`create_assets`** với nội dung file
   `mcp/bang-nguyen/bang-nguyen.create-assets.json`
   → tạo 26 material (Băng Nguyên) / 31 material (Hoa Sơn).
   **Ghi lại id thật mà tool trả về** cho từng material (theo tên `mat-1001`…).
3. **Remap id material** trong file entities:
   ```sh
   node editor/mcp/remap-material-ids.mjs \
     editor/mcp/bang-nguyen/bang-nguyen.create-entities.json \
     <file JSON chứa output của bước 2>
   ```
   File output bước 2 là JSON mảng asset-summary `[{id, name, ...}]`.
   Script đổi mọi `materialAssets` từ id tạm (1001+…) sang id thật, in-place.
   (Nếu nhờ MCP agent tự làm: bảo nó thay id theo bảng
   `mcp/bang-nguyen/materials-map.json` — id tạm → tên material.)
4. **`create_entities`** với file `bang-nguyen.create-entities.json` (sau remap)
   → tạo 1 cây entity gốc `map-bang-nguyen` với toàn bộ 632 entity
   (80 thông, 14 núi, tửu quán, cầu, trại boss, 13 quái, 1 người chơi mẫu,
   mặt trời, 2 camera). Hoa Sơn: 570 entity (70 trúc, 12 thông, đình, suối…).
5. **`modify_scene_settings`** với file `bang-nguyen.scene-settings.json`
   → fog linear 45–170, ambient, gamma, tonemapping ACES, exposure.

## Đã kiểm chứng (không cần Editor thật)

`node editor/mcp/validate-mcp-payloads.mjs` — **14/14 PASS**:
- Cả 3 file payload của cả 2 map đều parse đúng zod schema thật của
  `@playcanvas/editor-mcp-server` 0.7.1 (đọc từ source clone, không đoán).
- Payload đủ entity (632 / 570) khớp `scenes/<map>/report.json`.
- Remap thử với output giả (id 9001+): 517 / 455 `materialAssets` đều đổi
  sang id mới, không còn id tạm.

Một lỗi thật đã bắt được nhờ validate: game dùng `shadowBias: -0.0005`
nhưng zod schema của MCP bắt `shadowBias >= 0` → payload MCP đã kẹp về `0`
(chỉ đường MCP; scene JSON và script Editor API giữ `-0.0005`).

## Giới hạn (ghi rõ)

- Chưa chạy MCP thật end-to-end (cần Editor đang mở + MCP server + client —
  không tự đăng ký tài khoản hay dùng tài khoản user). Payload đã validate
  đúng schema, nhưng lần chạy đầu tiên trong Editor thật vẫn cần user xác nhận.
- Ground/tavern/cầu dùng màu phẳng (canvas texture procedural không xuất được
  thành asset). Tuyết rơi/lá rơi + HP bar quái không dựng (runtime).
- Chạy 2 lần sẽ tạo trùng entity — xóa `map-<tên map>` cũ trước khi chạy lại.
