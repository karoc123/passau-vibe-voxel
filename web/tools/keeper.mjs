#!/usr/bin/env node
// A headless Chrome and vite dev servers kept running between the render tools' calls (bench.mjs, preview.mjs,
// beside.mjs): what made each call take a minute was building web/dist and starting Chrome, not the render.
//
//   node tools/keeper.mjs status|stop        (a tool starts it on its first call; it ends itself after 30 idle minutes)
//
// One keeper per checkout (web/.run/keeper.json: its port; web/.run/keeper.log). A vite is kept per pair of web/ and
// public/ asked for (a worktree's own, the main checkout's), dev mode without HMR: a page loaded again gets the
// sources as they are on disk now, so an edit shows on the next call with no build. Ports are the system's free
// ones (never the owner's 5173 or 5300). KEEPER_IDLE_MIN: the idle minutes before it ends.
//
// As a module: keeper() -> { browser(): a playwright Browser connected to the kept Chrome, vite(webDir, publicDir):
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
const CHROME_ARGS = ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];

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
    browser: async () => chromium.connect((await ask(port, 'browser')).ws),
    vite: async (webDir = WEB, publicDir = path.join(webDir, 'public')) =>
      (await ask(port, `vite?${new URLSearchParams({ web: path.resolve(webDir), public: path.resolve(publicDir) })}`)).url,
  };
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
  let chrome = null, timer = null;
  const vites = new Map();
  const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
  const stop = async () => {
    fs.rmSync(STATE, { force: true });
    await Promise.allSettled([...vites.values()].map(async (v) => (await v).close()));
    if (chrome) await (await chrome).close().catch(() => {});
    log('stopped');
    process.exit(0);
  };
  const touch = () => { clearTimeout(timer); timer = setTimeout(stop, idle); };
  const browser = () => (chrome ??= chromium.launchServer({ channel: 'chrome', headless: true, args: CHROME_ARGS }));
  const vite = (web, pub) => {
    const key = `${web}\n${pub}`;
    if (!vites.has(key)) {
      vites.set(key, (async () => {
        const s = await createServer({
          root: web, configFile: configOf(web), publicDir: pub, logLevel: 'warn', clearScreen: false,
          // (a cache of its own per pair: never the owner's dev server's, never another worktree's)
          cacheDir: path.join(RUN, `vite-${Buffer.from(key).toString('base64url').slice(-24)}`),
          server: { host: '127.0.0.1', port: 0, hmr: false },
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
      if (u.pathname === '/ping') reply(200, { pid: process.pid, vites: [...vites.keys()].map((k) => k.split('\n')), chrome: !!chrome });
      else if (u.pathname === '/browser') reply(200, { ws: (await browser()).wsEndpoint() });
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
