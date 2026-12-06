// Placed vehicles (sim/stands.ts), through the real host (host/node.ts nodeHost, a client per player over a CloneLink).
// On a synthetic world (a flat field, a river with banks, a cliff over it, a rough far end with no room for anything),
// its stands found by the host itself (no stands.json): a player on foot finds a helicopter, speedboat, fire boat, Zille, kayak, hovercraft, floatplane, combat plane, paraglider and wingsuit stocked near them, each sent
// once and then not again while it stands; a player 1.35 km off is sent none, and none is stocked near them. The
// helicopter is boarded, flown off and left: it stays, and its stand refills out of the player's sight; a second
// player rides along in the speedboat beside its pilot, a third finds its seat taken; the paraglider's pilot is
// launched off its cliff; bicycles stand on the river's bank, facing along it; the quad on the track through the meadow, facing along it. With every player gone far, the untouched vehicles go at once and the used ones once the
// keeping has run out. On the real data (when there): cars and crafts stocked round the cathedral, a wingsuit up on
// the cathedral itself (30 m and more over its square), off the roads (no
// car of the traffic stops for one), a car taken from its stand, nothing sent again of what stands; every craft
// type taken from a stand there and round the Veste Oberhaus moves off it, the ones stocked on land clear of the voxels;
// each airfield's planes taken from their stands lift off before their strip's end and climb away.
// The data build's stands (tools/bake-stands.mjs): baked on the synthetic world they are those the host found there;
// a host given them stocks only near a player, the page (view/stands-view.ts) draws the far ones itself, and a player
// coming at 45 m/s from 400 m sees the helicopter all the way (its stand drawn, then the real one at the same pose,
// never neither); taken, its stand is sent empty. On the real data, stands.json of its build: 4 players arriving by
// the cathedral cost the stands under 1 ms a tick (p98), the page's drawing of them under 0.5 ms a frame (p95); every
// plane's stand there a seaplane's on water or another plane's on an airfield's strip.
// usage (in web/): node tools/stands.mjs [-v]; prints PASS lines, or FAIL and exit 1
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { imp, sessionLink, synthData, wallTick } from './lib.mjs';
import { DATA, hasData } from './real-city.mjs';
import { web } from './data-dir.mjs';
console.log('PLAN 35');

const { nodeHost, readHostData, nodeModel } = await imp('src/host/node.ts');
const { VoxelCollision } = await imp('src/sim/craft/voxel-collision.ts');
const { seaplane } = await imp('src/sim/stand-finder.ts');
const { craftOf } = await imp('src/sim/crafts/index.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { DEFAULT_TUNING } = await imp('src/sim/tuning.ts');
const { craftBox, carShape } = await imp('src/sim/solids.ts');
const { SPAWN_HEIGHT, craftWorld } = await imp('src/sim/craft/craft-collision.ts');
const { readStands } = await imp('src/sim/stands-file.ts');
const { hostStart } = await imp('src/host/start.ts');
const { StandsView } = await imp('src/view/stands-view.ts');

const verbose = process.argv.includes('-v');
const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));
const REFILL = 3, UNSEEN = 40, KEEP_S = 5;
// (wake: the stocking reach these checks were written for; the default's own is checked with the baked stands)
const WIDE = { ...DEFAULT_TUNING.stands, wake: 400, keep: 120 };
const tuning = { ...DEFAULT_TUNING, stands: { ...WIDE, refill: REFILL, unseen: UNSEEN }, presence: { ...DEFAULT_TUNING.presence, after: KEEP_S } };

