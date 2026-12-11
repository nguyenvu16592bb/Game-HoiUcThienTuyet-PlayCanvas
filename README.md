# Hồi Ức Thiên Tuyệt — PlayCanvas Client (code thuần)

Client PlayCanvas **code thuần** (chỉ dùng PlayCanvas Engine API bằng JavaScript trong 1 file HTML,
không dùng PlayCanvas Editor kéo-thả), chung server raylib với các bản Three.js / threepp / raylib.

## Version (kiểm 2026-12-11)

| Thành phần | Version |
|---|---|
| PlayCanvas Engine | **2.24.4** (mới nhất trên npm, `registry.npmjs.org/playcanvas/latest`, kiểm 2026-12-11) |
| CDN | `https://cdn.jsdelivr.net/npm/playcanvas@2.24.4/build/playcanvas.min.js` |
| Three.js (bản gốc để đối chiếu) | r187 |
| Protocol | cereal trực tiếp, giống `threejs-client/hutt-protocol.mjs` (copy trong `hutt-protocol.mjs`, không sửa file gốc) |
| Server raylib | WS proxy cổng 9798 (`./build/Server/huttServer --ws-port 9798`) |

## File

- `index.html` — game duy nhất (login + HUD kiểu video review + 3 map + đua Phi Vân + tửu quán + online/offline + xem map)
- `hutt-protocol.mjs` — codec cereal (dùng cho test Node)
- `test/codec-unit.mjs` — test codec Node
- `test/browser-test.mjs` — test headless Chromium (Playwright)
- `test/vendor/playcanvas.min.js` — bản copy PlayCanvas 2.24.4 tải bằng curl, **chỉ phục vụ test**
  (Chromium trên VM bị proxy chặn CDN; file chạy thật vẫn dùng CDN. Byte-identical với CDN.)
- `test/probe.mjs` — probe API `pc.Application` (đã PASS, xóa được)
- `shots/` — ảnh chụp thật + `report.json`
- `editor/` — file scene + hướng dẫn xem map trong PlayCanvas Editor online
  (xem `editor/README-EDITOR.md`)

## Cách mở trên điện thoại

Chưa đẩy GitHub Pages (chưa có duyệt đẩy). Chạy local trên máy có file:

```sh
cd ~/workspace/hutt-raylib/playcanvas-client
python3 -m http.server 8905
# mở http://<IP máy>:8905/index.html trên trình duyệt điện thoại
```

- **Chơi 1 mình (Offline):** không cần server.
- **Chơi Online:** cần server raylib đang chạy + tới được từ điện thoại:
  `./build/Server/huttServer --ws-port 9798`, sửa ô địa chỉ server thành
  `ws://<IP máy chạy server>:9798` (tunnel Pinggy cũ đã hết hạn, đừng dùng lại).
  Online chỉ chơi được map **Băng Nguyên** (server chỉ có map này).

## Nội dung

Giống bản Three.js JS (`threejs-client/index.html`, chỉ đọc để lấy logic, không sửa):

- **Map Băng Nguyên:** hồ băng (62,-8), cầu gỗ (30,0), Ngọc Lộ Quán (14,40), trại boss (0,-60),
  14 núi, 80 thông tuyết (seed 1337), tuyết rơi 100 bông.
- **Map Rừng Trúc Hoa Sơn (mới):** 70 trúc (seed 2026), 12 thông, suối (55,0), 10 bậc đá,
  đình Hoa Sơn (0,-60), 4 đèn đá, 4 vách đá, lá rơi.
- **Map Làng Chài Bạc (mới, theo video review):** cỏ xanh tươi, 40 trúc + 8 cây to + 10 thông,
  sông xanh (58,0) + cầu đá + thuyền, đường đá, 5 nhà làng chài, vách đá. Quái: 6 Cua Bạc Lv85
  HP 900 + 6 Cá Chép Lv88 HP 950 + boss Lão Ngư Ông Lv100 HP 12000 (mesh có sẵn đổi màu/tên).
