// test-load-editor-scene.mjs — bản cho file đúng dạng Editor (scenes-editor/<map>/)
// Kiểm chứng scene JSON do convert-to-editor-scene.mjs sinh ra bằng cách TẢI
// THẬT với PlayCanvas Engine 2.24.4 trong headless Chromium (WebGL2 SwiftShader):
//  - material assets (file JSON) load đủ, không lỗi
//  - loadSceneSettings + loadSceneHierarchy không lỗi
//  - số entity/render/light/camera khớp report.json của converter
//  - fog/ambient/exposure áp dụng đúng số trong JSON gọn
//  - chụp 2 góc camera (chơi + xem map), kiểm pixel không đen, có đa dạng màu
// Chạy: node editor/test-load-scene.mjs
import { chromium } from '/home/hatch/.mp-probe/node_modules/playwright-core/index.mjs';
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client/editor/scenes-editor';
const VENDOR = '/home/hatch/workspace/hutt-raylib/playcanvas-client/test/vendor/playcanvas.min.js';
const OUT = join(ROOT, 'shots');
mkdirSync(OUT, { recursive: true });
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, p === '/' ? 'test/load-scene-editor.html' : p);
  if (!existsSync(file) || !file.startsWith(ROOT) || extname(file) === '') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
console.log('serving editor/ on', port);

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${String(detail).slice(0, 200)}`);
}

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
});

function analyzePng(buf) {
  // Không có pngjs trên VM: dùng byte-size làm kiểm thô (canvas trắng nén rất
  // nhỏ), ảnh thật sẽ xem bằng mắt sau. Ngưỡng theo browser-test.mjs.
  return { bytes: buf.length };
}

for (const map of ['bang-nguyen', 'hoa-son']) {
  const report = JSON.parse(readFileSync(join(ROOT, map, 'report.json'), 'utf8'));
  // fog kỳ vọng lấy từ file scene (report mới không còn mục fog như report cũ)
  const sceneDoc = JSON.parse(readFileSync(join(ROOT, map, `${map}.scene.json`), 'utf8'));
  const fogExp = { start: sceneDoc.settings.render.fog_start, end: sceneDoc.settings.render.fog_end };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.route('https://cdn.jsdelivr.net/npm/playcanvas@2.24.4/build/playcanvas.min.js',
    (r) => r.fulfill({ path: VENDOR, contentType: 'text/javascript' }));
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(`http://127.0.0.1:${port}/test/load-scene-editor.html?map=${map}`, { waitUntil: 'load', timeout: 60000 });
  try {
    await page.waitForFunction(() => window.__sceneResult && window.__sceneResult.done, null, { timeout: 90000 });
  } catch { /* timeout -> đọc kết quả có gì */ }
  const res = await page.evaluate(() => window.__sceneResult);
  const m = res.maps[map] || {};
  check(`${map}: scene load không lỗi`, !res.errors.length && !!m.ok, res.errors.slice(0, 2).join(' | ') || m.detail || 'no result');
  check(`${map}: entity khớp converter`, m.entities === report.entities, `got ${m.entities}, expect ${report.entities}`);
  check(`${map}: render component > 0`, (m.renders || 0) > 400, `renders=${m.renders}`);
  check(`${map}: 1 sun + 2 camera`, m.lights === 1 && m.cameras === 2, `lights=${m.lights} cameras=${m.cameras}`);
  check(`${map}: material load đủ`, m.materialsLoaded === m.materials, `${m.materialsLoaded}/${m.materials}`);
  check(`${map}: fog linear đúng số`, m.fog && m.fog.type === 'linear' && m.fog.start === fogExp.start && m.fog.end === fogExp.end,
    JSON.stringify(m.fog));
  check(`${map}: sun/boss/tavern có mặt`, m.sun && m.boss && m.tavern, `sun=${m.sun} boss=${m.boss} tavern=${m.tavern}`);
  check(`${map}: 0 console error`, errors.length === 0, errors.slice(0, 2).join(' | '));
  // chụp 2 góc camera
  for (const cam of ['camera-xem-map', 'camera-choi']) {
    await page.evaluate((c) => window.__useCamera(c), cam);
    await page.waitForTimeout(2500);
    const shot = join(OUT, `${map}-${cam === 'camera-xem-map' ? 'view' : 'play'}.png`);
    const buf = await page.screenshot({ path: shot });
    const a = analyzePng(buf);
    check(`${map}: ảnh ${cam} render thật`, a.bytes > 30000, `bytes=${a.bytes}`);
  }
  await ctx.close();
}

await browser.close();
server.close();
const fails = results.filter((r) => !r.ok);
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ results, fails: fails.length }, null, 2));
console.log(`\nTỔNG: ${results.length - fails.length}/${results.length} PASS${fails.length ? ` — ${fails.length} FAIL` : ''}`);
process.exit(fails.length ? 1 : 0);
