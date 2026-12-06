// The maps and the waypoint as two players on one host see them, in headless Chrome (the page from the kept vite dev
// server, the host, src/host/ws.ts, in this process on a free port): A walks near the cathedral, B sails a
// boat on the Danube ~150 m off. On A: , opens the full map; a click at its middle sets the waypoint where A stands, a
// click on the minimap a quarter of its width right of the middle sets it 280 m east (the minimap reaches 560 m to each
// edge), the distance at the top says so; the full map dragged, then a click where A's marker went lands on A again,
// zoomed there by the wheel a click on the waypoint clears it; Backspace clears it too. Each page's minimap and full
// map draw the other player, labelled, where they are. The zone (sim/zone.ts) put down and cleared from the menu: held by
// both pages, its wall in A's world, its ring on both full maps, who came in and went out told to the pages. Flags: a
// right click on A's full map and a tap held on B's put one each where clicked, neither a waypoint; both pages hold
// both, both full maps and B's minimap draw them; 30 s on they are gone from both. Neither page stalls 3 s or more
// after a full map closes (the world drawn under it queued frames a slow GPU drew only once it closed: 9-96 s).
// usage (in web/): node tools/maps.mjs [-v] [--headed]; prints PASS/FAIL lines
import fs from 'node:fs';
import path from 'node:path';
import { imp } from './lib.mjs';
import { pageServer } from './page-gate.mjs';
import { dataDir, web } from './data-dir.mjs';
console.log('PLAN 32');

if (!fs.existsSync(path.join(dataDir, 'meta.json'))) { console.log(`SKIP maps: no ${dataDir}/meta.json`); process.exit(0); }
const verbose = process.argv.includes('-v'), headed = process.argv.includes('--headed');
const log = (...a) => { if (verbose) console.log(' ', ...a); };
const results = [];
const check = (ok, what) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); };

const { serve } = await imp('src/host/ws.ts');
const host = serve({ dir: dataDir, host: '127.0.0.1', port: 0, query: 'seed=3', log: (l) => log(`host: ${l}`) });
const hostPort = await host.port;
const done = (code) => { host.close(); process.exit(code); };
const { url, browser, another } = await pageServer(dataDir, { headed });
// (B in a Chrome of its own: a Chrome draws all its pages on one thread)
const browsers = [browser, await another()];