// a host's players, each a client whose snapshots' crafts are counted (sent: the crafts each carried)
function players(host, traffic) {
  const all = [];
  const add = (name) => {
    const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
    const p = { c, link, name, sent: [] };
    const take = link.onSnapshot;
    link.onSnapshot = (s) => { p.sent.push(s.crafts.length); take.call(link, s); };
    all.push(p);
    return p;
  };
  const tick = async (n = 1) => {
    for (let i = 0; i < n; i++) { for (const p of all) p.c.update(STEP); host.update(STEP); for (const p of all) p.link.deliver(); await settle(); }
  };
  return { add, tick };
}
const walk = (p, x, y, z, h = 0) => {
  p.c.send({ kind: 'view', view: { focus: { x, z } } });
  p.c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y, z, h, moving: false } } });
};
// 1 m off the left side of a footprint
const beside = (b, d = 1) => ({ x: b.x + Math.cos(b.h) * (b.r + d), z: b.z - Math.sin(b.h) * (b.r + d) });
const sum = (a) => a.reduce((s, n) => s + n, 0);
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
// where a stands view draws a craft standing: each instance's place
const drawnAt = (view) => view.group.children.flatMap((m) => Array.from({ length: m.count }, (_, i) => {
  const t = new THREE.Matrix4();
  m.getMatrixAt(i, t);
  return new THREE.Vector3().setFromMatrixPosition(t);
}));
// the craft types a stand stocks, and each one's input to be off (full ahead, climbing)
const STAND_CRAFTS = ['helicopter', 'fireHelicopter', 'boat', 'fireBoat', 'zille', 'kayak', 'hovercraft', 'floatplane', 'fighter', 'paraglider', 'wingsuit'];
const GO = { helicopter: { turn: 0, drive: 0, lift: 1, side: 0 }, fireHelicopter: { turn: 0, drive: 0, lift: 1, side: 0 }, hovercraft: { turn: 0, drive: 1, lift: 0, side: 0 }, paraglider: { turn: 0, drive: 0, lift: 0, side: 0 },
  wingsuit: { turn: 0, drive: 1, lift: 0, side: 0 },
  boat: { throttle: 1, steer: 0, drift: false }, fireBoat: { throttle: 1, steer: 0, drift: false }, zille: { throttle: 1, steer: 0, drift: false }, kayak: { throttle: 1, steer: 0, drift: false }, floatplane: { turn: 0, pitch: 0, throttle: 1 }, fighter: { turn: 0, pitch: 0, throttle: 1 }, skateboard: { turn: 0, drive: 1, lift: 0, side: 0 } };
// (beside a quiet street's road: none on the synthetic map, which has no roads)
const STREET_CRAFTS = ['skateboard'];

