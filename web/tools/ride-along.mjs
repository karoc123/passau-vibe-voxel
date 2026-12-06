// Riding along in another player's car on a touch screen, in headless Chrome (a page with touch, from the kept vite dev
// server; the host, src/host/ws.ts on the real data, and the driver's client, Node's WebSocket, in this process).
// D takes the wheel of a car of the traffic standing by the cathedral; P walks up beside it, is offered a seat
// (nav/board.ts) and taps the button to ride along; a finger dragged across the screen turns P's view round the car
// (nav/nav.ts: a passenger has no drive sticks), as dragging does in a craft. The seat switch's button (nav/board.ts
// changeSeat) says Change seat in the car, and a tap on it moves P to the next free seat, not D's; P gets out and takes
// the speedboat's wheel on the Danube below, where a tap on it moves P to the gun, another back to the wheel. Then with mouse and keyboard: C to the gun and back, a click
// at the gun and on foot (out with X) firing shots the host records; the combat plane from the map, the mouse taken;
// the boat's chase view swung by the mouse; every aircraft from the map, the mouse taken, X
// low in the air (no canopy fits) leaving P beside it at its height, falling; each plane crashed leaving its wreck there
// and P on foot beside it (in the river swimming); E high up putting P under a paraglider
// that flies; first of all, on the map, the wheel zooms (orbit mode's alone); the grappling hook's touch button shown there; E under the
// paraglider folding it away and X in the fall opening one again; last, on foot, a tap on the hook button firing a hook.
// usage (in web/): node tools/ride-along.mjs [-v] [--headed] [--aircraft=TYPE,...]; prints PASS/FAIL lines. With
// --aircraft only those aircraft's checks, on a host and page of its own: the whole gate runs every aircraft but the
// last in such parts beside its own sections (one after the other they took 215 of its 277 s)
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { imp } from './lib.mjs';
import { pageServer } from './page-gate.mjs';
import { dataDir, web } from './data-dir.mjs';
const part = process.argv.find((a) => a.startsWith('--aircraft='))?.slice(11).split(',') ?? null;
if (!part) console.log('PLAN 107');

if (!fs.existsSync(path.join(dataDir, 'meta.json'))) { console.log(`SKIP ride-along: no ${dataDir}/meta.json`); process.exit(0); }
const verbose = process.argv.includes('-v'), headed = process.argv.includes('--headed');
const log = (...a) => { if (verbose) console.log(' ', ...a); };
const results = [];
const check = (ok, what) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms) => { for (const t = Date.now(); Date.now() - t < ms; await wait(100)) if (await ok()) return true; return false; };

const { serve } = await imp('src/host/ws.ts');
const { MirrorSimClient } = await imp('src/client/sim-client.ts');
const { SocketLink } = await imp('src/client/sim-worker-link.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { readHostData } = await imp('src/host/node.ts');
const { vehicleOf } = await imp('src/sim/vehicles.ts');
const { SEATS } = await imp('src/sim/seats.ts');
const { AIRCRAFT } = await imp('src/nav/craft.ts');
const { craftMeets, reach, craftReach } = await imp('src/sim/solids.ts');
const { craftOf } = await imp('src/sim/crafts/index.ts');
const { GLIDER_HEIGHT } = await imp('src/sim/craft/craft-motion.ts'), GLIDE = craftOf('paraglider').tuning.law;
// (two aircraft a part, each in a process, host and Chrome of its own, their checks this gate's; the last aircraft
// here, as it leaves P under the paraglider for the sections after it)
const ours = part ?? AIRCRAFT.slice(-1);
// (the parts end with this gate, whatever ends it)
const kids = [];
process.on('exit', () => { for (const c of kids) c.kill(); });
const runPart = (types) => new Promise((resolve) => {
  const flags = process.argv.slice(2).filter((a) => a === '-v' || a === '--headed');
  const c = spawn(process.execPath, [fileURLToPath(import.meta.url), `--aircraft=${types}`, ...flags], { stdio: ['ignore', 'pipe', 'inherit'] });
  let failed = false;
  kids.push(c);
  readline.createInterface({ input: c.stdout }).on('line', (l) => {
    const m = /^(PASS|FAIL) /.exec(l);
    if (m) { results.push(m[1] === 'PASS'); failed ||= m[1] === 'FAIL'; }
    console.log(l);
  });
  c.on('close', (code) => { if (code && !failed) check(false, `the part with the ${types} ended (${code}) before a check failed`); resolve(); });
});
const parts = part ? [] : Array.from({ length: Math.ceil((AIRCRAFT.length - 1) / 2) }, (_, k) => runPart(AIRCRAFT.slice(2 * k, Math.min(2 * k + 2, AIRCRAFT.length - 1))));
const host = serve({ dir: dataDir, host: '127.0.0.1', port: 0, query: 'seed=3', log: (l) => log(`host: ${l}`) });
const hostPort = await host.port, sim = host.server.sim;
let frames = null;
const done = (code) => { clearInterval(frames); host.close(); process.exit(code); };
const { url, browser } = await pageServer(dataDir, { headed });

const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), [ox, oz] = meta.origin ?? [0, 0];
const dom = meta.labels.find((l) => l.kind === 'cathedral') ?? { x: 8085, y: 2771 };