// grid (?cam=) = world + origin; the cathedral's square and the Danube below it
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), [ox, oz] = meta.origin ?? [0, 0];
const dom = meta.labels.find((l) => l.kind === 'cathedral') ?? { x: 8085, y: 2771 };
const BOAT = { x: 8160.5, z: 2880.5, h: 1.8 };
const camAt = (x, z) => `${x + ox},70,${z + oz + 60},${x + ox},14,${z + oz}`;
const open = async (name, cam, b) => {
  const page = await b.newPage({ viewport: { width: 960, height: 640 } });
  page.on('pageerror', (e) => console.log(`  ${name} page error: ${e.message}`));
  // (the longest wait between two frames since __longest was last set to 0)
  await page.addInitScript(() => {
    let t = performance.now();
    window.__longest = 0;
    const f = (now) => { window.__longest = Math.max(window.__longest, now - t); t = now; requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await page.goto(`${url}?server=ws://127.0.0.1:${hostPort}&cam=${cam}&crop=256&res=0.5&shadow=0&ao=0&bloom=0&taa=0&refl=0&weather=clear&hour=13`);
  await page.waitForFunction(() => window.__map && window.__sim?.player && window.__crafts && window.__life?.group.visible, null, { timeout: 300000 });
  return page;
};
const [A, B] = await Promise.all([open('A', camAt(dom.x - 40, dom.y - 10), browsers[0]), open('B', camAt(BOAT.x, BOAT.z), browsers[1])]);
log('both pages loaded');
await A.evaluate(() => window.__three.nav.toggleWalk(false));
await A.waitForFunction(() => window.__three.nav.onFoot, null, { timeout: 60000 }).catch(async (e) => {
  console.log(await A.evaluate(() => { const n = window.__three.nav; return JSON.stringify({ mode: n.mode, onFoot: n.onFoot, pending: n.walkPending, entering: n.enteringWalk, t: n.controls.target }); }));
  throw e;
});
await B.evaluate((at) => window.__crafts.find((c) => c.id === 'boat').enter(at), BOAT);
await B.waitForFunction(() => window.__sim.craftOf()?.placed, null, { timeout: 60000 });
await A.waitForTimeout(1500);
await Promise.all([A, B].map((p) => p.evaluate(() => { window.__longest = 0; })));
const [pa, pb] = await Promise.all([A, B].map((p) => p.evaluate(() => window.__sim.player)));
log(`A is ${pa}, B is ${pb}`);

const pose = (page) => page.evaluate(() => { const p = window.__three.nav.mapPose(); return { x: p.x, z: p.z }; });
const wp = (page) => page.evaluate(() => window.__map.waypoint.at);
// two frames drawn from now: the chip and the full map are drawn in the frame after a change, and headless under load
// draws a few frames a second, so no fixed wait covers it (the chip of the waypoint before was read stale)
const drawn = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const chipNow = (page) => page.evaluate(() => { const c = document.querySelector('#waypoint-chip'); return c && !c.hidden ? c.querySelector('.d').textContent : null; });
const chip = async (page) => { await drawn(page); return chipNow(page); };
const metres = (t) => (t?.endsWith(' km') ? parseFloat(t) * 1000 : parseFloat(t));
const off = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity);
const box = (page, sel) => page.locator(sel).boundingBox();

// the full map: , opens it; a click at its middle: the waypoint where A stands
await A.keyboard.press('Comma');
const shown = await A.isVisible('#fullmap');
check(shown, `, opens the full map`);
if (!shown) { await Promise.all(browsers.map((b) => b.close())); done(1); }
await A.waitForTimeout(300);
const fm = await box(A, '#fullmap .marks'), mid = { x: fm.x + fm.width / 2, y: fm.y + fm.height / 2 };
let me = await pose(A);
await A.mouse.click(mid.x, mid.y);
await A.waitForTimeout(200);
let w = await wp(A);
check(off(w, me) < 3, `a click at the full map's middle sets the waypoint where A stands (${off(w, me).toFixed(1)} m off)`);
let d = await chip(A);
check(d !== null && metres(d) < 5, `the distance shown: ${d}`);

// dragged by (-220, -130) px: A's marker there; a click on it: the waypoint on A again (first cleared: it is there)
await A.keyboard.press('Backspace');
await drawn(A);
check(!(await wp(A)) && (await chipNow(A)) === null, 'Backspace clears the waypoint (and its distance)');
await A.mouse.move(mid.x, mid.y);
await A.mouse.down();
await A.mouse.move(mid.x - 110, mid.y - 65, { steps: 5 });
await A.mouse.move(mid.x - 220, mid.y - 130, { steps: 5 });
await A.mouse.up();
await A.waitForTimeout(200);
check(!(await wp(A)), 'a drag sets no waypoint');
me = await pose(A);
const at = { x: mid.x - 220, y: mid.y - 130 };
await A.mouse.click(at.x, at.y);
await A.waitForTimeout(200);
w = await wp(A);
check(off(w, me) < 3, `dragged, a click on A's marker sets the waypoint on A (${off(w, me).toFixed(1)} m off)`);
// zoomed in there by the wheel (the point under the cursor stays): a click on it clears it
for (let i = 0; i < 4; i++) { await A.mouse.wheel(0, -300); await A.waitForTimeout(50); }
await A.waitForTimeout(200);
await A.mouse.click(at.x, at.y);
await A.waitForTimeout(200);
check(!(await wp(A)), 'zoomed in, a click on the waypoint clears it');
await A.mouse.click(at.x + 40, at.y);
await A.waitForTimeout(200);
w = await wp(A);
const s = await A.evaluate(() => { const f = window.__map.full; return f.toScreen(1, 0).sx - f.toScreen(0, 0).sx; });
check(w && Math.abs(w.x - me.x - 40 / s) < 3 && Math.abs(w.z - me.z) < 3, `zoomed in (${s.toFixed(2)} px/m), a click 40 px right of A: ${(w ? w.x - me.x : NaN).toFixed(1)} m east (${(40 / s).toFixed(1)} expected)`);
await A.keyboard.press('Escape');
check(!(await A.isVisible('#fullmap')) && (await A.evaluate(() => window.__three.nav.onFoot)), 'Esc closes the full map (A still on foot)');

// the minimap (M): a click a quarter of its width right of its middle: 280 m east of A
await A.keyboard.press('KeyM');
await A.waitForFunction(() => window.__map.minimap.last, null, { timeout: 30000 });
const mm = await box(A, '#minimap canvas');
me = await pose(A);
// (at whole pixels, the event's; the minimap's pixel is ~5 m: the metres expected from the pixel clicked)
const cx = Math.round(mm.x + mm.width * 0.75), cy = Math.round(mm.y + mm.height / 2), mPerPx = 560 / (mm.width / 2);
const east = (cx - mm.x - mm.width / 2) * mPerPx, south = (cy - mm.y - mm.height / 2) * mPerPx;
await A.mouse.click(cx, cy);
await A.waitForTimeout(300);
w = await wp(A);
check(w && Math.abs(w.x - me.x - east) < 3 && Math.abs(w.z - me.z - south) < 3, `a click on the minimap a quarter of its width right of A sets the waypoint ${east.toFixed(1)} m east, ${south.toFixed(1)} m south: ${w ? `${(w.x - me.x).toFixed(1)} m east, ${(w.z - me.z).toFixed(1)} m south` : 'none'}`);
d = await chip(A);
check(d !== null && Math.abs(metres(d) - off(w, me)) < 4, `the distance shown: ${d} (${off(w, me).toFixed(0)} m)`);
// (the full map, opened again, marks it too)
await A.click('#minimap .map-expand');
await drawn(A);
const pin = await A.evaluate(() => { const { full, waypoint } = window.__map; return full.toScreen(waypoint.at.x, waypoint.at.z); });
const pinPx = await A.evaluate(({ sx, sy }) => {
  const c = document.querySelector('#fullmap .marks'), k = c.width / c.clientWidth;
  return [...c.getContext('2d').getImageData(Math.round(sx * k), Math.round((sy - 18) * k), 1, 1).data];
}, pin);
check(pinPx[0] > 200 && pinPx[1] < 120 && pinPx[2] > 160, `the minimap's expand button opens the full map, the waypoint's pin on it (rgb ${pinPx.slice(0, 3)})`);

// the other player on both maps of both pages, labelled, where they are
const sees = async (page, name, other, otherPage) => {
  await page.waitForFunction((who) => [window.__map.minimap, window.__map.full].every((m) => m.drawnOthers.some((o) => o.player === who)), other, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(300);
  const there = await pose(otherPage);
  const r = await page.evaluate((who) => {
    const { minimap, full } = window.__map, c = document.querySelector('#fullmap .marks'), k = c.width / c.clientWidth;
    const f = full.drawnOthers.find((o) => o.player === who), m = minimap.drawnOthers.find((o) => o.player === who);
    const px = f ? [...c.getContext('2d').getImageData(Math.round(f.sx * k), Math.round(f.sy * k), 1, 1).data] : null;
    return { f, m, px, me: window.__sim.player };
  }, other);
  const want = await page.evaluate(({ x, z }) => window.__map.full.toScreen(x, z), there);
  const offPx = r.f ? Math.hypot(r.f.sx - want.sx, r.f.sy - want.sy) : Infinity;
  check(!!r.m, `${name}'s minimap marks ${other}`);
  check(!!r.f && offPx < 12 && r.px[2] > 200 && r.px[0] < 150, `${name}'s full map marks ${other} where they are (${offPx.toFixed(1)} px off, rgb ${r.px?.slice(0, 3)})`);
};
await sees(A, 'A', pb, B);
await B.keyboard.press('KeyM');
await B.keyboard.press('Comma');
await sees(B, 'B', pa, A);
check(!(await wp(B)), 'the waypoint is the page\'s own: B has none');

// the flags: A's by a right click 80 px left of and 40 below A on A's full map, B's by a tap held 0.7 s 60 px right
// of B on B's; each where it was clicked, the waypoints as they were
const flagAt = async (page, dx, dy, how) => {
  // (a craft's page whose mouse lock went with the focus to the other page opens its menu itself, nav.ts: over the map)
  if (await page.isVisible('#menu')) {
    await page.focus('#menu .resume');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#menu[hidden]', { state: 'attached' });
  }
  if (!(await page.isVisible('#fullmap'))) await page.keyboard.press('Comma');
  const b = await box(page, '#fullmap .marks'), x = b.x + b.width / 2 + dx, y = b.y + b.height / 2 + dy;
  if (how === 'right') await page.mouse.click(x, y, { button: 'right' });
  else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); }
  return { sx: x - b.x, sy: y - b.y };
};
const flagsOf = (page) => page.evaluate(() => window.__sim.flags().map((f) => ({ ...f })));
const bothHold = (who) => Promise.all([A, B].map((p) => p.waitForFunction((who) => window.__sim.flags().some((f) => f.player === who), who, { timeout: 15000 }).then(() => true, () => false)));
// where page's full map has player's flag (CSS px), and how far from the point clicked on the clicker's map
const flagOn = (page, who) => page.evaluate((who) => { const f = window.__sim.flags().find((f) => f.player === who); return f && window.__map.full.toScreen(f.x, f.z); }, who);
const wpA = await wp(A);
const clickA = await flagAt(A, -80, 40, 'right');
const heldA = await bothHold(pa);
// (the tick each flag was put at, while its event is held: 10 s)
const putTick = (who) => A.evaluate((who) => window.__sim.eventsSince(0).find((e) => e.kind === 'flag' && e.player === who)?.tick ?? NaN, who);
const putA = await putTick(pa);
const onA = await flagOn(A, pa), offA = onA ? Math.hypot(onA.sx - clickA.sx, onA.sy - clickA.sy) : Infinity;
check(heldA.every(Boolean) && offA < 1.5 && off(await wp(A), wpA) < 0.01, `a right click on A's full map puts A's flag where clicked (${offA.toFixed(1)} px off), both pages hold it (${heldA}), A's waypoint kept`);
const clickB = await flagAt(B, 60, 0, 'hold');
const heldB = await bothHold(pb);
const putB = await putTick(pb);
const onB = await flagOn(B, pb), offB = onB ? Math.hypot(onB.sx - clickB.sx, onB.sy - clickB.sy) : Infinity;
check(heldB.every(Boolean) && offB < 1.5 && !(await wp(B)), `a tap held on B's full map puts B's flag where pressed (${offB.toFixed(1)} px off), both pages hold it (${heldB}), no waypoint on B`);
const [fa, fb] = await Promise.all([flagsOf(A), flagsOf(B)]);
// (each page's flags as each snapshot taken leaves them, with its tick: when a flag goes is judged by the tick of the
// snapshot that took it, and a page whose main thread a loaded machine stalled for the 2.6 s between the two flags'
// ends takes the snapshots queued meanwhile one by one, where a poll saw none of them)
await Promise.all([A, B].map((p) => p.evaluate(() => {
  const log = (window.__flagLog = []), S = window.__sim, take = S.take.bind(S);
  S.take = (w) => { take(w); log.push({ t: w.tick, held: S.flags().map((f) => f.player) }); };
})));
check(fa.length === 2 && fb.length === 2 && fa.every((f) => fb.some((g) => g.player === f.player && off(f, g) < 0.01)), `both pages hold the same two flags: ${JSON.stringify(fa)}`);
// the flag's cloth (right of and above its foot) in yellow on a map's canvas
const clothOn = (page, sel, at) => page.evaluate(({ sel, at }) => {
  const c = document.querySelector(sel), k = c.width / c.clientWidth;
  return [...c.getContext('2d').getImageData(Math.round((at.sx + 5) * k), Math.round((at.sy - 14) * k), 1, 1).data];
}, { sel, at });
const yellow = (px) => !!px && px[0] > 220 && px[1] > 170 && px[2] < 120;
await Promise.all([drawn(A), drawn(B)]);
const cloths = [];
for (const page of [A, B]) for (const who of [pa, pb]) { const at = await flagOn(page, who); cloths.push(at && await clothOn(page, '#fullmap .marks', at)); }
check(cloths.every(yellow), `both full maps draw both flags (rgb ${cloths.map((p) => p?.slice(0, 3)).join(' | ')})`);
// (B's minimap round B: A's flag ~150 m off, within its 560 m)
await B.keyboard.press('Comma');
await drawn(B);
const mini = await B.evaluate(() => {
  const f = window.__sim.flags().find((f) => f.player !== window.__sim.player), m = window.__map.minimap, c = document.querySelector('#minimap canvas');
  const size = c.clientWidth, zoom = size / 2 / 560, at = { sx: size / 2 + (f.x - m.last.x) * zoom, sy: size / 2 + (f.z - m.last.z) * zoom };
  const k = c.width / size;
  return [...c.getContext('2d').getImageData(Math.round((at.sx + 5) * k), Math.round((at.sy - 14) * k), 1, 1).data];
});
check(yellow(mini), `B's minimap draws A's flag (rgb ${mini.slice(0, 3)})`);

// the zone: the menu's Debug puts it down round where the player is and clears it; both pages hold it, A's world draws
// its wall, both full maps its ring in its colour; who came in and who went out told to every page
const zoneFrom = async (page, entry) => {
  // (open already: a craft's page whose mouse lock went with the focus to the other page opens it itself, nav.ts;
  // opened again, so the zone's tile reads as the zone is now)
  if (await page.isVisible('#menu')) await resume(page);
  if (await page.isVisible('#fullmap')) await page.keyboard.press('Comma');
  // (with the mouse taken there is no pointer to click with: Esc lets it go and opens the menu. Each page in a Chrome
  // of its own keeps its focus, and with it the lock it took)
  if (await page.evaluate(() => !!document.pointerLockElement)) await page.keyboard.press('Escape');
  else await page.click('#menu-button');
  await page.waitForSelector('#menu:not([hidden])');
  await page.click('#menu [role=tab]:has-text("Debug")');
  await page.click(`#menu button:has-text("${entry}")`);
  await resume(page);
};
// (Resume by the keyboard: a click takes the mouse, and a craft's page that loses its lock opens the menu again)
const resume = async (page) => {
  await page.focus('#menu .resume');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#menu[hidden]', { state: 'attached' });
};
const tickOf = (page) => page.evaluate(() => window.__sim.tick);
const told = (page, since, player, inside) => page.waitForFunction(({ since, player, inside }) =>
  window.__sim.eventsSince(since).some((e) => e.kind === 'zone' && e.player === player && e.inside === inside), { since, player, inside }, { timeout: 15000 })
  .then(() => true, () => false);
const zoneOf = (page) => page.evaluate(() => window.__sim.held('zone'));
// the full map's pixel on the zone's ring, west of its middle (east: a player's label there) (null: no zone held)
const ringPx = async (page) => {
  if (!(await page.isVisible('#fullmap'))) await page.keyboard.press('Comma');
  await drawn(page);
  return page.evaluate(() => {
    const z = window.__sim.held('zone'), f = window.__map.full;
    if (!z) return null;
    const { sx, sy } = f.toScreen(z.x, z.z), r = Math.max(3, z.r * (f.toScreen(1, 0).sx - f.toScreen(0, 0).sx));
    const c = document.querySelector('#fullmap .marks'), k = c.width / c.clientWidth;
    return [...c.getContext('2d').getImageData(Math.round((sx - r) * k), Math.round(sy * k), 1, 1).data];
  });
};
const green = (px) => !!px && px[1] > 160 && px[0] < 120 && px[3] > 120;
let t0 = await tickOf(B);
me = await pose(A);
await zoneFrom(A, 'Zone here');
await Promise.all([A, B].map((p) => p.waitForFunction(() => window.__sim.held('zone'), null, { timeout: 15000 }).catch(() => {})));
const [za, zb] = await Promise.all([zoneOf(A), zoneOf(B)]);
check(!!za && !!zb && off(za, me) < 3 && off(zb, me) < 3 && za.r === 30 && zb.r === 30, `the menu's Zone here puts a zone down round A (30 m), both pages hold it: ${JSON.stringify([za, zb])}`);
check(await told(B, t0, pa, true), 'B\'s page is told A came into it');
await drawn(A);
const wall = await A.evaluate(() => {
  const v = window.__map.zone(), z = window.__sim.held('zone'), p = v?.mesh.geometry.getAttribute('position');
  if (!v || !p || !z) return null;
  let lo = Infinity, hi = 0;
  for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i) - z.x, p.getZ(i) - z.z); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  return { shown: v.mesh.visible, n: p.count, lo, hi };
});
check(!!wall && wall.shown && wall.n > 24 && Math.abs(wall.lo - 30) < 0.1 && Math.abs(wall.hi - 30) < 0.1, `A's world draws the zone's wall round it at 30 m: ${JSON.stringify(wall)}`);
const [ra, rb] = [await ringPx(A), await ringPx(B)];
check(green(ra) && green(rb), `both full maps draw the zone's ring in its colour (rgba ${ra} on A, ${rb} on B)`);
t0 = await tickOf(B);
await zoneFrom(B, 'Clear the zone');
await B.waitForFunction(() => !window.__sim.held('zone'), null, { timeout: 15000 }).catch(() => {});
await zoneFrom(B, 'Zone here');
check((await told(B, t0, pa, false)) && (await told(B, t0, pb, true)), 'cleared and put down round B from B\'s menu: A is told out of it, B into it');
t0 = await tickOf(B);
await zoneFrom(B, 'Clear the zone');
const outB = await told(B, t0, pb, false);
await Promise.all([A, B].map((p) => p.waitForFunction(() => !window.__sim.held('zone'), null, { timeout: 15000 }).catch(() => {})));
await drawn(A);
const gone = await Promise.all([A, B].map((p) => p.evaluate(() => !window.__sim.held('zone') && !window.__map.zone().mesh.visible)));
check(outB && gone.every(Boolean), `the menu's Clear the zone: B is told out of it, neither page holds or draws it (${gone})`);


