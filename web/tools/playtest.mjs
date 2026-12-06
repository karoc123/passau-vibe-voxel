// A play session for agents as test players (.claude/skills/spieltest): a host on the real data, a vite dev server and
// one browser page per player, all in this process, driven by one-line commands over a local HTTP port. An agent plays
// through Bash (a command per move) and looks through `look`: a screenshot it reads plus the state the screen does not
// say plainly (seat, mode, health, speed, the other players' distance) and the page errors since its last look.
//   node tools/playtest.mjs start [--players A,B] [--headed] [--full] [--edits] [--out DIR] [query]   runs until `stop`
//     (prints ready; --edits: the host takes the players' edits, as `blast`)
//   node tools/playtest.mjs <player> <action> [args]                                 one move, its answer on stdout
//   node tools/playtest.mjs stop
// Actions: look | key <Code[+Code]> [ms] | press <Code> | type <text> | click [x y] [right] | fire [ms] | mouse <dx> [dy]
//   | wheel <dy> | button <text> | goto <label | x,z[,y]> | wait <ms> | eval <js> | log
//   | blast <x,z> <y> <r> (a sphere of air, centre at that height, with --edits) | join <cam> (the page joins again,
//   at ?cam=: a player who comes later, or one who looks on from afar)
// Key codes are KeyboardEvent.code (KeyW, Space, ShiftLeft, Escape, KeyX ...). Positions are the viewer's map cells.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dataDir, web } from './data-dir.mjs';

const runDir = path.join(web, '.run'), stateFile = path.join(runDir, 'playtest.json');
const argv = process.argv.slice(2);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

if (argv[0] !== 'start') {
  // the client: one request, its answer printed
  if (!fs.existsSync(stateFile)) { console.log('no play session: start one with `node tools/playtest.mjs start`'); process.exit(1); }
  const { port } = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const [who, action = 'look', ...rest] = argv;
  const body = JSON.stringify(who === 'stop' ? { action: 'stop' } : { who, action, args: rest });
  const res = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body }).catch((e) => ({ ok: false, text: async () => `session not reachable: ${e.message}` }));
  console.log(await res.text());
  process.exit(res.ok ? 0 : 1);
}

const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const flag = (k) => argv.includes(k) && !!argv.splice(argv.indexOf(k), 1);
const headed = flag('--headed'), full = flag('--full'), edits = flag('--edits');
const names = opt('--players', 'A,B').split(',');
const out = path.resolve(opt('--out', path.join(runDir, 'playtest')));
const query = argv[1] ?? 'seed=3';
fs.mkdirSync(out, { recursive: true });

const { imp } = await import('./lib.mjs');
const { serve } = await imp('src/host/ws.ts');
const { chromium } = createRequire(path.join(web, 'package.json'))('playwright-core');
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

const hostLog = [];
const note = (list, line) => { list.push(`${new Date().toISOString().slice(11, 19)} ${line}`); if (list.length > 400) list.shift(); };
const host = serve({ dir: dataDir, host: '127.0.0.1', port: 0, query, edits, log: (l) => note(hostLog, l) });
const hostPort = await host.port;

const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'playtest-vite-'));
const vitePort = await freePort();
const vite = spawn(process.execPath, [path.join(web, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'],
  { cwd: web, env: { ...process.env, VOXEL_PUBLIC: path.dirname(dataDir), VOXEL_VITE_CACHE: cache, VITE_HOST_PORT: String(hostPort) }, stdio: 'ignore' });
let browser = null;
const quit = async (code) => {
  await browser?.close().catch(() => {});
  vite.kill(); host.close();
  fs.rmSync(cache, { recursive: true, force: true });
  fs.rmSync(stateFile, { force: true });
  process.exit(code);
};
process.on('SIGINT', () => quit(0));
process.on('SIGTERM', () => quit(0));
for (let i = 0; !(await fetch(`http://127.0.0.1:${vitePort}/`).then((r) => r.ok, () => false)); i++) {
  if (i > 300 || vite.exitCode !== null) { console.log('vite did not start'); await quit(1); }
  await wait(100);
}

const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), [ox, oz] = meta.origin ?? [0, 0];
const dom = meta.labels.find((l) => l.kind === 'cathedral') ?? meta.labels[0];
const place = (arg) => {
  // (with a height: set down from just over it, onto a roof or a tower's top)
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(-?\d+(?:\.\d+)?))?$/.exec(arg);
  if (m) return { x: +m[1], z: +m[2], y: m[3] === undefined ? null : +m[3], exact: m[3] !== undefined, name: arg };
  const l = meta.labels.find((l) => [l.name, l.en, l.alt].some((n) => n?.toLowerCase().includes(arg.toLowerCase())));
  return l && { x: l.x, z: l.y, y: l.z, name: l.name };
};