// D: a client of the host's own (the page's client and link over Node's WebSocket), its frames on a timer
const link = new SocketLink(`ws://127.0.0.1:${hostPort}`);
const D = new MirrorSimClient(link, readHostData(dataDir).traffic, null, host.server.hello);
frames = setInterval(() => D.update(STEP), 1000 * STEP);
D.send({ kind: 'view', view: { focus: { x: dom.x, z: dom.y } } });
await until(() => D.player && sim.physics, 120000);
// (a car standing by the cathedral, with more than one seat beside the driver's: the seat switch has somewhere to go)
let car = null;
await until(() => {
  const far = (c) => { const p = sim.entities.pose({ kind: 'car', id: c.id }); return p ? Math.hypot(p.x - dom.x, p.z - dom.y) : Infinity; };
  car = sim.traffic.cars.filter((c) => !c.bus && SEATS.car[vehicleOf(c).id].length > 2 && c.v < 0.1).sort((a, b) => far(a) - far(b))[0] ?? null;
  return car;
}, 60000);
const ref = car && { kind: 'car', id: car.id }, pose = () => sim.entities.pose(ref);
const side = (d) => { const p = pose(); return { x: p.x + Math.cos(p.h) * (0.9 + d), y: p.y, z: p.z - Math.sin(p.h) * (0.9 + d), h: p.h }; };
// (beside it and asked again until in: on a busy machine the seat was asked for before the host had D beside it, or
// the car had moved on meanwhile, and the one refusal was the end of it)
if (!part) {
  const refused = [];
  for (const t0 = Date.now(); car && D.seat()?.role !== 'driver' && Date.now() - t0 < 60000; ) {
    const s = side(1), beside = () => { const e = D.seat()?.entity, p = e && sim.entities.pose(e); return p && Math.hypot(p.x - s.x, p.z - s.z) < 1; };
    D.send({ kind: 'request', request: { kind: 'walk', pose: { x: s.x, y: s.y, z: s.z, h: 0, moving: false } } });
    await until(() => D.seat()?.role === 'walker' && beside(), 10000);
    D.results('enterSeat');
    D.send({ kind: 'enterSeat', entity: ref, role: 'driver' });
    const n = refused.length;
    await until(() => D.seat()?.role === 'driver' || (refused.push(...D.results('enterSeat').filter((r) => !r.ok)), refused.length > n), 10000);
  }
  if (refused.length) log(`D refused first: ${JSON.stringify(refused)}`);
  check(D.seat()?.role === 'driver', `D at the wheel of a car standing by the cathedral (${car && `${vehicleOf(car).id} ${car.id}`}, ${JSON.stringify(D.seat())})`);
}

// P: a page on a touch screen near it, on foot 1.5 m off its far side
const at = pose() ?? { x: dom.x, y: 14, z: dom.y };
const cam = `${at.x + ox},${at.y + 40},${at.z + oz + 40},${at.x + ox},${at.y},${at.z + oz}`;
const Q = `server=ws://127.0.0.1:${hostPort}&cam=${cam}&crop=256&res=0.5&shadow=0&ao=0&bloom=0&taa=0&refl=0&weather=clear&hour=13`;
const ctx = await browser.newContext({ viewport: { width: 960, height: 640 }, hasTouch: true });
const P = await ctx.newPage();
P.on('pageerror', (e) => console.log(`  P page error: ${e.message}`));
await P.goto(`${url}?${Q}`);
await P.waitForFunction(() => window.__sim?.player && window.__crafts && window.__life?.group.visible, null, { timeout: 300000 });
const s = side(-2 * 0.9 - 1.5);
const seatButton = () => P.evaluate(() => { const b = document.querySelector('#seat-button'); return b && getComputedStyle(b).display !== 'none' ? b.textContent : null; });
if (!part) {
  // in orbit mode the wheel zooms: turned back, the camera is further from what it looks at
  const far = () => P.evaluate(() => { const T = window.__three; return T.camera.position.distanceTo(T.controls.target); });
  const far0 = await far();
  await P.mouse.move(480, 320);
  await P.mouse.wheel(0, 300);
  await until(async () => await far() > far0 * 1.05, 5000);
  const far1 = await far();
  check(far1 > far0 * 1.05, `in orbit mode the wheel zooms out (${far0.toFixed(0)} -> ${far1.toFixed(0)} m from the view's target)`);
  // (facing the car: of what is within reach E offers the one looked at first, and turned the camera's way, away from
  // D's car, P was offered a car of the traffic queued behind it and got in at its wheel)
  await P.evaluate(([s, c]) => {
    const T = window.__three, at = T.camera.position.clone().set(s.x, s.y, s.z);
    void T.nav.setWalk({ at, exact: true, facing: at.clone().set(c.x - s.x, 0, c.z - s.z).normalize() });
  }, [s, pose()]);
  const offered = await P.waitForFunction(() => window.__three.nav.onFoot && document.querySelector('#board-button:not([hidden])')?.textContent, null, { timeout: 60000 })
    .then((h) => h.jsonValue()).catch(() => null);
  check(/^Ride along in /.test(offered ?? ''), `P on foot beside it is offered a seat beside D: ${JSON.stringify(offered)}`);
  await P.tap('#board-button').catch(() => {});
  const aboard = await P.waitForFunction(() => window.__sim.seat()?.role === 'passenger' && window.__three.nav.mode === 'ride' && window.__three.nav.ride, null, { timeout: 15000 })
    .then(() => true, () => false);
  check(aboard, `a tap on it: P rides along in D's car (${JSON.stringify(await P.evaluate(() => ({ seat: window.__sim.seat(), mode: window.__three.nav.mode })))})`);

  // a finger dragged across the screen: the view turns round the car
  const cdp = await ctx.newCDPSession(P);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const before = await P.evaluate(() => window.__three.nav.ride?.dyaw ?? null);
  await touch('touchStart', 300, 320);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', 300 + i * 30, 320); await wait(30); }
  await touch('touchEnd');
  const after = await P.evaluate(() => window.__three.nav.ride?.dyaw ?? null);
  log(`dyaw ${before} -> ${after}`);
  check(before !== null && after !== null && Math.abs(after - before) > 0.3, `a finger dragged across the screen turns P's view round the car (${before?.toFixed(2)} -> ${after?.toFixed(2)} rad)`);

  // the seat switch: in the car to the next free seat, D keeping the wheel; in the speedboat, from the wheel to the gun
  // and back
  const inCar = aboard && await until(async () => (await seatButton()) === 'Change seat', 10000), seat0 = await P.evaluate(() => window.__sim.seat()?.index);
  await P.tap('#seat-button').catch(() => {});
  const moved = inCar && await P.waitForFunction((was) => { const s = window.__sim.seat(); return s?.role === 'passenger' && s.index !== was && window.__three.nav.craft?.id === 'passenger'; }, seat0, { timeout: 15000 }).then(() => true, () => false);
  check(inCar && moved && D.seat()?.role === 'driver', `riding along in the car the seat switch says Change seat, a tap on it: P in another seat, D still at the wheel (${JSON.stringify(await P.evaluate(() => window.__sim.seat()))}, ${JSON.stringify(D.seat())})`);
}
const BOAT = { x: 8160.5, z: 2880.5, h: 1.8 };
if (!part) {
  await P.tap('#board-button').catch(() => {});
  await P.waitForFunction(() => window.__three.nav.onFoot, null, { timeout: 30000 }).catch(() => {});
  await P.evaluate((at) => window.__crafts.find((c) => c.id === 'boat').enter(at), BOAT);
}
// (the page's boat shell on too, not the host's seat alone: under load the page was once left out of it, C and W doing
// nothing)
const piloting = () => P.waitForFunction(() => window.__sim.seat()?.role === 'pilot' && window.__sim.craftOf()?.type === 'boat' && window.__sim.craftOf().placed
  && window.__three.nav.craft?.id === 'boat', null, { timeout: 60000 }).then(() => true, () => false);
