// The page's controls in every situation of play, on a phone and on a desktop, in headless Chrome (a page alone from
// the kept vite dev server, on the real data): on the map, the full map, on foot, following a car, at the wheel,
// in every craft as its pilot, at a gun, on a bench, under the paraglider, the drone before and while it flies. A
// touch page at each of SIZES.touch, a mouse page at each of SIZES.desktop. In each situation at each size:
//   - every control shown (CONTROLS) lies on the screen and is what a tap at its middle meets (elementFromPoint), and
//     no control or read-out (DISPLAYS) lies over another;
//   - the hovercraft and the military helicopter are got into as a player does, by ☰ and the menu's entry;
//   - a real tap (a click with the mouse) on ☰ opens the menu, whose own controls are checked the same way in each
//     of its tabs, none of which runs on for screens, and one on Resume closes it;
//   - on foot a hit from ahead, behind, the right or the left shows its arc at that edge's middle, seen over the HUD;
//   - a round under way pinned (window.__round.pin), its tracker is on the screen in every situation of play, clear
//     of every control and read-out;
//   - in play the player's own health is a bar to be seen, at a tank its fuel too, at a gun its heat; the menu offers
//     Back to a safe spot at the controls of what has one, and nowhere else;
//   - on the touch page every control of play is at least 44 px either way; a tap on the weapon's name takes the
//     next weapon, a tap on the minimap and the menu's Map open the full map, the menu's entry hides the labels and
//     shows them, a thumb held still at a gun fires on (as on foot), the menu's Back to a safe spot puts the boat
//     back, the view button swaps a passenger's view; the frame rate and the ping are on the screen; Get in/out and
//     the seat switch are at the bottom's middle and off the thumbs' rests (REST), a grappling hook's button is over
//     each rest and a tap on either fires it;
//   - the touch buttons shown are the situation's, none on the desktop but Get in/out; the help is the situation's:
//     the strip's keys on the desktop and the menu's Help, the keys or what the thumbs do; Esc is
//     the menu's key in every one; H lists all the keys and the strip again.
// usage (in web/): node tools/layout.mjs [-v] [--headed] [--only NAME,NAME] [--kind touch|desktop]; prints PASS/FAIL lines
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, web } from './data-dir.mjs';
import { pageServer } from './page-gate.mjs';

if (!fs.existsSync(path.join(dataDir, 'meta.json'))) { console.log(`SKIP layout: no ${dataDir}/meta.json`); process.exit(0); }
const verbose = process.argv.includes('-v'), headed = process.argv.includes('--headed');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const kinds = process.argv.includes('--kind') ? [process.argv[process.argv.indexOf('--kind') + 1]] : ['touch', 'desktop'];
const log = (...a) => { if (verbose) console.log(' ', ...a); };
const results = [];
const check = (ok, what) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// (a phone held across, a small one, a phone held upright; a desktop window and a small one)
const SIZES = {
  touch: [['phone landscape', 780, 360], ['small phone landscape', 568, 320], ['phone portrait', 360, 740]],
  desktop: [['desktop', 1280, 720], ['small desktop', 1024, 600]],
};
// what a player can press, and what they read: none may lie over another
const CONTROLS = 'button, input, select, summary, a[href], [role=slider], #minimap, #waypoint-chip';
const DISPLAYS = '#health, #arms .slots, #arms .crosshair, #help, #bar .mode-active .mode-detail, #perf, #round';
// the touch buttons there are (a new one is named here, and in the situations it belongs to)
const TOUCH_BUTTONS = ['#jump-button', '#hook-button', '#board-button', '#seat-button', '#handbrake-button',
  '#boat-drift-button', '#plane-throttle', '.plane-fire', '#hook-button-left', '#view-button', '#reload-button', '#bandage-button', '#crouch-button', '#drop-button'];

const { url, browser, another } = await pageServer(dataDir, { headed });
// (each page in a Chrome of its own, the first in the one pageServer gave: a Chrome draws its pages one after another)
const browsers = [];
const chrome = async () => { const b = browsers.length ? await another() : browser; browsers.push(b); return b; };

const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), [ox, oz] = meta.origin ?? [0, 0];
const dom = meta.labels.find((l) => l.kind === 'cathedral') ?? { x: 8085, y: 2771 };
// (the square before the cathedral, and the Danube below it: tools/ride-along.mjs)
const SQUARE = { x: dom.x - 40, z: dom.y - 10 }, BOAT = { x: 8160.5, z: 2880.5, h: 1.8 };
const cam = `${SQUARE.x + ox},70,${SQUARE.z + oz + 60},${SQUARE.x + ox},14,${SQUARE.z + oz}`;
const Q = `play&cam=${cam}&crop=256&res=0.5&shadow=0&ao=0&bloom=0&taa=0&refl=0&weather=clear&hour=13`;