- **HUD giống video:** avatar tròn + Lv + HP/MP/EXP có số + danh hiệu cyan "Thanh Long Ngự Thiên" +
  "Hòa bình"; minimap địa hình + giờ trong game (theo giờ thật, buổi sáng/trưa/chiều/tối) + tên map +
  tọa độ + FPS; panel "Tự động nhiệm vụ · Nhiệm vụ 60" (giết 10 quái/map, +20 EXP/quái);
  thanh skill ngang 5 ô (3 skill phái + BAY + Nhảy) + hàng ô số 1–9,0 + số giây cooldown;
  chat 4 tab Tất cả/Thế giới/Lân cận/Phái; "Liên thực x/5" khi đánh trúng liên tiếp;
  logo chữ vàng "HỒI ỨC THIÊN TUYỆT · TÂN THẾ GIỚI" bằng CSS; tên trên đầu có danh hiệu cyan ✦.
- **Đua Phi Vân (offline, nút ở login + phím R):** bay ban đêm trên biển, 9 cổng vàng phát sáng,
  8 cột đá, tốc độ 13–34 m/s + thanh Thể lực, bảng 1/11 với 10 tên AI trong video,
  "Vòng x/3 · Cổng x/9" + đồng hồ, minimap đường đua hình vòng; hết 3 vòng hiện kết quả.
  Chưa nối server (ghi rõ trong game).
- **Ngọc Lộ Quán (Băng Nguyên):** tới gần tửu quán (14,40) hiện nút "Vào tửu quán" — trong quán:
  sàn đá, 4 bàn gỗ + thảm đỏ, đèn lồng, 3 NPC + bong bóng thoại (câu mẫu từ video),
  panel "Sổ quản lý — Ngọc Lộ Quán · cấp 3" (Quỹ 34 809, Khách 0/16, Đánh giá 4,1),
  ngồi ghế hồi HP nhanh hơn (+15 HP/s). Nút "Ra quán" để thoát.
- **Camera mặc định cao hơn** (xa 11m, cao 4,8m — thấy nhiều đất/cỏ phía trước, giống video),
  vẫn kéo chuột xoay.
- **3 môn phái × 3 skill đúng bảng server** (MP/damage/cooldown/tầm):
  Võ Đang (Kiếm Khí 10/120, Thái Cực Hộ Thể 20/khiên 5s, Vạn Kiếm 30/90 AoE),
  Thiếu Lâm (La Hán Quyền 10/150, Kim Chung Tráo 20/khiên, Sư Tử Hống 25/70 AoE),
  Nga Mi (Phi Hoa Kiếm 10/110, Liên Hoa Hồi Xuân 25/hồi 200, Băng Tâm 30/100 AoE).
- **Quái/boss:** Băng Nguyên — 6 Tuần lộc Lv90 HP 900 + 6 Sói Lv90 HP 1100 + boss
  Thanh Hiếu Sư Thái Lv100 HP 12000. Hoa Sơn — 6 Hổ Hoa Sơn Lv95 HP 1000 +
  6 Khỉ Núi Lv90 HP 850 + boss Hoa Sơn Chưởng Môn Lv100 HP 12000.
  Quái đuổi <25m, đánh <2,5m (60 dmg, boss 180), chết hồi sinh sau 30s.
- **Phi Vân (BAY/F), nhảy (Space), chat + `/setname`, HP/MP, thanh máu boss,
  tên nhân vật + tên boss trên đầu, số damage bay, minimap, joystick ảo +
  nút skill/BAY/Nhảy, WASD + kéo chuột xoay camera.**
- **Xem map (PlayCanvas view):** nút “👁 Xem map” ở login và HUD — camera bay cao,
  tự xoay 360°, kéo chuột xoay, lăn chuột zoom (30–120m), chuyển map không cần tải lại trang.
  Nút “🗺 Đổi map” chuyển Băng Nguyên ↔ Hoa Sơn (offline/xem map; online bị chặn và báo rõ).

## Kiểm chứng (2026-12-11)