const seatNow = () => P.evaluate(() => `${JSON.stringify(window.__sim.seat())}, the page's shell ${window.__three.nav.craft?.id ?? 'none'}`);
if (!part) {
  const atWheel = await piloting();
  const toGun = atWheel && await P.waitForFunction(() => { const b = document.querySelector('#seat-button'); return b && getComputedStyle(b).display !== 'none' && b.textContent; }, null, { timeout: 10000 })
    .then((h) => h.jsonValue(), () => null);
  check(toGun === 'Change seat', `at the speedboat's wheel the seat switch is shown: ${JSON.stringify(toGun)} (${JSON.stringify(await P.evaluate(() => window.__sim.seat()))})`);
  await P.tap('#seat-button').catch(() => {});
  const gunner = await P.waitForFunction(() => window.__sim.seat()?.role === 'passenger' && window.__three.nav.craft?.id === 'passenger', null, { timeout: 15000 }).then(() => true, () => false);
  const toWheel = gunner && await until(async () => (await seatButton()) === 'Change seat', 10000);
  check(gunner && toWheel, `a tap on it: P at the gun, the button still saying Change seat (${JSON.stringify(await P.evaluate(() => window.__sim.seat()))}, ${JSON.stringify(await seatButton())})`);
  await P.tap('#seat-button').catch(() => {});
  check(await piloting(), `another tap: P back at the wheel (${await seatNow()})`);
}

