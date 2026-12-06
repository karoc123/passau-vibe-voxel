// The start menu, the Esc menu and the player's settings as two players on one host see them, in headless Chrome (the
// page from the kept vite dev server, built as `./voxel start` builds it: VITE_HOST_PORT, the host's port; the
// host, src/host/ws.ts, in this process). A opens the page bare: the start menu shows, the server preselected; A gives
// a name there and plays on the server. B comes with ?server= (no start menu). A walks by the cathedral: Esc opens the
// menu and A stays on foot; B sees A's name on both maps and over A, not through a building; B, whose link holds each
// message LAG ms each way, shows a ping of that round trip, A one near none, a page alone none at all; B's frame cap at
// 30 holds the frames near 30; A's menu's Back to orbit mode takes A up to orbit mode. A page alone, hidden (its tab
// in the background, emulated: headless Chrome keeps every page shown), holds its world still and goes on from there
// when shown again; B's menu's Graphics Ultra Low keeps A and the street's cars and people drawn; C's menu's Graphics set a lower detail (a lower budget, kept over a fresh load) and the
// illustrated look (a reload, kept over a fresh load, and back), and its Time & weather 22:00 (night). A's menu's
// Vehicles put A at the wheel of an armoured car, and into the bomber plane, in the air;
// from each of its seats C goes to the page's camera sits at the seat's eyes on the plane as drawn and sees out.
// usage (in web/): node tools/menu.mjs [-v] [--headed]; prints PASS/FAIL lines
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { imp } from './lib.mjs';
import { hostPortFor, pageServer } from './page-gate.mjs';
import { dataDir, web } from './data-dir.mjs';
import { seatView } from './seat-view.js';
console.log('PLAN 24');

if (!fs.existsSync(path.join(dataDir, 'meta.json'))) { console.log(`SKIP menu: no ${dataDir}/meta.json`); process.exit(0); }
const verbose = process.argv.includes('-v'), headed = process.argv.includes('--headed');
const log = (...a) => { if (verbose) console.log(' ', ...a); };
const results = [];
const check = (ok, what) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); };
// (a made-up name: no one's)
const NAME = 'Testerin 7';

// each way, ms: B's round trip 2 LAG more than A's
const LAG = 60;

const { serve } = await imp('src/host/ws.ts');
const { SEATS } = await imp('src/sim/seats.ts');
const host = serve({ dir: dataDir, host: '127.0.0.1', port: 0, query: 'seed=3', log: (l) => log(`host: ${l}`) });
const hostPort = await host.port;
let lagged = null;
const done = (code) => { host.close(); lagged?.close(); process.exit(code); };
const { url, browser, another } = await pageServer(dataDir, { headed });
const browsers = [browser];