{
  const G = 6, rough = (x) => x >= 768, river = (x, z) => !rough(x) && z >= 200 && z < 290, cliff = (x, z) => x >= 400 && x < 520 && z >= 300;
  // (a meadow with an earth track 4 m wide through it, and nothing else of the field green)
  const meadow = (x, z) => x >= 520 && x < 620 && z < 190, track = (x, z) => x >= 560 && x < 564 && z >= 10 && z < 180;
  const { dir, data } = await synthData({ size: [2048, 384],
    ground: (x, z) => rough(x) ? G + ((x * 7 + z * 13) % 3) : river(x, z) ? G - 1 : cliff(x, z) ? 60 : G,
    surface: (x, z) => river(x, z) ? 'water' : track(x, z) ? 'track' : meadow(x, z) ? 'grass' : 'earth' });
  const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, tuning }, data), sim = host.sim;
  const P = players(host, () => ({ roads: [], peds: [], ctrls: [] }));
  const A = P.add('a'), B = P.add('b');
  walk(A, 200, G, 150);
  walk(B, 1950, G, 200);
  // (the host finds a block in slices of a few ms a tick, one block after another: done once it has found every block
  // near the player and stocked every stand within its reach)
  const settled = () => sim.stands.all().length > 0 && !sim.stands.searching && sim.stands.all().every((s) => s.vehicle !== null || Math.hypot(s.spot.x - 200, s.spot.z - 150) > tuning.stands.wake);
  for (let i = 0; i < 400 && !settled(); i++) await P.tick(3);
  const stands = [...sim.stands.all()], stocked = (type) => stands.find((s) => s.type === type && s.vehicle !== null);
  if (verbose) for (const s of stands) console.log(s.type, s.spot.x.toFixed(1), s.spot.z.toFixed(1), s.vehicle);
  const types = STAND_CRAFTS;
  check(types.every(stocked), `stocked near a player on foot: ${types.map((t) => `${t} ${stocked(t) ? 'yes' : 'no'}`).join(', ')}`);
  // (bicycles: on the bank's dry ground within 80 m of the river, never in it, the rough far end none; facing along
  // it, dry ground 24 m ahead: not set off into the water)
  const ahead = (s) => [3, 6, 9, 12, 15, 18, 21, 24].every((d) => !river(s.spot.x + Math.sin(s.spot.h) * d, s.spot.z + Math.cos(s.spot.h) * d));
  const bikes = stands.filter((s) => s.type === 'bicycle'), bank = (s) => !river(s.spot.x, s.spot.z) && s.spot.z > 120 && s.spot.z < 370 && ahead(s);
  const bikeCar = bikes.map((s) => s.vehicle !== null && sim.carById(s.vehicle)).find(Boolean);
  check(bikes.length > 0 && bikes.every(bank) && bikeCar?.vt === 'bicycle',
    `bicycles stand by the river facing along it (${bikes.length}: ${bikes.slice(0, 4).map((s) => `${s.spot.x.toFixed(0)},${s.spot.z.toFixed(0)}`).join(' ')}), one stocked as a bicycle (${bikeCar?.vt ?? 'none'})`);
  // (the quad: on the meadow's track, never on the bare field, facing along the track)
  const quads = stands.filter((s) => s.type === 'quad'), onTrack = (s) => track(s.spot.x, s.spot.z) && Math.abs(Math.sin(s.spot.h)) < 0.05;
  const quadCar = quads.map((s) => s.vehicle !== null && sim.carById(s.vehicle)).find(Boolean);
  check(quads.length > 0 && quads.every(onTrack) && quadCar?.vt === 'quad',
    `the quad stands on the meadow's track facing along it (${quads.map((s) => `${s.spot.x.toFixed(0)},${s.spot.z.toFixed(0)} ${(s.spot.h * 180 / Math.PI).toFixed(0)}°`).join(' ')}), stocked as a quad (${quadCar?.vt ?? 'none'})`);
  const seen = new Set(A.c.crafts().map((c) => c.type));
  check(types.every((t) => seen.has(t)), `the player's page has them (${[...seen].join(', ')})`);
  check(stands.every((s) => s.spot.x < 768) && B.c.crafts().length === 0 && sum(B.sent) === 0,
    `a player 1.35 km off is sent none and none is stocked near them (${sum(B.sent)} craft states sent)`);
  const first = sum(A.sent);
  A.sent.length = 0;
  await P.tick(30);
  check(first >= types.length && sum(A.sent) === 0, `standing, each was sent once (${first} at first, ${sum(A.sent)} in the next second)`);

  // the helicopter boarded, flown 60 m off and left there
  const hs = stocked('helicopter'), heli = hs.vehicle, hp = sim.crafts.get(heli).core.pose, at = beside(craftBox('helicopter', hp));
  walk(A, at.x, G, at.z);
  await P.tick(3);
  A.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: heli }, role: 'pilot' });
  await P.tick(2);
  check(A.c.seat()?.role === 'pilot' && A.c.seat()?.entity.id === heli && hs.vehicle === null, `a player beside it takes the helicopter (its stand let go of it)`);
  A.c.send({ kind: 'request', request: { kind: 'placeCraft', spot: { x: hp.x + 60, y: G + SPAWN_HEIGHT.helicopter, z: hp.z, h: hp.h } } });
  await P.tick(10);
  A.c.send({ kind: 'leaveSeat', pose: { x: hp.x + 64, y: G, z: hp.z, h: 0, moving: false } });
  A.c.send({ kind: 'view', view: { focus: { x: hp.x + 64, z: hp.z } } });
  await P.tick(10);
  const before = hs.vehicle;
  await P.tick(Math.ceil((REFILL + 1) / STEP));
  const left = sim.crafts.get(heli);
  check(!!left && left.pilot === null && Math.abs(left.core.pose.x - hp.x - 60) < 2, `left 60 m off, it stays (${left ? `${(left.core.pose.x - hp.x).toFixed(1)} m off its stand` : 'gone'})`);
  check(before === null && hs.vehicle !== null && hs.vehicle !== heli && sim.crafts.get(hs.vehicle)?.type === 'helicopter',
    `its stand refills ${REFILL} s later, the player ${UNSEEN}+ m off (a new helicopter ${hs.vehicle})`);

  // the speedboat: a pilot and a passenger beside them; a third finds the seat taken
  const bs = stocked('boat'), boat = bs.vehicle, bb = craftBox('boat', sim.crafts.get(boat).core.pose);
  const C = P.add('c'), D = P.add('d');
  for (const [p, d] of [[A, 0.5], [C, 1], [D, 1.5]]) { const q = beside(bb, d); walk(p, q.x, G, q.z); }
  await P.tick(5);
  A.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: boat }, role: 'pilot' });
  await P.tick(2);
  C.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: boat }, role: 'passenger' });
  await P.tick(2);
  D.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: boat }, role: 'passenger' });
  await P.tick(2);
  const r = D.c.results('enterSeat');
  check(A.c.seat()?.role === 'pilot' && A.c.seat()?.entity.id === boat && C.c.seat()?.role === 'passenger' && C.c.seat()?.entity.id === boat
    && A.c.passengers().some(([k, id, who]) => k === 'craft' && id === boat && who === 'c'),
    `the speedboat takes a pilot and a passenger beside them (${A.c.seat()?.role}, ${C.c.seat()?.role})`);
  check(r.length === 1 && !r[0].ok && r[0].reason === 'taken', `a second passenger finds its seat taken (${JSON.stringify(r)})`);

  // the paraglider's pilot launched off the cliff
  const gs = stocked('paraglider'), glider = gs.vehicle, gp = { ...gs.spot }, E = P.add('e');
  const ge = beside(craftBox('paraglider', sim.crafts.get(glider).core.pose));
  walk(E, ge.x, 60, ge.z);
  await P.tick(3);
  E.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: glider }, role: 'pilot' });
  await P.tick(45);
  const g = sim.crafts.get(glider), gq = g?.core.pose;
  check(E.c.seat()?.role === 'pilot' && !!gq && !g.core.ended && Math.hypot(gq.x - gp.x, gq.z - gp.z) > 10 && gq.y > 30,
    `a paraglider's pilot is launched off its cliff (${gq ? `${Math.hypot(gq.x - gp.x, gq.z - gp.z).toFixed(0)} m out, ${gq.y.toFixed(0)} m up` : 'gone'})`);

  // everyone far off: the untouched go at once, the used ones once kept long enough
  for (const p of [A, B, C, D, E]) walk(p, 1950, G, 100);
  await P.tick(10);
  const used = new Set([heli, boat, glider]), still = [...sim.crafts.values()].filter((c) => !used.has(c.id));
  check(still.length === 0 && stands.every((s) => s.vehicle === null), `with every player far off, the untouched are gone at once (${still.length} left)`);
  await P.tick(Math.ceil((KEEP_S + 2) / STEP));
  check(sim.crafts.size === 0, `the used ones are gone once nobody was near for ${KEEP_S} s (${sim.crafts.size} left)`);
  host.dispose();

  // the build's stands: the same as the host found
  execFileSync(process.execPath, ['tools/bake-stands.mjs', dir], { cwd: web, stdio: verbose ? 'inherit' : 'pipe' });
  const list = readStands(JSON.parse(fs.readFileSync(path.join(dir, 'stands.json'), 'utf8')), 'synthetic');
  const same = (a, b) => a.type === b.type && Math.abs(a.spot.x - b.spot.x) < 0.01 && Math.abs(a.spot.z - b.spot.z) < 0.01
    && Math.abs(a.spot.y - b.spot.y) < 0.02 && Math.abs(a.spot.h - b.spot.h) < 1e-3;
  const baked = list?.filter((b) => b.spot.x < 768) ?? [];
  check(!!list && baked.length === stands.length && stands.every((s) => baked.some((b) => same(s, b))),
    `the build's stands are those the host finds (${baked.length} baked, ${stands.length} found by the host)`);

  // a host given them, with the default reach: real only near a player, the far ones the page's own, no pop between
  const host2 = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, tuning: { ...tuning, stands: { ...DEFAULT_TUNING.stands, refill: REFILL, unseen: UNSEEN } } });
  const sim2 = host2.sim, P2 = players(host2, () => ({ roads: [], peds: [], ctrls: [] })), F = P2.add('f');
  const hst = list.find((s) => s.type === 'helicopter');
  let fa = { x: hst.spot.x + 400, z: hst.spot.z };
  walk(F, fa.x, G, fa.z);
  await P2.tick(30);
  const view = new StandsView(new THREE.Group(), list, F.c);
  const proxy = () => { view.update(fa); return drawnAt(view).find((p) => Math.hypot(p.x - hst.spot.x, p.z - hst.spot.z) < 0.05); };
  const real = () => F.c.crafts().find((c) => c.type === 'helicopter' && Math.hypot(c.core.pose.x - hst.spot.x, c.core.pose.z - hst.spot.z) < 3);
  // (the page makes one craft type's look a frame: drawn from the first frames on)
  for (let i = 0; i < 8; i++) proxy();
  const far = proxy();
  check(sim2.stands.baked && !real() && !!far && Math.abs(far.y - hst.spot.y) < 0.05,
    `with the build's stands, a helicopter 400 m off is the page's own, at its stand (${far ? `drawn at ${far.x.toFixed(1)}, ${far.y.toFixed(2)}, ${far.z.toFixed(1)}` : 'not drawn'}; real: ${!!real()})`);
  let gaps = 0, both = 0, swapAt = null, off = null;
  for (let d = 400; d > 20; d -= 1.5) {
    fa = { x: hst.spot.x + d, z: hst.spot.z };
    walk(F, fa.x, G, fa.z);
    await P2.tick(1);
    const p = proxy(), r = real();
    if (!p && !r) gaps++;
    if (p && r) both++;
    if (r && swapAt === null) { swapAt = d; off = Math.hypot(r.core.pose.x - hst.spot.x, r.core.pose.y - hst.spot.y, r.core.pose.z - hst.spot.z); }
  }
  check(gaps === 0 && both === 0 && swapAt > 150 && off < 0.02,
    `coming at 45 m/s from 400 m the helicopter is drawn all the way: its stand, then the real one from ${swapAt?.toFixed(0)} m, ${((off ?? 0) * 100).toFixed(1)} cm from where the stand was drawn (${gaps} ticks drawn neither, ${both} both)`);
  const hs2 = sim2.stands.all().find((s) => s.id === hst.id), id2 = hs2.vehicle, at2 = beside(craftBox('helicopter', sim2.crafts.get(id2).core.pose));
  walk(F, at2.x, G, at2.z);
  await P2.tick(3);
  F.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: id2 }, role: 'pilot' });
  await P2.tick(3);
  check(F.c.seat()?.entity.id === id2 && F.c.emptyStands().has(hst.id) && !proxy(), `taken, its stand is sent empty and drawn no more (empty: ${[...F.c.emptyStands()].join(', ')})`);
  host2.dispose();
}