// 30 s after A's flag was put, A's is gone from both pages, B's (put a second or more later) still held; 30 s after
// B's, B's is gone too, and neither is drawn
const endA = putA + 30 * 30, endB = putB + 30 * 30;
await Promise.all([A, B].map((p) => p.waitForFunction((end) => window.__sim.tick >= end, endB + 2, { timeout: 120000 }).catch(() => {})));
const logs = await Promise.all([A, B].map((p) => p.evaluate(() => window.__flagLog)));
const wrong = (who, end) => logs.flatMap((log, i) => log.filter((s) => s.held.includes(who) !== s.t < end).map((s) => `${'AB'[i]} at ${s.t}: ${s.held}`));
const between = logs.map((log) => log.filter((s) => s.t >= endA && s.t < endB).length);
const late = logs.map((log) => log.filter((s) => s.t >= endB).length);
check(putB - putA >= 15 && !wrong(pa, endA).length && between.every((n) => n > 0) && late.every((n) => n > 0),
  `A's flag (tick ${putA}) held by both pages until 30 s after it was put, gone from then on, B's (tick ${putB}) still held then (${between} ticks seen between): ${JSON.stringify(wrong(pa, endA).slice(0, 4))}`);
await Promise.all([A, B].map(async (p) => { if (!(await p.isVisible('#fullmap'))) await p.keyboard.press('Comma'); await drawn(p); }));
const cloth = [];
for (const page of [A, B]) for (const f of fa) cloth.push((await clothOn(page, '#fullmap .marks', await page.evaluate(({ x, z }) => window.__map.full.toScreen(x, z), f))).slice(0, 3));
check(!wrong(pb, endB).length && !cloth.some(yellow), `30 s after B's, no flag held or drawn: ${JSON.stringify(wrong(pb, endB).slice(0, 4))}, rgb ${cloth.join(' | ')}`);

const longest = await Promise.all([A, B].map((p) => p.evaluate(() => window.__longest)));
check(longest.every((ms) => ms < 3000), `neither page stalled, its full map opened and closed again and again: the longest frame ${longest.map((ms) => (ms / 1000).toFixed(1)).join(' s on A, ')} s on B`);

await Promise.all(browsers.map((b) => b.close()));
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} maps: ${results.filter(Boolean).length}/${results.length}`);
done(ok ? 0 : 1);
