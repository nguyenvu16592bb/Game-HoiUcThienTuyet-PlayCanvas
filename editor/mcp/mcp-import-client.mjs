// mcp-import-client.mjs — import map vào PlayCanvas Editor qua MCP Server (đường D).
//
// Cách nó hoạt động (không cần DevTools, không cần dán JSON, không cần token):
//   MCP client (script này) --JSON-RPC/stdin--> npx @playcanvas/editor-mcp-server
//        --WebSocket :52000--> PlayCanvas Editor đang mở trên trình duyệt
//   Editor phải đang mở scene trống 2699619 + đã bấm nút MCP -> CONNECT.
//   Chạy trên MÁY TÍNH (Node >= 22.18), không chạy được trên điện thoại:
//   điện thoại không chạy được npx + MCP server local.
//
// Thứ tự gọi tool (bắt buộc):
//   1. initialize + tools/list (kiểm server + Editor đã nối)
//   2. tools/call create_assets   <- mcp/<map>/<map>.create-assets.json (26/31 material)
//   3. remap id tạm 1001+ -> id thật do Editor cấp (dùng remap-material-ids.mjs)
//   4. tools/call create_entities <- mcp/<map>/<map>.create-entities.json (632/570 entity)
//   5. tools/call modify_scene_settings <- mcp/<map>/<map>.scene-settings.json
//
// Dùng:
//   node editor/mcp/mcp-import-client.mjs --map bang-nguyen --dry-run   # kiểm sequence + remap với MCP server GIẢ, không cần Editor thật
//   node editor/mcp/mcp-import-client.mjs --map bang-nguyen              # chạy thật (cần Editor đang mở + MCP CONNECT)
//   node editor/mcp/mcp-import-client.mjs --map hoa-son --base https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/mcp
// Mặc định payload lấy từ GitHub Pages (đã live 200); dùng --local để lấy file local.
// KHÔNG tự tạo token, KHÔNG đăng nhập PlayCanvas, KHÔNG tạo tài khoản.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

// Remap nội bộ (không require remap-material-ids.mjs: file đó chạy code
// top-level khi require và đọc nhầm argv thành tên file). Logic giống hệt:
// id tạm -> tên mat-<id> -> id thật theo tên.
function remap(entitiesPayload, assetsOutput) {
  const byName = new Map();
  const list = Array.isArray(assetsOutput) ? assetsOutput : assetsOutput.assets || [];
  for (const a of list) if (a && a.name !== undefined && a.id !== undefined) byName.set(a.name, a.id);
  let replaced = 0; const missing = new Set();
  const walk = (e) => {
    const ra = e?.components?.render?.materialAssets;
    if (Array.isArray(ra)) {
      e.components.render.materialAssets = ra.map((tmpId) => {
        const name = `mat-${tmpId}`;
        if (byName.has(name)) { replaced++; return byName.get(name); }
        missing.add(name); return tmpId;
      });
    }
    (e.children || []).forEach(walk);
  };
  for (const { entity } of entitiesPayload.entities || []) walk(entity);
  return { replaced, missing: [...missing] };
}

const args = process.argv.slice(2);
const map = (args.find((a) => a.startsWith('--map='))?.slice(6) || args[args.indexOf('--map') + 1] || 'bang-nguyen');
const dryRun = args.includes('--dry-run');
const useLocal = args.includes('--local');
const base = args.find((a) => a.startsWith('--base='))?.slice(7) ||
  'https://nguyenvu16592bb.github.io/Game-HoiUcThienTuyet-PlayCanvas/editor/mcp';

