// The movers check: the host owns every car of the city (sim/traffic.ts, the roster: a leg out of every player's
// circle, an agent in one) and a page holds what it is sent of them, each within a pixel.
// On a synthetic world (flat ground, a loop of two-way roads 1200 by 200 m, circles of ACTIVE m) through a real host
// in Node with two players roaming the loop's south side (one gliding, one jumping) and craters blown into its north
// side, far from both, at random places and times; each session's client is the page's own (MirrorSimClient):
// - every car a session holds is where the host had it at that tick (its sample reckoned on), within a pixel at its
//   distance from the player or URGENT + DRIFT near (sim/agent-wire.ts carSlack), and the session holds every car
//   the host has;
// - no car is on a metre over a gap (the walk's rule: sim/ways.ts wayAt) for OVER_S s: the legs drive in and fall;
// - a car made an agent or a leg keeps its id and its place (within KEEP m of where its move that tick takes it);
// - a session joining late holds the same cars as one there from the start;
// - within POP_R m of a session's player no car it holds appears, vanishes or jumps (more than POP_JUMP m beyond its
//   move) from one tick to the next, while the other players' circles take cars in and let them go: a car made an
//   agent or a leg for someone else is no pop-in for whoever sees it (the gliding player's and the late joiner's every
//   tick, the jumping one's once a second has passed since it landed, as its page's corrections then are its own);
// and a railway north of the loop over a valley on a deck, a train every 30 s, the deck blown through (step 7):
// - every session's coaches at a tick are the host's (the timetable and the track breaks it was sent), coaches
//   falling and lying in the gap among them;
// - the coaches fall into the gap (none on the rails' level over it for OVER_S s), and over an hour of timetable on
//   no coach's middle is in a solid voxel and only the newest wreck lies there.
// On the real data, one host and two pages (by the cathedral and the station, ~1 km apart):
// - both pages hold the same cars on the streets about 1 km from both, and near each no car pops (as above);
// - trains: every page's coaches at a tick are the host's, no coach in a snapshot and the track breaks once (none),
//   and a page reckoning AHEAD ticks with no snapshot draws them where the host has them then.
// The evening rush on the real data, every car of the city an agent: no car in a junction's box over BOX_S s.
// usage (in web/): node tools/movers.mjs [-v]; prints PASS lines, or FAIL and exit 1
import fs from 'node:fs';
import { imp, sessionLink, synthData } from './lib.mjs';
import { DATA } from './real-city.mjs';
console.log('PLAN 12');

