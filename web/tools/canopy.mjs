// The paraglider let go of and opened again, on a small synthetic world (no city data): through the real host
// (WorldSim, SimServer, a client per player over a CloneLink) player A flies a paraglider (its shell's CraftLink), lets
// go of it into a free fall on foot (nav/foot.ts fallAt, its poses sent as the page's walk sends them), opens a canopy
// again while falling, and does so many times; B, near, sees the wing vanish and the body fall, then the wing again.
// The fall keeps the wing's velocity, stays within the host's walk bound (no pose clamped), and lands; on the ground
// no canopy opens, in a jump from a run one does and flies on at the run's speed. Out of every aircraft and the drone low in the air, where none opens, the body starts
// beside the craft's boxes at its height and falls from there, the host taking that start as it is, also with a roof
// a step under the first spot beside it (from another, where it is open), and with a roof a step under the side it is
// stepped out to (a fall, not onto the roof: nav/spots.ts wayOut). Beside a wall a
// canopy is refused, in the open it fits.
// usage (in web/): node tools/canopy.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink } from './lib.mjs';
console.log('PLAN 22');

const { makeWorld } = await imp('checks/world.ts');
const { WorldModel } = await imp('src/world/model.ts');
const { fetchGzip } = await imp('src/fetch.ts');
const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { GLIDER_HEIGHT, hoverAircraft } = await imp('src/sim/craft/craft-motion.ts');
const { craftOf, CRAFT_TYPES } = await imp('src/sim/crafts/index.ts');
const { WALK_BOUNDS, boundWalk, letGo } = await imp('src/sim/walk-bounds.ts');
const { CraftLink, AIRCRAFT } = await imp('src/nav/craft.ts');
const { canopyFits } = await imp('src/sim/craft/craft-collision.ts');
const { besideSolids, fallSpot, craftMeets, reach, meetShapes, bailSpots, bailClear, craftReach, BAIL_DROP } = await imp('src/sim/solids.ts');
const { Foot } = await imp('src/nav/foot.ts');
const { wayOut } = await imp('src/nav/spots.ts');
const { Glide } = await imp('src/nav/glide.ts');
const { MoveKeys } = await imp('src/nav/move-keys.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));

// flat ground, its top at y 10; a wall 80 m high off to one side (x 200..204), where nothing else here flies
const G = 10, WALL = { x0: 200, x1: 204, z0: 150, z1: 250, y0: G, y1: G + 80, mat: 'wall' };
const pond = (x, z) => x >= 36 && x < 96 && z >= 44 && z < 76;
const { meta } = await makeWorld({ size: [256, 256], ground: () => G, surface: (x, z) => pond(x, z) ? 'water' : 'grass', boxes: [WALL] });
const cache = new WorldModel({ N: meta.tiles.N, load: (p) => fetchGzip(`data/${p}`) });
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const sim = new WorldSim(traffic(), { crafts: { meta, model: cache, now: () => performance.now() } });
const server = new SimServer(sim, null, { nodes: () => [], ready: async () => () => {} });
server.interest = 400;

const player = (name, x, z) => {
  const s = server.connect(name), link = sessionLink(s), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  return { c, link };
};
const A = player('a', 128, 128), B = player('b', 140, 128), all = [A, B];
const tick = () => { for (const p of all) p.c.update(STEP); server.update(STEP); for (const p of all) p.link.deliver(); };
tick();

// A's shell: its CraftLink, and its walk (the page's Foot over the same ground)
const ctx = { nav: { stepOut: null }, sim: Promise.resolve(A.c), tiles: { meta, model: cache, now: () => performance.now() } };
const glider = new CraftLink(ctx, 'paraglider');
await null;
const world = { support: () => G, blocked: () => false };
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
const foot = new Foot(camera, { target: new THREE.Vector3() }, new MoveKeys(), new Glide(camera), () => world, () => []);

// the page's walk body (nav.ts walkBody): put down the first frame, then its pose each frame
let body = false, clamped = 0, fastest = 0, last = null;
const walkFrame = () => {
  foot.updateWalk(STEP, null);
  const pose = { x: foot.pos.x, y: foot.feet, z: foot.pos.z, h: foot.yaw, moving: true };
  if (last && boundWalk(last, pose, STEP) !== pose) clamped++;
  fastest = Math.max(fastest, -foot.vy);
  last = pose;
  A.c.send(body ? { kind: 'seatInput', role: 'walker', input: pose } : { kind: 'request', request: { kind: 'walk', pose } });
  body = true;
  tick();
};
const HANDS_OFF = { drive: 0, turn: 0, lift: 0, side: 0 };
const flyFrame = () => { glider.input(HANDS_OFF); tick(); };
const release = () => {
  const { p, velocity: v, heading } = glider.craft.core.motion, vel = { ...v };
  glider.close(true);
  foot.fallAt({ x: p.x, y: p.y - GLIDER_HEIGHT, z: p.z }, vel, heading);
  body = false; last = null;
  return vel;
};
// as X on foot opens one (nav.ts openWing): refused unless in the air
const reopen = () => {
  const at = foot.canopySpot();
  if (!at) return false;
  glider.open();
  glider.spawn({ ...at, y: at.y + GLIDER_HEIGHT });
  return true;
};
const bCrafts = () => B.c.crafts().filter((c) => c.type === 'paraglider');
const bAvatars = () => B.c.traffic.avatars.filter((a) => a.player === 'a');

// a jump from a run: the canopy opens in it (X in the air), flies on the way of the run at its speed and lands
const keys = foot.keys, run = (n) => { keys.add(MoveKeys.of('KeyW')); keys.shift = true; for (let i = 0; i < n; i++) walkFrame(); keys.clear(); keys.shift = false; };
foot.fallAt({ x: 60, y: G, z: 100 }, { x: 0, y: 0, z: 0 }, Math.PI / 2);
for (let i = 0; i < 5; i++) walkFrame();
run(20);
const ranAt = foot.flight;
foot.jump();
run(8);
const jumpAt = { x: foot.pos.x, up: foot.feet - G }, inJump = reopen();
// (its tiles load meanwhile: held still until they are in)
for (let i = 0; i < 400 && !(glider.craft?.core.motion.p.x > jumpAt.x + 0.5); i++) { flyFrame(); await new Promise((r) => setTimeout(r, 2)); }
const j = glider.craft?.core.motion, jv = j?.velocity.x;
let flew = 0;
for (; flew < 30 / STEP && !glider.craft?.core.ended; flew++) flyFrame();
check(ranAt.x > 15 && jumpAt.up > 0.5 && jumpAt.up < 1 && inJump && A.c.seat()?.role === 'pilot' && jv > 0.7 * ranAt.x,
  `in a jump from a run (${ranAt.x.toFixed(1)} m/s, ${jumpAt.up.toFixed(2)} m up) a canopy opens, flying on at ${jv?.toFixed(1)} m/s`);
check(!!glider.craft?.core.ended && j.p.x > jumpAt.x + 2, `and lands ${(j.p.x - jumpAt.x).toFixed(1)} m on after ${(flew * STEP).toFixed(1)} s`);
glider.close(true);
// (the landed wing gone before the next is asked for)
for (let i = 0; i < 3; i++) tick();
body = false; last = null;

// a wing 300 m up, flying at 16 m/s along +x; its tiles loaded before the steps
glider.open();
glider.spawn({ x: 60, y: G + 300, z: 128, h: Math.PI / 2, speed: 16 });
for (let i = 0; i < 400 && !(glider.craft && glider.craft.core.motion.p.x > 75); i++) { flyFrame(); await new Promise((r) => setTimeout(r, 2)); }
check(A.c.seat()?.role === 'pilot' && glider.craft?.core.motion.p.x > 75 && bCrafts().length === 1 && bCrafts()[0].pilot === 'a',
  `A flies the paraglider and B sees it (x ${glider.craft?.core.motion.p.x.toFixed(1)})`);

// let go: a body falls from where the wing was, its velocity kept
const v0 = release(), x0 = foot.pos.x, y0 = foot.feet;
for (let i = 0; i < 30; i++) walkFrame();
const across = (foot.pos.x - x0) / (30 * STEP);
check(A.c.seat()?.role === 'walker' && A.c.seat()?.entity.kind === 'avatar' && bCrafts().length === 0 && bAvatars().length === 1,
  'let go: A is a body on foot; B sees the wing gone and the body');
check(Math.hypot(v0.x, v0.z) > 8 && across > 0.85 * v0.x && across <= v0.x + 0.01 && foot.feet < y0 - 1,
  `the fall keeps the wing's speed across (${v0.x.toFixed(1)} m/s at release, ${across.toFixed(1)} m/s over 1 s) and drops (${(y0 - foot.feet).toFixed(1)} m)`);
check(Math.abs(bAvatars()[0].pose.y - foot.feet) < 3, `B sees the body falling (at ${bAvatars()[0]?.pose.y.toFixed(1)}, the walk at ${foot.feet.toFixed(1)})`);

// open again while falling: a wing over the body, B sees the wing and no body
check(reopen(), 'falling high, a canopy opens');
for (let i = 0; i < 3; i++) flyFrame();
const m = glider.craft?.core.motion;
check(A.c.seat()?.role === 'pilot' && m && Math.abs(m.p.y - GLIDER_HEIGHT - foot.feet) < 2 && Math.abs(m.p.x - foot.pos.x) < 2 && m.velocity.x > 5,
  `the wing opens where the body is, flying on its way (at ${m?.p.x.toFixed(1)}, ${m?.p.y.toFixed(1)}, ${m?.velocity.x.toFixed(1)} m/s)`);
check(bCrafts().length === 1 && bAvatars().length === 0, 'B sees the wing again and the body gone');

// many times: one wing and no body left over, A seated in each
let seatsOk = true;
for (let k = 0; k < 40; k++) {
  release();
  for (let i = 0; i < 6; i++) walkFrame();
  seatsOk &&= A.c.seat()?.role === 'walker';
  if (!reopen()) { seatsOk = false; break; }
  for (let i = 0; i < 4; i++) flyFrame();
  seatsOk &&= A.c.seat()?.role === 'pilot';
}
check(seatsOk && sim.crafts.size === 1 && sim.avatars.size === 0 && bCrafts().length === 1 && bAvatars().length === 0,
  `40 times let go and opened again: A seated each time, one wing in the world, no body left (${sim.crafts.size} crafts, ${sim.avatars.size} bodies)`);

// Out of every craft into a paraglider within one frame, as X high up does (nav.ts getOut): the craft's controls
// sent that frame are still held by the host for their tick when the seat changes, and are not the wing's (a plane's
// lever taken for a paraglider's input left it hanging in the air). The wing flies: forward at about its trim speed,
// sinking at about its glide's rate, turned by its own input.
const HANDS = { turn: 1, drive: 1, lift: 1, side: 1 }, LEVER = { turn: 1, pitch: 1, throttle: 1 };
const WATER = { throttle: 1, steer: 1, drift: true };
const HELD = { boat: WATER, jetski: WATER, fireBoat: WATER, zille: WATER, kayak: WATER, hovercraft: HANDS, helicopter: HANDS, fireHelicopter: HANDS, gunship: HANDS, airship: HANDS, jetpack: HANDS, wingsuit: HANDS, skateboard: HANDS,
  drone: null, floatplane: LEVER, gyroplane: LEVER, glider: LEVER, jet: LEVER, fighter: LEVER, bomberPlane: LEVER };
const loading = (c) => c.result === 'loading' || c.motion?.waiting === true || c.flight?.waiting === true;
// (a craft with no controls, the gun, has no pilot to come out of it)
const others = CRAFT_TYPES.filter((t) => t !== 'paraglider' && craftOf(t).seats[0].role === 'pilot'), P = craftOf('paraglider').tuning.law;
check(others.every((t) => t in HELD), `every craft type has its controls in this gate (${others.filter((t) => !(t in HELD)).join(', ') || 'all'})`);
const flown = [];
glider.close(true);
tick();
for (const type of others.filter((t) => t in HELD)) {
  const from = new CraftLink(ctx, type);
  await null;
  from.open();
  const watercraft = HELD[type] === WATER;
  from.spawn({ x: 60, y: watercraft ? G : G + 300, z: 60, h: Math.PI / 2, speed: type === 'airship' ? 7 : 20 });
  for (let i = 0; i < 6; i++) { from.input(HELD[type]); tick(); }
  // (till it flies: the tiles round it are in then, and the wing opened under it steps from its first tick)
  for (let i = 0; i < 400 && !(from.craft && !loading(sim.crafts.get(from.craft.id).core)); i++) { from.input(HELD[type]); tick(); await new Promise((r) => setTimeout(r, 2)); }
  const id = from.craft?.id, at = from.craft?.core.pose ?? { x: 60, y: G + 300, z: 60 };
  // (its last controls stamped for page ticks to come, as a page that runs ahead of its host's ticks sends them, and
  // the wing's own a few ticks late, as a network bunches them)
  for (let k = 1; k <= 4; k++) A.link.send([{ kind: 'seatInput', role: 'pilot', input: HELD[type], seq: 1e9 + k, tick: A.c.page + k }]);
  from.close();
  glider.open();
  // The watercraft seats exercise input isolation, with the next craft placed high by this fixture.
  glider.spawn({ x: at.x, y: watercraft ? G + 260 : at.y - 40, z: at.z, h: Math.PI / 2, speed: 16 });
  for (let i = 0; i < 6; i++) { tick(); await new Promise((r) => setTimeout(r, 2)); }
  // (a step waiting for a tile of its collision's is not taken: the tiles given time to come, and only the ticks
  // stepped counted)
  const wing = () => [...sim.crafts.values()].find((c) => c.pilot === 'a' && c.type === 'paraglider');
  const fly = async (n, input) => {
    let stepped = 0;
    for (let i = 0; i < 2000 && stepped < n; i++) {
      glider.input(input); tick();
      if (wing() && wing().core.result !== 'loading') stepped++;
      else await new Promise((r) => setTimeout(r, 2));
    }
    return stepped === n;
  };
  if (!await fly(5, HANDS_OFF)) { flown.push(`NOT ${type}: no paraglider`); continue; }
  const a = { ...wing().core.motion.p };
  await fly(45, HANDS_OFF);
  const b = { ...wing().core.motion.p }, h0 = wing().core.motion.heading, fwd = (b.x - a.x) / (45 * STEP), sink = (a.y - b.y) / (45 * STEP);
  await fly(30, { ...HANDS_OFF, turn: 1 });
  const turned = Math.abs(wing().core.motion.heading - h0);
  const ok = id !== undefined && A.c.seat()?.role === 'pilot' && fwd > 0.7 * P.trim && fwd < 1.6 * P.trim && sink > 0.4 * P.sink && sink < 2 * P.sink && turned > 0.3;
  flown.push(`${ok ? '' : 'NOT '}${type} ${fwd.toFixed(1)} m/s, sinking ${sink.toFixed(2)}, turned ${turned.toFixed(2)} rad`);
  glider.close(true);
  tick();
  if (id !== undefined) sim.removeCraft(id);
}
check(!flown.some((f) => f.startsWith('NOT')), `out of every craft with its controls held, the paraglider flies and answers its own (${flown.join('; ')})`);

// Out of every aircraft, and the drone, low in the air (too low for a canopy under it): as X does there (nav.ts
// fallBeside), the body starts beside the craft's boxes at its height and falls with its velocity; the host puts it
// down there in the tick the seat is left and clamps no pose of the fall.
const LOW = 8, lows = [];
for (const type of [...AIRCRAFT, 'drone']) {
  const from = new CraftLink(ctx, type);
  await null;
  from.open();
  from.spawn({ x: 60, y: G + LOW, z: 60, h: Math.PI / 2, speed: type === 'airship' ? 7 : 20 });
  for (let i = 0; i < 400 && !(from.craft && !loading(sim.crafts.get(from.craft.id).core)); i++) { from.input(HELD[type]); tick(); await new Promise((r) => setTimeout(r, 2)); }
  const c = from.craft;
  if (!c) { lows.push(`NOT ${type}: no craft`); continue; }
  const pose = { ...c.core.pose }, boxes = craftMeets(type, pose), at = besideSolids(world, boxes);
  const under = Math.min(...boxes.map((b) => b.y));
  const noCanopy = under - G < BAIL_DROP;
  const outside = !!at && boxes.every((b) => reach(b, at.x, at.z, at.y) <= 0), level = !!at && Math.abs(at.y - boxes[0].y) < 0.01 && at.y > G + 3;
  if (!at) { lows.push(`NOT ${type}: no room beside it`); from.close(true); tick(); continue; }
  ctx.nav.stepOut = { ...at, h: pose.h, moving: false };
  from.close();
  ctx.nav.stepOut = null;
  const v0 = letGo(c.core.velocity, pose, at), off = (v0.x - c.core.velocity.x) * (at.x - pose.x) + (v0.z - c.core.velocity.z) * (at.z - pose.z);
  foot.fallAt(at, v0, pose.h);
  body = false; last = null;
  const clamped0 = clamped;
  walkFrame();
  const first = foot.feet, seat = sim.seat('a'), seen = seat && sim.entities.pose(seat.entity), walker = A.c.seat()?.role === 'walker';
  for (let i = 0; i < 60 * 10 && foot.feet > G; i++) walkFrame();
  const ok = noCanopy && outside && level && walker && off > 0 && Math.abs(first - at.y) < 0.5 && !!seen && Math.abs(seen.y - first) < 1.5 && Math.hypot(seen.x - foot.pos.x, seen.z - foot.pos.z) < 30
    && foot.feet === G && clamped === clamped0;
  lows.push(`${ok ? '' : 'NOT '}${type} beside it at ${at.y.toFixed(1)} (its foot ${boxes[0].y.toFixed(1)}, outside ${outside}, no canopy ${noCanopy}), first frame ${first.toFixed(1)}, the host's ${seen?.y.toFixed(1)}, landed ${foot.feet.toFixed(1)}, clamped ${clamped - clamped0}`);
  sim.removeCraft(c.id);
  tick();
}
check(!lows.some((f) => f.startsWith('NOT')), `out of every aircraft and the drone ${LOW} m up, too low for a canopy: the body starts beside its boxes at its height, not on the ground, pushed off it, and falls there (${lows.join('; ')})`);

// The same with a roof a step under the first spot beside it (a jet low by a roof): the fall starts from another spot
// beside it, open below (nav.ts fallBeside, sim/solids.ts fallSpot), not refused for that one roof. Every aircraft
// and the drone, turned four ways.
const roofs = [];
for (const type of [...AIRCRAFT, 'drone']) for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  const boxes = craftMeets(type, { x: 60, y: G + LOW, z: 60, h, bank: 0, pitch: 0 }), first = besideSolids(world, boxes);
  if (!first) { roofs.push(`NOT ${type} ${h.toFixed(1)}: no room beside it`); continue; }
  // (the roof all along that spot's side, from halfway out to it)
  const b0 = boxes[0], fx = first.x - b0.x, fz = first.z - b0.z, top = b0.y - 0.5;
  const onRoof = (x, z) => (x - b0.x) * fx + (z - b0.z) * fz > 0.5 * (fx * fx + fz * fz);
  const roofed = { support: (x, z, y) => (onRoof(x, z) && y >= top ? top : G), blocked: () => false, waterColumn: () => null };
  const at = fallSpot(roofed, boxes, 1.7), drop = at ? at.y - roofed.support(at.x, at.z, at.y + 0.01) : 0;
  const ok = !!at && drop >= 1.7 && boxes.every((b) => reach(b, at.x, at.z, at.y) <= 0);
  if (!ok) roofs.push(`NOT ${type} ${h.toFixed(1)}: ${at ? `from ${drop.toFixed(1)} m up` : 'none'}`);
}
check(!roofs.length, `out of every aircraft and the drone ${LOW} m up with a roof a step under the first spot beside it, turned four ways: the fall starts beside it where it is open below (${roofs.length ? roofs.join('; ') : 'all'})`);

