# Scene đúng dạng PlayCanvas Editor — import được map không?

> **Trả lời ngắn: CÓ — tạo được, và file đã ở đây.**
> `editor/scenes-editor/bang-nguyen/bang-nguyen.scene.json` (632 entity) và
> `editor/scenes-editor/hoa-son/hoa-son.scene.json` (570 entity) là file scene
> đúng dạng document mà PlayCanvas Editor lưu và bản publish tải về.
> Import vào Editor bằng script `import-scene-into-editor.js` (1 op thay toàn
> bộ document) — xem “Import vào Editor” dưới đây.
>
> **Phát hiện quan trọng của vòng này:** Editor và Engine dùng **chung 1 dạng
> document scene** — không có 2 dạng riêng. File vòng trước
> (`editor/scenes/<map>/<map>.scene.json`) đã đúng dạng đó rồi; vòng này làm
> cho đúng **100% dạng Editor ghi ra** (bổ sung đủ bộ property của từng
> component với đúng default của Engine 2.24.4), và thêm đường import mới
> nhanh hơn (wholesale thay vì tạo từng entity).

## 1. Bằng chứng: 1 dạng document duy nhất

| Nguồn (đã đọc thật 2026-12-11) | Nói gì |
|---|---|
| Engine `main`, `src/framework/parsers/scene.js` — `SceneParser.parse(data)` | Đọc `data.entities` dạng **dict keyed by resource_id**; mỗi entity có `name/resource_id/parent/children/position/rotation/scale/enabled/tags/components`; `parent === null` là root. Đúng dạng file này. |
| Engine `main`, `src/scene/scene.js` — `Scene.applySettings(settings)` | Đọc `settings.physics.gravity` + `settings.render` với các key: `global_ambient, ambientLuminance, fog, fog_color, fog_start, fog_end, fog_density, lightmapSizeMultiplier, lightmapMaxResolution, lightmapMode, exposure, skyboxIntensity, skyboxLuminance (?? 20000), skyboxMip, skyboxRotation?, clusteredLightingEnabled` — file này có đủ. |
| Engine `main`, component `_properties` | `render` (`components/render/system.js`): 17 key + `batchGroupId` mặc định `-1`. `light` (`components/light/component.js`): 47 key. `camera` (`components/camera/system.js`): 36 key. File này ghi đủ bộ. |
| Editor API 1.1.28, `RealtimeScene` (`api.playcanvas.com/editor/classes/RealtimeScene.md`) | Scene trong Editor là 1 sharedb document: `data` (getter chỉ đọc), `submitOp(op)`, `whenNothingPending(cb)`. Không có hàm “import file scene”. |
| Editor docs, “Working with Scenes” | Scene lưu trên server PlayCanvas, giới hạn **16 MB**/scene (cảnh báo ở 14 MB); asset chỉ tham chiếu bằng ID. File này: 373 KB / 333 KB. |

## 2. File cũ vs file Editor — khác nhau ở đâu?

| Hạng mục | File cũ (`editor/scenes/`) | File Editor (`scenes-editor/`) |
|---|---|---|
| Dạng tổng | `{name, settings, entities}` dict keyed by GUID | **Giữ nguyên** — đã đúng dạng |
| Entity | `name/resource_id/parent/children/position/rotation/scale/enabled/tags/components` | **Giữ nguyên** |
| Component `render` | 4 key: `type, materialAssets, castShadows, receiveShadows` | **17 key**: thêm `asset: null, shadowCascadeMask: 255, clippingPlanes: null, clipIntersection: false, castShadowsLightmap: true, lightmapped: false, lightmapSizeMultiplier: 1, renderStyle: 0, layers: [0], isStatic: false, batchGroupId: -1, rootBone: null, enabled: true` |
| Component `light` | 7 key | **47 key** (đủ `_properties`): thêm `layers: [0], isStatic: false, affectDynamic: true, affectLightmapped: false, shadowType: 0, shape: 0, mask: 1, bakeDir: true, …` |
| Component `camera` | 4 key: `fov, nearClip, farClip, clearColor` | **34 key**: thêm `layers: [0,1,2,4,3], priority: 0, clearColorBuffer/Depth/Stencil: true, projection: 0, frustumCulling: true, horizontalFov: false, rect/scissorRect: [0,0,1,1], aperture: 16, shutter: 0.001, sensitivity: 1000, gammaCorrection: 1, toneMapping: 0, fog: null, …` |
| Settings | đủ key bắt buộc | **Giữ nguyên + `skyboxLuminance: 20000`** (default của `applySettings`) |
| Giá trị cũ | — | **Không đổi 1 giá trị nào** (validator kiểm: PRS/cây/name/material/settings cũ khớp 100%) |
| Tổng key thêm | — | Băng Nguyên **+6.824 key**, Hoa Sơn **+6.018 key** |

