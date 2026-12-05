#!/usr/bin/env node
// Headless Chromes and vite dev servers kept running between the render tools' and the browser gates' calls
// (bench.mjs, preview.mjs, beside.mjs, gates.mjs): what made each call take a minute was building web/dist and
// starting Chrome, not the render.
//
//   node tools/keeper.mjs status|stop        (a tool starts it on its first call; it ends itself after 30 idle minutes)
//
// One keeper per checkout (web/.run/keeper.json: its port; web/.run/keeper.log). A vite is kept per pair of web/ and
// public/ asked for (a worktree's own, the main checkout's), dev mode without HMR: a page loaded again gets the
// sources as they are on disk now, so an edit shows on the next call with no build. Ports are the system's free
// ones (never the owner's 5173 or 5300). KEEPER_IDLE_MIN: the idle minutes before it ends.
//
// As a module: keeper() -> { browser(): a playwright Browser connected to a kept Chrome (its close() closes the
// caller's pages only and hands the Chrome back), vite(webDir, publicDir):
// the kept server's URL }; and what the world page needs before a shot (settled, holdStill).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUN = path.join(WEB, '.run');
const STATE = path.join(RUN, 'keeper.json');
const require = createRequire(path.join(WEB, 'package.json'));
// Mesa's llvmpipe through ANGLE's Vulkan, as tools/shoot.mjs --gl llvmpipe (no GPU needed)
export const CHROME_ARGS = ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];

// --- the client ------------------------------------------------------------------------------------------------------
async function ask(port, what, timeout = 120000) {
  const r = await fetch(`http://127.0.0.1:${port}/${what}`, { signal: AbortSignal.timeout(timeout) });
  const body = await r.json();
  if (!r.ok) throw new Error(`keeper: ${body.error ?? r.status}`);
  return body;
}
async function running() {
  try {
    const { port } = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    await ask(port, 'ping', 1500);
    return port;
  } catch { return null; }
}
export async function keeper() {
  let port = await running();
  if (!port) {
    fs.mkdirSync(RUN, { recursive: true });
    fs.rmSync(STATE, { force: true });
    const log = fs.openSync(path.join(RUN, 'keeper.log'), 'a');
    spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve'], { cwd: WEB, detached: true, stdio: ['ignore', log, log] }).unref();
    for (let i = 0; i < 300 && !(port = await running()); i++) await new Promise((r) => setTimeout(r, 100));
    if (!port) throw new Error(`keeper did not start (${path.join(RUN, 'keeper.log')})`);
  }
  const { chromium } = require('playwright-core');
  return {
    browser: async () => {
      const { ws, lease } = await ask(port, 'browser');
      const b = await chromium.connect(ws), release = () => ask(port, `release?lease=${lease}`, 5000).catch(() => {});
      // (released before close returns: a gate exits right after it; a lease of a process killed runs out)
      const close = b.close.bind(b);
      b.close = async () => { await close(); await release(); };
      b.on('disconnected', release);
      return b;
    },
    vite: async (webDir = WEB, publicDir = path.join(webDir, 'public')) =>
      (await ask(port, `vite?${new URLSearchParams({ web: path.resolve(webDir), public: path.resolve(publicDir) })}`)).url,
  };
}

/** the kept vite at url asked for the page's modules once, so the first page a gate opens does not wait on a cold
 * cache (nor see vite find a dependency late and reload it): the page opened in the kept Chrome until its scripts ran */
export async function warm(url, k) {
  const b = await k.browser(), p = await b.newPage();
  try { await p.goto(`${url}?play&ui=0`, { waitUntil: 'load', timeout: 300000 }); await p.waitForFunction(() => window.__three, null, { timeout: 300000 }); }
  finally { await b.close(); }
}

// the world page (index.html) loaded whole and settled, what moves held still: two shots of it compare
export const settled = (page, timeout = 300000) => page.waitForFunction(() => {
  const c = window.__three?.city();
  return window.__ready === true && c?.complete && c?.settled && window.__streamer?.idle;
}, null, { timeout, polling: 100 });
export const holdStill = (page) => page.evaluate(() => {
  const T = window.__three, u = T.daylight.uniforms.uTime;
  Object.defineProperty(u, 'value', { get: () => 100, set() {} });
  T.daylight.clouds.tick(100); T.daylight.clouds.tick = () => {};
  // (the street life hidden for good: the frame shows it again once the city is complete)
  if (window.__life) { Object.defineProperty(window.__life.group, 'visible', { get: () => false, set() {} }); window.__life.update = () => {}; }
  if (window.__sim) window.__sim.update = () => {};
  T.daylight.redrawShadow(true);
});