// with mouse and keyboard: C to the gun shows the crosshair and takes the mouse (a key press is the gesture Chrome
// wants), a click fires (the host's shot), C back steers; the lock refused (a browser wanting a click), the crosshair
// still shown and the first click both takes the mouse and fires; out of the boat with X, on foot the crosshair again,
// the mouse taken and a click fires
const crosshair = () => P.evaluate(() => !!document.querySelector('#arms .crosshair')?.checkVisibility());
const locked = () => P.evaluate(() => document.pointerLockElement === document.querySelector('canvas'));
// (the button held over two of the page's frames at least: the trigger is read once a frame, and with the machine busy
// a frame took longer than the 120 ms click, which then fired nothing)
const frames2 = () => P.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const firesOnClick = async () => {
  const me = await P.evaluate(() => window.__sim.player), t0 = sim.tick;
  await P.mouse.move(480, 320);
  await P.mouse.down(); await Promise.all([wait(120), frames2()]); await P.mouse.up();
  const ok = await until(() => sim.eventsSince(t0).some((e) => e.kind === 'shot' && e.player === me), 10000);
  if (!ok) log('no shot', JSON.stringify(await P.evaluate(() => { const n = window.__three.nav; return { held: n.held, mode: n.mode, slot: n.arms.slot, lock: !!document.pointerLockElement, seat: window.__sim.seat() }; })), JSON.stringify(sim.eventsSince(t0).map((e) => e.kind)));
  return ok;
};
const gunCycle = async (refuse) => {
  // (the mouse given back, as by a lock lost, and the next asked for refused once, as by a browser without a click)
  if (refuse) {
    await P.evaluate(() => {
      window.__three.nav.releaseMouse();
      const c = document.querySelector('canvas'), own = c.requestPointerLock;
      c.requestPointerLock = () => { c.requestPointerLock = own; document.dispatchEvent(new Event('pointerlockerror')); return Promise.reject(new Error('refused')); };
    });
  }
  await P.keyboard.press('KeyC');
  const atGun = await P.waitForFunction(() => window.__sim.seat()?.role === 'passenger' && window.__three.nav.craft?.id === 'passenger', null, { timeout: 15000 }).then(() => true, () => false);
  await until(async () => atGun && await crosshair() && await locked() === !refuse, 10000);
  const seen = atGun && await crosshair(), mouse = await locked();
  check(seen && mouse === !refuse, `C at the wheel${refuse ? ', the lock refused' : ''}: P at the gun, the crosshair shown, the mouse ${mouse ? 'taken' : 'not taken'}`);
  const fired = atGun && await firesOnClick(), after = await locked();
  check(fired && after, `${refuse ? 'the first' : 'a'} click at the gun fires a shot the host records (the mouse taken: ${after})`);
  await P.keyboard.press('KeyC');
  const back = await piloting(), boatId = await P.evaluate(() => window.__sim.craftOf()?.id);
  const v0 = sim.crafts.get(boatId)?.core.motion.speed ?? 0, w0 = sim.tick;
  // (held until the boat is 1 m/s faster, ~10 host ticks alone, not for a fixed 1.5 s: the keys go with the page's
  // frames, fewer on a busy machine)
  await P.keyboard.down('KeyW'); await until(() => (sim.crafts.get(boatId)?.core.motion.speed ?? 0) > v0 + 1, 15000); await P.keyboard.up('KeyW');
  const v1 = sim.crafts.get(boatId)?.core.motion.speed ?? 0, kept = await locked();
  check(back && kept && v1 > v0 + 1, `C again: P back at the wheel, the mouse kept (${kept}: the boat's view turns with it), W drives the boat (${v0.toFixed(1)} -> ${v1.toFixed(1)} m/s in ${sim.tick - w0} host ticks)`);
};
// how far a mouse move of 250 px (right: with the right button held) turns the chase view round the craft piloted (the
// view's bearing against the craft's heading, so its own turning does not count), rad; let go, how far off its bearing
// before after 2 s, or within 4 s more if not yet back (a loaded machine's few frames drew the spring slower: 0.19 rad)
// (the craft of the seat held, the pilot's or a passenger's)
const yaw = () => P.evaluate(() => {
  const d = window.__three.camera.getWorldDirection(window.__three.camera.position.clone()), S = window.__sim, id = S.seat()?.entity.id;
  return Math.atan2(d.x, d.z) - ((S.craftOf() ?? S.crafts().find((c) => c.id === id))?.core.pose.h ?? 0);
});
const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const swung = async (right) => {
  const y0 = await yaw();
  if (right) await P.mouse.down({ button: 'right' });
  for (let i = 1; i <= 10; i++) { await P.mouse.move(480 + i * 25, 320); await wait(20); }
  await wait(200);
  const y1 = await yaw();
  if (right) await P.mouse.up({ button: 'right' });
  await P.mouse.move(480, 320);
  await wait(2000);
  await until(async () => apart(await yaw(), y0) < 0.1, 4000);
  return { turn: apart(y1, y0), back: apart(await yaw(), y0) };
};
if (!part) {
  await gunCycle(false);
  const free = await locked() ? await swung(false) : null, held = free && await swung(true);
  check(free && held && free.turn < 0.05 && held.turn > 0.3 && held.back < 0.1,
    `at the speedboat's wheel the mouse alone leaves the chase view behind (${free?.turn.toFixed(2)} rad), with the right button held it swings it (${held?.turn.toFixed(2)} rad), let go it springs back (${held?.back.toFixed(2)} rad off after 2 s or more)`);
  await gunCycle(true);
  const hull = await P.evaluate(() => { const p = window.__sim.craftOf().core.pose; return { x: p.x, z: p.z }; });
  await P.keyboard.press('KeyE');
  const onFoot = await P.waitForFunction(() => window.__three.nav.onFoot && window.__sim.seat()?.role === 'walker', null, { timeout: 30000 }).then(() => true, () => false);
  // out of the boat on the river beside it, swimming once the step out has sunk into the water: not set down on a bank
  // somewhere (owner 2026-11-28)
  const swimming = await P.waitForFunction(() => window.__three.nav.foot.swimming, null, { timeout: 5000 }).then(() => true, () => false);
  const out = await P.evaluate(() => { const f = window.__three.nav.foot; return { x: f.pos.x, z: f.pos.z }; });
  const off = Math.hypot(out.x - hull.x, out.z - hull.z);
  check(onFoot && off < 6 && swimming, `E on the river: P beside the boat (${off.toFixed(1)} m from its middle), swimming (${swimming})`);
  // (the MG out of the orbit menu: bare hands swing, they do not shoot, and draw nothing in the hand)
  await P.evaluate(() => { window.__sim.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } }); window.__three.nav.arms.select(1); });
  await until(() => P.evaluate(() => { window.__three.nav.arms.select(1); return window.__three.nav.arms.weapon?.id === 'mg'; }), 5000);
  // swimming on with W, the gun in hand dips with the strokes (drawn low, swaying), and comes back up still
  const gunY = () => P.evaluate(() => window.__three.nav.arms.view.hand.children[0]?.position.y ?? null);
  await P.keyboard.down('KeyW'); await wait(1500);
  const dipped = await gunY();
  await P.keyboard.up('KeyW');
  check(swimming && dipped !== null && dipped < -0.04, `swimming on, the gun in hand dips with the strokes (${dipped?.toFixed(3)} m)`);
  await until(async () => onFoot && await crosshair() && await locked(), 10000);
  const footMouse = await locked();
  check(onFoot && await crosshair() && footMouse, `X: P out of the boat on foot, the crosshair shown, the mouse taken (${footMouse})`);
  check(onFoot && await firesOnClick(), 'a click on foot fires a shot the host records');
}

// the menu open at its vehicles (a tab of their own)
const vehiclesMenu = async () => {
  await P.evaluate(() => window.__menu.menu.open());
  await P.locator('#menu [role=tab]', { hasText: /^Vehicles/ }).click({ timeout: 10000 });
};
if (!part) {
  // up to the map and into the combat plane by its button: flying, the mouse taken as at the gun (Nav follows any craft
  // that aims with the mouse; the plane was missed once), else the first click takes it; a click fires its MG
  await P.evaluate(() => window.__three.nav.setOrbit());
  await wait(800);
  await vehiclesMenu();
  await P.locator('#menu button.tile', { has: P.locator('.tile-name', { hasText: /^Combat plane$/ }) }).click({ timeout: 10000 }).catch((e) => log(`combat plane button: ${e.message}`));
  const flying = await P.waitForFunction(() => window.__three.nav.craft?.mouse === true, null, { timeout: 30000 }).then(() => true, () => false);
  let planeMouse = flying && await until(locked, 5000);
  if (flying && !planeMouse) { await P.mouse.click(480, 320); planeMouse = await until(locked, 5000); }
  check(flying && planeMouse, `the combat plane flying: the mouse taken (${planeMouse})`);
  check(flying && await firesOnClick(), 'a click in the combat plane fires a shot the host records');
}