// (the GPU flags shoot.mjs and ride-along.mjs use: headless Chrome draws the city through Vulkan)
browser = await chromium.launch({ channel: 'chrome', headless: !headed, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
// (the gates' cheap drawing: a software or WSL GPU draws two pages at a few frames a second otherwise; --full keeps the
// player's settings)
const LOW = '&res=0.5&shadow=0&ao=0&bloom=0&taa=0&refl=0';
const players = new Map();
await Promise.all(names.map(async (name, i) => {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => note(errors, `page error: ${e.message}`));
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) note(errors, `console ${m.type()}: ${m.text().slice(0, 300)}`); });
  const at = { x: dom.x + 6 + i * 3, z: dom.y + 12 };
  const cam = `${at.x + ox},${dom.z + 40},${at.z + oz + 40},${at.x + ox},${dom.z},${at.z + oz}`;
  await open(page, cam, name);
  players.set(name, { page, errors, seen: 0, shots: 0 });
  await goto(players.get(name), `${at.x},${at.z}`);
}));

async function open(page, cam, name) {
  await page.goto(`http://127.0.0.1:${vitePort}/?server=ws://127.0.0.1:${hostPort}&cam=${cam}&weather=clear&hour=13${full ? '' : LOW}`, { timeout: 300000 });
  await page.waitForFunction(() => window.__ready && window.__sim?.player && window.__three, null, { timeout: 300000 });
  await page.evaluate((n) => window.__sim.setName(n), name);
}

async function goto(p, arg) {
  const to = place(arg);
  if (!to) return `no place called ${arg}: a label of meta.json (${meta.labels.slice(0, 8).map((l) => l.name).join(', ')}, ...) or x,z`;
  await p.page.evaluate((to) => {
    const T = window.__three;
    // (from above: the walk comes down on whatever is under it)
    // (exact: there, not the open street nearest)
    void T.nav.setWalk({ at: T.camera.position.clone().set(to.x, (to.y ?? T.camera.position.y) + (to.exact ? 0.5 : 3), to.z), exact: to.exact });
  }, to);
  await p.page.waitForFunction(() => window.__three.nav.onFoot, null, { timeout: 20000 }).catch(() => {});
  return `on foot at ${to.name}`;
}

// what the screen shows only as pixels, or not at all
async function state(name, p) {
  const s = await p.page.evaluate(() => {
    const T = window.__three, S = window.__sim, c = S.craftOf?.(), seat = S.seat();
    const pos = T.nav.onFoot ? T.nav.foot.pos : T.camera.position;
    const shown = (el) => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden';
    const texts = [...document.querySelectorAll('button, [id*=status], [class*=status], [class*=toast], [class*=hint], [class*=banner]')]
      .filter(shown).map((e) => e.innerText.trim()).filter((t) => t && t.length < 120);
    return {
      mode: T.nav.mode, seat, craft: c ? { type: c.type, id: c.id, speed: +(c.core?.motion?.speed ?? 0).toFixed(1), wreck: !!c.wreck } : null,
      at: { x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z) },
      health: S.player ? S.health(`player:${S.player}`) : null, mouseTaken: !!document.pointerLockElement,
      fps: window.__menu?.fps?.() ?? null, ui: [...new Set(texts)].slice(0, 20),
    };
  });
  const others = [];
  for (const [n, q] of players) {
    if (n === name) continue;
    const o = await q.page.evaluate(() => { const T = window.__three, P = T.nav.onFoot ? T.nav.foot.pos : T.camera.position; return { x: P.x, z: P.z }; });
    others.push(`${n} ${Math.round(Math.hypot(o.x - s.at.x, o.z - s.at.z))} m`);
  }
  return { ...s, others };
}