const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), [ox, oz] = meta.origin ?? [0, 0];
const dom = meta.labels.find((l) => l.kind === 'cathedral') ?? { x: 8085, y: 2771 };
const cam = `${dom.x - 40 + ox},70,${dom.y - 10 + oz + 60},${dom.x - 40 + ox},14,${dom.y - 10 + oz}`;
const Q = `cam=${cam}&crop=256&res=0.5&shadow=0&ao=0&bloom=0&taa=0&refl=0&weather=clear&hour=13`;
const server = `ws://127.0.0.1:${hostPort}`;
// B's link: each message held LAG ms, in order, both ways; how long the pings and pongs really were (a timer fires
// late on a busy machine: B's ping 167 ms once over a link of 120)
const { WebSocketServer, WebSocket } = createRequire(path.join(web, 'package.json'))('ws');
lagged = new WebSocketServer({ host: '127.0.0.1', port: 0 });
const held = { ping: [], pong: [] };
lagged.on('connection', (down) => {
  const up = new WebSocket(server), early = [];
  // (the world's log crosses as binary frames: passed on as binary)
  const later = (to, d, binary) => {
    const t = performance.now(), k = binary ? undefined : /"kind":"(ping|pong)"/.exec(d.toString())?.[1];
    setTimeout(() => { if (k) held[k].push(performance.now() - t); if (to.readyState === WebSocket.OPEN) to.send(binary ? d : d.toString()); else if (to === up) early.push(d); }, LAG);
  };
  up.on('open', () => { for (const d of early.splice(0)) up.send(d.toString()); });
  up.on('message', (d, binary) => later(down, d, binary));
  down.on('message', (d, binary) => later(up, d, binary));
  up.on('close', () => setTimeout(() => down.close(), LAG));
  down.on('close', () => setTimeout(() => up.close(), LAG));
  up.on('error', () => {});
  down.on('error', () => {});
});
await new Promise((ok) => lagged.on('listening', ok));
const bServer = `ws://127.0.0.1:${lagged.address().port}`;
// (the page's side of a hidden tab: document.hidden and visibilitychange, no frames)
const HIDE = () => {
  let hidden = false;
  const raf = window.requestAnimationFrame.bind(window), held = [];
  window.requestAnimationFrame = (f) => (hidden ? (held.push(f), 0) : raf(f));
  window.__hide = (on) => {
    hidden = on;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
    if (!on) for (const f of held.splice(0)) raf(f);
  };
};
const page = async (name, q, hide = false, first = false) => {
  // (each its own context: its own storage, as two people's browsers; each but the first in a Chrome of its own,
  // drawing beside the others)
  const b = first ? browser : browsers[browsers.push(await another()) - 1];
  const ctx = await b.newContext({ viewport: { width: 960, height: 640 } });
  await hostPortFor(ctx, hostPort);
  const p = await ctx.newPage();
  if (hide) await p.addInitScript(HIDE);
  p.on('pageerror', (e) => console.log(`  ${name} page error: ${e.message}`));
  // (the dev server's modules, served to pages of every gate at once, can take longer than playwright's 30 s)
  await p.goto(`${url}?${q}`, { timeout: 300000 });
  return p;
};
const loaded = (p) => p.waitForFunction(() => window.__map && window.__sim?.player && window.__crafts && window.__life?.group.visible, null, { timeout: 300000 });

// A: the start menu, the server preselected; a name given there
const A = await page('A', Q, false, true);
await A.waitForSelector('#start-menu', { timeout: 60000 });
const start = await A.evaluate(() => ({
  pre: document.querySelector('#start-menu [data-preselected]')?.textContent,
  addr: document.querySelector('#start-menu input[name=server]')?.value,
}));
check(start.pre === 'Play on the server' && start.addr === server, `the start menu shows, the server preselected: ${JSON.stringify(start)}`);
await A.fill('#start-menu input[name=name]', `  ${NAME}‮  `);
await A.locator('#start-menu input[name=name]').dispatchEvent('change');
await A.click('#start-menu [data-preselected]');
const B = await page('B', `server=${bServer}&${Q}`);
check(!(await B.$('#start-menu')), 'with ?server= the start menu is skipped');
await Promise.all([loaded(A), loaded(B)]);
const [pa, pb] = await Promise.all([A, B].map((p) => p.evaluate(() => window.__sim.player)));
check(pa && pb && pa !== pb, `A (${pa}) and B (${pb}) on the server`);

// Esc on foot: the menu, still on foot
await A.evaluate(() => window.__three.nav.toggleWalk(false));
await A.waitForFunction(() => window.__three.nav.onFoot, null, { timeout: 60000 });
await A.keyboard.press('Escape');
await A.waitForTimeout(800);
const esc = await A.evaluate(() => ({ open: window.__menu.menu.isOpen(), mode: window.__three.nav.mode }));
check(esc.open && esc.mode === 'walk', `Esc on foot opens the menu and does not fly up: ${JSON.stringify(esc)}`);
await A.click('#menu >> text=Resume');
check(!(await A.evaluate(() => window.__menu.menu.isOpen())), 'Resume closes the menu');

// the name: over A, and by A's dot on B's full map (B in orbit mode: no minimap)
const tag = await B.waitForFunction((who) => window.__menu.tags.shown()[who], pa, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => null);
check(tag === NAME, `B sees A's name, cleaned, over A: ${JSON.stringify(tag)}`);
await B.keyboard.press('Comma');
const full = await B.waitForFunction((who) => window.__map.full.drawnOthers.find((o) => o.player === who)?.label, pa, { timeout: 10000 })
  .then((h) => h.jsonValue()).catch(() => null);
check(full === NAME, `and by A's dot on the full map: ${full}`);
// (Esc closes the full map first, not opening the menu)
await B.keyboard.press('Escape');
await B.waitForTimeout(400);
check(!(await B.evaluate(() => window.__map.full.isOpen || window.__menu.menu.isOpen())), 'Esc closes the full map, the menu stays shut');