const verbose = process.argv.includes('-v');
const { nodeHost } = await imp('src/host/node.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts'), { checkBuild } = await imp('src/core/data-contract.ts');
const { reckon, carSlack, URGENT, DRIFT } = await imp('src/sim/agent-wire.ts');
const { wayAt, GAP } = await imp('src/sim/ways.ts');
const { frameOf, mapToGrid, cellToAbsZ } = await imp('src/core/layers.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
// a seeded random (the run is the same every time)
let seed = 11;
const rand = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- the synthetic world
// the ground, the loop's corners, the circles' radius, the seconds run, the late joiner's start, the seconds a car may
// be over a gap, how far a car made an agent or a leg may be from where its move takes it, every how many ticks the
// sessions are compared
const G = 5, X0 = 40, X1 = 1240, Z0 = 60, Z1 = 260, ACTIVE = 120, SECONDS = 60, JOIN_S = 25, OVER_S = 1, KEEP = 0.5, EVERY = 7;
// the railway north of the loop: a track at RZ, over a valley (ground VG) on a deck from DX0 to DX1 m, a train every
// 30 s (60 services, none stopping), its span blown at SPAN_S s; the timetable then looked at every second for an hour
const RZ = 300, VG = 1, DX0 = 600, DX1 = 660, SPAN_S = 8, SERVICES = 60, HOUR_S = 3600;
// the pop-in rule (as the street's: tools/popin-check.mjs): how near a player, how far beyond its move a car may go
const POP_R = 200, POP_JUMP = 1.5;
const { dir, data } = await synthData({
  size: [1280, 320], ground: (x, z) => (x >= DX0 && x < DX1 && z >= RZ - 20 ? VG : G), surface: () => 'earth',
  boxes: [{ x0: DX0, z0: RZ - 4, x1: DX1, z1: RZ + 4, y0: G - 1, y1: G, mat: 'deck' }],
});
data.traffic.trains = [{ p: [[X0, RZ, G], [X1, RZ, G]], svc: Array.from({ length: SERVICES }, () => ({ ref: 'RB', op: '', stops: [] })) }];
{
  // (roads of 100 m, about the city's mean: a road is in a circle by its ends and middle)
  const corner = [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]], nodes = [], roads = [];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corner[k], [bx, bz] = corner[(k + 1) % 4], n = Math.round(Math.hypot(bx - ax, bz - az) / 100);
    for (let j = 0; j < n; j++) nodes.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]);
  }
  const road = (a, b) => {
    const [ax, az] = nodes[a], [bx, bz] = nodes[b], n = 5, p = [];
    for (let k = 0; k <= n; k++) p.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n, G]);
    roads.push({ a, b, w: 1 + Math.min(a, b), lanes: 1, v: 14, c: 2, o0: 1.5, p });
  };
  nodes.forEach((_, a) => { const b = (a + 1) % nodes.length; road(a, b); road(b, a); });
  data.traffic.roads = roads;
  data.traffic.peds = [{ a: 10, b: 11, w: 99, side: 1, p: [[X0, Z0 - 8, G], [X1, Z0 - 8, G]] }];
}
const server = nodeHost(dir, { world: 'tiles', stands: false, spawners: [], physics: { bodies: true }, activeR: ACTIVE }, data);
const sim = server.sim, T = sim.traffic, mine = hello(checkBuild(data.meta, () => {}));

const sessions = [];
const join = (name) => {
  const s = server.connect(name), link = sessionLink(s);
  const page = { name, link, mirror: new MirrorSimClient(new CloneLink(link), structuredClone(data.traffic), null, mine), at: { x: 0, z: 0 } };
  sessions.push(page);
  return page;
};
const view = (p, x, z) => { p.at = { x, z }; p.mirror.send({ kind: 'view', view: { focus: p.at, viewer: p.at } }); };

// the craters (r 3 m, through the lane: its metres over a gap) handed to the host as a launcher's blasts are
const frame = frameOf(data.meta), take = sim.takeDamage.bind(sim), craters = [];
sim.takeDamage = () => { take(); return craters.splice(0, 40); };
const crater = (x, z, r = 3) => {
  const [col, row] = mapToGrid(frame, Math.floor(x), Math.floor(z));
  craters.push({ player: sessions[0].name, op: { kind: 'sphere', col, row, z: cellToAbsZ(frame, G - 0.5), r, colour: 0 } });
};

const p1 = join('p1'), p2 = join('p2');
let p3 = null;
sim.setTime(8, 180);
await sim.loadPhysics({ x: 640, z: 160 });

// what a session holds near its player, tick to tick: p.pop the last tick's cars (id -> [x, z, speed]); left out:
// the cars out of the traffic (fallen, wrecked: the bodies' own business)
const pops = { checked: 0, appear: 0, vanish: 0, jump: 0, first: '' };
function popCheck(p, M, gone, skip) {
  const tick = M.tick, last = p.pop, now = new Map();
  if (!tick || last?.tick === tick) return;
  for (const c of M.cars) {
    const r = M.sampled.get(c.id);
    if (!r || gone.has(c.id)) continue;
    M.carPose(c, reckon(r.st.s, r.st.v, r.st.at, tick), r.st.off, Q);
    now.set(c.id, [Q.x, Q.z, Math.abs(r.st.v)]);
  }
  p.pop = { tick, now };
  if (!last || skip) return;
  const near = (x, z) => Math.hypot(x - p.at.x, z - p.at.z) < POP_R, n = tick - last.tick;
  const flag = (what, id, x, z, extra = '') => { pops[what]++; pops.first ||= `${p.name} tick ${tick}: car ${id} ${what} ${Math.hypot(x - p.at.x, z - p.at.z).toFixed(0)} m off${extra}`; };
  for (const [id, [x, z, v]] of now) {
    const w = last.now.get(id);
    if (!w) { if (near(x, z)) flag('appear', id, x, z); continue; }
    if (!near(x, z) && !near(w[0], w[1])) continue;
    pops.checked++;
    const d = Math.hypot(x - w[0], z - w[1]);
    if (d > POP_JUMP + Math.max(v, w[2]) * STEP * n) flag('jump', id, x, z, ` (by ${d.toFixed(2)} m in ${n} tick(s))`);
  }
  for (const [id, [x, z]] of last.now) if (!now.has(id) && !gone.has(id) && near(x, z)) flag('vanish', id, x, z);
}
const popLine = () => `${pops.checked} car ticks within ${POP_R} m: ${pops.appear} appeared, ${pops.vanish} vanished, ${pops.jump} jumped${pops.first ? ` (first: ${pops.first})` : ''}`;

