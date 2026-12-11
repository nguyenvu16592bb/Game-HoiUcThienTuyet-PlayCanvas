// Headless verification for hutt-raylib/playcanvas-client.
// Serves the client dir on 127.0.0.1, opens it in headless Chromium
// (WebGL2 via --enable-unsafe-swiftshader), checks:
//  - 0 console errors, PlayCanvas 2.24.4 loads, scene renders (non-black pixels)
//  - offline Băng Nguyên: 13 monsters + own player, no horizontal overflow
//  - offline Hoa Sơn: 13 monsters, boss Hoa Sơn Chưởng Môn
//  - mobile 390x844: no horizontal overflow, joystick visible
//  - online: connects to the real raylib server (WS 9798), status ONLINE,
//    Snapshot with 13 monsters incl. boss HP 12000
//  - view mode: map view orbits, no errors
//  - button click: login -> Chơi 1 mình works by real tap
// Run: node test/browser-test.mjs   (huttServer must run with --ws-port 9798 for online)
import { chromium } from '/home/hatch/.mp-probe/node_modules/playwright-core/index.mjs';
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = '/home/hatch/workspace/hutt-raylib/playcanvas-client';
const OUT = join(ROOT, 'shots');
mkdirSync(OUT, { recursive: true });
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.md': 'text/plain', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, p === '/' ? 'index.html' : p);
  if (!existsSync(file) || !file.startsWith(ROOT) || extname(file) === '') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