async function loadPayload(name) {
  if (useLocal) return JSON.parse(readFileSync(join(HERE, map, `${map}.${name}.json`), 'utf8'));
  const url = `${base}/${map}/${map}.${name}.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`tải ${name} FAIL HTTP ${res.status} — ${url}`);
  return res.json();
}

// --- JSON-RPC 2.0 qua stdin/stdout của MCP server (newline-delimited) ---
class McpStdio {
  constructor(proc) {
    this.proc = proc; this.id = 0; this.pending = new Map(); this.buf = '';
    proc.stdout.on('data', (d) => {
      this.buf += d.toString();
      let i; while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1);
        if (!line) continue;
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id); this.pending.delete(msg.id);
          msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
        }
      }
    });
    proc.stderr.on('data', (d) => process.stderr.write('[mcp-server] ' + d));
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout ' + method)); } }, 120000);
    });
  }
  async callTool(name, argsObj) {
    const r = await this.send('tools/call', { name, arguments: argsObj });
    const text = (r.content || []).map((c) => c.text || '').join('\n');
    if (r.isError) throw new Error(`tool ${name} lỗi: ${text.slice(0, 300)}`);
    return { raw: r, text };
  }
}

// MCP server GIẢ cho --dry-run: trả initialize/tools/list + id giả 9001+ cho create_assets,
// đếm số entity nhận được ở create_entities — kiểm đúng sequence + remap mà không cần Editor.
const FAKE_SERVER = `
const rl = require('readline').createInterface({ input: process.stdin });
let nextId = 9001;
rl.on('line', (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n');
  if (m.method === 'initialize') return reply({ protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 'fake-pc-mcp', version: '0.0.0' } });
  if (m.method === 'tools/list') return reply({ tools: [{ name: 'create_assets' }, { name: 'create_entities' }, { name: 'modify_scene_settings' }] });
  if (m.method === 'tools/call') {
    const { name, arguments: a } = m.params;
    if (name === 'create_assets') {
      const out = a.assets.map((x) => ({ id: nextId++, name: x.options?.name || x.name, type: x.type }));
      return reply({ content: [{ type: 'text', text: JSON.stringify(out) }] });
    }
    if (name === 'create_entities') {
      const count = JSON.stringify(a).split('"name"').length - 1;
      return reply({ content: [{ type: 'text', text: JSON.stringify({ created: count }) }] });
    }
    return reply({ content: [{ type: 'text', text: JSON.stringify({ ok: true }) }] });
  }
  reply({});
});
`;

async function main() {
  console.log(`MCP import ${map} — ${dryRun ? 'DRY-RUN (server giả)' : 'THẬT (cần Editor mở + MCP CONNECT)'}`);
  const assets = await loadPayload('create-assets');
  const entities = await loadPayload('create-entities');
  const settings = await loadPayload('scene-settings');
  console.log(`  payload: ${assets.assets.length} material, ${JSON.stringify(entities).split('"name"').length - 1} entity-name, settings ${Object.keys(settings.settings || {}).join(',')}`);

  const proc = dryRun
    ? spawn(process.execPath, ['-e', FAKE_SERVER], { stdio: ['pipe', 'pipe', 'pipe'] })
    : spawn('npx', ['-y', '@playcanvas/editor-mcp-server'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const mcp = new McpStdio(proc);

  await mcp.send('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'hutt-mcp-import', version: '1.0.0' } });
  await mcp.send('notifications/initialized');
  const tools = await mcp.send('tools/list');
  const names = (tools.tools || []).map((t) => t.name);
  for (const t of ['create_assets', 'create_entities', 'modify_scene_settings']) {
    if (!names.includes(t)) throw new Error(`MCP server thiếu tool ${t} (có: ${names.join(',')}) — Editor đã CONNECT chưa?`);
  }
  console.log('  MCP OK, tools đủ: create_assets/create_entities/modify_scene_settings');

  // 2. create_assets -> ghi id thật
  const rAssets = await mcp.callTool('create_assets', assets);
  let created;
  try { created = JSON.parse(rAssets.text); } catch { created = rAssets.text; }
  console.log(`  create_assets xong: ${Array.isArray(created) ? created.length : '?'} asset — ${JSON.stringify(created).slice(0, 200)}`);

  // 3. remap id tạm -> id thật (ghi vào bản copy, không sửa file gốc)
  const entCopy = JSON.parse(JSON.stringify(entities));
  const remapped = remap(entCopy, Array.isArray(created) ? created : []);  console.log(`  remap material: ${JSON.stringify(remapped).slice(0, 200)}`);

  // 4. create_entities + 5. modify_scene_settings
  const rEnt = await mcp.callTool('create_entities', entCopy);
  console.log(`  create_entities xong: ${rEnt.text.slice(0, 200)}`);
  const rSet = await mcp.callTool('modify_scene_settings', settings);
  console.log(`  modify_scene_settings xong: ${rSet.text.slice(0, 200)}`);

  try { proc.stdin.end(); } catch { /* ignore */ }
  proc.kill();
  console.log('XONG MCP import ' + map + (dryRun ? ' (dry-run — chưa chạm Editor thật)' : ' — kiểm Hierarchy trong Editor'));
  process.exit(0); // thoát hẳn: pipe stdio của MCP server giữ event loop sống
}
main().catch((e) => { console.error('FAIL: ' + e.message); process.exit(1); });