// the host's cars (agents and legs) at each recent tick: id -> [x, y, z]
const hostAt = new Map(), P = { x: 0, y: 0, z: 0, h: 0, pitch: 0 }, Q = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
const roster = () => [...T.cars, ...T.legs];
let worstPx = 0, worstErr = '', compared = 0, missing = 0, ghosts = 0, lateSame = 0, lateDiff = '';
// each car's last tick: agent or leg, where it was
const was = new Map();
let promoted = 0, demoted = 0, jumped = 0, jump = '';
const over = new Map();
let overWorst = 0, overWho = '', fell = 0, landed = 0;
const kinds = () => { const k = new Map(); for (const c of T.cars) k.set(c, 'agent'); for (const c of T.legs) k.set(c, 'leg'); return k; };
// the trains: the host's coaches at each recent tick (as compared: rounded), each coach's seconds on the rails' level
// over a gap, the coaches seen off the rails under the deck
const coachKey = (c) => `${c.id} ${c.x.toFixed(3)} ${c.y.toFixed(3)} ${c.z.toFixed(3)} ${c.heading.toFixed(4)}`;
const coachesOf = (it) => [...it].map(coachKey).sort().join('\n');
const trainsAt = new Map(), overRail = new Map(), under = new Set();
let trainsCompared = 0, trainsOff = 0, trainsUnlike = '', comparedFallen = 0, railOverWorst = 0, railOverWho = '';