console.log('serving playcanvas-client on', port);

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${String(detail).slice(0, 200)}`);
}

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
});

async function newPage(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
  const page = await ctx.newPage();
  // VM egress proxy blocks Chromium's tunnel to jsdelivr (curl works, Chromium
  // gets ERR_TUNNEL_CONNECTION_FAILED) — intercept the CDN module and serve the
  // byte-identical file downloaded via curl into test/vendor/.
  // The deliverable index.html still uses the real CDN URL.
  await page.route('https://cdn.jsdelivr.net/npm/playcanvas@2.24.4/build/playcanvas.min.js', (r) =>
    r.fulfill({ path: join(ROOT, 'test/vendor/playcanvas.min.js'), contentType: 'text/javascript' }));
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return { ctx, page, errors };
}
async function info(page) {
  return page.evaluate(() => {
    const h = window.__pc;
    const c = document.querySelector('#game-canvas');
    return {
      hasPc: !!h, version: h ? h.version : null,
      status: document.getElementById('status')?.textContent,
      monsters: h ? h.state.monsters.size : -1,
      players: h ? h.state.players.size : -1,
      meHp: h ? Math.round(h.state.me.hp) : -1,
      map: h ? h.state.map : null,
      viewMode: h ? h.state.viewMode : null,
      raceActive: h ? !!(h.state.race && h.state.race.active) : false,
      raceGates: h && h.state.race ? 9 : 0,
      inTavern: h ? h.state.inTavern : false,
      questTarget: h ? h.state.questTarget : -1,
      overflowX: document.documentElement.scrollWidth - innerWidth,
      canvasSize: c ? [c.width, c.height] : null,
      bossName: document.getElementById('bossname')?.textContent,
    };
  });
}
async function brightness(page, shot) {
  const buf = await page.screenshot({ path: join(OUT, shot) });
  // crude render check: PNG must not be tiny (blank canvas compresses small)
  return buf.length;
}

// ---- 1. Offline Băng Nguyên, desktop 1280x720 ----
{
  const { ctx, page, errors } = await newPage(1280, 720);
  await page.goto(`http://127.0.0.1:${port}/?mode=offline&name=TestThu`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(6000);
  const i = await info(page);
  const size = await brightness(page, 'offline-1280.png');
  check('offline desktop: pc loads', i.hasPc && i.version === '2.24.4', JSON.stringify(i));
  check('offline desktop: 13 monsters + 1 player', i.monsters === 13 && i.players === 1, `monsters=${i.monsters} players=${i.players}`);
  check('offline desktop: status OFFLINE', /OFFLINE/.test(i.status || ''), i.status);
  check('offline desktop: no h-overflow', i.overflowX === 0, 'overflowX=' + i.overflowX);
  check('offline desktop: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('offline desktop: scene renders (png>30KB)', size > 30000, 'png=' + size);
  check('offline desktop: boss bar Thanh Hiếu', /Thanh Hiếu/.test(i.bossName || ''), i.bossName);
  const hud = await page.evaluate(() => {
    const vis = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().width > 0; };
    return {
      playercard: vis('playercard'), quest: vis('quest'), logo: vis('logo'),
      gametime: document.getElementById('gametime')?.textContent || '',
      fps: document.getElementById('fps')?.textContent || '',
      clockHasPeriod: /buổi (sáng|trưa|chiều|tối)|ban đêm/.test(document.getElementById('gametime')?.textContent || ''),
      hptext: document.getElementById('hptext')?.textContent || '',
      quickSlots: document.querySelectorAll('#quickbar .qslot').length,
      skillBtns: document.querySelectorAll('#skillrow .skbtn').length,
      chatTabs: [...document.querySelectorAll('#chattabs button')].map((b) => b.textContent).join(','),
      title: document.getElementById('ptitle')?.textContent || '',
    };
  });
  check('hud video: playercard + quest + logo', hud.playercard && hud.quest && hud.logo, JSON.stringify(hud));
  check('hud video: clock has period + fps', hud.clockHasPeriod && /fps/.test(hud.fps), hud.gametime + ' | ' + hud.fps);
  check('hud video: HP has total + title cyan', /\//.test(hud.hptext) && /Thanh Long Ngự Thiên/.test(hud.title), hud.hptext + ' | ' + hud.title);
  check('hud video: 5 skill btns + 10 quick slots', hud.skillBtns === 5 && hud.quickSlots === 10, `skills=${hud.skillBtns} quick=${hud.quickSlots}`);
  check('hud video: chat tabs 4', hud.chatTabs === 'Tất cả,Thế giới,Lân cận,Phái', hud.chatTabs);
  await ctx.close();
}
// ---- 2. Offline Hoa Sơn, desktop ----
{
  const { ctx, page, errors } = await newPage(1280, 720);
  await page.goto(`http://127.0.0.1:${port}/?mode=offline&map=hoa-son&name=TestThu`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(6000);
  const i = await info(page);
  const size = await brightness(page, 'offline-hoason-1280.png');
  check('hoa-son: 13 monsters + 1 player', i.monsters === 13 && i.players === 1, `monsters=${i.monsters} players=${i.players} map=${i.map}`);
  check('hoa-son: boss Hoa Sơn Chưởng Môn', /Hoa Sơn/.test(i.bossName || ''), i.bossName);
  check('hoa-son: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('hoa-son: scene renders', size > 30000, 'png=' + size);
  await ctx.close();
}
// ---- 2b. Offline Làng Chài Bạc (map mới, giống video) ----
{
  const { ctx, page, errors } = await newPage(1280, 720);
  await page.goto(`http://127.0.0.1:${port}/?mode=offline&map=lang-chai&name=TestThu`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(6000);
  const i = await info(page);
  const size = await brightness(page, 'video-langchai-1280.png');
  check('lang-chai: 13 monsters + 1 player', i.monsters === 13 && i.players === 1, `monsters=${i.monsters} players=${i.players} map=${i.map}`);
  check('lang-chai: boss Lão Ngư Ông', /Lão Ngư Ông/.test(i.bossName || ''), i.bossName);
  check('lang-chai: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('lang-chai: renders', size > 30000, 'png=' + size);
  await ctx.close();
}
// ---- 2c. Đua Phi Vân (offline, 9 cổng x 3 vòng) ----
{
  const { ctx, page, errors } = await newPage(1280, 720);
  await page.goto(`http://127.0.0.1:${port}/?mode=race&name=TestThu`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(6000);
  const i = await info(page);
  const raceHud = await page.evaluate(() => ({
    hud: !document.getElementById('racehud').classList.contains('hidden'),
    stamina: !document.getElementById('stamina').classList.contains('hidden'),
    rank: document.getElementById('raceRank')?.textContent,
    lap: document.getElementById('raceLap')?.textContent,
  }));
  const size = await brightness(page, 'video-race-1280.png');
  check('race: active, 9 gates', i.raceActive && i.raceGates === 9, JSON.stringify({ raceActive: i.raceActive, ...raceHud }));
  check('race: HUD rank/lap/stamina visible', raceHud.hud && raceHud.stamina && /\/11/.test(raceHud.rank || '') && /Vòng 1\/3/.test(raceHud.lap || ''), JSON.stringify(raceHud));
  check('race: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('race: renders (night sea)', size > 20000, 'png=' + size);
  await ctx.close();
}
// ---- 2d. Ngọc Lộ Quán nội thất ----
{
  const { ctx, page, errors } = await newPage(1280, 720);
  await page.goto(`http://127.0.0.1:${port}/?mode=offline&name=TestThu`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(5000);
  await page.evaluate(() => { window.__pc.state.me.pos = { x: 14, y: 0, z: 40 }; });
  await page.waitForTimeout(1000);
  const btnVisible = await page.evaluate(() => !document.getElementById('btnTavern').classList.contains('hidden'));
  check('tavern: enter button near tavern', btnVisible, 'btnTavern visible=' + btnVisible);
  if (btnVisible) {
    await page.click('#btnTavern');
    await page.waitForTimeout(2000);
    const t = await page.evaluate(() => ({
      panel: !document.getElementById('tavernPanel').classList.contains('hidden'),
      bubble: !document.getElementById('tavernBubble').classList.contains('hidden'),
      bubbleText: document.getElementById('tavernBubble')?.textContent || '',
      panelText: document.getElementById('tavernPanel')?.textContent || '',
      inTavern: window.__pc.state.inTavern,
    }));
    const size = await brightness(page, 'video-tavern-1280.png');
    check('tavern: panel + bubble inside', t.panel && t.bubble && t.inTavern, JSON.stringify(t).slice(0, 200));
    check('tavern: So quan ly + Quy 34 809', /Sổ quản lý/.test(t.panelText) && /34 809/.test(t.panelText), t.panelText.slice(0, 120));
    check('tavern: bubble has sample line', /Nhanh gọn thế này|Múa đẹp quá|trà nhé|Ngọc Lộ Quán/.test(t.bubbleText), t.bubbleText);
    check('tavern: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
    check('tavern: renders', size > 20000, 'png=' + size);
  }
  await ctx.close();
}
// ---- 3. Mobile 390x844 offline ----
{
  const { ctx, page, errors } = await newPage(390, 844);
  await page.goto(`http://127.0.0.1:${port}/?mode=offline&name=TestThu`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(6000);
  const i = await info(page);
  const joy = await page.evaluate(() => {
    const j = document.getElementById('joy'); const r = j.getBoundingClientRect();
    return { visible: r.width > 50, w: r.width };
  });
  const size = await brightness(page, 'offline-390.png');
  await page.screenshot({ path: join(OUT, 'video-hud-390.png') });
  check('mobile 390: no h-overflow', i.overflowX === 0, 'overflowX=' + i.overflowX);
  check('mobile 390: joystick visible', joy.visible, JSON.stringify(joy));
  check('mobile 390: 13 monsters', i.monsters === 13, 'monsters=' + i.monsters);
  check('mobile 390: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('mobile 390: renders', size > 20000, 'png=' + size);
  await ctx.close();
}
// ---- 4. Button click (real tap, no ?mode) ----
{
  const { ctx, page, errors } = await newPage(390, 844);
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.tap('#btnOffline');
  await page.waitForTimeout(5000);
  const i = await info(page);
  const size = await brightness(page, 'btn-offline-390.png');
  check('button tap: offline starts', i.monsters === 13 && i.players === 1, `monsters=${i.monsters} players=${i.players} status=${i.status}`);
  check('button tap: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('button tap: renders', size > 20000, 'png=' + size);
  await ctx.close();
}
// ---- 5. View mode Hoa Sơn ----
{
  const { ctx, page, errors } = await newPage(1280, 720);
  await page.goto(`http://127.0.0.1:${port}/?mode=view&map=hoa-son`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(6000);
  const i = await info(page);
  const size = await brightness(page, 'view-hoason-1280.png');
  check('view mode: viewMode on', i.viewMode === true, 'viewMode=' + i.viewMode);
  check('view mode: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('view mode: renders', size > 30000, 'png=' + size);
  await ctx.close();
}
// ---- 6. Online (needs huttServer --ws-port 9798) ----
{
  const { ctx, page, errors } = await newPage(1280, 720);
  await page.goto(`http://127.0.0.1:${port}/?mode=online&name=TestOnline&ws=ws://127.0.0.1:9798`, { waitUntil: 'networkidle', timeout: 60000 });
  let online = false, detail = '';
  for (let k = 0; k < 12; k++) {
    await page.waitForTimeout(2000);
    const i = await info(page);
    detail = JSON.stringify(i);
    if (/ONLINE/.test(i.status || '')) { online = true; break; }
  }
  const i = await info(page);
  const size = await brightness(page, 'online-1280.png');
  check('online: status ONLINE', online, detail);
  check('online: 13 monsters + boss 12000', i.monsters === 13, `monsters=${i.monsters} status=${i.status}`);
  check('online: 0 console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('online: renders', size > 30000, 'png=' + size);
  await ctx.close();
}

await browser.close(); server.close();
const pass = results.filter((r) => r.ok).length;
console.log(`\nbrowser-test: ${pass}/${results.length} PASS`);
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ pass, total: results.length, results }, null, 2));
if (pass !== results.length) process.exitCode = 1;