Default của từng property được **đo thật** từ Engine 2.24.4 chạy headless
(`dump-component-defaults.mjs` → `defaults.json`: tạo component với đúng dữ
liệu tối thiểu như file cũ rồi đọc lại toàn bộ `_properties`) — không đoán.
2 ngoại lệ đã ghi chú trong code: `clippingPlanes` ghi `null` (Editor
serialize dạng `assigned ?? null`, runtime lúc mới tạo giữ `[]`);
`camera.layers` ghi `[0,1,2,4,3]` (default của Engine theo thứ tự layer
composition); `aspectRatio` không ghi (tính theo canvas lúc chạy).

2 điểm cố ý giữ khác Editor mặc định (ghi rõ, không giấu):
- Entity root giữ tên `map-bang-nguyen` / `map-hoa-son` thay vì `Root` — tên
  không ảnh hưởng parse/import, giữ để khớp với game và file cũ.
- Không có key `template` trên entity (chỉ entity từ template mới có;
  `SceneParser` chấp nhận thiếu).

## 3. File giao (thư mục mới, không ghi đè file cũ)

```
editor/scenes-editor/
  README.md                        <- file này
  defaults.json                    <- default component đo từ Engine 2.24.4
  convert-to-editor-format.mjs     <- sinh file Editor từ file cũ
  validate-editor-scene.mjs        <- kiểm schema/cây/số lượng/diff/kích thước
  test-load-editor-scene.mjs       <- tải thật bằng Engine + chụp ảnh
  import-scene-into-editor.js      <- import vào Editor (wholesale + fallback)
  test-import-editor-scene.mjs     <- kiểm import bằng mock Editor API
  dump-component-defaults.mjs      <- đo default (chạy lại khi đổi Engine)
  bang-nguyen/
    bang-nguyen.scene.json         <- 632 entity, 373 KB
    bang-nguyen.config.json        <- manifest kiểu bản publish + format/engine
    files/assets/<id>/1/mat-<id>.json  <- 26 material (copy từ scenes/)
    report.json
  hoa-son/
    hoa-son.scene.json             <- 570 entity, 333 KB
    hoa-son.config.json
    files/assets/<id>/1/mat-<id>.json  <- 31 material
    report.json
  test/
    load-scene-editor.html         <- trang tải scene để test
    dump-defaults.html             <- trang đo default component
  shots/
    bang-nguyen-view.png / bang-nguyen-play.png
    hoa-son-view.png / hoa-son-play.png
    report.json
```

Chạy lại:
```sh
node editor/scenes-editor/convert-to-editor-format.mjs [--map bang-nguyen|hoa-son|all]
node editor/scenes-editor/validate-editor-scene.mjs
node editor/scenes-editor/test-load-editor-scene.mjs
node editor/scenes-editor/test-import-editor-scene.mjs
```

## 4. Kiểm chứng

| Kiểm | Kết quả |
|---|---|
| `validate-editor-scene.mjs` | **44/44 PASS** (schema, guid==resource_id, 1 root, parent/children 2 chiều, không cycle, component key trong `_properties`, settings đủ key `applySettings`, số lượng khớp file cũ, giá trị cũ không đổi 1 cái, < 16 MB) |
| `test-load-editor-scene.mjs` (Engine 2.24.4 headless, WebGL2) | **20/20 PASS** — Băng Nguyên: ent 632, render 517, mat 26/26, fog linear 45–170, 1 sun + 2 camera, 0 console error; Hoa Sơn: ent 570, render 455, mat 31/31, fog linear 40–160, 0 console error |
| Ảnh render | **Giống hệt ảnh cũ từng byte** (`bang-nguyen-view.png` sha256 trùng file `editor/shots/` cũ) — chứng tỏ key thêm vào chỉ là default, không đổi hình |
| `test-import-editor-scene.mjs` (mock Editor API) | **29/29 PASS** — wholesale: submitOp đúng 1 lần, op `p: []` thay toàn bộ document, đủ 632/570 entity, settings giữ nguyên, materialAssets remap hết sang id 5000+ (517/455), file gốc không đổi; guard từ chối ghi đè scene có nội dung; fallback entities đủ số + settings 9 đường |