const ticks = SECONDS / STEP;
let p2x = 300, p2landed = 0;
for (let f = 0; f < ticks; f++) {
  const t = f * STEP;
  sim.setTime(8, 180);
  // (p1 glides along the south side and back at 15 m/s; p2 jumps to a random place on it every 5 s)
  const u = (t * 15 / (X1 - X0 - 200)) % 2;
  view(p1, X0 + 100 + (u < 1 ? u : 2 - u) * (X1 - X0 - 200), Z0);
  if (f % Math.round(5 / STEP) === 0) { p2x = X0 + 60 + rand() * (X1 - X0 - 120); p2landed = f; }
  view(p2, p2x, Z0 + rand() * 20);
  if (p3) view(p3, p1.at.x, p1.at.z);
  else if (t >= JOIN_S) { p3 = join('p3'); view(p3, p1.at.x, p1.at.z); }
  // (from 5 s on a crater every 4 s at a random place on the north side, more than 180 m from both players)
  if (t >= 5 && f % Math.round(4 / STEP) === 0) crater(X0 + 100 + rand() * (X1 - X0 - 200), Z1);
  // (the railway's span blown through, 16 m of it)
  if (f === Math.round(SPAN_S / STEP)) crater((DX0 + DX1) / 2, RZ, 8);
  for (const p of sessions) p.mirror.update(STEP);
  server.update(STEP);
  for (const p of sessions) p.link.deliver();
  await new Promise((r) => setImmediate(r));

  const now = new Map(), kind = kinds();
  for (const c of roster()) {
    T.carPose(c, c.s, c.off, P);
    now.set(c.id, [P.x, P.y, P.z]);
    // (made an agent or a leg this tick: where its move took it)
    const w = was.get(c.id), k = kind.get(c);
    if (w && w.kind !== k) {
      if (k === 'agent') promoted++; else demoted++;
      const off = Math.abs(Math.hypot(P.x - w.at[0], P.z - w.at[2]) - Math.abs(c.ds));
      if (off > KEEP) { jumped++; if (!jump) jump = `car ${c.id} made ${k === 'agent' ? 'an agent' : 'a leg'} ${off.toFixed(2)} m off its move`; }
    }
    // (over a gap: the walk's rule at its middle)
    T.pathPoint(c, c.s - c.len / 2, P);
    const key = c.id;
    if (wayAt(sim.ground, P.x, P.y, P.z) === GAP) {
      const s = (over.get(key) ?? 0) + STEP;
      over.set(key, s);
      if (s > overWorst) { overWorst = s; overWho = `${k} ${c.id}`; }
    } else over.delete(key);
  }
  for (const k of over.keys()) if (!now.has(k)) over.delete(k);
  was.clear();
  for (const [c, k] of kind) was.set(c.id, { kind: k, at: now.get(c.id) });
  hostAt.set(sim.tick, now);
  hostAt.delete(sim.tick - 120);
  const coaches = T.trains.coaches();
  trainsAt.set(sim.tick, { key: coachesOf(coaches), off: coaches.some((c) => c.y < G - 1) });
  trainsAt.delete(sim.tick - 120);
  for (const c of coaches) {
    if (c.y < G - 1) under.add(c.id);
    // (on the rails' level: the walk's rule at its middle)
    if (Math.abs(c.y - 0.05 - G) < 0.5 && wayAt(sim.ground, c.x, c.z, c.y - 0.05) === GAP) {
      const s = (overRail.get(c.id) ?? 0) + STEP;
      overRail.set(c.id, s);
      if (s > railOverWorst) { railOverWorst = s; railOverWho = `coach ${c.id} at x ${c.x.toFixed(1)}`; }
    } else overRail.delete(c.id);
  }

  if (t >= 2) {
    const gone = new Set(T.detachedCars.map((c) => c.id));
    for (const p of sessions) {
      for (const c of p.mirror.traffic.detachedCars) gone.add(c.id);
      popCheck(p, p.mirror.traffic, gone, p === p2 && f - p2landed < 1 / STEP);
    }
  }
  if (f % EVERY || t < 2) continue;
  for (const p of sessions) {
    const M = p.mirror.traffic, tick = M.tick, want = hostAt.get(tick);
    if (!tick || !want) continue;
    const held = new Set();
    for (const c of M.cars) {
      const r = M.sampled.get(c.id);
      if (!r) continue;
      held.add(c.id);
      const h = want.get(c.id);
      if (!h) { ghosts++; continue; }
      M.carPose(c, reckon(r.st.s, r.st.v, r.st.at, tick), r.st.off, Q);
      const err = Math.hypot(Q.x - h[0], Q.y - h[1], Q.z - h[2]), d = Math.hypot(h[0] - p.at.x, h[2] - p.at.z);
      const bound = (URGENT + DRIFT) * carSlack(d) + 0.02, px = err / bound;
      compared++;
      if (px > worstPx) { worstPx = px; worstErr = `${p.name} car ${c.id} ${err.toFixed(2)} m off at ${d.toFixed(0)} m (allowed ${bound.toFixed(2)})`; }
    }
    for (const id of want.keys()) if (!held.has(id)) missing++;
    // (the page's coaches at the host's tick: its own timetable, the breaks it was sent)
    const trains = trainsAt.get(tick);
    if (trains) {
      M.reckon(tick);
      trainsCompared++;
      if (coachesOf(M.trains.coaches()) !== trains.key) { trainsOff++; trainsUnlike ||= `${p.name} at tick ${tick}`; }
      else if (trains.off) comparedFallen++;
    }
    if (p === p3 && t >= JOIN_S + 2) {
      const a = [...held].sort().join(), b = M === p1.mirror.traffic ? a : [...new Set(p1.mirror.traffic.cars.map((c) => c.id))].sort().join();
      if (a === b && p1.mirror.traffic.tick === tick) lateSame++;
      else if (p1.mirror.traffic.tick === tick && !lateDiff) lateDiff = `tick ${tick}: ${held.size} cars held late, ${p1.mirror.traffic.cars.length} early`;
    }
  }
}
for (const c of T.detachedCars) if (c.col && c.detachedPose && c.detachedPose.y < G - 1 && c.v === 0) landed++;
fell = T.detachedCars.filter((c) => c.detachedPose && c.detachedPose.y < G - 1).length;
console.log(`  roster at the end: ${T.cars.length} agents, ${T.legs.length} legs, ${T.detachedCars.length} out of the traffic; ${craters.length} craters left to blow`);
check(compared > 1000 && worstPx <= 1 && !missing && !ghosts,
  `every car a session holds where the host has it within a pixel at its distance (${compared} compared, worst ${(worstPx * 100).toFixed(0)}% of its allowance${worstErr ? `: ${worstErr}` : ''}), ${missing} the host has not held, ${ghosts} held the host has not`);