// The way out chosen (nav/spots.ts wayOut, as nav.ts getOut takes it) with a roof a step under the side stepped out
// to (exitFrom's first), open on the other: every aircraft in the air falls from beside it where it is open below,
// not stepped out onto that roof (a jet, bomber or helicopter 7 m up by a shelter's roof put the player there,
// waiting for the walk, not falling: ride-along's low way out failed one run in three). The roof is solid to the
// ground, as the voxels are. A car, not in the air, still steps onto it.
const ontoRoof = [];
for (const type of AIRCRAFT) for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  const pose = { x: 60, y: G + 7, z: 60, h, bank: 0, pitch: 0 }, boxes = craftMeets(type, pose), top = pose.y - 1;
  // (exitFrom's side: out of the facing to the right, 3 m; the roof from 1 m out that way)
  const onRoof = (x, z) => (x - pose.x) * -Math.cos(h) + (z - pose.z) * Math.sin(h) > 1;
  const roofed = { support: (x, z, y) => (onRoof(x, z) && y >= top ? top : G), blocked: (x, z, y0) => onRoof(x, z) && y0 < top,
    inside: () => true, waterColumn: () => null };
  const way = wayOut(roofed, pose, 3, boxes, true), car = wayOut(roofed, pose, 3, boxes, false), at = way.fall;
  const drop = at ? at.y - roofed.support(at.x, at.z, at.y + 0.01) : 0;
  const ok = way.walk.exact && !car.fall && !!at && drop >= 1.7 && !onRoof(at.x, at.z) && boxes.every((b) => reach(b, at.x, at.z, at.y) <= 0);
  if (!ok) ontoRoof.push(`NOT ${type} ${h.toFixed(1)}: ${at ? `falls from ${drop.toFixed(1)} m up${onRoof(at.x, at.z) ? ' over the roof' : ''}` : 'stepped out'} (a roof to step to ${way.walk.exact}, the car's fall ${!!car.fall})`);
}
check(!ontoRoof.length, `out of every aircraft 7 m up with a roof a step under the side it is stepped out to, turned four ways: the way out is a fall beside it where it is open, not onto the roof (${ontoRoof.length ? ontoRoof.join('; ') : 'all'})`);