// Every aircraft (nav/craft.ts AIRCRAFT: each type a player sits in in the air) from the map: E high up puts P under
// an open paraglider. Each takes the mouse (the combat plane fires with it).
const cathedral = { x: dom.x, y: dom.z ?? 20, z: dom.y };
// Near Schalding, the open meadow gives the gyroplane room for its ground start and the airship a clear berth.
const meadow = { x: 773, y: 30, z: 688 };
const AIRCRAFT_ENTRY = {
  helicopter: { button: /^Helicopter$/, ground: true },
  fireHelicopter: { button: /^Fire helicopter$/, ground: true },
  gunship: { button: /^Military helicopter$/, ground: true },
  airship: { button: /^Airship$/, target: meadow, ground: true },
  floatplane: { button: /^Plane$/ },
  gyroplane: { button: /^Gyroplane$/, target: meadow, ground: true },
  glider: { button: /^Glider$/ },
  jet: { button: /^Jet$/ },
  fighter: { button: /^Combat plane$/ },
  bomberPlane: { button: /^Bomber plane$/ },
  jetpack: { button: /^Jetpack$/, ground: true },
  wingsuit: { button: /^Wingsuit$/, ground: true },
};
const unknown = AIRCRAFT.filter((t) => !AIRCRAFT_ENTRY[t]);
if (!part && unknown.length) check(false, `every aircraft has its button in this gate (missing: ${unknown.join(', ')})`);
const underCanopy = () => P.waitForFunction(() => window.__three.nav.craft?.id === 'paraglider' && window.__sim.seat()?.role === 'pilot' && window.__sim.craftOf()?.type === 'paraglider',
  null, { timeout: 10000 }).then(() => true, () => false);
