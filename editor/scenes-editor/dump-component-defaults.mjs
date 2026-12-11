// dump-component-defaults.mjs
// Chạy test/dump-defaults.html trong headless Chromium, lấy default thật của
// component render/light/camera từ Engine 2.24.4, ghi ra defaults.json.
// Chạy: node editor/scenes-editor/dump-component-defaults.mjs
import { chromium } from '/home/hatch/.mp-probe/node_modules/playwright-core/index.mjs';
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client/editor/scenes-editor';
const VENDOR = '/home/hatch/workspace/hutt-raylib/playcanvas-client/test/vendor/playcanvas.min.js';
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, p === '/' ? 'test/dump-defaults.html' : p);
  if (!existsSync(file) || !file.startsWith(ROOT) || extname(file) === '') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
});
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
const page = await ctx.newPage();
await page.route('https://cdn.jsdelivr.net/npm/playcanvas@2.24.4/build/playcanvas.min.js',
  (r) => r.fulfill({ path: VENDOR, contentType: 'text/javascript' }));
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${port}/test/dump-defaults.html`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.__defaults && window.__defaults.done, null, { timeout: 60000 });
const d = await page.evaluate(() => window.__defaults);
await browser.close();
server.close();
if (errors.length) console.log('PAGE ERRORS:', errors);
if (d.errors.length) console.log('DUMP ERRORS:', d.errors);
delete d.done; delete d.errors;
writeFileSync(join(ROOT, 'defaults.json'), JSON.stringify(d, null, 2) + '\n');
console.log('render:', JSON.stringify(d.render));
console.log('light:', JSON.stringify(d.light));
console.log('camera:', JSON.stringify(d.camera));
console.log('wrote defaults.json');