// Out of every aircraft high in the air, as X does there (nav.ts underCanopy): the paraglider opens beside it, not
// under it (the helicopter left sinking came down on the wing), and the helicopter left flies on with the speed it
// had. Each helicopter from every way of flying; in the ticks after, hands off both, neither's reach comes into the
// other's (their origins further apart than the two's reach, however each is turned).
const FLYING = {
  ahead: { drive: 1 }, hover: {}, back: { drive: -1 }, climbing: { drive: 1, lift: 1 }, 'turning right': { drive: 1, turn: 1 }, 'turning left': { drive: 1, turn: -1 },
  'sliding right': { side: 1 }, 'sliding left': { side: -1 }, 'ahead sliding right': { drive: 1, side: 1 }, 'ahead sliding left': { drive: 1, side: -1 },
  'turning right sliding left': { drive: 1, turn: 1, side: -1 }, 'turning left sliding right': { drive: 1, turn: -1, side: 1 },
};
const wingOf = () => [...sim.crafts.values()].find((c) => c.pilot === 'a' && c.type === 'paraglider');
const stepped = async (n, each, c) => {
  let k = 0;
  for (let i = 0; i < 3000 && k < n; i++) {
    each(); tick();
    const craft = c ?? wingOf();
    if (craft && !loading(craft.core)) k++; else await new Promise((r) => setTimeout(r, 2));
  }
  return k === n;
};
const bails = [], coasts = [];
for (const type of AIRCRAFT) {
  const poweredHover = hoverAircraft(type), SEC = Math.round(1 / STEP);
  for (const [how, held] of Object.entries(poweredHover ? FLYING : { ahead: HELD[type] })) {
    const from = new CraftLink(ctx, type), input = poweredHover ? { ...HANDS_OFF, ...held } : held;
    await null;
    from.open();
    // (backwards from further in: the world ends at x 0)
    const startSpeed = poweredHover && !held.drive ? 0 : held.drive < 0 ? -8 : 18;
    from.spawn({ x: held.drive < 0 ? 120 : 30, y: G + 150, z: 128, h: Math.PI / 2, speed: type === 'airship' ? startSpeed * 0.45 : startSpeed });
    for (let i = 0; i < 400 && !from.craft; i++) { from.input(input); tick(); }
    const c = from.craft && sim.crafts.get(from.craft.id);
    if (!c || !await stepped(SEC, () => from.input(input), c)) { bails.push(`NOT ${type} ${how}: no craft`); continue; }
    const p0 = { ...c.core.pose }, v = { ...c.core.velocity }, speed = Math.hypot(v.x, v.z), turn = c.core.motion?.yaw ?? 0;
    const at = bailSpots(type, p0, v, turn)[0], foot0 = Math.min(...craftMeets(type, p0).map((b) => b.y));
    const s = Math.sin(p0.h), co = Math.cos(p0.h), dx = at.x - p0.x, dz = at.z - p0.z, across = Math.abs(-dx * co + dz * s), along = dx * s + dz * co;
    // (the wing's speed away from the aircraft's nose line, as it opens)
    const away = Math.sign(-dx * co + dz * s) * at.speed * (-Math.sin(at.h) * co + Math.cos(at.h) * s);
    from.close();
    glider.open();
    glider.spawn({ ...at, y: at.y + GLIDER_HEIGHT });
    const need = craftReach(type) + craftReach('paraglider');
    let near = Infinity, seen = 0, at1 = null, v1 = 0, v3 = 0;
    // (a plane left flies on at its own speed and is put back where it comes down: followed for 2 s, a helicopter
    // till it has sunk past the wing and beyond)
    const ticks = (poweredHover ? 8 : 2) * SEC;
    const flew = await stepped(ticks, () => {
      const w = wingOf();
      if (w && w.core.result !== 'loading') { near = Math.min(near, Math.hypot(w.core.pose.x - c.core.pose.x, w.core.pose.z - c.core.pose.z)); seen++; }
      if (seen === SEC) { at1 = { ...c.core.pose }; v1 = Math.hypot(c.core.velocity.x, c.core.velocity.z); }
      if (seen === 3 * SEC) v3 = Math.hypot(c.core.velocity.x, c.core.velocity.z);
      glider.input(HANDS_OFF);
    });
    const beside = across >= bailClear(type) - 0.01 && Math.abs(along) < 0.5 && Math.abs(at.y - foot0) < 0.01 && away > 1 && at.speed <= 16.01;
    const ok = flew && beside && near > need && c.pilot === null && A.c.seat()?.role === 'pilot';
    bails.push(`${ok ? '' : 'NOT '}${type} ${how}: ${across.toFixed(1)} m beside (clear from ${bailClear(type).toFixed(1)}), ${away.toFixed(1)} m/s away, nearest ${near.toFixed(1)} (reach ${need.toFixed(1)})`);
    if (poweredHover && type !== 'airship' && speed > 5) {
      // (in the way it flew: its first second's way along its velocity as it was left)
      const way = at1 ? ((at1.x - p0.x) * v.x + (at1.z - p0.z) * v.z) / speed : 0, sunk = p0.y - c.core.pose.y;
      // (a turn's speed across the nose goes sooner than the speed along it; a brake to a hover left a third after
      // 1 s and nothing after 3)
      const on = way > 0.7 * speed && v1 > 0.45 * speed && v3 > 0.2 * speed && v3 < v1 && v1 < speed && sunk > 20;
      coasts.push(`${on ? '' : 'NOT '}${type} ${how}: left at ${speed.toFixed(1)} m/s, ${way.toFixed(1)} m on in 1 s, ${v1.toFixed(1)} m/s then, ${v3.toFixed(1)} after 3 s, sunk ${sunk.toFixed(0)} m`);
    }
    glider.close(true);
    tick();
    sim.removeCraft(c.id);
    tick();
  }
}
const helis = AIRCRAFT.filter((type) => type === 'helicopter' || type === 'fireHelicopter' || type === 'gunship');
check(helis.length >= 2 && !bails.some((f) => f.startsWith('NOT')), `out of every aircraft high up (hovering aircraft from every way of flying: ${AIRCRAFT.filter(hoverAircraft).join(', ')}), the paraglider opens beside it, clear of it and flying off, and neither's reach comes into the other's after (${bails.join('; ')})`);
check(coasts.length >= 8 * helis.length && !coasts.some((f) => f.startsWith('NOT')), `each helicopter left in the air flies on the way it flew, slowing and sinking (${coasts.join('; ')})`);