check(fell > 0 && overWorst < OVER_S, `no car over a gap ${OVER_S} s (longest ${overWorst.toFixed(2)} s${overWho ? `, ${overWho}` : ''}); ${fell} fell into the craters, ${landed} lie in them`);
check(promoted > 20 && demoted > 20 && !jumped, `${promoted} cars made agents and ${demoted} legs, each with its id where its move took it (${jumped} more than ${KEEP} m off${jump ? `: ${jump}` : ''})`);
check(pops.checked > 2000 && !pops.appear && !pops.vanish && !pops.jump, `no car pops near a session's player: ${popLine()}`);
check(lateSame > 50 && !lateDiff, `a session joining at ${JOIN_S} s holds the same cars as one there from the start (${lateSame} ticks compared${lateDiff ? `; ${lateDiff}` : ''})`);
// (the host's timetable an hour on from the end, every second: every coach's middle, 2 m over its bottom, in a voxel
// of air; the wrecks under the deck then)
const breaks = T.trains.breaks, tEnd = T.t, lying = [...under].length;
let looked = 0, inSolid = 0, solidWho = '';
const hourStart = performance.now();
for (let s = 1; s <= HOUR_S; s++) {
  T.trains.tick(tEnd + s, 8);
  for (const c of T.trains.coaches()) {
    looked++;
    if (sim.ground.blocked(c.x, c.z, Math.floor(c.y + 2), Math.floor(c.y + 2) + 1)) { inSolid++; solidWho ||= `coach ${c.id} at ${c.x.toFixed(1)} ${c.y.toFixed(2)} ${c.z.toFixed(1)}`; }
  }
}
const wrecks = T.trains.coaches().filter((c) => c.y < G - 1);
if (verbose) console.log(`  wrecks an hour on: ${wrecks.map((c) => `${c.id} ${c.x.toFixed(1)} ${c.y.toFixed(2)}`).join(", ")}; a second of it ${((performance.now() - hourStart) / HOUR_S).toFixed(3)} ms; the breaks: ${JSON.stringify(breaks.map(({ cols, ...b }) => ({ ...b, cols: cols.length })))}`);
check(breaks.length > 0 && trainsCompared > 100 && !trainsOff && comparedFallen > 20,
  `a train meets the blown span alike on the host and the pages (p1, p2 and p3 joining late): ${trainsCompared} page ticks compared, ${comparedFallen} of them with coaches off the rails, ${trainsOff} unlike${trainsUnlike ? ` (first ${trainsUnlike})` : ''}; ${breaks.length} track breaks`);
check(lying >= 4 && railOverWorst < OVER_S && looked > 1000 && !inSolid && wrecks.length >= 4 && wrecks.length <= 8,
  `the trains fall into the gap: ${lying} coaches under the deck, none on the rails over the gap ${OVER_S} s (longest ${railOverWorst.toFixed(2)} s${railOverWho ? `, ${railOverWho}` : ''}); an hour on, ${looked} coach poses, ${inSolid} with its middle in a solid voxel${solidWho ? ` (${solidWho})` : ''}, ${wrecks.length} coaches lying under the deck (the newest train's wreck, the older ones gone)`);
server.dispose?.();