// A's name behind a building: B's camera put 70 m from A, once where the voxels stand between it and A's tag (the
// first more than 5 m before it), once where nothing does; the name shown only in the open
const spots = await B.evaluate((who) => {
  const w = window.__three.nav.world, a = window.__life.avatarsDrawn().find((o) => o.player === who)?.pose;
  if (!w || !a) return null;
  const out = { hidden: null, open: null };
  for (let k = 0; k < 64 && !(out.hidden && out.open); k++) {
    const t = (k / 64) * 2 * Math.PI, x = a.x + 70 * Math.sin(t), z = a.z + 70 * Math.cos(t), c = { x, y: w.groundAt(x, z) + 12, z };
    const d = { x: a.x - c.x, y: a.y + 2.4 - c.y, z: a.z - c.z }, L = Math.hypot(d.x, d.y, d.z);
    const hit = w.raycast(c, { x: d.x / L, y: d.y / L, z: d.z / L }, L);
    if (w.solid(Math.floor(c.x), Math.floor(c.z), Math.floor(c.y))) continue;
    if (!out.hidden && hit < L - 20 && hit > 10) out.hidden = c;
    if (!out.open && hit >= L) out.open = c;
  }
  return { ...out, a: { x: a.x, y: a.y, z: a.z } };
}, pa);
const lookFrom = async (c) => {
  await B.evaluate(({ c, a }) => {
    const T = window.__three;
    T.camera.position.set(c.x, c.y, c.z);
    T.controls.target.set(a.x, a.y + 1.5, a.z);
    T.controls.update();
  }, { c, a: spots.a });
  // the camera at rest after the map's own clamps, then a frame drawn there (the tags are set in the frame: headless
  // under load draws a few a second, and a fixed wait read them from where the camera was before)
  await B.evaluate(() => new Promise((done) => {
    const c = window.__three.camera.position, was = c.clone();
    let still = 0, n = 0;
    const frame = () => {
      still = c.distanceTo(was) < 1e-3 ? still + 1 : 0;
      was.copy(c);
      if (still >= 3 || ++n > 90) done(); else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }));
  // (where the camera is after the map's own clamps, and what lies between it and the tag from there)
  return B.evaluate(({ who, a }) => {
    const T = window.__three, w = T.nav.world, c = T.camera.position;
    const d = { x: a.x - c.x, y: a.y + 2.4 - c.y, z: a.z - c.z }, L = Math.hypot(d.x, d.y, d.z);
    return { shown: !!window.__menu.tags.shown()[who], hit: w.raycast(c, { x: d.x / L, y: d.y / L, z: d.z / L }, L), L, at: [c.x, c.y, c.z].map(Math.round) };
  }, { who: pa, a: spots.a });
};
const behind = spots?.hidden && await lookFrom(spots.hidden), open = spots?.open && await lookFrom(spots.open);
log(`tag behind ${JSON.stringify(behind)}, in the open ${JSON.stringify(open)}`);
check(behind && open && behind.hit < behind.L - 5 && !behind.shown && open.hit >= open.L - 1 && open.shown,
  `A's name hidden behind a building (${behind && `a voxel ${(behind.L - behind.hit).toFixed(0)} m before the tag, shown ${behind.shown}`}), shown in the open (${open?.shown})`);

// B's menu's Graphics: Ultra Low leaves out the shadows, the trees and the sheen and shortens the view; A and the
// street's cars and people still drawn (what a very weak laptop still plays with)
await B.keyboard.press('Escape');
await B.waitForSelector('#menu:not([hidden])');
await B.click('#menu [role=tab]:has-text("Graphics")');
await B.click('#menu .quality button[data-v="ultra"]');
await B.keyboard.press('Escape');
await B.waitForTimeout(1500);
const ultra = await B.evaluate((who) => {
  const T = window.__three, g = T.gfx.now, L = window.__life, at = T.controls.target;
  return { preset: T.gfx.preset, nearer: g.dist > 0 && g.dist < T.gfx.presets.low.dist, shadow: g.shadow, trees: g.trees, env: !!T.scene.environment, dist: g.dist, life: L.group.visible,
    cars: L.near('car', at, 2000).length, people: L.near('person', at, 2000).length, a: !!L.avatarsDrawn().find((o) => o.player === who) };
}, pa);
log(`B on Ultra Low: ${JSON.stringify(ultra)}`);
check(ultra.preset === 'ultra' && ultra.nearer && ultra.shadow === 0 && !ultra.trees && !ultra.env && ultra.life && ultra.cars > 0 && ultra.people > 0 && ultra.a,
  `the menu's Ultra Low: no shadows, trees or sheen, a nearer view than Low; A, the cars and the people still drawn: ${JSON.stringify(ultra)}`);

// the pings shown: B's the round trip its link holds the messages (and A's), A's near none; read after 5 pings each
// (the median shown) and some seconds of play
const shown = (p) => p.waitForFunction(() => /^\d+ ms ping$/.test(document.querySelector('#perf .ping')?.textContent ?? '') && document.querySelector('#perf .ping').textContent, null, { timeout: 15000 })
  .then((h) => h.jsonValue()).then((t) => +t.split(' ')[0]).catch(() => null);
await B.waitForTimeout(10000);
const [pingA, pingB] = await Promise.all([shown(A), shown(B)]);
const mid = (a) => a.toSorted((x, y) => x - y)[a.length >> 1] ?? LAG, link = mid(held.ping.slice(-5)) + mid(held.pong.slice(-5));
// (B's lower bound its own link's, not A's plus it: each page's ping carries its own busy frames, A's under load ~30 ms
// one run and B's ~10, and a difference of the two failed a ping that held the whole link)
check(pingA !== null && pingB !== null && pingA < 40 && pingB >= 2 * LAG - 5 && pingB - pingA <= link + 30,
  `the ping shown is the socket's round trip: B over a link of ${2 * LAG} ms more (held ${link.toFixed(0)}) shows ${pingB} ms, A ${pingA} ms`);
const C = await page('C', `play&${Q}`, true);
// The empty ping field can render before the solo session starts, especially while the two online pages still draw.
await C.waitForFunction(() => window.__sim?.tick > 30, null, { timeout: 300000 });
const alone = await C.waitForFunction(() => document.querySelector('#perf .ping')?.textContent, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => null);
check(alone === 'alone, no ping', `a page alone shows no number: ${alone}`);
// hidden 2 s: the world's ticks (30 a second) stop; shown 1 s: about 30 more from there (how far behind the page
// draws them is its frame rate's: a few frames a second under the other gates)
const ticks = () => C.evaluate(() => ({ tick: window.__sim.tick }));
await C.evaluate(() => window.__hide(true));
await C.waitForTimeout(300);
const h0 = await ticks();
await C.waitForTimeout(2000);
const h1 = await ticks();
await C.evaluate(() => window.__hide(false));
await C.waitForTimeout(1000);
const h2 = await ticks();
log(`C hidden: ${JSON.stringify([h0, h1, h2])}`);
check(h1.tick - h0.tick <= 1 && h2.tick - h1.tick >= 15 && h2.tick - h1.tick <= 45,
  `a page alone, hidden 2 s, holds its world (${h1.tick - h0.tick} ticks) and goes on when shown (${h2.tick - h1.tick} ticks in 1 s)`);

// C's menu: its Graphics and Time & weather; the detail set there takes effect (the triangles' budget) and is kept
// over a fresh load of the same link (the browser's storage, not the URL); the hour set there moves the sun
await C.keyboard.press('Escape');
await C.waitForSelector('#menu:not([hidden])');
const heads = await C.evaluate(() => [...document.querySelectorAll('#menu [role=tab]')].map((s) => s.textContent.trim()));
check(heads.some((t) => t.startsWith('Graphics')) && heads.some((t) => t.startsWith('Time & weather')), `the menu shows Graphics and Time & weather: ${JSON.stringify(heads)}`);
await C.click('#menu [role=tab]:has-text("Graphics")');
// (Advanced: unfolded where the menu has the room, folded on a phone)
if (!(await C.evaluate(() => document.querySelector('#menu .adv').open))) await C.click('#menu .adv summary');
const g0 = await C.evaluate(() => ({ detail: window.__three.gfx.now.detail, budget: window.__three.budget() }));
await C.fill('#menu input[name=detail]', '0.3');
const g1 = await C.evaluate(() => ({ detail: window.__three.gfx.now.detail, budget: window.__three.budget() }));
await C.click('#menu [role=tab]:has-text("Time & weather")');
const sun0 = await C.evaluate(() => ({ hour: window.__three.daylight.hour, night: window.__three.daylight.night }));
await C.fill('#menu input[name=hour]', '22');
await C.waitForTimeout(1500);
const sun1 = await C.evaluate(() => ({ hour: window.__three.daylight.hour, night: window.__three.daylight.night }));
log(`C: graphics ${JSON.stringify([g0, g1])}, sun ${JSON.stringify([sun0, sun1])}`);
check(sun0.night < 0.5 && Math.abs(sun1.hour - 22) < 0.01 && sun1.night > 0.9, `the menu's hour 22:00 (alone) makes it night and holds: ${JSON.stringify([sun0, sun1])}`);
await C.goto(`${url}?play&${Q}`, { timeout: 180000 });
const g2 = await C.waitForFunction(() => window.__three?.gfx && window.__three.gfx.now.detail, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => null);
check(g0.detail !== 0.3 && g1.detail === 0.3 && g1.budget < g0.budget && g2 === 0.3,
  `the menu's detail set to 30 % lowers the budget (${(g0.budget / 1e6).toFixed(1)} M to ${(g1.budget / 1e6).toFixed(1)} M) and is kept over a fresh load (${g2})`);
// the menu's Look: Illustrated reloads the page into it (look.ts: its outlines' pass), kept over a fresh load of the
// same link; Standard back out of it. ?look=d alone for a quick try
const lookNow = async () => {
  await C.waitForFunction(() => window.__three?.post && window.__ready === true, null, { timeout: 180000 });
  return C.evaluate(() => ({ edges: window.__three.post.composer.passes.some((p) => (p.effects ?? []).some((e) => e.name === 'LookEdges')),
    on: document.querySelector('#menu .look button.on')?.dataset.v ?? null }));
};
const pickLook = async (v) => {
  await C.keyboard.press('Escape');
  await C.waitForSelector('#menu:not([hidden])');
  await C.click('#menu [role=tab]:has-text("Graphics")');
  await Promise.all([C.waitForEvent('load', { timeout: 180000 }), C.click(`#menu .look button[data-v="${v}"]`)]);
  return lookNow();
};
const l0 = await lookNow(), l1 = await pickLook('d');
await C.goto(`${url}?play&${Q}`, { timeout: 180000 });
const l2 = await lookNow(), l3 = await pickLook('0');
await C.goto(`${url}?play&${Q}&look=d`, { timeout: 180000 });
const l4 = await lookNow();
log(`C: looks ${JSON.stringify([l0, l1, l2, l3, l4])}`);
check(!l0.edges && l0.on === '0' && l1.edges && l1.on === 'd' && l2.edges && !l3.edges && l3.on === '0' && l4.edges,
  `the menu's Look: Illustrated reloads into it and is kept over a fresh load, Standard back; ?look=d alone: ${JSON.stringify([l0, l1, l2, l3, l4].map((l) => l.edges))}`);
await C.context().close();

// the frame cap in the loop itself (app/frame.ts), with a display's frames made up: a headless GPU draws too few
// frames to show it on the page
const { frameLoop } = await imp('src/app/frame.ts');
const drawn = (hz, cap) => {
  let n = 0;
  const step = () => {}, loop = frameLoop({ input: () => n++, sim: step, poses: step, cameras: step, cameraReaders: step, render: step }, 0, () => cap);
  for (let i = 0; i < hz * 10; i++) loop(i * 1000 / hz + Math.sin(i) * 0.6);
  return n / 10;
};
const rates = [[60, 30], [60, 60], [144, 60], [144, 30], [120, 0]].map(([hz, cap]) => [hz, cap, drawn(hz, cap)]);
check(rates.every(([hz, cap, r]) => Math.abs(r - (cap || hz)) <= 1.5), `the frame cap drops frames by their time to near the cap (display Hz, cap, frames a second): ${JSON.stringify(rates)}`);

// B's frame cap, set in the menu's settings
const fps = () => B.waitForTimeout(3000).then(() => B.evaluate(() => window.__menu.fps()));
// (Esc a moment after the menu opened is taken as the one that opened it: menu.ts)
const setCap = async (v) => {
  await B.keyboard.press('Escape');
  await B.waitForSelector('#menu:not([hidden])');
  await B.selectOption('#menu select[name=fps]', v);
  await B.waitForTimeout(400);
  await B.keyboard.press('Escape');
};
await setCap('0');
const free = await fps();
await setCap('30');
const capped = await fps();
const kept = await B.evaluate(() => JSON.parse(localStorage.getItem('passau.player')).fps);
log(`B: ${free} fps without a cap, ${capped} with 30`);
check(capped <= 33 && (free < 36 || capped >= 25) && kept === 30, `a frame cap of 30 holds the frames near 30 (${capped} fps; ${free} without), remembered`);

// Back to orbit mode
await A.keyboard.press('Escape');
await A.click('#menu >> text=Back to orbit mode');
await A.waitForTimeout(500);
const back = await A.evaluate(() => ({ mode: window.__three.nav.mode, open: window.__menu.menu.isOpen() }));
check(back.mode === 'orbit' && !back.open, `the menu's Back to orbit mode: ${JSON.stringify(back)}`);

// the armoured car from the menu's Vehicles (owner, 2026-12-04: among the others, not in Debug): A at the wheel of the
// car nearest the view, made an armoured car
await A.keyboard.press('Escape');
await A.click('#menu [role=tab]:has-text("Vehicles")');
await A.click('#menu [role=tabpanel]:not([hidden]) button.tile:has-text("Armoured car")');
const inArmoured = await A.waitForFunction(() => {
  const s = window.__sim.seat(), car = s?.entity.kind === 'car' && window.__three.nav.life?.agent(s.entity);
  return s?.role === 'driver' && car?.vt === 'armouredCar' && !window.__menu.menu.isOpen() && { mode: window.__three.nav.mode, car: s.entity.id };
}, null, { timeout: 30000 }).then((h) => h.jsonValue(), () => null);
check(!!inArmoured, `the menu's Vehicles put A at the wheel of an armoured car (${JSON.stringify(inArmoured)})`);

// the bomber plane from the menu's Vehicles (too long a run to lift off under the view): A in it, in the air where the
// view is
await A.keyboard.press('Escape');
await A.click('#menu [role=tab]:has-text("Vehicles")');
await A.click('#menu [role=tabpanel]:not([hidden]) button.tile:has-text("Bomber plane")');
const inBomber = await A.waitForFunction(() => {
  const c = window.__sim.craftOf();
  return c?.type === 'bomberPlane' && c.core.flight.aloft && window.__sim.seat()?.role === 'pilot' && !window.__menu.menu.isOpen() && { y: Math.round(c.core.pose.y), mode: window.__three.nav.mode };
}, null, { timeout: 20000 }).then((h) => h.jsonValue(), () => null);
check(!!inBomber, `the menu's Vehicles put A into the bomber plane, flying (${JSON.stringify(inBomber)})`);
// The seats C goes to in turn (the ones with a job and a plain one: nav/board.ts), flying: from each the page's
// camera from the seat's eyes (V where it starts in the chase view) or at its mount, where the seat is on the plane as
// drawn this frame, and what it sees there not mostly the plane (tools/seat-view.js: rays through the camera's own
// view). The bomb aimer's view was put where the plane had been the frame before, a fast plane's 2 m: inside its
// hull, seeing nothing (nav/passenger.ts place)
const views = [];
for (let k = 0; inBomber && k < SEATS.craft.bomberPlane.length; k++) {
  const was = await A.evaluate(() => JSON.stringify(window.__sim.seat()));
  await A.keyboard.press('KeyC');
  await A.waitForFunction((w) => JSON.stringify(window.__sim.seat()) !== w, was, { timeout: 15000 }).catch(() => {});
  if (await A.evaluate(() => window.__sim.seat()?.role !== 'passenger')) break;
  await A.waitForTimeout(600);
  if (await A.evaluate(() => !window.__three.nav.craft?.inSeat && !window.__three.nav.craft?.mounted)) { await A.keyboard.press('KeyV'); await A.waitForTimeout(600); }
  views.push(await A.evaluate(seatView));
}
check(inBomber && views.length >= 2 && views.every((v) => v && v.off !== null && v.off < 0.15 && v.blocked < 0.4),
  `flying the bomber, from each seat C goes to (${views.length}) the camera at the seat's eyes or mount on the plane as drawn (within 0.15 m) and under 40% of its view the plane (${JSON.stringify(views)})`);

await Promise.all(browsers.map((b) => b.close()));
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} menu: ${results.filter(Boolean).length}/${results.length}`);
done(ok ? 0 : 1);
