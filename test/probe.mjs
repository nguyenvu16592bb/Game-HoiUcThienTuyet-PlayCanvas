// Probe: does pc.Application work in playcanvas 2.24.4 UMD build?
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { chromium } from '/home/hatch/.mp-probe/node_modules/playwright-core/index.mjs';

const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client';
const server = http.createServer((req, res) => {
  if (req.url === '/pc.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); createReadStream(ROOT + '/test/vendor/playcanvas.min.js').pipe(res); return; }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(`<!DOCTYPE html><html><body><canvas id="c" width="640" height="360"></canvas>
<script src="/pc.js"></script><script>
window.__probe = { hasPc: typeof pc !== 'undefined', keys: [] };
try {
  const canvas = document.getElementById('c');
  const app = new pc.Application(canvas, {});
  window.__probe.appOk = true;
  app.scene.ambientLight = new pc.Color(0.6, 0.7, 0.8);
  const box = new pc.Entity('box');
  box.addComponent('model', { type: 'box' });
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(1, 0, 0); mat.update();
  box.model.material = mat;
  box.setLocalPosition(0, 0, 0);
  app.root.addChild(box);
  const cam = new pc.Entity('cam');
  cam.addComponent('camera', { fov: 58, nearClip: 0.1, farClip: 400, clearColor: new pc.Color(0.75, 0.85, 0.93) });
  cam.setLocalPosition(0, 2, 5); cam.lookAt(0, 0, 0);
  app.root.addChild(cam);
  const light = new pc.Entity('sun');
  light.addComponent('light', { type: 'directional', color: new pc.Color(1, 0.95, 0.85), intensity: 1.5, castShadows: true });
  light.setLocalEulerAngles(45, 30, 0);
  app.root.addChild(light);
  app.start();
  window.__probe.started = true;
  // texture from canvas?
  try {
    const tc = document.createElement('canvas'); tc.width = tc.height = 64;
    const g = tc.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 64, 64);
    const tex = new pc.Texture(app.graphicsDevice, { width: 64, height: 64, format: pc.PIXELFORMAT_R8_G8_B8_A8 });
    tex.setSource(tc);
    const m2 = new pc.StandardMaterial(); m2.diffuseMap = tex; m2.update();
    window.__probe.texOk = true;
  } catch (e) { window.__probe.texErr = String(e); }
  // particle system?
  window.__probe.hasParticleSystem = typeof pc.ParticleSystemComponent !== 'undefined';
  window.__probe.hasElement = !!pc.ElementComponent;
} catch (e) { window.__probe.err = String(e && e.stack || e); }
</script></body></html>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(3000);
console.log(JSON.stringify(await page.evaluate(() => window.__probe), null, 1));
console.log('ERRORS:', JSON.stringify(errs.slice(0, 5)));
await page.screenshot({ path: ROOT + '/shots/probe.png' });
await browser.close(); server.close();