// ------------------------------------------------------------------ in the page
// every control and read-out shown (within `scope` if given), where it lies and what a tap at its middle meets
const MEASURE = ({ CONTROLS, DISPLAYS, TOUCH_BUTTONS, scope, thumb }) => {
  const W = innerWidth, H = innerHeight, issues = [];
  const name = (e) => (e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`)
    + (e.textContent?.trim() ? ` "${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 24)}"` : e.getAttribute('aria-label') ? ` "${e.getAttribute('aria-label')}"` : '');
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  };
  // what shows of e: its box within the boxes that scroll it (the rest is reached by scrolling, not off the screen)
  const seen = (e) => {
    const b = e.getBoundingClientRect(), r = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      r.left = Math.max(r.left, q.left); r.top = Math.max(r.top, q.top); r.right = Math.min(r.right, q.right); r.bottom = Math.min(r.bottom, q.bottom);
    }
    return r;
  };
  const root = scope ? [...document.querySelectorAll(scope)] : null, inScope = (e) => !root || root.some((r) => r.contains(e));
  const items = [];
  for (const [sel, control] of [[CONTROLS, true], [DISPLAYS, false]]) {
    for (const e of document.querySelectorAll(sel)) {
      if (!shown(e) || !inScope(e)) continue;
      const r = seen(e), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
      // (scrolled out of its box, or all but a sliver)
      if (r.right - r.left < 8 || r.bottom - r.top < 8) continue;
      if (control && getComputedStyle(e).pointerEvents === 'none') continue;
      items.push({ e, r, x, y, control, name: name(e) });
    }
  }
  for (const it of items) {
    const { e, r, x, y } = it;
    if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) issues.push(`${it.name} off the screen (${Math.round(r.left)},${Math.round(r.top)} .. ${Math.round(r.right)},${Math.round(r.bottom)} of ${W}x${H})`);
    else if (it.control) {
      // (what a thumb presses in play is as big as a thumb needs; the menu's fields have their own sizes)
      if (thumb && !e.closest('#menu, #fullmap') && Math.min(r.right - r.left, r.bottom - r.top) < 43.5) issues.push(`${it.name} is ${Math.round(r.right - r.left)}x${Math.round(r.bottom - r.top)} px, under a thumb's 44`);
      const hit = document.elementFromPoint(x, y);
      if (hit !== e && !e.contains(hit)) issues.push(`${it.name} covered at its middle by ${hit ? name(hit) : 'nothing'}`);
    }
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 1 && h > 1) issues.push(`${a.name} and ${b.name} overlap by ${Math.round(w)}x${Math.round(h)} px`);
  }
  const touch = TOUCH_BUTTONS.filter((s) => { const e = document.querySelector(s); return e && shown(e); });
  const box = (sel) => { const e = document.querySelector(sel); return e && shown(e) ? e.getBoundingClientRect() : null; };
  if (thumb && !scope) {
    // REST, where a thumb rests and a stick starts: a circle of the stick's reach (touch/sticks.ts) over the corner's
    // first button (touch.css --ty), on either side
    const R = Math.min(72, Math.max(42, Math.min(W, H) * 0.16)), ty = W < H ? 96 : 16, cy = H - ty - R - 20;
    const rests = [['left', R + 24], ['right', W - R - 24]];
    const inRest = (r, cx) => Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom)) < R;
    for (const sel of ['#board-button', '#seat-button']) {
      const r = box(sel);
      if (!r) continue;
      for (const [side, cx] of rests) if (inRest(r, cx)) issues.push(`${sel} lies in the ${side} thumb's rest`);
      if (r.top < H * 0.75 || Math.max(r.left - W / 2, W / 2 - r.right) > 8) issues.push(`${sel} is not at the bottom's middle (${Math.round(r.left)},${Math.round(r.top)} .. ${Math.round(r.right)},${Math.round(r.bottom)} of ${W}x${H})`);
    }
    for (const [sel, [side, cx]] of [['#hook-button-left', rests[0]], ['#hook-button', rests[1]]]) {
      const r = box(sel);
      if (r && (r.bottom > cy - R || r.right < cx - R || r.left > cx + R)) issues.push(`${sel} is not over the ${side} thumb's rest (${Math.round(r.left)},${Math.round(r.top)} .. ${Math.round(r.right)},${Math.round(r.bottom)}, the rest ${Math.round(R)} px round ${Math.round(cx)},${Math.round(cy)})`);
    }
  }
  // (touch and desktop alike: owner 2026-11-29)
  const perf = document.querySelector('#perf');
  if (!scope && (!perf || !shown(perf) || !/^\d+ fps/.test(perf.innerText.trim()) || !shown(perf.querySelector('.ping')))) issues.push(`the frame rate and the ping are not on the screen (${JSON.stringify(perf?.innerText ?? null)})`);
  // the health's rows on (ui/health.ts): what shows of each bar
  const health = [...document.querySelectorAll('#health .row:not([hidden])')].map((row) => {
    const b = row.querySelector('.bar'), r = b.getBoundingClientRect();
    const icon = row.querySelector('svg'), i = icon && shown(icon) ? icon.getBoundingClientRect() : null;
    return { name: row.getAttribute('aria-label'), w: shown(b) ? Math.round(r.width) : 0, h: shown(b) ? Math.round(r.height) : 0, icon: i ? Math.round(Math.min(i.width, i.height)) : 0 };
  });
  const at = (sel) => { const e = document.querySelector(sel); if (!e || !shown(e)) return null; const r = e.getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
  const help = (sel) => { const e = document.querySelector(sel); return e ? { on: e.dataset.situation ?? '', text: e.textContent ?? '', shown: shown(e) } : null; };
  const reset = [...document.querySelectorAll('#menu .menu-entry')].some((e) => e.textContent === 'Back to a safe spot' && shown(e));
  return { issues, touch, health, reset, n: items.filter((i) => i.control).length, menuButton: at('#menu-button'), resume: at('#menu .menu-entry'),
    help: help('#help'), menuHelp: help('#menu .menu-help') };
};
// hits from ahead, behind, the right and the left (ui/incoming.ts, fed as client/incoming.ts reads them): each one's
// arc hugs that edge of the screen (inside the safe area) at its middle, seen there over whatever lies at the edge
const EDGE_ARCS = async () => {
  const H = window.__incoming, c = window.__three.camera, d = new window.__three.THREE.Vector3();
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const box = document.querySelector('#incoming').getBoundingClientRect(), issues = [], run = Math.round(performance.now());
  for (const [side, ahead, right] of [['ahead', 1, 0], ['behind', -1, 0], ['right', 0, 1], ['left', 0, -1]]) {
    c.getWorldDirection(d);
    const f = Math.hypot(d.x, d.z), fx = d.x / f, fz = d.z / f, p = c.position;
    // (the view's right on the map is (-fz, fx): x grows to the left of one looking along +z)
    const x = fx * ahead - fz * right, z = fz * ahead + fx * right;
    const by = `edge-${side}-${run}`;
    H.add({ by, from: { x: p.x + 40 * x, y: p.y, z: p.z + 40 * z }, hit: true }, performance.now());
    await frame();
    const e = document.querySelector(`#incoming i[data-by="${by}"]`);
    if (!e || +getComputedStyle(e).opacity < 0.5) { issues.push(`a hit from ${side} shows no arc`); continue; }
    const r = e.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    const mx = (box.left + box.right) / 2, my = (box.top + box.bottom) / 2, k = 12;
    // its outer side's middle, and a point within its stroke there
    const [gap, along, inX, inY] = { ahead: [r.top - box.top, cx - mx, cx, r.top + 6], behind: [box.bottom - r.bottom, cx - mx, cx, r.bottom - 6],
      right: [box.right - r.right, cy - my, r.right - 6, cy], left: [r.left - box.left, cy - my, r.left + 6, cy] }[side];
    e.style.pointerEvents = 'auto';
    const top = document.elementFromPoint(inX, inY);
    e.style.pointerEvents = '';
    if (gap < -1 || gap > k || Math.abs(along) > 8 || top !== e)
      issues.push(`a hit from ${side}: its arc ${Math.round(gap)} px from that edge, ${Math.round(along)} px off its middle, ${top === e ? 'seen' : `under ${top?.id || top?.className || top?.tagName}`} (${Math.round(r.left)},${Math.round(r.top)} .. ${Math.round(r.right)},${Math.round(r.bottom)})`);
  }
  return issues;
};
const frames = (P, n = 3) => P.evaluate((n) => new Promise((done) => { const f = () => (--n > 0 ? requestAnimationFrame(f) : done()); requestAnimationFrame(f); }), n);