// ---------------------------------------------------------------- the real data
{
  const FPS = 30, SECS = 40, AHEAD = 900, HOUR = 8;
  const { unpackTraffic } = await imp('src/sim/traffic-pack.ts');
  const raw = JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8')), meta = JSON.parse(fs.readFileSync(`${DATA}meta.json`, 'utf8'));
  const traffic = () => unpackTraffic(structuredClone(raw));
  const label = (k, x, y) => meta.labels.find((l) => l.kind === k) ?? { x, y };
  const dom = label('cathedral', 8085, 2771), station = label('station', 7019, 2871);
  const b = nodeHost(DATA, { seed: 3, world: null, physics: { bodies: false } }, { meta, traffic: traffic(), boats: null });
  const me = hello(checkBuild(meta, () => {}));
  let sentTrains = 0, sentRails = 0;
  const page = (name, at) => {
    const s = b.connect(name), snap = s.snapshot.bind(s);
    s.snapshot = () => { const w = snap(); if ('trains' in w) sentTrains++; if ('rails' in w) sentRails++; return w; };
    const link = sessionLink(s);
    return { link, mirror: new MirrorSimClient(new CloneLink(link), traffic(), null, me), at: { x: at.x, z: at.y } };
  };
  const pages = [page('a', dom), page('b', station)];
  pages.forEach((p, i) => { p.name = 'ab'[i]; });
  for (const k of Object.keys(pops)) pops[k] = k === 'first' ? '' : 0;
  const H = b.sim.traffic, roads = H.net.roads;
  // the streets about 1 km from both pages (their middle 850 to 1150 m from each)
  const mid = (e) => e.p[e.p.length >> 1], from = (e, q) => Math.hypot(mid(e)[0] - q.x, mid(e)[1] - q.y);
  const far = new Set(roads.filter((e) => [dom, station].every((q) => from(e, q) > 850 && from(e, q) < 1150)).map((e) => e.i));
  const key = (c) => `${c.id} ${c.x.toFixed(3)} ${c.y.toFixed(3)} ${c.z.toFixed(3)} ${c.heading.toFixed(4)}`;
  const coachesOf = (it) => [...it].map(key).sort().join('\n');
  const coachesAt = new Map();
  let compared = 0, coachesSeen = 0, ahead = null, aheadOk = false, alike = 0, onFar = 0, unlike = '';
  for (let f = 0; f < SECS * FPS; f++) {
    b.sim.setTime(HOUR, 180);
    for (const { mirror, at } of pages) { mirror.send({ kind: 'view', view: { focus: at, viewer: at } }); mirror.update(1 / FPS); }
    b.update(1 / FPS);
    coachesAt.set(b.sim.tick, coachesOf(H.trains.coaches()));
    for (const p of pages) p.link.deliver();
    const [A, B] = pages.map((p) => p.mirror.traffic);
    for (const M of [A, B]) {
      const tick = M.tick;
      if (!tick) continue;
      if (!ahead) { M.reckon(tick + AHEAD); ahead = { tick: tick + AHEAD, coaches: coachesOf(M.trains.coaches()) }; }
      M.reckon(tick);
      const want = coachesAt.get(tick), got = coachesOf(M.trains.coaches());
      if (want === undefined) continue;
      compared++;
      coachesSeen += got ? got.split('\n').length : 0;
      if (got !== want && fail.length < 20) fail.push(`tick ${tick}: a page's coaches are not the host's`);
    }
    if (ahead && b.sim.tick === ahead.tick) aheadOk = coachesAt.get(ahead.tick) === ahead.coaches;
    if (f > 5 * FPS) {
      const gone = new Set(H.detachedCars.map((c) => c.id));
      for (const p of pages) popCheck(p, p.mirror.traffic, gone, false);
    }
    // (the two pages at the same tick: the cars each holds on the far streets)
    if (f > 5 * FPS && f % 10 === 0 && A.tick && A.tick === B.tick) {
      const on = (M) => M.cars.filter((c) => far.has(c.e)).map((c) => c.id).sort().join();
      const a = on(A), bb = on(B);
      if (a === bb) { alike++; onFar += a ? a.split(',').length : 0; } else if (!unlike) unlike = `tick ${A.tick}: ${a.split(',').length} vs ${bb.split(',').length} cars`;
    }
  }
  const n = Math.round(Math.hypot(dom.x - station.x, dom.y - station.y));
  check(alike > 50 && onFar / Math.max(alike, 1) > 5 && !unlike,
    `two pages ${n} m apart hold the same cars on the ${far.size} streets about 1 km from both (${alike} ticks, ${(onFar / Math.max(alike, 1)).toFixed(0)} cars on them a tick${unlike ? `; ${unlike}` : ''}; the host's roster ${H.cars.length + H.legs.length})`);
  check(pops.checked > 10000 && !pops.appear && !pops.vanish && !pops.jump, `no car pops near either page: ${popLine()}`);
  check(compared > 0 && coachesSeen > 0 && aheadOk && !sentTrains && sentRails === pages.length,
    `coaches alike on 2 pages and the host over ${compared} page ticks (${coachesSeen} coaches), ${AHEAD} ticks ahead ${aheadOk ? 'alike' : 'not alike'}, ${sentTrains} snapshots with trains, ${sentRails} with the track breaks (once a page: none broken)`);
  check(!fail.some((s) => s.startsWith('tick ')), `no page's coaches off the host's (${fail.filter((s) => s.startsWith('tick ')).length})`);
  if (verbose) console.log(`  far streets: ${[...far].slice(0, 10).join(' ')}`);
}