```sh
node test/codec-unit.mjs    # 6/6 PASS
node test/browser-test.mjs  # 45/45 PASS (cần huttServer chạy cho mục online)
```

| Kịch bản | Kết quả |
|---|---|
| Codec unit (Hello/Input/Chat/Welcome/Snapshot/ChatOut) | 6/6 PASS |
| Offline Băng Nguyên 1280×720 | PASS — 13 quái + 1 người, OFFLINE, 0 console error |
| Offline Hoa Sơn 1280×720 | PASS — 13 quái + 1 người, boss Hoa Sơn Chưởng Môn |
| Mobile 390×844 offline | PASS — không tràn ngang, joystick hiện, 13 quái |
| Bấm nút “Chơi 1 mình” thật (tap) | PASS — vào game, 13 quái |
| Xem map Hoa Sơn | PASS — viewMode on, camera quỹ đạo |
| Online 1280×720 (server raylib thật, WS 9798) | PASS — ONLINE, playerId có, 13 quái, boss 12000/12000 |

Ảnh: `shots/offline-1280.png`, `shots/offline-hoason-1280.png`, `shots/offline-390.png`,
`shots/online-1280.png`, `shots/view-hoason-1280.png`, `shots/btn-offline-390.png`,
`shots/video-langchai-1280.png`, `shots/video-race-1280.png`, `shots/video-tavern-1280.png`,
`shots/video-hud-390.png`.

## So với bản Three.js

| Hạng mục | Three.js r187 | PlayCanvas 2.24.4 (bản này) |
|---|---|---|
| Engine | Three.js + PixiJS HUD | PlayCanvas (HUD DOM + canvas 2D minimap) |
| Map | 1 (Băng Nguyên) | 2 (Băng Nguyên + Hoa Sơn) + chế độ xem map |
| GLB thật | chưa (procedural) | chưa (procedural, giống bản JS) |
| Online | WS + cereal, PASS | WS + cereal, PASS (cùng server) |
| Bóng đổ | PCFShadowMap 2048 | directional shadow 2048 |
| Sương mù | Fog 45/170 | Fog tuyến tính 45/170 (Băng Nguyên) |
| Mở trên điện thoại | 1 file HTML 57 KB + CDN | 1 file HTML ~50 KB + CDN PlayCanvas (~2,9 MB) |

## Còn thiếu / xấu (nói thẳng)

- **Mặt đất có vân vòng tròn (moiré)** khi nhìn xa — texture tuyết/cỏ lặp 24× + mipmapping
  trên SwiftShader tạo vòng đồng tâm. Nhìn gần thì ổn, nhìn xa thì thấy rõ.
- **Mobile 390px:** thanh boss đè sát pill trạng thái ở trên cùng (chưa tách hẳn như bản JS).
- **Online:** gửi lại Hello tạo thêm 1 nhân vật đứng yên trên server (giống bản JS, đã biết —
  trong ảnh online thấy rõ 2 nhân vật TestOnline, playerId=2 và 3).
- Thanh HP của các entity đứng gần nhau chồng lên nhau thành vệt đen dài (thấy trong ảnh online).
- Nhân vật/quái/boss là hình khối procedural, chưa có GLB thật (naraka/Fox/Boss1 chưa gắn).
- Chưa có âm thanh, chưa có tài khoản/PostgreSQL, chưa kiểm trên điện thoại thật
  (chỉ mô phỏng viewport 390px + Chromium headless).
- Map Hoa Sơn chỉ chơi Offline/Xem map (server raylib chỉ có Băng Nguyên).

## Xem map trong PlayCanvas Editor

Xem `editor/README-EDITOR.md` — hướng dẫn từng bước bằng tiếng Việt, file scene
`editor/bang-nguyen.json` và `editor/hoa-son.json` (định dạng entity-list do vòng này
định nghĩa, **không phải** file project của Editor — Editor không import trực tiếp
code thuần hay scene JSON; lý do + cách dựng lại thủ công ghi rõ trong đó).
