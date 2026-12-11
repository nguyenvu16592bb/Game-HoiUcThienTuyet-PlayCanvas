// ==UserScript==
// @name         HUTT PlayCanvas — Import map code thuần vào Editor
// @namespace    hutt-playcanvas
// @version      1.0.0
// @description  Dựng map Băng Nguyên / Hoa Sơn (từ scene JSON do
//               editor/convert-to-editor-scene.mjs sinh ra) vào scene đang mở
//               trong PlayCanvas Editor, qua Editor API chính thức
//               (@playcanvas/editor-api 1.1.28).
// @match        https://playcanvas.com/editor/scene/*
// @grant        none
// ==/UserScript==
//
// CÁCH DÙNG (xem editor/README-EDITOR.md — đường B):
//  1. Trong PlayCanvas Editor: tạo project mới -> tạo 1 scene TRỐNG -> mở scene đó.
//  2. Chạy script này 1 trong 2 cách:
//     a. Violentmonkey (@grant none để chạy cùng page, thấy được `editor`);
//        sửa SCENE_BASE_URL dưới đây trỏ tới chỗ host file scenes/ (ví dụ
//        GitHub Pages sau khi đẩy, hoặc http server cùng mạng).
//     b. Dán vào DevTools console của tab Editor (luôn thấy `editor`):
//        - Cách nhanh: gán window.HUTT_SCENE = {...scene JSON...};
//          window.HUTT_MATERIALS = [{id, name, data}, ...]; rồi chạy file này.
//        - Hoặc sửa SCENE_BASE_URL rồi chạy file này.
//  3. Script tạo material trước (createMaterial), rồi tạo entity theo cây
//     scene JSON (entities.create + set position/rotation/scale +
//     addComponent render/light/camera), cuối cùng set scene settings
//     (fog/ambient/gamma/tonemapping/exposure/gravity).
//  4. Kết quả in ra console: số material/entity đã tạo + lỗi (nếu có).
//     KHÔNG tự đăng ký tài khoản, KHÔNG gọi REST, KHÔNG cần API token.
//
// KIỂM CHỨNG (không cần Editor thật):
//  node editor/test-editor-api.mjs   — chạy builder với mock Editor API,
//  đếm entity/material/component và so với scenes/<map>/report.json.
//
// LƯU Ý:
//  - Chạy 2 lần sẽ tạo TRÙNG entity (script không tự xóa map cũ). Muốn chạy
//    lại: xóa entity gốc `map-<tên map>` trong Editor rồi chạy lại.
//  - Ground/tavern/cầu dùng màu phẳng (canvas texture procedural của game
//    không xuất được thành asset — xem đầu file convert-to-editor-scene.mjs).
//  - Tuyết rơi/lá rơi + HP bar quái không dựng (runtime, không phải map tĩnh).
(function (global) {
  'use strict';

  // --- cấu hình: sửa 1 dòng này nếu host file scenes/ ở chỗ khác ------------
  // Thư mục chứa <map>.scene.json + <map>.config.json + files/assets/...,
  // ví dụ sau khi đẩy lên GitHub Pages:
  //   'https://<user>.github.io/<repo>/playcanvas-client/editor/scenes/bang-nguyen/'
  // Để trống ('') thì script chỉ dùng window.HUTT_SCENE / window.HUTT_MATERIALS.
  var SCENE_BASE_URL = '';

  // --- log --------------------------------------------------------------------
  var logs = [];
  function log(msg) { logs.push(msg); if (typeof console !== 'undefined') console.log('[HUTT-Editor] ' + msg); }

  // --- builder (không phụ thuộc Editor thật — test được bằng mock) -------------
  // api = { entities: {create}, assets: {createMaterial}, settings: {scene: {set}} }
  // scene = nội dung <map>.scene.json ; materials = [{id, name, data}] từ config
  // Trả về {materialsCreated, entitiesCreated, renders, lights, cameras, errors}
  async function buildMapInEditor(api, scene, materials) {
    const out = { materialsCreated: 0, entitiesCreated: 0, renders: 0, lights: 0, cameras: 0, errors: [] };
    // 1) material trước — entity render cần id material
    const matIdByName = {};
    for (const m of materials) {
      try {
        const asset = await api.assets.createMaterial({ name: m.name, data: m.data });
        const newId = asset && (typeof asset.get === 'function' ? asset.get('id') : asset.id);
        matIdByName[m.name] = newId;
        // map từ id cũ trong scene JSON (1001...) sang id thật trong Editor
        matIdByName['id:' + m.id] = newId;
        out.materialsCreated++;
      } catch (e) {
        out.errors.push('createMaterial ' + m.name + ': ' + (e && e.message ? e.message : e));
      }
    }
    // 2) entity theo cây scene JSON (cha trước, con sau)
    const guidToEntity = {};
    const ordered = Object.values(scene.entities).sort((a, b) =>
      (a.parent ? 1 : 0) - (b.parent ? 1 : 0));
    for (const src of ordered) {
      try {
        const parent = src.parent ? guidToEntity[src.parent] : null;
        const ent = api.entities.create({ name: src.name, parent: parent || undefined });
        guidToEntity[src.resource_id] = ent;
        ent.set('position', src.position);
        ent.set('rotation', src.rotation);
        ent.set('scale', src.scale);
        if (src.tags && src.tags.length) { try { ent.set('tags', src.tags); } catch (e) { /* tags không bắt buộc */ } }
        const comp = src.components || {};
        if (comp.render) {
          const matIds = (comp.render.materialAssets || []).map((id) => matIdByName['id:' + id]).filter((x) => x !== undefined);
          ent.addComponent('render', {
            type: comp.render.type,
            materialAssets: matIds,
            castShadows: !!comp.render.castShadows,
            receiveShadows: comp.render.receiveShadows !== false,
          });
          out.renders++;
        }
        if (comp.light) { ent.addComponent('light', comp.light); out.lights++; }
        if (comp.camera) { ent.addComponent('camera', comp.camera); out.cameras++; }
        out.entitiesCreated++;
      } catch (e) {
        out.errors.push('entity ' + src.name + ': ' + (e && e.message ? e.message : e));
      }
    }
    // 3) scene settings
    const s = scene.settings || {};
    const sets = [
      ['physics.gravity', (s.physics || {}).gravity],
      ['render.fog', (s.render || {}).fog],
      ['render.fog_color', (s.render || {}).fog_color],
      ['render.fog_start', (s.render || {}).fog_start],
      ['render.fog_end', (s.render || {}).fog_end],
      ['render.global_ambient', (s.render || {}).global_ambient],
      ['render.gamma_correction', (s.render || {}).gamma_correction],
      ['render.tonemapping', (s.render || {}).tonemapping],
      ['render.exposure', (s.render || {}).exposure],
    ];
    for (const [path, value] of sets) {
      if (value === undefined) continue;
      try {
        const ok = api.settings.scene.set(path, value);
        if (ok === false) out.errors.push('settings.set ' + path + ' -> false (đường dẫn không có?)');
      } catch (e) {
        out.errors.push('settings.set ' + path + ': ' + (e && e.message ? e.message : e));
      }
    }
    return out;
  }

  // --- tải scene JSON + material từ SCENE_BASE_URL ------------------------------
  // Thử bundle 1 file trước (<map>.bundle.json = {scene, materials}), fallback
  // sang 3 loại file rời (scene.json + config.json + files/assets/...).
  async function fetchScene(map) {
    const base = SCENE_BASE_URL.replace(/\/?$/, '/');
    const bundleRes = await fetch(base + map + '.bundle.json');
    if (bundleRes.ok) {
      const bundle = await bundleRes.json();
      return { scene: bundle.scene, materials: bundle.materials };
    }
    const scene = await (await fetch(base + map + '.scene.json')).json();
    const cfg = await (await fetch(base + map + '.config.json')).json();
    const materials = [];
    for (const a of cfg.assets) {
      const data = await (await fetch(base + a.file.url)).json();
      materials.push({ id: a.id, name: a.name, data });
    }
    return { scene, materials };
  }

  // --- entry cho trình duyệt ----------------------------------------------------
  async function runInBrowser(map) {
    const ed = global.editor;
    if (!ed) { log('LỖI: không thấy `editor` — chạy script trong tab PlayCanvas Editor (DevTools console hoặc Violentmonkey @grant none).'); return null; }
    const api = {
      entities: (ed.api && ed.api.globals && ed.api.globals.entities) || ed.entities,
      assets: (ed.api && ed.api.globals && ed.api.globals.assets) || ed.assets,
      settings: ed.settings,
    };
    if (!api.entities || !api.assets || !api.settings) { log('LỖI: Editor API thiếu entities/assets/settings.'); return null; }
    let data;
    if (global.HUTT_SCENE && global.HUTT_MATERIALS) {
      log('Dùng scene JSON đã dán vào window.HUTT_SCENE.');
      data = { scene: global.HUTT_SCENE, materials: global.HUTT_MATERIALS };
    } else if (SCENE_BASE_URL) {
      log('Tải scene từ ' + SCENE_BASE_URL + ' ...');
      data = await fetchScene(map);
    } else {
      log('LỖI: chưa có dữ liệu. Gán window.HUTT_SCENE + window.HUTT_MATERIALS, hoặc sửa SCENE_BASE_URL.');
      return null;
    }
    log('Dựng map ' + map + ': ' + Object.keys(data.scene.entities).length + ' entity, ' + data.materials.length + ' material ...');
    const out = await buildMapInEditor(api, data.scene, data.materials);
    log('XONG: material=' + out.materialsCreated + ' entity=' + out.entitiesCreated +
      ' render=' + out.renders + ' light=' + out.lights + ' camera=' + out.cameras +
      ' lỗi=' + out.errors.length);
    out.errors.slice(0, 10).forEach((e) => log('LỖI: ' + e));
    return out;
  }

  // chạy ngay trong Editor (map mặc định bang-nguyen; đổi bằng HUTT_MAP)
  if (typeof window !== 'undefined' && window.editor) {
    runInBrowser(global.HUTT_MAP || 'bang-nguyen');
  }

  // export cho Node test
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildMapInEditor, fetchScene, SCENE_BASE_URL };
  }
  global.HUTT_EDITOR_IMPORT = { buildMapInEditor, runInBrowser, logs };
})(typeof window !== 'undefined' ? window : globalThis);