// The paraglider P hangs under flies: on the host over a second and a half it goes forward at about its trim speed and
// sinks at about its glide's rate, the page draws it where the host has it (not left hanging where it opened), and D
// held turns it.
const pid = await P.evaluate(() => window.__sim.player);
const wing = () => { const me = [...sim.crafts.values()].find((c) => c.type === 'paraglider' && c.pilot === pid); return me ? { ...me.core.pose, tick: sim.tick } : null; };
const flies = async () => {
  const from = wing(), at = (p) => p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : 'none';
  // (measured once it has flown 10 m: opening, it waits for its tiles and takes up its sink from none, more of the
  // window on a busy machine; one that hangs never gets there)
  const away = from && await until(() => { const w = wing(); return w && Math.hypot(w.x - from.x, w.z - from.z) > 10; }, 15000);
  if (from && !away) {
    const me = [...sim.crafts.values()].find((c) => c.type === 'paraglider' && c.pilot === pid);
    return { ok: false, why: `it hangs where it opened (host ${at(from)} -> ${at(wing())}; ${me ? `${me.core.result}, velocity ${JSON.stringify(me.core.velocity)}, input ${JSON.stringify(me.input)}` : 'gone'})` };
  }
  const a = wing();
  await until(() => a && sim.tick - a.tick >= 1.5 / STEP, 20000);
  const b = wing(), seen = await P.evaluate(() => window.__sim.craftOf()?.core.pose ?? null), c = wing();
  if (!a || !b || !c || !seen) return { ok: false, why: `no paraglider (host ${at(b)}, page ${at(seen)})` };
  const s = (b.tick - a.tick) * STEP, fwd = ((b.x - a.x) * Math.sin(a.h) + (b.z - a.z) * Math.cos(a.h)) / s, sink = (a.y - b.y) / s;
  const off = Math.hypot(seen.x - c.x, seen.y - c.y, seen.z - c.z);
  await P.keyboard.down('KeyD'); await until(() => { const w = wing(); return !w || Math.abs(w.h - b.h) > 0.3; }, 15000); await P.keyboard.up('KeyD');
  const d = wing(), turned = d ? Math.abs(d.h - b.h) : 0;
  const T = GLIDE.trim, S = GLIDE.sink;
  // (the page's within 20 m: it runs ahead of the host, and on a busy machine the two are read a second apart; left
  // where it opened it would be 27 m behind by now)
  return { ok: fwd > T * 0.7 && fwd < T * 1.6 && sink > S * 0.4 && sink < S * 2 && off < 20 && turned > 0.3,
    why: `${fwd.toFixed(1)} m/s forward, sinking ${sink.toFixed(2)} m/s, the page's ${off.toFixed(1)} m off the host's, D turns it ${turned.toFixed(2)} rad` };
};
const enter = async (type) => {
  await P.evaluate(() => window.__three.nav.setOrbit());
  await wait(800);
  const entry = AIRCRAFT_ENTRY[type];
  if (!entry) return false;
  await P.evaluate((d) => { const T = window.__three; T.controls.target.set(d.x, d.y, d.z); T.camera.position.set(d.x, d.y + 60, d.z + 60); T.camera.lookAt(T.controls.target); }, entry.target ?? cathedral);
  await vehiclesMenu();
  await P.locator('#menu button.tile', { has: P.locator('.tile-name', { hasText: entry.button }) }).click({ timeout: 10000 }).catch((e) => log(`${type} button: ${e.message}`));
  const inIt = await P.waitForFunction((t) => window.__sim.craftOf()?.type === t && window.__sim.craftOf().placed && window.__three.nav.craft?.mouse === true, type, { timeout: 30000 }).then(() => true, () => false);
  // (the glide in from the map's view over)
  await wait(1200);
  // the chase camera behind the craft as drawn (a look whose group stays at the origin had it look on from there)
  const off = inIt && await P.evaluate(() => { const p = window.__sim.craftOf().core.pose, c = window.__three.camera.position; return Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z); });
  if (inIt && !(off < 40)) log(`the ${type}'s chase camera ${off.toFixed(0)} m from it`);
  return inIt && off < 40;
};
// m over the street the aircraft is put for the low way out: under it no canopy has its 4 m to open in
const LOW = 7;
// Starting beside the test's traffic car can put an aircraft against a roof before it gains enough speed to hurt its pilot.
const dryCrash = { x: 7950, y: 23, z: 2742, h: Math.PI / 2 };
for (const type of ours) {
  // X low in the air, where no canopy fits: P is beside the aircraft's boxes at its height in that frame (read in the
  // frame X is taken, against the aircraft as the page has it), not on the street under it, and falls onto it. Out of
  // a suit (the wingsuit) the canopy opens where its wearer is as on foot, low as it is: the one way out up there
  const suit = craftOf(type).worn === 'suit';
  const lowIn = await enter(type), lc = lowIn && sim.crafts.get(sim.seat(pid)?.entity.id);
  // (X in the frame the page first has it there: a plane is 40 m on within half a second, over other ground; put there
  // again if the page drew no frame in that while, as on a loaded machine)
  let out = null;
  for (let k = 0; lc && !out && k < 3; k++) {
    sim.placeCraft(lc.id, { ...lc.core.pose, x: s.x, z: s.z, y: s.y + LOW, ground: false });
    out = await P.waitForFunction(([x, y, z]) => {
      const n = window.__three.nav, c = window.__sim.craftOf(), p = c?.core.pose;
      if (!p || Math.hypot(p.x - x, p.z - z) > 15 || Math.abs(p.y - y) > 3) return false;
      const pose = { ...p }, ok = n.getOut(), f = n.foot;
      return { ok, pose, onFoot: n.onFoot, shell: n.craft?.id ?? null, x: f.pos.x, z: f.pos.z, feet: f.feet, ground: n.world.support(f.pos.x, f.pos.z, f.feet) };
    }, [s.x, s.y + LOW, s.z], { timeout: 5000, polling: 'raf' }).then((h) => h.jsonValue(), () => null);
  }
  const boxes = out ? craftMeets(type, out.pose) : [], clearOf = !!out && boxes.every((b) => reach(b, out.x, out.z, out.feet) <= 0);
  // (down: standing on the street, or on a thing in the way down -- the plane left comes down ahead and the fall, at
  // its speed, ends on its wing as often as beside it)
  const down = !!out && out.onFoot && await P.waitForFunction(() => {
    const n = window.__three.nav, f = n.foot, street = f.feet - n.world.support(f.pos.x, f.pos.z, f.feet + 0.5) < 0.1;
    return n.onFoot && window.__sim.seat()?.role === 'walker' && f.vy === 0 && (street || f.on) ? (street ? 'on the street' : `on ${f.on.id}`) : false;
  }, null, { timeout: 20000 }).then((h) => h.jsonValue(), () => null);
  const landed = !!down;
  if (out && out.onFoot && !down) log(`not down: ${JSON.stringify(await P.evaluate(() => { const n = window.__three.nav, f = n.foot; return { mode: n.mode, seat: window.__sim.seat(), feet: f.feet, vy: f.vy, on: f.on?.id ?? null, sup: n.world.support(f.pos.x, f.pos.z, f.feet + 0.5), swim: f.swimming, x: f.pos.x, z: f.pos.z }; }))}, host seat ${JSON.stringify(sim.seat(pid))}`);
  if (suit) check(!!out && out.ok && out.shell === 'paraglider' && await underCanopy() && !sim.crafts.has(lc.id),
    `X ${LOW} m up in the ${type}: P under the paraglider opened there, the ${type} stowed (${out ? `shell ${out.shell}, the ${type} ${sim.crafts.has(lc.id) ? 'left in the world' : 'gone'}` : `not in it low (in ${lowIn})`})`);
  else check(!!out && out.ok && out.onFoot && clearOf && Math.abs(out.feet - boxes[0].y) < 1.1 && out.feet - out.ground > 2 && landed,
    `X ${LOW} m up in the ${type}: P beside it at its height, outside its boxes (${clearOf}), falling, then down (${down}): ${out ? `feet ${out.feet.toFixed(1)}, the ${type}'s foot ${boxes[0]?.y.toFixed(1)}, the ground ${out.ground.toFixed(1)}, on foot ${out.onFoot}, shell ${out.shell}` : `not in it low (in ${lowIn})`}`);
  // (the aircraft left taken away once P is down: a helicopter let down there stood under the next one's way out, and
  // its roof was landed on, 4 m over the street)
  if (lc && sim.crafts.has(lc.id)) sim.removeCraft(lc.id);
  // A plane crashed (put by the host in the air too slow to fly: it drops nose first; the floatplane over the river, the
  // others over the street): its wreck stays there and the page has P on foot beside it, hurt and standing, in the
  // river swimming -- not back in the air at a safe point (owner 2026-11-29)
  if (lc?.core.flight) {
    const wet = type === 'floatplane';
    // (upstream from the boat's spot: downstream a Zille stands at the landing stage, and P came down on its floorboards)
    const at = wet ? { ...BOAT, h: BOAT.h + Math.PI, y: await P.evaluate((q) => window.__three.nav.world.waterColumn(q.x, q.z)?.water ?? null, BOAT) } : dryCrash;
    const inPlane = await enter(type), c = inPlane && at.y !== null && sim.crafts.get(sim.seat(pid)?.entity.id);
    // (whole before it: the falls and crashes before this one are not this crash's harm)
    sim.lives.heal(`player:${pid}`);
    // (over the river low and along it: from 25 m up it came down on the bank, 22 m on)
    if (c) {
      const speed = wet ? 10 : c.core.cfg.GEAR ? 0 : 12;
      sim.placeCraft(c.id, { ...at, y: at.y + (wet ? 10 : 25), speed });
    }
    const afoot = !!c && await P.waitForFunction((w) => {
      const n = window.__three.nav, f = n.foot, sim = window.__sim;
      const hp = sim.health(`player:${sim.player}`)?.hp;
      return n.onFoot && !n.enteringWalk && sim.seat()?.role === 'walker' && (w ? f.swimming : f.vy === 0) && hp != null
        ? { x: f.pos.x, z: f.pos.z, swim: f.swimming, hp } : false;
    }, wet, { timeout: 40000 }).then((h) => h.jsonValue(), () => null);
    const w = c ? c.core.pose : null, off = afoot && w ? Math.hypot(afoot.x - w.x, afoot.z - w.z) : NaN, wreck = !!c && sim.crafts.has(c.id) && sim.wrecked({ kind: 'craft', id: c.id });
    if (c && !afoot) log(`not out of the crashed ${type}: ${JSON.stringify(await P.evaluate(() => { const n = window.__three.nav; const f = n.foot; return { hp: window.__sim.health(`player:${window.__sim.player}`)?.hp ?? null, mode: n.mode, shell: n.craft?.id ?? null, seat: window.__sim.seat(), swim: f.swimming, x: f.pos.x, z: f.pos.z, feet: f.feet, vy: f.vy, on: f.on?.id ?? null, water: n.world.waterColumn(f.pos.x, f.pos.z)?.water ?? null, pending: n.enteringWalk }; }))}, host walk ${JSON.stringify(sim.players.get(pid)?.walk?.pose)}, start ${JSON.stringify(at)}, the wreck ${JSON.stringify(c.core.pose)} ${c.core.flight.state}`);
    check(!!afoot && wreck && c.core.flight.state === 'crashed' && Math.hypot(w.x - at.x, w.z - at.z) < 60 && off < 10 && afoot.hp > 0 && afoot.hp < 100 && afoot.swim === wet,
      `the ${type} crashed ${wet ? 'into the river' : 'by the cathedral'}: its wreck lies there (${wreck}, ${w ? Math.hypot(w.x - at.x, w.z - at.z).toFixed(0) : '?'} m from where it dropped), P on foot ${Number.isFinite(off) ? off.toFixed(1) : '?'} m from it${wet ? `, swimming (${afoot?.swim})` : ''}, health ${afoot?.hp ?? '?'} (host ${sim.lives.hp(`player:${pid}`) ?? 'full'})`);
    if (c) sim.removeCraft(c.id);
  }
  const inIt = await enter(type);
  let m = await locked();
  if (inIt && !m) { await P.mouse.click(480, 320); await wait(300); m = await locked(); }
  check(inIt && m, `the ${type}'s pilot: the mouse taken (${m})`);
  // The one look round at the controls of every craft (nav/chase-rig.ts lookRound, none its own): the mouse alone
  // leaves the pilot's view behind, the right button held swings it, let go it springs back; then every other seat in
  // turn (C) keeps the mouse turning its view or aiming its gun alone (nav/craft.ts mouseTurns), and C back to the
  // controls
  const free = inIt && m ? await swung(false) : null, held = free && await swung(true);
  check(free && held && free.turn < 0.08 && held.turn > 0.3 && held.back < 0.15,
    `the ${type}'s pilot: the mouse alone leaves the view behind (${free?.turn.toFixed(2)} rad), the right button held swings it (${held?.turn.toFixed(2)} rad), let go it springs back (${held?.back.toFixed(2)} rad off after 2 s or more)`);
  // (C goes round the seats with a job and one plain seat, nav/board.ts, back to the controls)
  const turned = [], others = (SEATS.craft[type] ?? []).length > 1;
  let pilotAgain = inIt && !others;
  for (let k = 0; inIt && others && k <= SEATS.craft[type].length; k++) {
    const was = await seatNow();
    await P.keyboard.press('KeyC');
    // (the seat the host's word, the page's shell for it a moment after)
    await until(async () => (await seatNow()) !== was && await P.evaluate(() => (window.__sim.seat()?.role === 'passenger') === (window.__three.nav.craft?.id === 'passenger')), 10000);
    if (await P.evaluate(() => window.__sim.seat()?.role === 'pilot' && window.__three.nav.craft?.id !== 'passenger')) { pilotAgain = true; break; }
    const at = await seatNow();
    await wait(600);
    const look = await P.evaluate(() => window.__sim.seat()?.role) === 'passenger' ? await swung(false) : null;
    turned.push(`${at}: ${look ? look.turn.toFixed(2) : 'not there'}`);
    if (!look || look.turn < 0.15) { check(false, `the ${type}'s seat ${at}: the mouse alone turns its view (${look?.turn.toFixed(2) ?? 'not there'} rad)`); break; }
  }
  check(pilotAgain && turned.length >= (others ? 1 : 0), `in the ${type} C goes round its other seats, the mouse alone turning each one's view [${turned.join('; ')}], and back to the controls (${pilotAgain})`);
  // Use the same height as the airborne starts so the deployed canopy has room to fly.
  if (inIt && AIRCRAFT_ENTRY[type].ground) {
    const c = sim.crafts.get(sim.seat(pid)?.entity.id), q = c?.core.pose;
    if (q) {
      sim.placeCraft(c.id, { ...q, y: 150, ground: false, ...(c.core.flight ? { speed: c.core.cfg.RESPAWN_SPEED } : {}) });
      await P.waitForFunction(() => window.__sim.craftOf()?.core.pose.y > 120, null, { timeout: 30000 }).catch(() => {});
    }
  }
  const id = await P.evaluate(() => window.__sim.craftOf()?.id), p = id != null && sim.crafts.get(id)?.core.pose;
  await P.keyboard.press('KeyE');
  const glides = inIt && await underCanopy(), left = id != null && sim.crafts.get(id);
  // (beside it, not under it: the two as the host has them once the page is under the wing, neither's reach in the
  // other's)
  const w0 = wing(), l0 = left ? left.core.pose : null, apart = w0 && l0 ? Math.hypot(w0.x - l0.x, w0.z - l0.z) : 0, need = craftReach(type) + craftReach('paraglider');
  const flight = glides ? await flies() : { ok: false, why: 'not under one' };
  check(flight.ok, `the paraglider out of the ${type} flies: ${flight.why}`);
  // (a suit is stowed as the canopy opens over its wearer: nothing left flying beside it)
  if (suit) check(glides && id != null && !left, `E high in the ${type} (${p ? `${p.y.toFixed(0)} m` : 'not in it'}): P under an open paraglider, the ${type} stowed (${left ? 'left in the world' : 'gone'}; ${JSON.stringify(await P.evaluate(() => [window.__three.nav.craft?.id, window.__sim.seat()?.role]))})`);
  else check(glides && !!left && left.pilot === null && apart > need, `E high in the ${type} (${p ? `${p.y.toFixed(0)} m` : 'not in it'}): P under an open paraglider beside it (${apart.toFixed(1)} m apart, their reach ${need.toFixed(1)}), the ${type} flying on empty (${JSON.stringify(await P.evaluate(() => [window.__three.nav.craft?.id, window.__sim.seat()?.role]))})`);
}
if (part) { await browser.close(); link.close?.(); done(results.every(Boolean) ? 0 : 1); }

// the grappling hook's touch button: shown under the paraglider (P is under one now); on foot a tap on it fires a
// hook at what the view's middle meets (here the ground a few metres ahead)
const hookButton = () => P.evaluate(() => { const b = document.querySelector('#hook-button'); return !!b && getComputedStyle(b).display !== 'none'; });
check(await hookButton(), 'under the paraglider the grappling hook\'s touch button is shown');
// under the paraglider (out of the last aircraft) E folds it away into a fall on foot, the button saying so;
// falling, X opens one again, and that one flies as well.
const button = () => P.evaluate(() => { const b = document.querySelector('#board-button'); return b && !b.hidden ? b.textContent : null; });
const fold = await button();
await P.keyboard.press('KeyE');
const falling = await P.waitForFunction(() => window.__three.nav.onFoot && window.__three.nav.canOpen && window.__sim.seat()?.role === 'walker', null, { timeout: 10000 }).then(() => true, () => false);
// (the page's seat is the host's word: the paraglider is gone there by now; X again at once, as the fall from here
// lasts a few seconds only)
const gone = falling && !wing(), open = await button();
await P.keyboard.press('KeyX');
check(falling && gone && /fold paraglider/i.test(fold ?? '') && /open paraglider/i.test(open ?? ''),
  `E under the paraglider folds it away: P falls on foot, no paraglider left (the button: ${JSON.stringify(fold)}, then ${JSON.stringify(open)})`);
const reopened = falling && await underCanopy(), second = reopened ? await flies() : { ok: false, why: 'not under one' };
check(second.ok, `X falling on foot opens a paraglider that flies: ${second.why}`);
// the paraglider at the controls too: the one look round (nav/chase-rig.ts lookRound)
// (once its heading holds: the turn D gave it in flies() runs on a while, and the chase view trailing it read as the
// mouse's, 0.08 rad on a loaded machine)
if (reopened) await until(async () => { const a = wing(); await wait(500); const b = wing(); return !!a && !!b && Math.abs(b.h - a.h) < 0.01; }, 10000);
const pgFree = reopened && await locked() ? await swung(false) : null, pgHeld = pgFree && await swung(true);
check(pgFree && pgHeld && pgFree.turn < 0.08 && pgHeld.turn > 0.3 && pgHeld.back < 0.15,
  `under the paraglider: the mouse alone leaves the view behind (${pgFree?.turn.toFixed(2)} rad), the right button held swings it (${pgHeld?.turn.toFixed(2)} rad), let go it springs back (${pgHeld?.back.toFixed(2)} rad off after 2 s or more)`);
// down on the river under it: P on foot in the water, swimming (owner 2026-11-28: no "choose a dry spot" back to the map);
// put by the host a metre over the water where the speedboat was
const top = await P.evaluate((b) => window.__three.nav.world.waterColumn(b.x, b.z)?.water ?? null, BOAT), mine = wing();
const me = [...sim.crafts.values()].find((c) => c.type === 'paraglider' && c.pilot === pid);
if (me && top !== null) sim.placeCraft(me.id, { ...me.core.pose, x: BOAT.x, y: top + GLIDER_HEIGHT + 1, z: BOAT.z, h: BOAT.h });
const swam = !!mine && await P.waitForFunction(() => window.__three.nav.onFoot && window.__three.nav.foot.swimming && window.__sim.seat()?.role === 'walker', null, { timeout: 20000 }).then(() => true, () => false);
check(swam, `the paraglider down on the river: P on foot in it, swimming (${JSON.stringify(await P.evaluate(() => [window.__three.nav.mode, window.__three.nav.foot.swimming, window.__sim.seat()?.role]))})`);

await P.evaluate((s) => { const T = window.__three; void T.nav.setWalk({ at: T.camera.position.clone().set(s.x, s.y, s.z), exact: true }); }, s);
const afoot = await P.waitForFunction(() => window.__three.nav.onFoot && !window.__three.nav.enteringWalk && window.__sim.seat()?.role === 'walker', null, { timeout: 30000 }).then(() => true, () => false);
await wait(800);
// (as on a phone: no mouse taken, which would get the tap in the button's place)
await P.evaluate(() => { const f = window.__three.nav.foot; f.pitch = -0.5; f.anchor = null; window.__three.nav.releaseMouse(); });
await frames2();
const shownAfoot = await hookButton();
await P.tap('#hook-button').catch((e) => log(`hook button: ${e.message}`));
// (a line that holds, or, aimed at ground nearer than a hold is taken, the line flying out at nothing)
const anchor = await P.waitForFunction(() => { const n = window.__three.nav; return n.foot.anchor ?? (n.hookLine.flying ? { cast: true } : null); }, null, { timeout: 5000, polling: 'raf' }).then((h) => h.jsonValue(), () => null);
check(afoot && shownAfoot && !!anchor, `on foot the button is shown (${shownAfoot}), a tap on it fires the hook (${anchor ? (anchor.cast ? 'cast at nothing' : `holds at ${anchor.x.toFixed(1)}, ${anchor.y.toFixed(1)}, ${anchor.z.toFixed(1)}`) : 'none'})`);

await Promise.all(parts);
await browser.close();
link.close?.();
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} ride-along: ${results.filter(Boolean).length}/${results.length}`);
done(ok ? 0 : 1);