## 5. Import vào Editor — từng bước

**Editor không có nút upload file `.scene.json`.** Cách duy nhất để đưa
document này vào Editor là chạy script trong tab Editor (đường mới) hoặc
MCP (đường C cũ). Không cần API token, không cần REST.

### Đường mới (khuyên dùng): 1 op thay toàn bộ document

1. Mở https://playcanvas.com/editor — tạo tài khoản miễn phí, tạo project mới
   (**Blank Project**), tạo 1 scene **TRỐNG** và mở nó (chỉ có entity `Root`).
2. Host thư mục `editor/scenes-editor/` ở 1 URL (đẩy lên GitHub Pages là tiện
   nhất — cần duyệt đẩy; hoặc chạy `python3 -m http.server` trên máy cùng mạng
   với máy mở Editor), rồi sửa 1 dòng trong `import-scene-into-editor.js`:
   `SCENE_BASE_URL = 'https://<user>.github.io/<repo>/.../scenes-editor/bang-nguyen/'`
   *Không host được thì:* dán scene JSON vào console trước:
   `window.HUTT_EDITOR_SCENE = {...}; window.HUTT_MATERIALS = [{id, name, data}, ...];`
   rồi chạy script (dán ~650 KB trên điện thoại rất bất tiện — nên làm trên PC).
3. Chạy script trong tab Editor: **Violentmonkey** (`@grant none` để thấy được
   `editor`) hoặc **dán vào DevTools console**. Script:
   - tạo 26/31 material trước (`assets.createMaterial`), remap `materialAssets`
     từ id tạm (1001...) sang id thật do Editor cấp — bắt buộc, vì id tạm không
     tồn tại trong project (ghi thẳng vào sẽ thành material thiếu);
   - ghi toàn bộ document bằng 1 op:
     `editor.api.globals.realtime.scenes.current.submitOp({p: [], oi: doc})`,
     rồi chờ `whenNothingPending` để chắc op đã lên server;
   - in kết quả ra console (số material/entity + lỗi nếu có).
4. Đổi map: gán `window.HUTT_MAP = 'hoa-son'` trước khi chạy, hoặc sửa
   `SCENE_BASE_URL` sang thư mục `hoa-son/`.
5. Nếu wholesale thất bại, script tự fallback sang dựng từng entity
   (hoặc bật trước bằng `window.HUTT_IMPORT_MODE = 'entities'`).

### Đường cũ (vẫn dùng được)

- **Đường B cũ** (`editor/import-via-editor-api.js`): dựng từng entity bằng
  `entities.create` + `addComponent` + `settings.scene.set` — chậm hơn
  (632 lần tạo) nhưng đã kiểm mock 18/18.
- **Đường C — MCP** (`editor/mcp/`): agent gọi `create_assets` →
  `create_entities` → `modify_scene_settings` — payload đúng zod schema
  MCP server 0.7.1, kiểm 14/14.

## 6. Còn kẹt / chưa làm được — nói thẳng

- **Chưa chạy import thật trong Editor** (cả đường wholesale mới lẫn đường B/C
  cũ): cần tài khoản + project + scene trống của user. Đường wholesale suy ra
  từ API công khai (`RealtimeScene.submitOp` + `data` getter) và đã kiểm bằng
  mock 29/29, nhưng sharedb op `{p: [], oi: doc}` thay toàn bộ document là
  hành vi chưa được PlayCanvas document trực tiếp — lần chạy đầu trong Editor
  thật vẫn cần user xác nhận. Nếu Editor từ chối op này, script tự fallback
  sang đường B (đã kiểm mock).
- **Không có cách upload file scene qua UI/REST**: REST API không có endpoint
  tạo scene; Dashboard → Import project chỉ nhận archive `.zip` do server
  PlayCanvas tự sinh (`hashes.json`) — đã chứng minh ở vòng trước, không ship
  zip giả.
- **Material là màu phẳng** (canvas texture procedural tuyết/cỏ/gỗ của game
  không xuất được thành asset); tuyết rơi/lá rơi + HP bar quái + chat/skill/
  joystick/HUD là runtime, không nằm trong scene map — muốn đẹp như game thì
  tạo lại texture trong Editor rồi gán vào material.
- Script chạy 2 lần trên cùng scene sẽ **ghi đè toàn bộ document** lần 2
  (không tạo trùng như đường B) — vẫn nên xóa map cũ trước khi chạy lại.