// ------------------------------------------------------------------ the situations
const centre = (P, sel) => P.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; }, sel);
const T = (P, f, arg, ms = 60000) => P.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
const toMap = async (P, focus = SQUARE) => {
  await P.evaluate(() => { window.__map.full.isOpen && window.__map.full.close?.(); window.__three.nav.setOrbit(); });
  await T(P, () => window.__three.nav.mode === 'orbit' && !window.__three.nav.craft, null, 20000);
  await P.evaluate((s) => { const T = window.__three; T.controls.target.set(s.x, 14, s.z); T.camera.position.set(s.x, 70, s.z + 60); T.camera.lookAt(T.controls.target); }, focus);
  await wait(600);
};
const inCraft = (P, shell, type) => T(P, ([shell, type]) => window.__three.nav.craft?.id === shell && window.__sim.craftOf()?.type === type && window.__sim.craftOf().placed, [shell, type]);
const enter = (shell, type, at) => async (P) => {
  await toMap(P);
  await P.evaluate(([shell, at]) => window.__crafts.find((c) => c.id === shell).enter(at ?? undefined), [shell, at ?? null]);
  return inCraft(P, shell, type ?? shell);
};
// (as a player gets one: ☰, then its entry among the menu's vehicles, by a real tap or click)
const fromMenu = (label, shell, type, focus) => async (P, touch) => {
  await toMap(P, focus);
  const b = await centre(P, '#menu-button'), entry = P.locator('#menu button.tile', { has: P.locator('.tile-name', { hasText: new RegExp(`^${label}$`) }) });
  await (touch ? P.touchscreen.tap(b.x, b.y) : P.mouse.click(b.x, b.y));
  // (the vehicles in a tab of their own: chosen first, as a player does)
  const tab = P.locator('#menu [role=tab]', { hasText: /^Vehicles/ });
  await (touch ? tab.tap({ timeout: 10000 }) : tab.click({ timeout: 10000 }));
  await (touch ? entry.tap({ timeout: 10000 }) : entry.click({ timeout: 10000 }));
  return (await inCraft(P, shell, type ?? shell)) && !(await P.evaluate(() => window.__menu.menu.isOpen()));
};
// (C until the player is back at the wheel of the car they sit in, its drive shell on: a bus has 30 seats to pass)
const toWheel = async (P) => {
  for (let i = 0; i < 40; i++) {
    const was = await P.evaluate(() => JSON.stringify(window.__sim.seat()));
    await P.keyboard.press('KeyC');
    await T(P, (was) => JSON.stringify(window.__sim.seat()) !== was, was, 4000);
    if (await P.evaluate(() => window.__sim.seat()?.role === 'driver')) return T(P, () => window.__sim.driver() && window.__three.nav.craft?.id === 'drive', null, 10000);
  }
  return false;
};
// (C: the next seat of the vehicle the player is in)
const nextSeat = async (P) => {
  const was = await P.evaluate(() => JSON.stringify(window.__sim.seat()));
  // (pressed again if nothing came of it: a switch still being answered takes no other)
  for (let i = 0; i < 5; i++) {
    await P.keyboard.press('KeyC');
    if (await T(P, (was) => JSON.stringify(window.__sim.seat()) !== was && window.__sim.seat()?.role === 'passenger' && window.__three.nav.craft?.id === 'passenger', was, 4000)) return true;
  }
  return false;
};
// (heading west, the long way across the map: it flies on while it is measured; each on a track of its own, as the
// one before flies on empty and the next would run into it)
const plane = (type, track) => enter('plane', type, { x: SQUARE.x, y: 200 + 40 * track, z: SQUARE.z + 150 * track, h: -Math.PI / 2, type });
const afoot = (P) => T(P, () => window.__three.nav.onFoot && !window.__three.nav.enteringWalk && window.__sim.seat()?.role === 'walker');