// A canopy opens only clear of the voxels (special-craft.ts openAt): in the open and 12 m from the wall it fits, 4 m
// from the wall (its span reaches in) it is refused.
const col = new CraftLink(ctx, 'paraglider');
await null;
const fits = async (at, from) => {
  const w = col.open();
  for (let i = 0; i < 400; i++) { w.prefetch(at, { x: 0, y: 0, z: 0 }); const r = canopyFits(w, at, from); if (r !== 'loading') return r; await new Promise((r) => setTimeout(r, 5)); }
  return 'loading';
};
const mid = (WALL.z0 + WALL.z1) / 2, wall = [await fits({ x: 120, y: G + 40, z: mid, h: 0 }), await fits({ x: WALL.x0 - 12, y: G + 40, z: mid, h: 0 }), await fits({ x: WALL.x0 - 4, y: G + 40, z: mid, h: 0 })];
check(wall[0] === true && wall[1] === true && wall[2] === false, `a canopy fits in the open and 12 m from a wall, and is refused 4 m from it (${wall.join(', ')})`);
// (out of an aircraft: not to a spot the far side of a wall from it)
const past = [await fits({ x: WALL.x1 + 12, y: G + 40, z: mid, h: 0 }), await fits({ x: WALL.x1 + 12, y: G + 40, z: mid, h: 0 }, { x: WALL.x0 - 12, z: mid }), await fits({ x: WALL.x0 - 12, y: G + 40, z: mid, h: 0 }, { x: WALL.x0 - 26, z: mid })];
check(past[0] === true && past[1] === false && past[2] === true, `a canopy beside an aircraft is refused with a wall between the two, and fits with none (${past.join(', ')})`);

glider.open();
glider.spawn({ x: 60, y: G + 300, z: 128, h: Math.PI / 2, speed: 16 });
for (let i = 0; i < 10; i++) flyFrame();

// let go and fall to the ground: within the host's walk bound all the way (no pose clamped), landed, no canopy there
release();
for (let i = 0; i < 60 * 30 && foot.feet > G; i++) walkFrame();
check(foot.feet === G && foot.vy === 0 && foot.carry.x === 0 && foot.carry.z === 0 && A.c.seat()?.role === 'walker',
  `the fall lands on the ground and stands (falling at most ${fastest.toFixed(1)} m/s)`);
check(clamped === 0 && fastest < WALK_BOUNDS.fall, `no pose of the fall clamped by the host's walk bound (${clamped}, top ${fastest.toFixed(1)} < ${WALK_BOUNDS.fall} m/s)`);
check(!reopen() && A.c.seat()?.role === 'walker' && sim.crafts.size === 0, 'on the ground no canopy opens (refused, A stays on foot)');

if (fail.length) process.exit(1);