const keys = (spec) => spec.split('+');
const actions = {
  async look(name, p) {
    const file = path.join(out, `${name}-${String(++p.shots).padStart(3, '0')}.png`);
    await p.page.screenshot({ path: file });
    const errors = p.errors.slice(p.seen); p.seen = p.errors.length;
    return JSON.stringify({ screenshot: file, ...(await state(name, p)), errors }, null, 1);
  },
  async key(_, p, [spec, ms = '300']) {
    for (const k of keys(spec)) await p.page.keyboard.down(k);
    await wait(+ms);
    for (const k of keys(spec).reverse()) await p.page.keyboard.up(k);
    return `held ${spec} ${ms} ms`;
  },
  async press(_, p, [k]) { await p.page.keyboard.press(k); await wait(150); return `pressed ${k}`; },
  async type(_, p, [...t]) { await p.page.keyboard.type(t.join(' ')); return 'typed'; },
  async click(_, p, [x = '480', y = '300', b]) { await p.page.mouse.click(+x, +y, { button: b === 'right' ? 'right' : 'left' }); await wait(150); return `clicked ${x},${y}`; },
  async fire(_, p, [ms = '400']) { await p.page.mouse.move(480, 300); await p.page.mouse.down(); await wait(+ms); await p.page.mouse.up(); return `fired ${ms} ms`; },
  async mouse(_, p, [dx = '0', dy = '0']) {
    // in steps from the middle: the view turns by the movement while the mouse is taken
    const n = 10;
    await p.page.mouse.move(480, 300);
    for (let i = 1; i <= n; i++) { await p.page.mouse.move(480 + (dx * i) / n, 300 + (dy * i) / n); await wait(16); }
    return `mouse ${dx},${dy}`;
  },
  async wheel(_, p, [dy = '100']) { await p.page.mouse.move(480, 300); await p.page.mouse.wheel(0, +dy); return `wheel ${dy}`; },
  async button(_, p, [...t]) {
    const b = p.page.locator('button:visible', { hasText: t.join(' ') }).first();
    if (!(await b.count())) return `no visible button with "${t.join(' ')}"`;
    await b.click(); await wait(200); return `clicked button "${await b.innerText().catch(() => t.join(' '))}"`;
  },
  goto: (_, p, [...a]) => goto(p, a.join(' ')),
  async blast(_, p, [at, y, r]) {
    const to = place(at ?? '');
    if (!to || !(+r > 0)) return 'usage: blast <x,z | label> <y> <r>';
    const L = await imp('src/core/layers.ts'), fr = await p.page.evaluate(() => window.__sim.model.frame);
    const [col, row] = L.mapToGrid(fr, Math.round(to.x), Math.round(to.z));
    const op = { kind: 'sphere', col, row, z: L.cellToAbsZ(fr, +y), r: +r, colour: 0 };
    const nodes = await p.page.evaluate(async (op) => (await window.__sim.edit(op)).length, op);
    return `blasted ${r} m around ${to.name} at ${y}: ${nodes} nodes edited`;
  },
  async join(who, p, [cam]) { await open(p.page, cam, who); return `joined at ${cam}`; },
  async wait(_, __, [ms = '1000']) { await wait(Math.min(+ms, 30000)); return `waited ${ms} ms`; },
  async eval(_, p, [...js]) { return JSON.stringify(await p.page.evaluate(js.join(' ')), null, 1) ?? 'undefined'; },
  async log(_, p) { return [...hostLog.slice(-30).map((l) => `host ${l}`), ...p.errors.slice(-30)].join('\n') || 'nothing logged'; },
};

const server = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  let answer, ok = true;
  try {
    const { who, action, args = [] } = JSON.parse(body);
    if (action === 'stop') { res.end('stopped'); return quit(0); }
    const p = players.get(who), act = actions[action];
    if (!p) throw new Error(`no player ${who} (players: ${names.join(', ')})`);
    if (!act) throw new Error(`no action ${action} (${Object.keys(actions).join(', ')})`);
    answer = await act(who, p, args);
  } catch (e) { ok = false; answer = String(e.message ?? e); }
  res.writeHead(ok ? 200 : 400).end(answer);
});
server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  fs.writeFileSync(stateFile, JSON.stringify({ port, pid: process.pid, players: names, out, page: `http://127.0.0.1:${vitePort}/?server=ws://127.0.0.1:${hostPort}` }));
  console.log(`ready: players ${names.join(', ')}; screenshots in ${out}; watch along at http://127.0.0.1:${vitePort}/?server=ws://127.0.0.1:${hostPort}`);
});