// on the touch page: what a thumb does there (null: as it should; else what went wrong)
// (the wingsuit's wearer off their feet by the Jump button: the one way up on a touch screen but walking off an edge)
const suitJumps = async (P) => {
  const p = await centre(P, '#jump-button');
  await P.touchscreen.tap(p.x, p.y);
  return await T(P, () => window.__sim.craftOf()?.core.motion.grounded === false, null, 3000) ? null : 'a tap on Jump did not lift the wingsuit\'s wearer off their feet';
};
const holdFires = async (P, kind = 'shot') => {
  const cdp = await P.context().newCDPSession(P), t0 = await P.evaluate(() => window.__sim.tick), at = { x: 300, y: 200 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  const on = await T(P, ([since, kind]) => window.__sim.eventsSince(since).filter((e) => e.kind === kind && e.player === window.__sim.player).length >= 3, [t0, kind], 15000);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  return on ? null : 'a thumb held still at the gun did not fire repeatedly';
};
const fighterFires = async (P) => {
  // The programmatic entry has no preceding touch to tell Nav which pointer the pilot uses.
  await P.evaluate(() => window.__three.nav.releaseMouse());
  await T(P, () => !document.pointerLockElement);
  const cdp = await P.context().newCDPSession(P), at = await centre(P, '.plane-fire');
  const since = await P.evaluate(() => window.__sim.tick);
  let visibleBurst;
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    visibleBurst = await T(P, (since) => {
      const t = window.__three, sim = window.__sim, c = sim.craftOf();
      if (!c || !sim.eventsSince(since).some((e) => e.kind === 'shot' && e.player === sim.player && e.mounted)) return false;
      const d = c.core.drawn(sim.ownAlpha), m = t.camera.position.clone().copy(d.p).addScaledVector(d.up, 1.1).addScaledVector(d.fwd, 3.6);
      const left = m.clone().copy(d.up).cross(d.fwd), barrels = [-0.18, 0.18].map((x) => m.clone().addScaledVector(left, x));
      const gl = t.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const flashes = [];
      t.scene.traverseVisible((o) => {
        if (o.name === 'mg-muzzle-flash' && o.isMesh) flashes.push(o);
      });
      const aim = m.clone().project(t.camera);
      if (Math.abs(aim.x) >= 1 || Math.abs(aim.y) >= 1 || Math.abs(aim.z) >= 1) return false;
      const p = m.clone(), bounds = barrels.map((b) => {
        const mesh = flashes.find((o) => o.getWorldPosition(p).distanceTo(b) < 0.08);
        if (!mesh) return null;
        const vertices = mesh.geometry.attributes.position;
        let loX = W, hiX = 0, loY = H, hiY = 0;
        for (let i = 0; i < vertices.count; i++) {
          p.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).project(t.camera);
          const x = (1 + p.x) * W / 2, y = (1 + p.y) * H / 2;
          loX = Math.min(loX, x); hiX = Math.max(hiX, x);
          loY = Math.min(loY, y); hiY = Math.max(hiY, y);
        }
        // Each burst must span several actual render pixels, even on the phone's half-resolution buffer.
        return loX >= 0 && hiX < W && loY >= 0 && hiY < H && hiX - loX >= 3 && hiY - loY >= 4 ? { loX, hiX, loY, hiY } : null;
      });
      if (bounds.some((b) => !b)) return false;
      // The projection alone counts flashes hidden behind the cowling. Read the actual orange in the lit frame.
      const x = Math.floor(Math.min(...bounds.map((b) => b.loX))), y = Math.floor(Math.min(...bounds.map((b) => b.loY)));
      const width = Math.ceil(Math.max(...bounds.map((b) => b.hiX))) - x, height = Math.ceil(Math.max(...bounds.map((b) => b.hiY))) - y;
      const pixels = new Uint8Array(4 * width * height);
      gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let orange = 0;
      const perBarrel = [0, 0];
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
        if (r < 180 || g < 50 || g >= r * 0.78 || b >= g * 0.78) continue;
        orange++;
        const px = x + (i / 4) % width, py = y + Math.floor(i / 4 / width);
        for (const [j, q] of bounds.entries()) {
          if (px >= q.loX && px <= q.hiX && py >= q.loY && py <= q.hiY) perBarrel[j]++;
        }
      }
      return orange >= 10 && perBarrel.every((n) => n >= 3);
    }, since, 5000);
  } finally {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  if (!visibleBurst) return 'the fighter did not visibly fire from both barrels in its chase view';
  const faded = await T(P, () => {
    let flashing = false;
    window.__three.scene.traverseVisible((o) => { if (o.name === 'mg-muzzle-flash' || o.name === 'fighter-muzzle-core') flashing = true; });
    return !flashing;
  }, null, 1000);
  return faded ? null : 'the fighter muzzle flash stayed on after the trigger was released';
};
// (the phone has no T: the menu's entry)
const resetPuts = async (P) => {
  await P.evaluate(() => window.__menu.menu.open());
  await P.tap('#menu .menu-entry:text-is("Back to a safe spot")');
  return (await T(P, () => /Back on open water/.test(document.querySelector('.boat-status')?.textContent ?? ''), null, 10000)) ? null : 'the menu\'s Back to a safe spot does not put the boat back on open water';
};
// (the view turned down: the hook holds in the ground a few metres ahead; let go and landed before the next, which
// would else be fired from the reel's end, too near to hold: waited for, as on a loaded machine the fall outlasted
// a fixed 0.8 s)
const hooksFire = async (P) => {
  for (const sel of ['#hook-button', '#hook-button-left']) {
    await P.evaluate(() => { const f = window.__three.nav.foot; f.unhook(); f.pitch = -0.5; f.anchor = null; });
    await wait(300);
    await T(P, () => window.__three.nav.foot.vy === 0 && !window.__three.nav.foot.anchor, null, 10000);
    const p = await centre(P, sel);
    await P.touchscreen.tap(p.x, p.y);
    if (!(await T(P, () => window.__three.nav.foot.anchor, null, 5000))) return `a tap on ${sel} fires no hook that holds`;
  }
  await P.evaluate(() => { const f = window.__three.nav.foot; f.unhook(); f.anchor = null; });
  return null;
};
// (the phone has no comma key: the minimap tapped, and the menu's Map)
const mapsOpen = async (P) => {
  const open = () => T(P, () => window.__map.full.isOpen, null, 3000), shut = () => P.evaluate(() => window.__map.full.close());
  const p = await centre(P, '#minimap');
  await P.touchscreen.tap(p.x, p.y);
  if (!(await open())) return 'a tap on the minimap does not open the full map';
  await shut();
  await P.evaluate(() => window.__menu.menu.open());
  await P.tap('#menu .menu-entry:text-is("Map")');
  if (!(await open()) || await P.evaluate(() => window.__menu.menu.isOpen())) return 'the menu\'s Map does not open the full map';
  await shut();
  return null;
};
// (the phone has no N key: the menu's entry hides the map's labels and shows them again; the map is cropped here, so
// the labels' own switch is looked at, not their pins)
const labelsToggle = async (P) => {
  const shown = (n) => T(P, (n) => window.__map.labels.visible === n, n, 5000);
  const tap = async (label) => { await P.evaluate(() => window.__menu.menu.open()); await P.tap(`#menu .menu-entry:text-is("${label}")`); };
  if (!(await shown(true))) return 'the labels are off to begin with';
  await tap('Hide the labels');
  if (!(await shown(false))) return 'the menu\'s Hide the labels leaves the labels on';
  await tap('Show the labels');
  return (await shown(true)) ? null : 'the menu\'s Show the labels does not turn them on again';
};
const weaponSwaps = async (P) => {
  // (a weapon to swap to: a page that has not been through the situations with weapons holds the fists alone)
  await P.evaluate(() => window.__sim.send({ kind: 'request', request: { kind: 'arm', weapon: 'revolver' } }));
  await T(P, () => window.__sim.kit()?.held.includes('revolver'), null, 3000);
  const slot = () => P.evaluate(() => window.__three.nav.arms.slot), was = await slot(), p = await centre(P, '#arms .slots');
  await P.touchscreen.tap(p.x, p.y);
  await frames(P, 3);
  const now = await slot(), name = await P.evaluate(() => document.querySelector('#arms .slots .on')?.textContent);
  return now !== was && new RegExp(`^${now} `).test(name ?? '') ? null : `a tap on the weapon's name does not take the next one (slot ${was} to ${now}, shown ${JSON.stringify(name)})`;
};
// (the weapon taken out of the orbit menu's request, then into the hand by its slot's key or by taps on the slots)
const weaponOnFoot = (weapon, slot, label) => async (P, touch) => {
  await toMap(P);
  await P.evaluate(() => void window.__three.nav.toggleWalk(false));
  if (!(await afoot(P))) return false;
  await P.evaluate((weapon) => window.__sim.send({ kind: 'request', request: { kind: 'arm', weapon } }), weapon);
  if (!(await T(P, (weapon) => window.__sim.kit()?.held.includes(weapon), weapon, 3000))) return false;
  if (touch) {
    await P.evaluate(() => window.__three.nav.releaseMouse());
    await T(P, () => !document.pointerLockElement);
    const slots = P.locator('#arms .slots');
    for (let i = 0, n = await slots.locator('span').count(); i < n; i++) {
      if (await P.evaluate((slot) => window.__three.nav.arms.slot === slot, slot)) break;
      await slots.tap();
    }
  } else await P.keyboard.press(`Digit${slot}`);
  return T(P, (label) => new RegExp(label).test(document.querySelector('#arms .slots .on')?.textContent ?? ''), label, 3000);
};
// (the shots counted when Reloading first shows, by an observer of the slot: a loaded page's polls came after the
// reload, the seventh shot in)
const revolverReloads = async (P) => {
  const cdp = await P.context().newCDPSession(P);
  await P.evaluate(() => {
    const since = window.__sim.tick, shots = () => window.__sim.eventsSince(since).filter((e) => e.kind === 'shot' && e.player === window.__sim.player && e.weapon === 'revolver').length;
    window.__reloadAt = undefined;
    const o = new MutationObserver(() => {
      if (/^1 Revolver.*Reloading/.test(document.querySelector('#arms .slots .on')?.textContent ?? '')) { window.__reloadAt = shots(); o.disconnect(); }
    });
    o.observe(document.querySelector('#arms .slots'), { subtree: true, childList: true, characterData: true, attributes: true });
  });
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 420, y: 170 }] });
    await T(P, () => window.__reloadAt !== undefined, null, 30000);
    const at = await P.evaluate(() => window.__reloadAt);
    return at === 6 ? null : `a held touch did not fire six revolver shots and show Reloading (${at ?? 'no Reloading'} shots then)`;
  } finally {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
};
const katanaSwings = async (P) => {
  const since = await P.evaluate(() => window.__sim.tick);
  await P.touchscreen.tap(420, 170);
  return (await T(P, (since) => window.__sim.eventsSince(since).some((e) => e.kind === 'swing' &&
    e.player === window.__sim.player && e.weapon === 'katana' && e.style === 'sweep'), since, 5000))
    ? null : 'a tap did not swing the selected katana';
};
const heldCycles = (weapon, kind, ticks) => async (P) => {
  const cdp = await P.context().newCDPSession(P), since = await P.evaluate(() => window.__sim.tick);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 420, y: 170 }] });
    const firesAgain = await T(P, ({ since, weapon, kind, ticks }) => {
      const sim = window.__sim;
      const shots = sim.eventsSince(since).filter((e) => e.kind === kind && e.player === sim.player && e.weapon === weapon);
      return shots.length >= 2 && shots[1].tick - shots[0].tick >= ticks;
    }, { since, weapon, kind, ticks }, 6500);
    return firesAgain ? null : `the held trigger did not fire the ${weapon} again after its cycle`;
  } finally {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
};
const viewSwaps = async (P) => {
  const seat = () => P.evaluate(() => window.__crafts.find((c) => c.id === 'passenger').seatView), was = await seat(), p = await centre(P, '#view-button');
  await P.touchscreen.tap(p.x, p.y);
  return (await seat()) !== was ? null : 'a tap on the view button does not swap the passenger\'s view';
};

