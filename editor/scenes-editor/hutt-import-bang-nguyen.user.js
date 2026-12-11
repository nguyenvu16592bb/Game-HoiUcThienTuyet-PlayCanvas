// ==UserScript==
// @name         HUTT PlayCanvas — Import Băng Nguyên từ GitHub (tự chạy)
// @namespace    hutt-playcanvas
// @version      2.1.0
// @description  Mở scene 2699619 trong PlayCanvas Editor là tự import map Băng Nguyên (632 entity, 26 material) từ GitHub Pages — không cần DevTools Console. Nút nổi góc phải để chạy lại / đổi sang Hoa Sơn.
// @match        https://playcanvas.com/editor/scene/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
//
// CÀI ĐẶT (3 bước, làm 1 lần trên Chrome máy tính — Violentmonkey có trên
// Chrome/Firefox/Edge; trên điện thoại dùng Firefox Android + Violentmonkey):
//  1. Cài extension Violentmonkey, mở file này, bấm Install.
//  2. Mở Editor scene 2699619 (project Hoi Uc Thien Tuyet, tài khoản cumit1101).
//  3. Script tự chạy (chờ editor load tối đa 60 s). Muốn chạy lại: bấm nút
//     "🌨 Import Băng Nguyên" góc phải trên. Đổi map: bấm "⛰ Import Hoa Sơn".
// KHÔNG cần DevTools, KHÔNG cần token, KHÔNG cần dán JSON.
// HUTT_FORCE=1 đã gán sẵn trong script (user đã chọn thay toàn bộ scene,
// xóa Camera/Light/Box/Plane mặc định). Chạy 2 lần sẽ ghi đè lần 2, không trùng.
// Map Hoa Sơn: SCENE_BASE_URL đổi .../bang-nguyen/ -> .../hoa-son/ (nút Hoa Sơn tự làm).
//
// CÁCH DÙNG (xem editor/scenes-editor/README.md):
//  1. Trong PlayCanvas Editor: tạo project mới -> tạo 1 scene TRỐNG -> mở scene đó.
//     Scene phải TRỐNG (chỉ có entity Root mặc định) — script từ chối ghi đè
//     scene đã có nội dung, trừ khi gán window.HUTT_FORCE = 1.
//  2. Chạy script 1 trong 2 cách:
//     a. Violentmonkey (@grant none để chạy cùng page, thấy được `editor`);
//        sửa SCENE_BASE_URL dưới đây trỏ tới chỗ host thư mục scenes-editor/
//        (ví dụ GitHub Pages sau khi đẩy, hoặc http server cùng mạng).
//     b. Dán vào DevTools console của tab Editor:
//        - Cách nhanh: gán window.HUTT_EDITOR_SCENE = {...scene JSON...};
//          window.HUTT_MATERIALS = [{id, name, data}, ...]; rồi chạy file này.
//        - Hoặc sửa SCENE_BASE_URL rồi chạy file này.
//  3. Script làm 2 bước:
//     (1) tạo material trước (assets.createMaterial) rồi remap materialAssets
//         trong scene JSON từ id tạm (1001...) sang id thật do Editor cấp —
//         vì id tạm không tồn tại trong project, ghi thẳng vào sẽ thành
//         material thiếu (engine fallback về material mặc định).
//     (2) ghi toàn bộ document scene vào sharedb bằng 1 op:
//         editor.api.globals.realtime.scenes.current.submitOp({p: [], oi: doc})
//         (RealtimeScene.submitOp, @playcanvas/editor-api 1.1.28; `data` là
//         getter chỉ đọc nên không gán trực tiếp được). Sau đó chờ
//         whenNothingPending để chắc op đã lên server.
//     Nếu submitOp thất bại: fallback sang dựng từng entity (đường B cũ,
//     buildMapInEditor) — bật bằng window.HUTT_IMPORT_MODE = 'entities'.
//  4. Kết quả in ra console: số material/entity, mode đã dùng, lỗi (nếu có).
//     KHÔNG tự đăng ký tài khoản, KHÔNG gọi REST, KHÔNG cần API token.
//
// KIỂM CHỨNG (không cần Editor thật):
//  node editor/scenes-editor/test-import-editor-scene.mjs — chạy import với
//  mock Editor API (realtime scene + assets), kiểm: submitOp gọi đúng 1 lần,
//  op thay toàn bộ document, entity/material/settings khớp file, id material
//  đã remap, fallback entities cũng đúng số.
//
// LƯU Ý:
//  - Chạy 2 lần trên cùng scene sẽ ghi đè toàn bộ document lần 2 (không tạo
//    trùng như đường B) — nhưng vẫn nên xóa map cũ trước khi chạy lại.
//  - Ground/tavern/cầu dùng màu phẳng (canvas texture procedural của game
//    không xuất được thành asset).
//  - Tuyết rơi/lá rơi + HP bar quái không dựng (runtime, không phải map tĩnh).
//  - Chưa chạy trong Editor thật (cần user mở Editor + scene trống): đường
//    submitOp wholesale là suy ra từ API công khai (RealtimeScene.submitOp +
//    data getter), đã kiểm bằng mock, chưa kiểm end-to-end.
(function (global) {
  'use strict';

  // --- cấu hình: sửa 1 dòng này nếu host thư mục scenes-editor/ ở chỗ khác ---
  // Thư mục chứa <map>.scene.json + <map>.config.json + files/assets/...,
  // ví dụ sau khi đẩy lên GitHub Pages:
  //   'https://<user>.github.io/<repo>/playcanvas-client/editor/scenes-editor/bang-nguyen/'
  // Để trống ('') thì script chỉ dùng window.HUTT_EDITOR_SCENE / window.HUTT_MATERIALS.
  var SCENE_BASE_URL = 'https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/scenes-editor/bang-nguyen/';

  var logs = [];
  function log(msg) { logs.push(msg); if (typeof console !== 'undefined') console.log('[HUTT-EditorScene] ' + msg); }

  // --- tải scene JSON + material từ SCENE_BASE_URL ------------------------------
  async function fetchScene(map) {
    const base = SCENE_BASE_URL.replace(/\/?$/, '/');
    const scene = await (await fetch(base + map + '.scene.json')).json();
    const cfg = await (await fetch(base + map + '.config.json')).json();
    const materials = [];
    for (const a of cfg.assets) {
      const data = await (await fetch(base + a.file.url)).json();
      materials.push({ id: a.id, name: a.name, data });
    }
    return { scene, materials };
  }

  // --- tạo material + remap id tạm -> id thật -----------------------------------
  async function createMaterials(api, materials) {
    const remap = {}; // 'id:1001' -> id thật
    let created = 0;
    const errors = [];
    for (const m of materials) {
      try {
        const asset = await api.assets.createMaterial({ name: m.name, data: m.data });
        const newId = asset && (typeof asset.get === 'function' ? asset.get('id') : asset.id);
        remap['id:' + m.id] = newId;
        created++;
      } catch (e) {
        errors.push('createMaterial ' + m.name + ': ' + (e && e.message ? e.message : e));
      }
    }
    return { remap, created, errors };
  }

  function remapSceneMaterials(scene, remap) {
    const doc = JSON.parse(JSON.stringify(scene)); // deep copy, không sửa gốc
    let remapped = 0, missing = 0;
    for (const e of Object.values(doc.entities)) {
      const r = e.components && e.components.render;
      if (r && Array.isArray(r.materialAssets)) {
        r.materialAssets = r.materialAssets.map((id) => {
          const nid = remap['id:' + id];
          if (nid === undefined) { missing++; return id; }
          remapped++;
          return nid;
        });
      }
    }
    return { doc, remapped, missing };
  }

  // --- đường chính: 1 op thay toàn bộ document scene ---------------------------
  // doc phải là object {name, settings, entities} đúng dạng Editor.
  async function importWholesale(api, scene, materials) {
    const out = { mode: 'wholesale', materialsCreated: 0, entities: 0, errors: [] };
    const rt = api.realtime && api.realtime.scenes && api.realtime.scenes.current;
    if (!rt || typeof rt.submitOp !== 'function') {
      out.errors.push('không có realtime.scenes.current.submitOp — Editor API này không hỗ trợ wholesale');
      return out;
    }
    // guard: chỉ ghi vào scene trống (mặc định chỉ có Root), tránh xóa nhầm map
    const cur = rt.data;
    const curCount = cur && cur.entities ? Object.keys(cur.entities).length : 0;
    if (curCount > 1 && !global.HUTT_FORCE) {
      out.errors.push('scene hiện tại đã có ' + curCount + ' entity — từ chối ghi đè (xóa map cũ trước, hoặc gán window.HUTT_FORCE = 1)');
      return out;
    }
    const mat = await createMaterials(api, materials);
    out.materialsCreated = mat.created;
    out.errors.push(...mat.errors);
    const { doc, remapped, missing } = remapSceneMaterials(scene, mat.remap);
    out.materialsRemapped = remapped;
    if (missing) out.errors.push('materialAssets chưa remap được: ' + missing);
    out.entities = Object.keys(doc.entities).length;
    rt.submitOp({ p: [], oi: doc });
    await new Promise((resolve) => {
      try {
        if (typeof rt.whenNothingPending === 'function') rt.whenNothingPending(resolve);
        else resolve();
      } catch (e) { resolve(); }
    });
    return out;
  }

  // --- fallback: dựng từng entity (đường B cũ, đọc file scenes-editor/) -------
  async function importEntities(api, scene, materials) {
    const out = { mode: 'entities', materialsCreated: 0, entitiesCreated: 0, renders: 0, lights: 0, cameras: 0, errors: [] };
    const mat = await createMaterials(api, materials);
    out.materialsCreated = mat.created;
    out.errors.push(...mat.errors);
    const guidToEntity = {};
    const ordered = Object.values(scene.entities).sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0));
    for (const src of ordered) {
      try {
        const parent = src.parent ? guidToEntity[src.parent] : null;
        const ent = api.entities.create({ name: src.name, parent: parent || undefined });
        guidToEntity[src.resource_id] = ent;
        ent.set('position', src.position);
        ent.set('rotation', src.rotation);
        ent.set('scale', src.scale);
        if (src.tags && src.tags.length) { try { ent.set('tags', src.tags); } catch (e) { /* không bắt buộc */ } }
        const comp = src.components || {};
        if (comp.render) {
          const matIds = (comp.render.materialAssets || []).map((id) => mat.remap['id:' + id]).filter((x) => x !== undefined);
          ent.addComponent('render', { type: comp.render.type, materialAssets: matIds,
            castShadows: !!comp.render.castShadows, receiveShadows: comp.render.receiveShadows !== false,
            layers: comp.render.layers, isStatic: !!comp.render.isStatic, batchGroupId: comp.render.batchGroupId });
          out.renders++;
        }
        if (comp.light) { ent.addComponent('light', comp.light); out.lights++; }
        if (comp.camera) { ent.addComponent('camera', comp.camera); out.cameras++; }
        out.entitiesCreated++;
      } catch (e) {
        out.errors.push('entity ' + src.name + ': ' + (e && e.message ? e.message : e));
      }
    }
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
      try { api.settings.scene.set(path, value); } catch (e) { out.errors.push('settings.set ' + path + ': ' + e.message); }
    }
    return out;
  }

  // --- entry --------------------------------------------------------------------
  async function runInBrowser(map) {
    const ed = global.editor;
    if (!ed) { log('LỖI: không thấy `editor` — chạy script trong tab PlayCanvas Editor (DevTools console hoặc Violentmonkey @grant none).'); return null; }
    const g = (ed.api && ed.api.globals) || {};
    const api = {
      realtime: g.realtime || null,
      assets: g.assets || ed.assets,
      entities: g.entities || ed.entities,
      settings: ed.settings,
    };
    let data;
    if (global.HUTT_EDITOR_SCENE && global.HUTT_MATERIALS) {
      log('Dùng scene JSON đã dán vào window.HUTT_EDITOR_SCENE.');
      data = { scene: global.HUTT_EDITOR_SCENE, materials: global.HUTT_MATERIALS };
    } else if (SCENE_BASE_URL) {
      log('Tải scene từ ' + SCENE_BASE_URL + ' ...');
      data = await fetchScene(map);
    } else {
      log('LỖI: chưa có dữ liệu. Gán window.HUTT_EDITOR_SCENE + window.HUTT_MATERIALS, hoặc sửa SCENE_BASE_URL.');
      return null;
    }
    log('Import map ' + map + ': ' + Object.keys(data.scene.entities).length + ' entity, ' + data.materials.length + ' material ...');
    const mode = global.HUTT_IMPORT_MODE || 'wholesale';
    let out;
    if (mode === 'entities') out = await importEntities(api, data.scene, data.materials);
    else {
      out = await importWholesale(api, data.scene, data.materials);
      if (out.errors.length && out.entities === 0 && mode !== 'entities') {
        log('Wholesale thất bại, fallback sang dựng từng entity ...');
        out = await importEntities(api, data.scene, data.materials);
      }
    }
    log('XONG (' + out.mode + '): material=' + out.materialsCreated +
      ' entity=' + (out.entities || out.entitiesCreated) +
      ' lỗi=' + out.errors.length);
    out.errors.slice(0, 10).forEach((e) => log('LỖI: ' + e));
    return out;
  }

  // --- userscript v2.1: chờ editor load rồi tự chạy + nút nổi chạy lại ---
  global.HUTT_FORCE = 1; // user đã chọn thay toàn bộ scene
  function huttStatus(msg) {
    try {
      var el = document.getElementById('hutt-import-status');
      if (!el) {
        el = document.createElement('div');
        el.id = 'hutt-import-status';
        el.style.cssText = 'position:fixed;top:8px;right:8px;z-index:99999;background:#1a1a2e;color:#fff;font:12px sans-serif;padding:8px 10px;border-radius:8px;max-width:320px;box-shadow:0 2px 12px rgba(0,0,0,.5)';
        document.body.appendChild(el);
      }
      el.textContent = '[HUTT] ' + msg;
      console.log('[HUTT-EditorScene] ' + msg);
    } catch (e) { /* ignore */ }
  }
  function huttButtons() {
    try {
      if (document.getElementById('hutt-import-btn')) return;
      var wrap = document.createElement('div');
      wrap.id = 'hutt-import-btn';
      wrap.style.cssText = 'position:fixed;top:52px;right:8px;z-index:99999;display:flex;flex-direction:column;gap:6px';
      [['🌨 Import Băng Nguyên', 'bang-nguyen'], ['⛰ Import Hoa Sơn', 'hoa-son']].forEach(function (pair) {
        var b = document.createElement('button');
        b.textContent = pair[0];
        b.style.cssText = 'background:#0f7bff;color:#fff;border:0;border-radius:8px;padding:8px 12px;font:13px sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        b.onclick = function () { huttStatus('Đang import ' + pair[1] + ' ...'); runInBrowser(pair[1]).then(function (o) { huttStatus(o ? ('XONG ' + o.mode + ': material=' + o.materialsCreated + ' entity=' + (o.entities || o.entitiesCreated) + ' lỗi=' + o.errors.length) : 'Import trả về null — xem console'); }); };
        wrap.appendChild(b);
      });
      document.body.appendChild(wrap);
    } catch (e) { /* ignore */ }
  }
  function huttWaitAndRun() {
    var tries = 0;
    huttStatus('Đang chờ PlayCanvas Editor load ...');
    huttButtons();
    var timer = setInterval(function () {
      tries++;
      if (typeof window !== 'undefined' && window.editor && window.editor.api) {
        clearInterval(timer);
        huttStatus('Editor đã load — đang import Băng Nguyên từ GitHub Pages ...');
        runInBrowser(global.HUTT_MAP || 'bang-nguyen').then(function (o) {
          huttStatus(o ? ('XONG ' + o.mode + ': material=' + o.materialsCreated + ' entity=' + (o.entities || o.entitiesCreated) + ' lỗi=' + o.errors.length + ' — kiểm Hierarchy') : 'Import trả về null — xem console');
        });
      } else if (tries > 120) { clearInterval(timer); huttStatus('Hết 60 s vẫn chưa thấy window.editor — bấm nút Import khi Editor load xong.'); }
    }, 500);
  }
  if (typeof window !== 'undefined') { huttWaitAndRun(); }

  // export cho Node test
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { importWholesale, importEntities, createMaterials, remapSceneMaterials, fetchScene, SCENE_BASE_URL };
  }
  global.HUTT_EDITOR_SCENE_IMPORT = { importWholesale, importEntities, runInBrowser, logs };
})(typeof window !== 'undefined' ? window : globalThis);