// ---------------------------------------------------------------- the evening rush
// Every car of the city an agent (one circle over the whole map) at half past five for RUSH_S s: no car stays in a
// junction's box over BOX_S s. One standing in it holds the crossing traffic; at two signalled junctions 13-23 m apart
// (map 6400,2735) the box was held for minutes (cars on the short roads between them in both boxes, a stop line just
// past a junction, cars pushed in with no room on their way out). Such a lock builds by chance: 69-150 s by 240 s in
// runs before the fix, the longest hold after it 30 s (seeds 3, 7, 11; 8 h and 18 h too). The viewer stands at that
// junction, the cars born BIRTH_R from it as with a player there (from the map's middle that run held 60 s at most).
{
  const RUSH_S = 240, BOX_S = 45, HOUR = 17.5;
  const { unpackTraffic } = await imp('src/sim/traffic-pack.ts');
  const meta = JSON.parse(fs.readFileSync(`${DATA}meta.json`, 'utf8'));
  const traffic = unpackTraffic(JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8')));
  const at = { x: 6400, z: 2735 }, r = Math.hypot(Math.max(at.x, meta.W - at.x), Math.max(at.z, meta.D - at.z)) + 50;
  const b = nodeHost(DATA, { seed: 3, world: null, physics: { bodies: false }, activeR: r }, { meta, traffic, boats: null });
  b.connect('rush').send({ kind: 'view', view: { focus: at, viewer: at } });
  const H = b.sim.traffic, t0 = performance.now();
  let worst = 0, who = '', seen = 0;
  for (let f = 0; f < RUSH_S * 30; f++) {
    b.sim.setTime(HOUR, 180);
    b.update(1 / 30);
    if (f % 30) continue;
    for (const c of H.cars) {
      if (c.boxNode < 0) continue;
      seen++;
      if (H.t - c.boxT > worst) {
        const e = H.net.roads[c.boxFrom], p = e.p[e.p.length - 1];
        worst = H.t - c.boxT; who = `car ${c.id} at map ${p[0].toFixed(0)},${p[1].toFixed(0)} (${c.why})`;
      }
    }
  }
  if (verbose) console.log(`  the rush: ${H.cars.length} agents, ${H.legs.length} legs, ${((performance.now() - t0) / (RUSH_S * 30)).toFixed(1)} ms a tick`);
  check(seen > 10000 && worst <= BOX_S, `the evening rush (${HOUR} h, ${RUSH_S} s, every car an agent): no junction's box held over ${BOX_S} s (the longest ${worst.toFixed(1)} s${who ? `, ${who}` : ''}; ${seen} cars seen in a box)`);
}
process.exit(fail.length ? 1 : 0);