// --- the keeper ------------------------------------------------------------------------------------------------------
const configOf = (web) => ['js', 'mjs', 'ts'].map((e) => path.join(web, `vite.config.${e}`)).find((f) => fs.existsSync(f));
async function serve() {
  const { chromium } = require('playwright-core');
  const { createServer } = await import('vite');
  const idle = (+process.env.KEEPER_IDLE_MIN || 30) * 60000;
  let timer = null, leases = 0;
  // Chromes and the leases out on each. A Chrome draws every page of its own on one thread of its GPU process
  // (llvmpipe's vertex work there; its raster threads idle): two gates' pages in one Chrome took 236 s and 330 s
  // where one alone took 59 s. So a client gets the Chrome with the fewest leases, a new one while all are leased
  // (up to MAX: two gates at once lease up to 5 and 3, ride-along and menu), each kept warm for the next
  const chromes = [], MAX = 10, LEASE_MS = 1200000;
  const free = (now = Date.now()) => { for (const c of chromes) for (const [id, t] of c.leases) if (now - t > LEASE_MS) c.leases.delete(id); };
  const vites = new Map();
  const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
  const stop = async () => {
    fs.rmSync(STATE, { force: true });
    await Promise.allSettled([...vites.values()].map(async (v) => (await v).close()));
    await Promise.allSettled(chromes.map(async (c) => (await c.server).close()));
    log('stopped');
    process.exit(0);
  };
  const touch = () => { clearTimeout(timer); timer = setTimeout(stop, idle); };
  const browser = async () => {
    free();
    let c = chromes.toSorted((a, b) => a.leases.size - b.leases.size)[0];
    if (!c || (c.leases.size && chromes.length < MAX)) {
      c = { server: chromium.launchServer({ channel: 'chrome', headless: true, args: CHROME_ARGS }), leases: new Map() };
      chromes.push(c);
      c.server.catch(() => chromes.splice(chromes.indexOf(c), 1));
      log('chrome', chromes.length);
    }
    const lease = ++leases;
    c.leases.set(lease, Date.now());
    return { ws: (await c.server).wsEndpoint(), lease };
  };
  const release = (lease) => { for (const c of chromes) c.leases.delete(lease); };
  const vite = (web, pub) => {
    const key = `${web}\n${pub}`;
    if (!vites.has(key)) {
      vites.set(key, (async () => {
        const s = await createServer({
          root: web, configFile: configOf(web), publicDir: pub, logLevel: 'warn', clearScreen: false,
          // (a cache of its own per pair: never the owner's dev server's, never another worktree's)
          cacheDir: path.join(RUN, `vite-${Buffer.from(key).toString('base64url').slice(-24)}`),
          server: { host: '127.0.0.1', port: 0, hmr: false },
          // (the host's port a page is built for, as `./voxel start` builds it: per page here, one server serving
          // pages for many hosts; tools/page-gate.mjs hostPortFor)
          define: { 'import.meta.env.VITE_HOST_PORT': 'globalThis.__VITE_HOST_PORT' },
        });
        await s.listen();
        log('vite', web, pub, s.resolvedUrls.local[0]);
        return s;
      })());
      vites.get(key).catch(() => vites.delete(key));
    }
    return vites.get(key).then((s) => s.resolvedUrls.local[0]);
  };
  const server = http.createServer(async (req, res) => {
    touch();
    const u = new URL(req.url, 'http://x'), reply = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    try {
      if (u.pathname === '/ping') reply(200, { pid: process.pid, vites: [...vites.keys()].map((k) => k.split('\n')), chromes: chromes.map((c) => c.leases.size) });
      else if (u.pathname === '/browser') reply(200, await browser());
      else if (u.pathname === '/release') { release(+u.searchParams.get('lease')); reply(200, {}); }
      else if (u.pathname === '/vite') {
        const web = u.searchParams.get('web'), pub = u.searchParams.get('public');
        if (!configOf(web)) throw new Error(`no vite.config in ${web}`);
        reply(200, { url: await vite(web, pub) });
      } else if (u.pathname === '/stop') { reply(200, {}); setTimeout(stop, 50); } else reply(404, { error: 'unknown' });
    } catch (e) { reply(500, { error: e.message }); }
  });
  server.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(STATE, JSON.stringify({ port: server.address().port, pid: process.pid }));
    log('keeper on', server.address().port);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, stop);
  touch();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  if (cmd === 'serve') await serve();
  else if (cmd === 'status' || cmd === 'stop') {
    const port = await running();
    if (!port) console.log('not running');
    else console.log(JSON.stringify(await ask(port, cmd === 'status' ? 'ping' : 'stop'), null, 1) || 'stopping');
  } else { console.log('usage: node tools/keeper.mjs status|stop'); process.exit(2); }
}