// name; into it (false: not reached); thumb: a check of what a thumb does there (above); touch: the touch buttons it shows; help: what its help says (on the desktop,
// on touch); menu: its menu checked too; reset: it can be put back to a safe spot; fuel: it has a tank; charge: its
// tank a charge (the jetpack's, filled again on its feet); heat: a gun
// that runs hot is at the seat; health: false where there is none to show (the map)
const FOOT_HELP = [/walk.*jump/i, /thumb/i];
const SITUATIONS = [
  { name: 'the map', into: async (P) => { await toMap(P); return true; }, thumb: labelsToggle, touch: [], menu: true, health: false, help: ['map', /drag|move/i, /drag|finger/i] },
  { name: 'the full map', scope: '#fullmap, #waypoint-chip', into: async (P) => { await toMap(P); await P.evaluate(() => window.__map.full.open()); return T(P, () => window.__map.full.isOpen); },
    touch: null, out: (P) => P.evaluate(() => window.__map.full.toggle()) },
  { name: 'on foot', into: async (P) => { await toMap(P); await P.evaluate(() => void window.__three.nav.toggleWalk(false)); return afoot(P); }, thumb: async (P) => (await mapsOpen(P)) ?? hooksFire(P),
    touch: ['#jump-button', '#hook-button', '#hook-button-left', '#crouch-button'], menu: true, hits: true, help: ['walk', ...FOOT_HELP] },
  { name: 'on foot with the revolver', into: weaponOnFoot('revolver', 1, '^1 Revolver.*6/∞'), thumb: revolverReloads,
    touch: ['#jump-button', '#hook-button', '#hook-button-left', '#crouch-button'], help: ['walk', ...FOOT_HELP] },
  { name: 'on foot with the katana', into: weaponOnFoot('katana', 2, '^2 Katana'), thumb: katanaSwings,
    touch: ['#jump-button', '#hook-button', '#hook-button-left', '#crouch-button'], help: ['walk', ...FOOT_HELP] },
  // (its magazine no longer full after the held trigger: Reload by the thumb; the crossbow's one bolt is loaded again at once)
  { name: 'on foot with the pumpgun', into: weaponOnFoot('pumpgun', 1, '^1 Pumpgun'), thumb: heldCycles('pumpgun', 'volley', 27),
    touch: ['#jump-button', '#hook-button', '#hook-button-left', '#crouch-button', '#reload-button'], help: ['walk', ...FOOT_HELP] },
  { name: 'on foot with the crossbow', into: weaponOnFoot('crossbow', 1, '^1 Crossbow'), thumb: heldCycles('crossbow', 'launch', 42),
    touch: ['#jump-button', '#hook-button', '#hook-button-left', '#crouch-button'], help: ['walk', ...FOOT_HELP] },
  { name: 'following a car', into: async (P) => {
    await toMap(P);
    await P.evaluate(() => { const T = window.__three, c = window.__life.nearest('car', T.controls.target, null); if (c) T.nav.startRide(c); });
    return T(P, () => window.__three.nav.mode === 'ride');
  }, touch: [], help: ['ride', /look/i, /look/i] },
  { name: 'at the wheel of a car', into: async (P) => {
    await toMap(P);
    await P.evaluate(() => window.__crafts.find((c) => c.id === 'drive').enter());
    return T(P, () => window.__sim.seat()?.role === 'driver' && window.__sim.driver() && !window.__sim.driver().waiting && window.__three.nav.craft?.id === 'drive', null, 120000);
  }, touch: ['#handbrake-button', '#board-button', '#seat-button'], reset: true, fuel: true, help: ['drive', /steer.*handbrake/i, /stick|thumb/i] },
  { name: 'on a passenger\'s seat of the car', after: 'at the wheel of a car', into: nextSeat, touch: ['#board-button', '#seat-button', '#view-button'], help: ['passenger', /look/i, /look/i] },
  { name: 'back at the wheel of the car', after: 'on a passenger\'s seat of the car', into: toWheel, touch: ['#handbrake-button', '#board-button', '#seat-button'], reset: true, fuel: true, help: ['drive', /steer.*handbrake/i, /stick|thumb/i] },
  { name: 'the hovercraft', into: fromMenu('Hovercraft', 'hovercraft'), touch: ['#board-button', '#seat-button'], fuel: true, help: ['hovercraft', /thrust/i, /stick/i] },
  { name: 'the jetpack', into: fromMenu('Jetpack', 'jetpack'), touch: ['#board-button'], charge: true, help: ['jetpack', /thrust/i, /stick/i] },
  { name: 'the wingsuit', into: fromMenu('Wingsuit', 'wingsuit'), thumb: suitJumps, touch: ['#board-button', '#jump-button'], help: ['wingsuit', /jump.*paraglider/i, /jump.*paraglider/i] },
  { name: 'the skateboard', into: fromMenu('Skateboard', 'skateboard'), touch: ['#board-button'], help: ['skateboard', /push.*ollie.*grind/i, /stick.*ollie/i] },
  { name: 'the helicopter', into: enter('helicopter'), touch: ['#board-button', '#seat-button'], fuel: true, help: ['helicopter', /climb/i, /stick/i] },
  { name: 'on foot beside the helicopter', after: 'the helicopter', into: async (P) => { await P.keyboard.press('KeyE'); return (await afoot(P)) && T(P, () => document.querySelector('#board-button:not([hidden])'), null, 20000); }, thumb: weaponSwaps,
    touch: ['#jump-button', '#hook-button', '#hook-button-left', '#crouch-button', '#board-button'], help: ['walk', ...FOOT_HELP] },
  { name: 'the fire helicopter', into: fromMenu('Fire helicopter', 'fireHelicopter'), touch: ['#board-button', '#seat-button', '#drop-button'], fuel: true, help: ['fireHelicopter', /bucket/i, /bucket/i] },
  { name: 'the military helicopter', into: fromMenu('Military helicopter', 'gunship'), touch: ['#board-button', '#seat-button'], fuel: true, help: ['gunship', /climb/i, /stick/i] },
  { name: 'at the military helicopter\'s gun', after: 'the military helicopter', into: nextSeat, heat: true, touch: ['#board-button', '#seat-button'], help: ['gunner', /aim.*fire/i, /aim.*fire/i] },
  { name: 'on the military helicopter\'s bench', after: 'at the military helicopter\'s gun', into: async (P) => (await nextSeat(P)) && nextSeat(P), thumb: viewSwaps, touch: ['#board-button', '#seat-button', '#view-button'], help: ['passenger', /look/i, /look/i] },
  { name: 'the airship', into: fromMenu('Airship', 'airship', 'airship', { x: 773, z: 688 }),
    touch: ['#board-button', '#seat-button'], fuel: true, help: ['airship', /climb/i, /stick/i] },
  { name: 'at the airship launcher', after: 'the airship', into: nextSeat, thumb: (P) => holdFires(P, 'launch'),
    touch: ['#board-button', '#seat-button'], help: ['gunner', /aim.*fire/i, /aim.*fire/i] },
  { name: 'at the boat\'s wheel', into: enter('boat', 'boat', BOAT), thumb: resetPuts, touch: ['#boat-drift-button', '#board-button', '#seat-button'], reset: true, fuel: true, help: ['boat', /steer.*drift/i, /stick|thumb/i] },
  { name: 'at the boat\'s gun', after: 'at the boat\'s wheel', into: nextSeat, heat: true, thumb: holdFires, touch: ['#board-button', '#seat-button'], help: ['gunner', /aim.*fire/i, /aim.*fire/i] },
  { name: 'the jet ski', into: fromMenu('Jet ski', 'boat', 'jetski'), touch: ['#boat-drift-button', '#board-button'],
    reset: true, fuel: true, help: ['jetski', /steer.*drift/i, /stick|thumb/i] },
  { name: 'the fire boat', into: fromMenu('Fire boat', 'boat', 'fireBoat'), touch: ['#boat-drift-button', '#board-button', '#seat-button'],
    reset: true, fuel: true, help: ['fireBoat', /steer.*drift/i, /stick|thumb/i] },
  { name: 'at the fire boat\'s water cannon', after: 'the fire boat', into: nextSeat, thumb: (P) => holdFires(P, 'launch'), touch: ['#board-button', '#seat-button'], help: ['gunner', /aim.*fire/i, /aim.*fire/i] },
  { name: 'the kayak', into: fromMenu('Kayak', 'boat', 'kayak'), touch: ['#boat-drift-button', '#board-button'],
    reset: true, help: ['kayak', /paddle.*steer/i, /thumb.*paddle/i] },
  { name: 'the Zille', into: fromMenu('Zille', 'boat', 'zille'), touch: ['#boat-drift-button', '#board-button', '#seat-button'],
    reset: true, fuel: true, help: ['zille', /steer.*drift/i, /stick|thumb/i] },
  { name: 'the gyroplane on a meadow', into: async (P, touch) =>
    (await fromMenu('Gyroplane', 'plane', 'gyroplane', { x: 773, z: 688 })(P, touch)) &&
      T(P, () => window.__sim.craftOf()?.core.flight.state === 'ground', null, 5000),
    touch: ['#plane-throttle', '#board-button', '#seat-button'], reset: true, fuel: true, help: ['gyroplane', /steer.*lift off/i, /throttle/i] },
  { name: 'on the gyroplane rear seat', after: 'the gyroplane on a meadow', into: async (P) => (await nextSeat(P)) && T(P, () => {
    const p = window.__three.nav.mapPose();
    return p && [p.x, p.y, p.z, p.h].every(Number.isFinite);
  }, null, 5000), thumb: viewSwaps, touch: ['#board-button', '#seat-button', '#view-button'],
    help: ['passenger', /look/i, /look/i] },
  { name: 'the floatplane', into: plane('floatplane', 0), touch: ['#plane-throttle', '#board-button'], reset: true, fuel: true, help: ['floatplane', /throttle/i, /throttle/i] },
  { name: 'the jet', into: plane('jet', 1), touch: ['#plane-throttle', '#board-button'], reset: true, fuel: true, help: ['jet', /throttle/i, /throttle/i] },
  { name: 'the combat plane', into: plane('fighter', 2), heat: true, thumb: fighterFires, touch: ['#plane-throttle', '.plane-fire', '#board-button'], reset: true, fuel: true, help: ['fighter', /fire/i, /fire/i] },
  // (E high up: beside the plane falling, then the paraglider open over the player)
  { name: 'under the paraglider', after: 'the combat plane', into: async (P) => {
    await P.keyboard.press('KeyE');
    for (let i = 0; i < 8 && !(await T(P, () => window.__three.nav.craft?.id === 'paraglider', null, 2500)); i++) await P.keyboard.press('KeyX');
    return inCraft(P, 'paraglider', 'paraglider');
  }, touch: ['#hook-button', '#hook-button-left', '#board-button'], help: ['paraglider', /steer.*hook/i, /hook/i] },
  { name: 'the drone before it flies', into: enter('fpv', 'drone', { x: SQUARE.x, y: 40, z: SQUARE.z, h: 0 }), touch: ['#board-button'], help: ['fpv', /throttle/i, /throttle/i] },
  { name: 'the drone flying', after: 'the drone before it flies', into: async (P, touch) => { await P.evaluate((how) => window.__crafts.find((c) => c.id === 'fpv').arm(how), touch ? 'touch' : 'keyboard'); return T(P, () => document.querySelector('.fpv-mode.flying'), null, 20000); },
    touch: ['#board-button'], help: ['fpv', /throttle/i, /throttle/i] },
];

