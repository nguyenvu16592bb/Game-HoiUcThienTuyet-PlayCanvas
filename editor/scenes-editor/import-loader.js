// import-loader.js — loader 1 dòng cho bookmarklet (đường C2).
// File này sẽ được host trên GitHub Pages sau lần đẩy sau:
//   https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes-editor/import-loader.js
// Bookmarklet chỉ cần chèn file này bằng <script> — không cần dán code dài.
// LƯU Ý: bookmarklet inline trong bookmarklet.html KHÔNG cần file này
// (nó fetch bundle + import script trực tiếp từ Pages, đã live).
// File này tồn tại để bookmarklet ngắn nhất có thể sau khi đẩy.
(function () {
  'use strict';
  var BASE = 'https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes-editor/';
  var map = window.HUTT_MAP || 'bang-nguyen';
  window.HUTT_FORCE = 1; // user đã chọn thay toàn bộ scene
  console.log('[HUTT-EditorScene] Loader: đang tải bundle ' + map + ' từ GitHub Pages ...');
  fetch('https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes/' + map + '/' + map + '.bundle.json')
    .then(function (r) { if (!r.ok) throw new Error('bundle HTTP ' + r.status); return r.json(); })
    .then(function (b) {
      window.HUTT_EDITOR_SCENE = b.scene;
      window.HUTT_MATERIALS = b.materials;
      console.log('[HUTT-EditorScene] bundle OK ' + Object.keys(b.scene.entities).length + ' entity, ' + b.materials.length + ' material');
      return fetch(BASE + 'import-scene-into-editor.js').then(function (r) { return r.text(); });
    })
    .then(function (s) { eval(s); })
    .catch(function (e) { console.error('[HUTT-EditorScene] LỖI loader: ' + e); alert('HUTT import lỗi: ' + e.message); });
})();