if (!hasData()) console.log(`SKIP stands on the real data: no ${DATA}meta.json / traffic.json`);
else {
  const data = readHostData(DATA), raw = structuredClone(data.traffic);
  const host = nodeHost(DATA, { seed: 3, world: 'tiles', eager: true, physics: { bodies: true }, tuning: { ...DEFAULT_TUNING, stands: WIDE } },
    { ...data, traffic: structuredClone(raw) }), sim = host.sim;
  const spot = data.meta.labels.find((l) => l.kind === 'cathedral') ?? { x: 8085, y: 2771 };
  const P = players(host, () => structuredClone(raw)), A = P.add('a');
  walk(A, spot.x, 0, spot.y);
  for (let i = 0; i < 40 && !sim.physics; i++) await P.tick(10);
  // (a block's finder starts again when a node it reads is not in yet: until none is stocked any more and none searched)
  for (let i = 0, n = -1; i < 20; i++) {
    await P.tick(30);
    const m = [...sim.stands.all()].filter((s) => s.vehicle !== null).length;
    if (m === n && !sim.stands.searching) break;
    n = m;
  }
  const stands = [...sim.stands.all()], near = stands.filter((s) => s.vehicle !== null);
  const cars = near.filter((s) => s.kind === 'car'), crafts = near.filter((s) => s.kind === 'craft');
  if (verbose) for (const s of near) console.log(s.type, s.spot.x.toFixed(0), s.spot.z.toFixed(0), s.spot.y.toFixed(1));
  const suit = crafts.find((s) => s.type === 'wingsuit' && Math.hypot(s.spot.x - spot.x, s.spot.z - spot.y) < 100 && s.spot.y - (spot.g ?? 25) > 30);
  check(cars.length > 0 && crafts.length > 0 && !!suit,
    `round the cathedral: ${cars.length} cars by the road and ${crafts.length} crafts (${[...new Set(crafts.map((s) => s.type))].join(', ')}), a wingsuit up on it (${suit ? `${(suit.spot.y - (spot.g ?? 25)).toFixed(0)} m over its square` : 'none'})`);
  // (the traffic's cars stopped for something standing in their way: none for a stand's vehicle)
  let blocked = 0;
  const met = new Set();
  A.sent.length = 0;
  for (let i = 0; i < 30; i++) {
    await P.tick(1);
    for (const c of sim.traffic.cars) {
      const s = c.stand && near.find((s) => Math.hypot(c.stand.x - s.spot.x, c.stand.z - s.spot.z) < 3);
      if (s) { blocked++; met.add(`${s.type} at ${s.spot.x.toFixed(0)}, ${s.spot.z.toFixed(0)}`); }
    }
  }
  check(blocked === 0, `no car of the traffic stops for a stand's vehicle (${blocked} car-ticks${met.size ? `: ${[...met].join('; ')}` : ''})`);
  check(sum(A.sent) === 0, `nothing standing is sent again (${sum(A.sent)} craft states in a second)`);
  // (the nearest car stand)
  const cs = cars.sort((a, b) => Math.hypot(a.spot.x - spot.x, a.spot.z - spot.y) - Math.hypot(b.spot.x - spot.x, b.spot.z - spot.y))[0];
  const id = cs.vehicle, car = sim.traffic.detachedCars.find((c) => c.id === id), p = sim.entities.pose({ kind: 'car', id });
  const q = beside({ ...p, r: carShape(car).hx });
  walk(A, q.x, p.y, q.z);
  await P.tick(10);
  A.c.send({ kind: 'enterSeat', entity: { kind: 'car', id }, role: 'driver' });
  await P.tick(30);
  check(A.c.seat()?.role === 'driver' && A.c.seat()?.entity.id === id && cs.vehicle === null,
    `a ${cs.type} taken from its stand ${Math.hypot(cs.spot.x - spot.x, cs.spot.z - spot.y).toFixed(0)} m from the cathedral (${JSON.stringify(A.c.results('enterSeat'))})`);

  // Every craft type a stand stocks, taken on the real data (round the cathedral and the Veste Oberhaus, whose yard
  // slopes: the caps drawn lie under the voxels a craft collides with) and given its go: each moves off its stand,
  // and every one stocked on land stands clear of the voxels (a sweep up from it is free)
  const ober = data.meta.labels.find((l) => l.name === 'Veste Oberhaus') ?? { x: 8509, y: 2365 };
  const B = P.add('b');
  walk(B, spot.x, 0, spot.y);
  A.c.send({ kind: 'leaveSeat' });
  walk(A, ober.x, 110, ober.y);
  await P.tick(150);
  const sweepUp = (s) => {
    const c = sim.crafts.get(s.vehicle), p = c.core.pose;
    c.collision.prefetch(p, { x: 0, y: 0, z: 0 });
    return craftWorld(s.type, c.collision).sweep(p, { x: 0, y: 0.3, z: 0 }, p.h, p.h);
  };
  const stocked = [...sim.stands.all()].filter((s) => s.kind === 'craft' && s.vehicle !== null);
  const landed = stocked.filter((s) => s.type in SPAWN_HEIGHT);
  // (an asleep craft's collision let go: its nodes fetched again for the look)
  for (let i = 0; i < 40 && landed.some((s) => sweepUp(s) === 'loading'); i++) await P.tick(5);
  const stuck = landed.filter((s) => { const up = sweepUp(s); return up === 'loading' || up.hit; });
  check(landed.length > 0 && stuck.length === 0, `${landed.length} helicopters, hovercraft and paragliders stocked stand clear of the voxels (${stuck.map((s) => `${s.type} at ${s.spot.x}, ${s.spot.z}`).join('; ') || 'none stuck'})`);
  const moved = [];
  for (const type of [...STAND_CRAFTS, ...STREET_CRAFTS]) {
    const s = stocked.filter((t) => t.type === type && sim.crafts.get(t.vehicle))
      .sort((a, b) => Math.hypot(a.spot.x - ober.x, a.spot.z - ober.y) - Math.hypot(b.spot.x - ober.x, b.spot.z - ober.y))[0];
    if (!s) { moved.push(`${type} none stocked`); continue; }
    const id = s.vehicle, p0 = { ...sim.crafts.get(id).core.pose }, q = beside(craftBox(type, p0));
    A.c.send({ kind: 'leaveSeat' });
    walk(A, q.x, p0.y, q.z);
    await P.tick(5);
    A.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id }, role: 'pilot' });
    await P.tick(3);
    for (let i = 0; i < 90; i++) { A.c.send({ kind: 'seatInput', role: 'pilot', input: GO[type] }); await P.tick(1); }
    // (the kayak, paddled, makes 12 km/h after a few strokes: half the others' way in the time)
    const p1 = sim.crafts.get(id)?.core.pose, d = p1 ? Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z) : 0, off = type === 'kayak' ? 4 : 8;
    moved.push(`${type} ${A.c.seat()?.entity.id === id && d > off ? '' : 'NOT '}off, ${d.toFixed(0)} m`); if (verbose) console.log(type, JSON.stringify(s.spot), JSON.stringify(p1), JSON.stringify(A.c.seat()), JSON.stringify(sim.crafts.get(id)?.core.save?.()).slice(0, 600));
  }
  check(moved.every((m) => !m.includes('NOT') && !m.includes('none')), `every craft type taken from its stand moves off it in 3 s (${moved.join(', ')})`);

  // Each airfield's planes (meta.json airfields), taken from their stands and flown straight on at full throttle, the
  // stick pulled from their takeoff speed on and then held to a gentle climb: each is off its strip before the strip's
  // end and 30 m over it within 600 m past that, whole
  for (const f of data.meta.airfields ?? []) {
    const len = Math.hypot(f.end[0] - f.start[0], f.end[1] - f.start[1]);
    const ux = (f.end[0] - f.start[0]) / len, uz = (f.end[1] - f.start[1]) / len, mx = (f.start[0] + f.end[0]) / 2, mz = (f.start[1] + f.end[1]) / 2;
    const along = (p) => (p.x - f.start[0]) * ux + (p.z - f.start[1]) * uz;
    const flown = [];
    for (const pl of f.planes) {
      A.c.send({ kind: 'leaveSeat' });
      // (beside the strip's middle, away from the planes' side of it)
      walk(A, mx - uz * 40, f.y, mz + ux * 40);
      let s;
      for (let i = 0; i < 40 && !s; i++) {
        await P.tick(15);
        s = [...sim.stands.all()].find((t) => t.type === pl.t && t.vehicle !== null && Math.hypot(t.spot.x - pl.x, t.spot.z - pl.z) < 3);
      }
      if (!s) { flown.push(`${pl.t} NOT stocked`); continue; }
      const id = s.vehicle, p0 = { ...sim.crafts.get(id).core.pose }, q = beside(craftBox(pl.t, p0));
      walk(A, q.x, p0.y, q.z);
      await P.tick(5);
      A.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id }, role: 'pilot' });
      await P.tick(3);
      const c = sim.crafts.get(id), fl = c.core.flight, law = c.core.cfg, since = sim.tick;
      let off = null, top = -Infinity, at = 0;
      for (let i = 0; i < 2400 && sim.crafts.get(id) === c && fl.state !== 'crashed'; i++) {
        // (on the ground the stick pulled from the takeoff speed on; then the path held 8 deg up, as plane-checks' holdPath)
        const pitch = fl.state === 'ground' ? (fl.v >= law.V_TAKEOFF ? 0.7 : 0) : Math.max(-1, Math.min(1, (0.14 - fl.gamma) * 4 / law.PITCH_RATE));
        A.c.send({ kind: 'seatInput', role: 'pilot', input: { turn: 0, pitch, throttle: 1 } });
        await P.tick(1);
        if (off === null && fl.state === 'air') off = along(fl.p);
        at = along(fl.p);
        if (off !== null) top = Math.max(top, fl.p.y - f.y);
        if (top >= 30) break;
      }
      const whole = sim.crafts.get(id) === c && fl.state === 'air' && sim.lives.hp(`craft:${id}`) === undefined;
      const ok = whole && off !== null && off < len && top >= 30 && at < len + 600;
      const crash = A.c.eventsSince(since).find((e) => e.kind === 'craft' && e.e.type === 'crash')?.e;
      flown.push(`${pl.t} ${ok ? '' : 'NOT '}off at ${off === null ? '-' : off.toFixed(0)} m, 30 m up at ${at.toFixed(0)} m (${fl.state}${crash ? ` into ${crash.what}` : ''})`);
    }
    check(flown.length > 0 && flown.every((m) => !m.includes('NOT')), `${f.name} (${f.kind}, ${len.toFixed(0)} m): each plane taken from its stand lifts off before the strip's end and climbs away whole (${flown.join(', ')})`);
    // A grass strip's glider, at its end facing down it: taken, the lever up, hands off, the winch pulls it up and
    // lets it go at its release height, whole
    if (f.kind !== 'grass') continue;
    A.c.send({ kind: 'leaveSeat' });
    walk(A, mx - uz * 40, f.y, mz + ux * 40);
    let s;
    for (let i = 0; i < 40 && !s; i++) {
      await P.tick(15);
      s = [...sim.stands.all()].find((t) => t.type === 'glider' && t.vehicle !== null && Math.abs(along(t.spot) - len / 2) <= len / 2);
    }
    if (!s) { check(false, `${f.name}: a glider stocked at its strip`); continue; }
    const id = s.vehicle, p0 = { ...sim.crafts.get(id).core.pose }, q = beside(craftBox('glider', p0));
    walk(A, q.x, p0.y, q.z);
    await P.tick(5);
    A.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id }, role: 'pilot' });
    await P.tick(3);
    const c = sim.crafts.get(id), fl = c.core.flight, law = c.core.cfg, kinds = [];
    let top = 0, since = sim.tick;
    for (let i = 0; i < 60 / STEP && sim.crafts.get(id) === c && fl.state !== 'crashed'; i++) {
      A.c.send({ kind: 'seatInput', role: 'pilot', input: { turn: 0, pitch: 0, throttle: 1 } });
      await P.tick(1);
      top = Math.max(top, fl.p.y - f.y);
      // (the page keeps its last events only: read as they come)
      const got = A.c.eventsSince(since);
      kinds.push(...got.filter((e) => e.kind === 'craft').map((e) => e.e.type));
      if (got.length) since = got[got.length - 1].tick;
      if (kinds.includes('release')) break;
    }
    const whole = sim.crafts.get(id) === c && fl.state === 'air' && sim.lives.hp(`craft:${id}`) === undefined;
    check(whole && kinds[0] === 'winch' && kinds.includes('release') && top > law.WINCH.height * 0.8,
      `${f.name}: its glider taken from the strip's end is winched up ${top.toFixed(0)} m and let go whole (${kinds.join(', ')}; ${fl.state})`);
  }
  host.dispose();

  // The cost: 4 players arriving by the cathedral at once on a host as the network's (its node files read off its
  // thread, ticked on wall time) that has run a while (one player at the Oberhaus: a host's first craft of each type
  // is its code's first run, a few ms once), the stands' part of each tick; the page's drawing of them for one of them
  const list = readStands(data.stands, data.meta.world?.buildId);
  check(!!list, `the data has stands.json of its build (${data.stands ? `of build ${data.stands.buildId}, finder ${data.stands.finder}` : 'none'}: tools/bake-stands.mjs)`);
  // Every plane's stand of the build, whatever its type: a seaplane's on the river's water, every other plane's on an
  // airfield's strip, on dry ground (the column under it read from the tiles, not the stand's own flags)
  if (list) {
    const planes = list.filter((s) => s.kind === 'craft' && craftOf(s.type).family === 'plane');
    const col = new VoxelCollision(data.meta, nodeModel(DATA, data.meta.tiles.N), () => performance.now());
    const onStrip = (x, z) => (data.meta.airfields ?? []).some((f) => {
      const dx = f.end[0] - f.start[0], dz = f.end[1] - f.start[1], len = Math.hypot(dx, dz), ax = x - f.start[0], az = z - f.start[1];
      const along = (ax * dx + az * dz) / len, side = Math.abs(ax * dz - az * dx) / len;
      return along >= 0 && along <= len && side <= f.width / 2 + 12;
    });
    const wrong = [];
    for (const s of planes) {
      const p = { x: s.spot.x, y: s.spot.y, z: s.spot.z };
      let w = null;
      for (let i = 0; i < 2000 && !w; i++) {
        col.prefetch(p, { x: 0, y: 0, z: 0 }, i === 0);
        await new Promise((r) => setTimeout(r, 2));
        w = col.waterColumn(s.spot.x, s.spot.z, -1e9, -1e9);
      }
      if (!w) { wrong.push(`${s.type} at ${s.spot.x.toFixed(0)}, ${s.spot.z.toFixed(0)}: its node not in`); continue; }
      const wet = w.water >= 0;
      if (seaplane(s.type) ? !wet : wet || !onStrip(s.spot.x, s.spot.z))
        wrong.push(`${s.type} ${wet ? 'on water' : 'on land'} at ${s.spot.x.toFixed(0)}, ${s.spot.z.toFixed(0)}`);
    }
    col.release();
    const types = [...new Set(planes.map((s) => s.type))];
    check(planes.length > 0 && wrong.length === 0, `${planes.length} planes' stands (${types.join(', ')}): the seaplanes' on water, every other on an airfield's strip (${wrong.join('; ') || 'none amiss'})`);
  }
  if (list) {
    const net = nodeHost(DATA, { ...hostStart(''), world: 'tiles', offThread: true, spawners: [] }), ns = net.sim;
    const N = players(net, () => structuredClone(raw)), W = N.add('w');
    walk(W, ober.x, 110, ober.y);
    for (let i = 0; i < 150; i++) { await N.tick(1); await wallTick(); }
    const ms = [], update = ns.stands.update.bind(ns.stands);
    ns.stands.update = (...a) => { const t0 = performance.now(); update(...a); ms.push(performance.now() - t0); };
    const four = [[0, 0], [150, 0], [-150, 100], [0, -150]].map(([dx, dz], i) => {
      const p = N.add(`n${i}`);
      walk(p, spot.x + dx, 0, spot.y + dz);
      return p;
    });
    for (let i = 0; i < 300; i++) { await N.tick(1); await wallTick(); }
    const stocked = ns.stands.all().filter((s) => s.vehicle !== null).length;
    // (at p98: on a busy machine a few single ticks are preempted inside calls of microseconds, whatever the stands do)
    check(stocked > 0 && pct(ms, 0.98) < 1, `4 players arriving by the cathedral: the stands ${pct(ms, 0.98).toFixed(2)} ms a tick at p98 (p99 ${pct(ms, 0.99).toFixed(2)}, mean ${(sum(ms) / ms.length).toFixed(3)}, worst ${Math.max(...ms).toFixed(2)}, ${ms.filter((v) => v > 1).length} of ${ms.length} over 1 ms), ${stocked} of ${list.length} stocked`);
    const view = new StandsView(new THREE.Group(), list, four[0].c), frame = [];
    let drawn = 0;
    for (let i = 0; i < 200; i++) {
      const t0 = performance.now();
      view.update({ x: spot.x + 2 * i, z: spot.y });
      view.cars(() => {});
      frame.push(performance.now() - t0);
      drawn = drawnAt(view).length;
    }
    const warm = frame.slice(20);
    check(drawn > 0 && pct(warm, 0.95) < 0.5, `the page draws ${drawn} crafts of the stands round the cathedral in ${pct(warm, 0.95).toFixed(3)} ms a frame at p95 (mean ${(sum(warm) / warm.length).toFixed(3)}; the first frames, making the looks, up to ${Math.max(...frame.slice(0, 20)).toFixed(1)} ms)`);
    net.dispose();
  }
}

if (fail.length) { for (const f of fail) console.log(`FAIL ${f}`); process.exit(1); }
console.log('PASS stands');