// a kind's checks: the page loaded, each situation, the desktop's H; and the summary
const picked = SITUATIONS.filter((S) => !only || only.split(',').includes(S.name)).length;
console.log(`PLAN ${kinds.reduce((n, k) => n + 1 + picked + (k === 'desktop' && !only ? 1 : 0), 1)}`);
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
// a kind's situations on pages side by side, a page starting at each of these (each starts from the map, needing
// nothing of the one before it): one after the other on one page the touch kind's took 85 s
const STARTS = ['the map', 'the hovercraft', 'the floatplane'];
// (a situation going on from the one before it on the page, a seat switched or a step out, names that one: the kayak
// put between the fire boat and its cannon left C pressed in a kayak, which has no other seat)
const picks = (S) => !only || only.split(',').includes(S.name);
for (const [i, S] of SITUATIONS.entries()) {
  const before = SITUATIONS[i - 1];
  if (S.after && (before?.name !== S.after || STARTS.includes(S.name)))
    throw new Error(`layout: '${S.name}' goes on from '${S.after}', but follows ${STARTS.includes(S.name) ? 'a new page' : `'${before?.name}'`}`);
  if (S.after && picks(S) && !picks(before)) throw new Error(`layout: '${S.name}' goes on from '${S.after}': --only names both`);
}
async function run(kind) {
  const touch = kind === 'touch', [, w0, h0] = SIZES[kind][0], groups = [];
  for (const S of SITUATIONS.filter((S) => !only || only.split(',').includes(S.name))) {
    if (!groups.length || STARTS.includes(S.name)) groups.push([]);
    groups.at(-1).push(S);
  }
  const pages = await Promise.all(groups.map(async () => {
    const ctx = await (await chrome()).newContext({ viewport: { width: w0, height: h0 }, hasTouch: touch });
    const P = await ctx.newPage();
    P.on('pageerror', (e) => console.log(`  ${kind} page error: ${e.message}`));
    await P.goto(`${url}?${Q}`, { timeout: 300000 });
    return { ctx, P, up: await T(P, () => window.__map && window.__sim?.player && window.__crafts && window.__life?.group.visible && !document.body.classList.contains('loading'), null, 300000) };
  }));
  const up = pages.every((p) => p.up);
  check(up, `${kind}: the page loaded, alone (${pages.length} pages)`);
  if (up) await Promise.all(groups.map((group, k) => play(kind, pages[k].P, group, k === groups.length - 1)));
  await Promise.all(pages.map((p) => p.ctx.close()));
}
// a page's situations, and last the desktop's H
async function play(kind, P, group, last) {
  const touch = kind === 'touch', sizes = SIZES[kind], [, w0, h0] = sizes[0];
  // (the mouse taken again by a click on Resume is refused by a headless browser now and then, and a lock lost opens
  // the menu, at any moment: not this gate's matter, tools/menu.mjs has the menu)
  await P.evaluate(() => { window.__three.nav.onLockLost = () => {}; });
  // (a waypoint set: its chip is one more thing on the screen)
  await P.evaluate((s) => window.__map.waypoint.toggleAt(s.x + 300, s.z, 1), SQUARE);
  // (a round under way pinned, the tracker's longest lines: one more read-out, in every situation)
  await P.evaluate(() => window.__round.pin('live'));
  const press = (p) => (touch ? P.touchscreen.tap(p.x, p.y) : P.mouse.click(p.x, p.y));
  const measure = (scope) => P.evaluate(MEASURE, { CONTROLS, DISPLAYS, TOUCH_BUTTONS, scope: scope ?? null, thumb: touch });
  for (const S of group) {
    const reached = await S.into(P, touch).catch((e) => { log(`${S.name}: ${e.message}`); return false; });
    const bad = [];
    if (!reached) bad.push(`not reached (${JSON.stringify(await P.evaluate(() => ({ mode: window.__three.nav.mode, craft: window.__three.nav.craft?.id ?? null, seat: window.__sim.seat() })))})`);
    if (reached && touch && S.thumb) {
      await P.setViewportSize({ width: w0, height: h0 });
      await frames(P, 4);
      const wrong = await S.thumb(P).catch((e) => e.message);
      if (wrong) bad.push(wrong);
    }
    // (the strip shows for the page's first minutes, which a loaded machine's run outlasts: H twice brings it back,
    // as a player would)
    if (reached && !touch && S.help) {
      await P.keyboard.press('KeyH'); await P.keyboard.press('KeyH');
      await T(P, () => !document.querySelector('#help').hidden && !document.querySelector('#help').classList.contains('all'), null, 5000);
    }
    // the buttons and the help the situation's: they follow the page's state a frame or more later (a magazine's
    // rounds from the host's kit), so measured again until they are or 10 s have passed
    const want = S.touch && (touch ? S.touch : S.touch.filter((b) => b === '#board-button'));
    const [on, keys, thumbs] = S.help ?? [];
    const helpOk = (m) => !(S.help && !touch && (!m.help?.shown || m.help.on !== on || !keys.test(m.help.text) || !/Esc menu/.test(m.help.text)));
    for (const [size, w, h] of reached ? sizes : []) {
      await P.setViewportSize({ width: w, height: h });
      await frames(P, 4);
      let m = await measure(S.scope);
      for (const t0 = performance.now(); ((want && !same(want, m.touch)) || !helpOk(m)) && performance.now() - t0 < 10000; ) { await frames(P, 4); m = await measure(S.scope); }
      log(`${kind} ${S.name} at ${size}: ${m.n} controls, touch buttons ${m.touch.join(' ') || 'none'}, health ${JSON.stringify(m.health)}, help ${JSON.stringify(m.help)}`);
      bad.push(...m.issues.map((i) => `${size}: ${i}`));
      if (S.hits) bad.push(...(await P.evaluate(EDGE_ARCS)).map((i) => `${size}: ${i}`));
      // the health's bars: the player's own in play, the tank's where there is one, each big enough to read and
      // behind the icon of what it is of
      if (!S.scope) {
        const rows = m.health.filter((r) => r.w >= 30 && r.h >= 4 && r.icon >= 10).map((r) => r.name);
        const want = S.health === false ? [] : ['You', ...(S.fuel ? ['Fuel'] : []), ...(S.charge ? ['Charge'] : []), ...(S.heat ? ['Gun heat'] : [])];
        if (S.health === false ? m.health.some((r) => r.w) : rows.length < m.health.length || want.some((n) => !rows.includes(n)))
          bad.push(`${size}: the health's bars to be seen are ${JSON.stringify(m.health)}, not ${want.join(', ') || 'none'}`);
      }
      // the round's tracker in every situation of play
      if (!S.scope && !(await P.evaluate(() => { const e = document.querySelector('#round'), r = e?.getBoundingClientRect(); return !!r?.width && !!e.querySelector('li'); })))
        bad.push(`${size}: the round's tracker is not on the screen`);
      // (on the desktop none of the thumbs' buttons, but Get in/out, which a click presses too)
      if (want && !same(want, m.touch)) bad.push(`${size}: the touch buttons shown are ${m.touch.join(' ') || 'none'}, not ${want.join(' ') || 'none'}`);
      // the strip on the desktop: the situation's first keys
      if (!helpOk(m))
        bad.push(`${size}: the help's strip is ${JSON.stringify(m.help)}, not the one of '${on}' (${keys}, Esc menu)`);
      if (S.scope) continue;
      // ☰ by a real tap, the menu's own controls, Resume by a real tap
      if (!m.menuButton) { bad.push(`${size}: no ☰ button`); continue; }
      // (with the mouse taken there is no pointer to click with: Esc lets it go and opens the menu)
      if (await P.evaluate(() => !!document.pointerLockElement)) await P.keyboard.press('Escape'); else await press(m.menuButton);
      const open = await T(P, () => window.__menu.menu.isOpen(), null, 3000);
      if (!open) { bad.push(`${size}: ☰ (a ${touch ? 'tap' : 'click, or Esc with the mouse taken'}) does not open the menu`); continue; }
      const inMenu = await measure('#menu');
      if (S.menu) bad.push(...inMenu.issues.map((i) => `${size}, the menu: ${i}`));
      // every tab of the menu, chosen by a real tap: its controls as the page's, and none of them screens long (with
      // a mouse none scrolls at all, on a phone none runs past a screen and a half)
      for (const title of S.menu ? await P.evaluate(() => [...document.querySelectorAll('#menu [role=tab]')].map((t) => t.textContent.trim())) : []) {
        const tab = (t) => [...document.querySelectorAll('#menu [role=tab]')].find((e) => e.textContent.trim() === t);
        await press(await P.evaluate(`(() => { const r = (${tab})(${JSON.stringify(title)}).getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; })()`));
        await frames(P, 2);
        const on = await P.evaluate(`(() => { const b = document.querySelector('#menu .menu-body'); return { chosen: (${tab})(${JSON.stringify(title)}).getAttribute('aria-selected') === 'true', panels: [...b.children].filter((p) => !p.hidden).length, h: b.scrollHeight, box: b.clientHeight, screen: innerHeight }; })()`);
        if (!on.chosen || on.panels !== 1) { bad.push(`${size}, the menu: a ${touch ? 'tap' : 'click'} on the tab ${title} does not show its section alone (${JSON.stringify(on)})`); continue; }
        if (touch ? on.h > 1.5 * on.screen : on.h > on.box + 1) bad.push(`${size}, the menu's ${title}: ${on.h} px to scroll through in ${on.box} px (the screen ${on.screen} px high)`);
        bad.push(...(await measure('#menu')).issues.map((i) => `${size}, the menu's ${title}: ${i}`));
      }
      if (inMenu.reset !== !!S.reset) bad.push(`${size}: the menu ${inMenu.reset ? 'offers' : 'does not offer'} Back to a safe spot`);
      // the menu's Help: the situation's, the keys or what the thumbs do
      const mh = inMenu.menuHelp;
      if (S.help && (!mh || mh.on !== on || !(touch ? thumbs : keys).test(mh.text) || !(touch || /Esc menu/.test(mh.text))))
        bad.push(`${size}: the menu's help is ${JSON.stringify(mh)}, not the one of '${on}' (${touch ? thumbs : `${keys}, Esc menu`})`);
      // (wherever the seat switch's button is the situation's, the help tells it too)
      if (S.touch?.includes('#seat-button') && !/change seat/i.test(mh?.text ?? '')) bad.push(`${size}: the menu's help does not tell the seat switch (${JSON.stringify(mh)})`);
      if (inMenu.resume) await press(inMenu.resume);
      if (!(await T(P, () => !window.__menu.menu.isOpen(), null, 3000))) { bad.push(`${size}: a ${touch ? 'tap' : 'click'} on Resume does not close the menu`); await P.evaluate(() => window.__menu.menu.close()); }
    }
    await S.out?.(P);
    check(!bad.length, `${kind}, ${S.name}: every control on the screen and free at ${sizes.map((s) => s[0]).join(', ')}, ☰ opens the menu, the buttons and the help are the situation's${bad.length ? `\n    ${[...new Set(bad)].join('\n    ')}` : ''}`);
  }
  if (!touch && !only && last) {
    await toMap(P);
    const strip = () => P.evaluate(() => { const h = document.querySelector('#help'); return { all: h.classList.contains('all'), n: h.querySelectorAll('span').length }; });
    const a = await strip();
    await P.keyboard.press('KeyH'); await frames(P, 3);
    const b = await strip();
    await P.keyboard.press('KeyH'); await frames(P, 3);
    const c = await strip();
    check(!a.all && b.all && b.n > a.n && !c.all && c.n === a.n, `desktop: H lists all the keys (${a.n} to ${b.n}), H again the strip (${c.n})`);
  }
}
await Promise.all(kinds.map(run));
await Promise.all(browsers.map((b) => b.close()));
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} layout: ${results.filter(Boolean).length}/${results.length}`);
process.exit(ok ? 0 : 1);
