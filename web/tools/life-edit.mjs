// The street traffic on an edited city, headless on the real data, as a server would run it: the world sim alone
// (src/sim/world-sim.ts WorldSim: its Traffic and its LifePhysics, no three.js, no StreetLife), on its
// fixed tick, its random numbers seeded (Math.random throws while it runs). The traffic runs round the bridge nearest
// BRIDGE (the World over the level-1 node files, read as needed) with the bodies attached from the start; then, each
// from a fresh start:
//   dig    a sphere of r 4 dug out of the deck 6 m ahead of a moving car (world/edits.ts apply, as a crater does:
//          the world model, the colliders; given to the World; told to the world sim, as main.ts does). That car
//          gets a body, falls through the deck to the ground under it and is a wreck at rest there; the cars behind
//          fall in too or stop at the rim; people over the hole fall (option A: dropped).
//   block  a 7x7x3 m block placed 25 m ahead of a moving car: its body brakes and stops before it (its ghost waits:
//          still in the traffic), the car behind it stops behind it; nobody touches it or ends up in it.
//   wreck  a car near an edit wrecked (LifePhysics.wreck): it comes to rest on the road, the cars coming up behind it
//          stop behind it, none touches it.
//   moto   a moving motorbike gets its catalogue body near an edit, then returns to lane tracking when it clears.
//   keep   the world keeps an edit while a player's focus is near it (sim/edit-keeper.ts): a crater over a node's edge
//          (two nodes) stays while one focus of several is near either node, and both go together once none has been
//          for the delay; a blast's crater stays with no focus near.
// In every one, every tick: nothing drawn in an edited box stands more than 1 m over the ground there without coming
// down for more than HOVER_S s (cars: their kinematic pose, or their body's, over the ground under any point of their
// lowest face: a wreck lodged across a crater narrower than it is on its rim; people: on their path); no body tracks a
// car further than NEAR * 1.15 from an edit. Before the edit (WARM s): no body, no collider, nothing stepped (zero cost).
//   players  two players by id, each through a session (sim/server/sim-server.ts SimServer.connect: the host stamps the player
//          on its commands; follow, enterSeat, seatInput, leaveSeat; no physics): the commands wait for
//          the next update; a player on foot is an avatar of their own (a request's walk), held by them
//          alone, where the walk's poses put it; the person and the car followed are kept when the focus moves away; a walk pose 100 m off is taken clamped (Tuning.walk) and
//          the walk told, a run's step from there is not; the seat taken and left as events (seated, unseated); let go,
//          both leave with the circle. Over a hole the people fall; two readers of the events
//          (WorldSim.eventsSince) at different rates get the same ones, each with its tick. A car's seat before the road physics is in refused as loading (its load started; one that fails: as failed), taken once it is in. With the road physics: a car holds one driver (another's enterSeat refused);
//          the driver out on foot leaves the car parked, back at the wheel leaves the avatar; leaveSeat.
//   crafts two players, each the pilot of a craft of the world sim's (a boat, a helicopter; WorldSim addCraft,
//          placeCraft; enterSeat, seatInput, leaveSeat; its collision over the node files, on the world's clock): a
//          seat holds one pilot (another's enterSeat refused, the refused keeps their own), each craft takes its own
//          pilot's input, and each moves exactly as it does alone in the world (nothing assumes one local player); a
//          pilot counts as a focus (the edits near them kept); left, a craft goes on with hands off; a pilot out on foot
//          beside it leaves the craft, back in it leaves the avatar; a craft followed is an entity (sim/entities.ts)
//          where its core is, and a focus.
//   rates  the crafts at three frame rates (one tick a frame, two, uneven under one): a boat, a helicopter, a drone
//          and a floatplane within NEAR_M at every tick (WorldSim steps them in its ticks with each tick's input).
//   left   a vehicle stays in the world when left (ADR 0008), through a SimServer and a client of its snapshots
//          (MirrorSimClient): two pilots get out of a helicopter in the air and a boat under way (leaveSeat); both
//          stay and are stepped hands off (the helicopter lets down onto its skids, the boat coasts), listed empty by
//          the client (crafts()); a third player enters the helicopter (enterSeat; the first is refused it then) and
//          flies it, the client's copy where the sim's is; by the edits' presence rule (a short keeping here) the empty
//          boat goes once no focus has been near it for the delay; a parked car stays while B flies by it, and both go
//          once B has left the helicopter too.
//   events a craft's core events are the world's (craft: tick, entity, its type), through a SimServer and a client of its
//          snapshots: a drone falling under its pilot's cut throttle hits the ground; its pilot reads the impacts once
//          (craftEvents), the client's as a second session's of the same player (which sent no input: no ack); a pilot
//          entering after reads none of them. The driver's notes as
//          drive events of the car: in players (driverNotes). The controls (sim/controls.ts) through the client: a
//          request done (dropCraft: the drone gone), an edit refused (the host's edits off).
//   sessions two players, each through a client of its own session (snapshots through a CloneLink) on one SimServer,
//          and a second session of one of them (docs/adr/0009-layers-and-owners.md): each client is named its player
//          by its snapshots, sees only its own results, seat events (craftEvents) and ack; the second session of a
//          player reads the same results and seat events and no ack of the other's inputs; a command claiming another
//          player acts as the session's (the claim ignored); leaving a session frees its player's seat once no other
//          session of the player is left (another player then takes it).
// Prints the costs (the bodies' tick, the colliders).
// usage (in web/): node tools/life-edit.mjs [-v] [dig|block|wreck|moto|transit|players|crafts|rates|left|events|sessions|keep ...]; prints one PASS line, or the failures and exit 1
import fs from 'node:fs';
import { DATA, load, nodeWorld, rawTile as raw, readMeta } from './real-city.mjs';
import { sessionLink } from './lib.mjs';
console.log('PLAN 1');

const argv = process.argv.slice(2), verbose = argv.includes('-v');
const only = argv.filter((a) => !a.startsWith('-'));
const BRIDGE = { x: 4381, y: 2703 }, STREET = { x: 6500, y: 2600 }, WARM = 30, HOVER_S = 0.25, HOUR = 17, SEED = 8;

const meta = readMeta(), N = meta.tiles.N;
const { STEP } = await load('sim/traffic.ts'), { WorldSim } = await load('sim/world-sim.ts'), { unpackTraffic } = await load('sim/traffic-pack.ts');
// (a world sim's sessions: a host's, SimServer.connect; sessions('A', 'B') -> { A, B })
const { SimServer } = await load('sim/server/sim-server.ts');
// (a client's own hello for a bare SimServer: no build, as the server says none)
const { hello } = await load('sim/hello.ts'), ownHello = hello(null);
const sessionsOf = (sim, ...players) => { const server = new SimServer(sim, null); return Object.fromEntries(players.map((p) => [p, server.connect(p)])); };
const LP = await load('physics/rapier/life-phys.ts'), VH = await load('sim/vehicles.ts'), V = await load('core/vec.ts');
const WE = LP.worldEdits, LY = await load('core/layers.ts'), WM = await load('world/model.ts'), WAYS = await load('sim/ways.ts');
// (a node file by its path under data/)
const file = async (p) => raw(p.slice('tiles/'.length));
const td = unpackTraffic(JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8')));
const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
await RAPIER.init();

const bad = [];
const check = (ok, what) => { if (!ok) { bad.push(what); console.log(`  FAIL ${what}`); } return ok; };
const log = (...a) => { if (verbose) console.log(...a); };
const f2 = (x) => x.toFixed(2);
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const realRandom = Math.random;
const noRandom = () => { throw new Error('Math.random in the world sim (it draws from its seeded rng)'); };

// an edit (as a crater is): applied to the world (world/edits.ts, over the world model the colliders read); the World's
// source is given the edited nodes' columns as the viewer's streamer is; the world sim is told the box, as main.ts does,
// and its ways view the edited nodes (as the host's model tells it: host/sim-host.ts; here once the World has the
// columns, which the model's own change comes before)
const frame = LY.frameOf(meta), model = new WM.WorldModel({ N, load: file });
WE.initWorldEdits({ model, frame, ...meta.tiles.levels[0] });
// op in map cells (as the tools write them) -> in the project grid (core/layers.ts WorldOp)
const worldOp = ({ x, y, z, id, ...rest }) => {
  const [col, row] = LY.mapToGrid(frame, x, y);
  return { ...rest, col, row, z: LY.cellToAbsZ(frame, z), colour: id };
};
async function edit(ctx, op, box) {
  await WE.apply(worldOp(op), box);
  for (const [tx, ty, node] of model.editedNodes()) ctx.src.nodes.set(`1/${tx}_${ty}`, ctx.colData(tx, ty, node.base));
  ctx.src.version++;
  ctx.T.ways.update({ seq: 0, box: null, nodes: [...model.editedNodes()] });
  ctx.sim.edited(box);
}
const clearEdits = () => WE.dropAll();

// a frame's input as the tools give it (hour, day, focus, viewer) to a world sim: the world's time set as its host
// does (setTime) and the focus as the view of the tools' own player (EYE: the one look, as the page's), then its update
const EYE = 'eye';
const look = (sim, { hour, day, focus, viewer }) => { sim.setTime(hour, day); sim.send(EYE, { kind: 'view', view: { focus, viewer } }); };
const update = (sim, dt, input) => { look(sim, input); sim.update(dt); };

// a fresh world sim round the bridge, WARM s on, bodies attached (nothing edited: they must cost nothing)
async function setup(at) {
  const { W, src, colData } = await nodeWorld();
  const sim = new WorldSim(td, { seed: SEED, loadPhysics: (tuning) => LP.LifePhysics.load(meta, {}, { model }, tuning.ride) });
  sim.setWorld(W);
  const phys = await sim.loadPhysics(), T = sim.traffic;
  T.ways = new WAYS.Ways(T.roads, T.peds, T.trains.tracks, frame, () => W);
  // (the tiles round the bridge decoded up front, as the page's streaming has them: no load lands mid-run)
  const want = 400;
  for (let tz = Math.floor((at.y - want) / N); tz <= Math.floor((at.y + want) / N); tz++)
    for (let tx = Math.floor((at.x - want) / N); tx <= Math.floor((at.x + want) / N); tx++) await phys.terrain.prefetch(tx * N + 1, tz * N + 1);
  const ctx = { sim, T, phys, W, src, colData, focus: { x: at.x, z: at.y }, costs: [], t: 0 };
  let worked = 0;
  run(ctx, WARM, () => { if (phys.stats.tickMs || phys.bodies.size || phys.terrain.stats.chunks || phys.t) worked++; });
  check(worked === 0 && phys.t === 0, `nothing edited, nothing done: ${worked} tick(s) with bodies, colliders or a step`);
  return ctx;
}

// whole ticks for `seconds` (Math.random off), each() after each
function run(ctx, seconds, each) {
  Math.random = noRandom;
  try {
    for (let i = 0, n = Math.round(seconds / STEP); i < n; i++) {
      update(ctx.sim, STEP, { hour: HOUR, focus: ctx.focus });
      ctx.t += STEP;
      if (ctx.T.edits.length) ctx.costs.push(ctx.phys.stats.tickMs);
      each?.(i);
    }
  } finally { Math.random = realRandom; }
}

// a car's pose as drawn at the tick (view/life.ts drawCars at a = 1): kinematic, or its body's; kept by car id in
// ctx.poses (rp: the last drawn, undefined if never)
const pose = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
const rp = (ctx, c) => ctx.poses?.get(c.id);
function drawn(ctx, c) {
  const P = (ctx.poses ??= new Map());
  let under = P.get(c.id);
  if (ctx.T.cars.includes(c)) {
    ctx.T.carPose(c, c.s, c.off, pose);
    under = { x: pose.x, y: pose.y, z: pose.z, h: pose.h, pitch: pose.pitch, roll: 0 };
  }
  under ??= c.detachedPose;
  if (under) P.set(c.id, { ...ctx.phys.pose(c, 1, under) });
  return P.get(c.id);
}

// the lowest face of a car's model box (sim/vehicles.ts) as drawn, its corners and centre (map metres): its bottom on
// its wheels, its flank lying on its side (a van fallen into a hole). Its drawn rotation as the body's (heading,
// then pitch, then roll: physics/rapier/life-phys.ts poseRotation), its ground point the box's bottom's centre.
function underside(ctx, c) {
  const d = rp(ctx, c), m = VH.modelHalf(VH.vehicleOf(c));
  const q = V.axisAngle(V.quat(), V.vec3(0, 1, 0), d.h ?? 0);
  V.quatMul(q, q, V.axisAngle(V.quat(), V.vec3(1, 0, 0), -(d.pitch ?? 0)));
  V.quatMul(q, q, V.axisAngle(V.quat(), V.vec3(0, 0, 1), d.roll ?? 0));
  const axes = [[V.rotate(V.vec3(1, 0, 0), q), m.x], [V.rotate(V.vec3(0, 1, 0), q), m.y], [V.rotate(V.vec3(0, 0, 1), q), m.z]];
  const k = axes.reduce((b, a, i) => (Math.abs(a[0].y) > Math.abs(axes[b][0].y) ? i : b), 0);
  const [n, hn] = axes[k], s = n.y > 0 ? -hn : hn, [[u, hu], [v, hv]] = axes.filter((_, i) => i !== k), up = axes[1][0];
  const f = { x: d.x + up.x * m.y + n.x * s, y: d.y + up.y * m.y + n.y * s, z: d.z + up.z * m.y + n.z * s };
  const pts = [f];
  for (const a of [-1, 1]) for (const b of [-1, 1]) pts.push({ x: f.x + u.x * hu * a + v.x * hv * b, y: f.y + u.y * hu * a + v.y * hv * b, z: f.z + u.z * hu * a + v.z * hv * b });
  return pts;
}
const lowest = (pts) => Math.min(...pts.map((p) => p.y));
// how far a car's lowest edge across its roll is under its drawn ground point (m, <= 0): 0 on its wheels, lying on its
// side half its width under it (its pitch's ends left out: a wreck's nose pushed through the ground's shell of voxels
// lies under the ground there)
function lowEdge(ctx, c) {
  const d = rp(ctx, c), m = VH.modelHalf(VH.vehicleOf(c)), r = d.roll ?? 0, k = Math.cos(d.pitch ?? 0);
  let low = 0;
  for (const x of [-m.x, m.x]) for (const y of [0, 2 * m.y]) low = Math.min(low, (x * Math.sin(r) + y * Math.cos(r)) * k);
  return low;
}

// the per-tick checks in the edited boxes: hovering, bodies far from the edits
function watcher(ctx) {
  const { T, phys, W } = ctx, hover = new Map(), lastY = new Map(), worst = { t: 0, what: '' };
  let farBody = 0, farWhat = '';
  const P = { x: 0, y: 0, z: 0 };
  const inBox = (x, z) => T.edits.some((b) => x >= b[0] - 2 && z >= b[1] - 2 && x < b[2] + 2 && z < b[3] + 2);
  // (at: where it is drawn; pts: the points it stands on, over the ground under the nearest of them)
  const look = (k, o, at, pts = [at]) => {
    const { x, z } = at;
    if (!inBox(x, z)) { hover.delete(o); return; }
    const y = lowest(pts), over = Math.min(...pts.map((p) => p.y - W.support(p.x, p.z, p.y + 0.5))), down = lastY.has(o) && y < lastY.get(o) - 1e-3;
    lastY.set(o, y);
    if (over > 1 && !down) {
      const h = (hover.get(o) ?? 0) + STEP;
      hover.set(o, h);
      if (h > worst.t) Object.assign(worst, { t: h, what: `${k} at (${x.toFixed(1)}, ${y.toFixed(2)}, ${z.toFixed(1)}) ${over.toFixed(2)} m over the ground at t ${ctx.t.toFixed(2)}` });
    } else hover.delete(o);
  };
  return {
    tick() {
      for (const c of [...T.cars, ...T.detachedCars]) look(`car ${c.id}${phys.owns(c) ? ' (body)' : ''}`, c, drawn(ctx, c), underside(ctx, c));
      for (const p of [...T.people, ...T.riders]) { T.personPoint(p, 0, P); look('person', p, { x: P.x, y: P.z, z: P.y }); }
      for (const b of phys.bodies.values()) {
        if (b.state !== 'track') continue;
        const d = phys.editDist(b.car.geo.cx, b.car.geo.cy);
        if (d > LP.NEAR * 1.15 + 2) { farBody++; farWhat = `car ${b.car.id} ${d.toFixed(0)} m from an edit`; }
      }
    },
    report() {
      check(worst.t <= HOVER_S, `nothing hovers over an edited box: ${f2(worst.t)} s ${worst.what}`);
      check(farBody === 0, `no body away from the edits: ${farBody} tick(s), e.g. ${farWhat}`);
      return worst.t;
    },
  };
}

// a moving car, its ground at least `deck` m over the ground under it, nearest the focus; with a car close behind it
// (within 30 m, in its lane) if `follower`
function pickCar(ctx, deck, minV, follower = false, near = { ...ctx.focus, radius: 120 }) {
  const { T, W } = ctx;
  let car = null, bd = Infinity;
  for (const c of T.cars) {
    const p = drawn(ctx, c);
    if (p.y - W.groundAt(p.x, p.z) < deck || c.v < minV || c.bus) continue;
    if (follower && !behindOf(ctx, c)) continue;
    const d = Math.hypot(p.x - near.x, p.z - near.z);
    if (d < bd) { bd = d; car = c; }
  }
  return bd < near.radius ? car : null;
}

// the car behind c in its lane (within 30 m: its kinematic pose behind c's, less than 1.5 m across)
function behindOf(ctx, c) {
  const p = drawn(ctx, c), fx = Math.sin(p.h), fz = Math.cos(p.h);
  let best = null, bd = 30;
  for (const o of ctx.T.cars) {
    if (o === c || o.bus) continue;
    const q = drawn(ctx, o), dx = p.x - q.x, dz = p.z - q.z, along = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx);
    if (along > c.len && along < bd && lat < 1.5 && Math.abs(q.y - p.y) < 2) { bd = along; best = o; }
  }
  return best;
}

// the same within NEAR_M (m, rad), numbers at any depth; anything else equal: a craft moving otherwise is felt, a last
// bit is not
const NEAR_M = 0.01;
const near = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= NEAR_M
  : a && b && typeof a === 'object' && typeof b === 'object' ? Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => near(a[k], b[k]))
    : a === b);

const results = {};

async function dig() {
  const ctx = await setup(BRIDGE), { T, phys, W } = ctx;
  // The straight approach keeps the hole in the vehicle's path. Warming the traffic still uses the bridge focus.
  // The car must be too fast to stop short of the hole (at 4 m/s its look-ahead brakes it at the rim, held: it never
  // falls); the first one so on the deck there, waiting for it in half seconds (which car it is depends on the traffic
  // as traffic.json has it).
  const near = { x: 4350, z: 2780, radius: 15 }, MIN_V = 7;
  let car = null;
  for (let k = 0; k < 40 && !(car = pickCar(ctx, 8, MIN_V, false, near)); k++) run(ctx, 0.5);
  if (!check(car, `a car at ${MIN_V} m/s or more on the bridge deck within ${near.radius} m of (${near.x}, ${near.z})`)) return ctx;
  const p = drawn(ctx, car), deck = p.y, R = 4;
  const ax = p.x + Math.sin(p.h) * 6, az = p.z + Math.cos(p.h) * 6;
  const op = { kind: 'sphere', x: Math.floor(ax), y: Math.floor(az), z: Math.floor(deck) - 1, r: R, id: 0 };
  const box = [op.x - R, op.y - R, op.x + R + 1, op.y + R + 1];
  await edit(ctx, op, box);
  const below = W.support(ax, az, deck);
  log(`dig: r ${R} at (${op.x}, ${op.y}, deck ${deck.toFixed(1)}) 6 m ahead of car ${car.id} at ${car.v.toFixed(1)} m/s; ground there now ${below.toFixed(1)}`);
  check(below < deck - 3, `the dig opened the deck: ground ${f2(below)} under it, deck ${f2(deck)}`);
  const w = watcher(ctx);
  let bodyAt = -1, minY = Infinity, fallers = new Set(), dropped = 0, seen = ctx.sim.tick;
  // a second reader of the events, every 5 s (WorldSim.eventsSince): the same ones, each with its tick
  let late = [], lateSeen = ctx.sim.tick, firstTick = ctx.sim.tick;
  const t0 = ctx.t;
  run(ctx, 15, (i) => {
    w.tick();
    if (bodyAt < 0 && phys.owns(car)) bodyAt = ctx.t - t0;
    const q = rp(ctx, car);
    if (q) minY = Math.min(minY, q.y + lowEdge(ctx, car));
    for (const c of [...T.cars, ...T.detachedCars]) { const r = rp(ctx, c); if (r && r.y < deck - 3 && Math.hypot(r.x - ax, r.z - az) < 8) fallers.add(c.id); }
    const fresh = ctx.sim.eventsSince(seen);
    check(fresh.every((e) => e.tick > seen && e.tick <= ctx.sim.tick), 'the events read are those of the ticks since the last read');
    dropped += fresh.filter((e) => e.kind === 'dropped').length;
    seen = ctx.sim.tick;
    if (i % 150 === 149) { late.push(...ctx.sim.eventsSince(lateSeen)); lateSeen = ctx.sim.tick; }
  });
  check(late.filter((e) => e.kind === 'dropped').length === dropped && late.every((e) => e.tick > firstTick),
    `a reader every 5 s gets the same events (${late.filter((e) => e.kind === 'dropped').length} / ${dropped} dropped)`);
  check(ctx.sim.eventsSince(ctx.sim.tick).length === 0, 'nothing since the last tick');
  const lost = phys.log.find((l) => l.kind === 'lost' && l.id === car.id), rest = phys.log.find((l) => l.kind === 'rest' && l.id === car.id);
  const rim = [...phys.bodies.values()].filter((b) => b.state === 'track' && b.held && Math.hypot(rp(ctx, b.car).x - ax, rp(ctx, b.car).z - az) < 20).length;
  log(`  car ${car.id}: body after ${f2(bodyAt)} s, lowest ${f2(minY)}, lost ${lost ? `at ${f2(lost.t)} (${lost.why})` : 'never'}, rest ${rest ? `at y ${f2(rest.at[1])}` : 'never'}; ${fallers.size} car(s) fell in, ${rim} held near the rim; ${dropped} person(s) fell`);
  check(bodyAt >= 0 && bodyAt < 0.3, `the car gets a body as the edit lands (${f2(bodyAt)} s)`);
  check(Math.abs(minY - below) < 1, `it falls through the deck to the ground under it (lowest ${f2(minY)}, ground ${f2(below)})`);
  check(lost && rest && Math.abs(rest.at[1] - below) < 2 && T.detachedCars.includes(car), `it is a wreck at rest down there (lost: ${lost?.why}, rest: ${rest ? f2(rest.at[1]) : 'never'})`);
  const hover = w.report();
  results.dig = { car: car.id, fell: f2(deck - minY), fallers: fallers.size, rim, hover: f2(hover) };
  return ctx;
}

// the focus moved to the moving car with a moving one behind it nearest STREET (within FIND m, well inside the 400 m
// of tiles setup decodes: a wreck near their edge was touched by something no car), neither standing in a junction's box: where such a pair is after the warm-up follows from the seeded
// traffic over the whole network, so it moves whenever the map's roads change (the F11 rebuild left none within 120 m
// of STREET; the drawn street network's rebuild a queue held for minutes at the double junction 290 m west, every car
// near it standing). Looked for again every TRY s, up to TRIES times, the sim running on between.
const FIND = 300, TRY = 2, TRIES = 30;
// ok(car): a further test the car must pass (block: nothing else where its block will land)
function refocus(ctx, minV, ok = () => true) {
  const rolling = (c) => !c.bus && c.v >= minV && c.boxNode < 0;
  for (let k = 0; k < TRIES; k++) {
    if (k) run(ctx, TRY);
    const cands = ctx.T.cars.filter((c) => { if (!rolling(c)) return false; const b = behindOf(ctx, c); return b && b.v >= minV / 2 && b.boxNode < 0; })
      .map((c) => { const p = drawn(ctx, c); return { c, p, d: Math.hypot(p.x - STREET.x, p.z - STREET.y) }; })
      .filter((r) => r.d < FIND && ok(r.c)).sort((a, b) => a.d - b.d);
    if (cands.length) { ctx.focus = { x: Math.round(cands[0].p.x), z: Math.round(cands[0].p.z) }; return cands[0].c; }
  }
  return null;
}
// the block 25 m ahead of car c (7 x 7 m) holds no other car's pose, within 3 m: a car caught as it lands is not what
// the block check is about (the F11 data's nearest pair had an oncoming car crossing that square)
const blockFree = (ctx, c) => {
  const p = drawn(ctx, c), ax = p.x + Math.sin(p.h) * 25, az = p.z + Math.cos(p.h) * 25;
  return ctx.T.cars.every((o) => { if (o === c) return true; const q = drawn(ctx, o); return Math.abs(q.x - ax) > 6.5 || Math.abs(q.z - az) > 6.5; });
};

async function block() {
  const ctx = await setup(STREET), { T, phys } = ctx;
  const car = refocus(ctx, 6, (c) => blockFree(ctx, c));
  if (!check(car, `a moving car with one behind it near (${ctx.focus.x}, ${ctx.focus.z})`)) return null;
  const p = drawn(ctx, car), h = p.h, ax = p.x + Math.sin(h) * 25, az = p.z + Math.cos(h) * 25;
  const op = { kind: 'box', x: Math.floor(ax) - 3, y: Math.floor(az) - 3, z: Math.floor(p.y), w: 7, d: 7, h: 3, id: 30 };
  const box = [op.x, op.y, op.x + op.w, op.y + op.d];
  await edit(ctx, op, box);
  const behind = behindOf(ctx, car);
  log(`block: 7x7x3 m at (${op.x}, ${op.y}, ${op.z}) 25 m ahead of car ${car.id} at ${car.v.toFixed(1)} m/s; car ${behind.id} behind it`);
  const w = watcher(ctx);
  const inBlock = (q) => q && q.x >= op.x - 0.5 && q.x < op.x + op.w + 0.5 && q.z >= op.y - 0.5 && q.z < op.y + op.d + 0.5 && q.y < op.z + op.h;
  let inside = 0, touch = 0, maxAlong = 0;
  run(ctx, 15, () => {
    w.tick();
    for (const c of [...T.cars, ...T.detachedCars]) if (inBlock(rp(ctx, c))) inside++;
    for (const id of [car, behind]) {
      const b = phys.bodies.get(id.id);
      if (!b) continue;
      if (b.state === 'track') maxAlong = Math.max(maxAlong, Math.abs(b.along));
      phys.world.contactPairsWith(b.chassis, (other) => phys.world.contactPair(b.chassis, other, (m) => { if (m.numContacts() > 0 && !other.parent()?.isDynamic() && other.shape.type !== 9 && Math.abs(m.normal().y) < 0.6) touch++; }));
    }
  });
  const b = phys.bodies.get(car.id), bb = phys.bodies.get(behind.id);
  const face = (q) => { const dx = Math.max(op.x - q.x, 0, q.x - (op.x + op.w)), dz = Math.max(op.y - q.z, 0, q.z - (op.y + op.d)); return Math.hypot(dx, dz); };
  const cp = rp(ctx, car), bp = rp(ctx, behind);
  const gap = cp && bp ? Math.hypot(cp.x - bp.x, cp.z - bp.z) - (car.len + behind.len) / 2 : NaN;
  log(`  car ${car.id}: ${b ? b.state : 'no body'} v ${b ? f2(b.vb) : '-'} ${f2(face(cp))} m from the block, in traffic ${T.cars.includes(car)}, along max ${f2(maxAlong)}; car ${behind.id}: ${bb ? bb.state : 'no body'} gap ${f2(gap)} m`);
  check(b && b.state === 'track' && T.cars.includes(car) && Math.abs(b.vb) < 0.5, `the car stops before the block, still in the traffic (${b?.state}, v ${b ? f2(b.vb) : '-'})`);
  check(face(cp) > 0.3 && face(cp) < 10, `... in front of it (${f2(face(cp))} m from it)`);
  check(maxAlong < 10, `its ghost waits for it (along at most ${f2(maxAlong)} m)`);
  check(bb && Math.abs(bb.vb) < 0.5 && gap > 0.3, `the car behind stops behind it (${bb?.state}, gap ${f2(gap)} m)`);
  check(inside === 0 && touch === 0, `nobody in the block (${inside}) or touching a wall or a body (${touch} contact(s))`);
  w.report();
  results.block = { stopAt: f2(face(cp)), gapBehind: f2(gap), along: f2(maxAlong) };
  return ctx;
}

async function wreck() {
  const ctx = await setup(STREET), { T, phys } = ctx;
  // (an edit that changes nothing, round the focus: the cars near it get bodies; then a moving one with a body and
  // one behind it is wrecked)
  refocus(ctx, 5);
  const f = ctx.focus;
  ctx.sim.edited([f.x - 40, f.z - 40, f.x + 40, f.z + 40]);
  let car = null;
  for (let k = 0; k < 20 && !car; k++) { run(ctx, 0.5); car = pickCar(ctx, -99, 5, true); if (car && !phys.owns(car)) car = null; }
  if (!check(car, `a moving car with a body and one behind it near (${f.x}, ${f.z})`)) return null;
  const v0 = car.v, ok = phys.wreck(car, T, 'test');
  check(ok, `the car has a body to wreck (${phys.bodies.get(car.id)?.state})`);
  const w = watcher(ctx), t0 = ctx.t;
  let restAt = -1, touched = 0;
  const stoppers = new Set();
  run(ctx, 25, () => {
    w.tick();
    const wb = phys.bodies.get(car.id);
    if (restAt < 0 && wb?.state === 'rest') restAt = ctx.t;
    if (!wb || wb.state !== 'rest') return;
    phys.world.contactPairsWith(wb.chassis, (other) => phys.world.contactPair(wb.chassis, other, (m) => { if (m.numContacts() > 0 && other.parent()?.isDynamic()) touched++; }));
    for (const b of phys.bodies.values()) if (b.state === 'track' && Math.abs(b.vb) < 0.3 && Math.hypot(rp(ctx, b.car).x - rp(ctx, car).x, rp(ctx, b.car).z - rp(ctx, car).z) < 12) stoppers.add(b.car.id);
  });
  log(`wreck: car ${car.id} wrecked at ${v0.toFixed(1)} m/s, at rest after ${f2(restAt - t0)} s; ${stoppers.size} car(s) stopped behind it, ${touched} touch(es)`);
  check(restAt > 0, 'the wreck comes to rest');
  check(stoppers.size >= 1, `the cars coming up stop behind it (${stoppers.size})`);
  check(touched === 0, `none touches it (${touched} contact(s))`);
  w.report();
  results.wreck = { stopped: stoppers.size, touched };
  return ctx;
}

async function motorbike() {
  const ctx = await setup(STREET), { T, phys, focus: f } = ctx;
  const bike = T.cars.filter((c) => c.vt === 'moto' && c.v > 3)
    .map((c) => {
      const p = drawn(ctx, c);
      return { car: c, distance: Math.hypot(p.x - f.x, p.z - f.z) };
    }).sort((a, b) => a.distance - b.distance)[0]?.car;
  if (!check(bike, 'seeded traffic includes a moving motorbike')) return ctx;
  const { x, z } = rp(ctx, bike), spec = VH.VEHICLES.moto;
  check(bike.len === spec.len, 'the motorbike uses its catalogue length');
  const box = [x - 30, z - 30, x + 30, z + 30];
  ctx.sim.edited(box);
  run(ctx, 3);
  const b = phys.bodies.get(bike.id);
  check(b?.state === 'track' && b.build.bike && b.build.half.x === spec.build.half.x,
    'the motorbike tracks with its narrow Rapier body');
  ctx.sim.edited(box, true);
  run(ctx, 0.2);
  check(!phys.owns(bike) && T.cars.includes(bike), 'clearing the edit returns the motorbike to lane tracking');
  results.moto = { id: bike.id, tracked: b?.state === 'track', released: !phys.owns(bike) };
  return ctx;
}

function transit() {
  const localTop = (x) => (x < 7000 ? 9 : 8);
  const data = { roads: [], peds: [], ctrls: [], trains: td.trains };
  const boats = JSON.parse(fs.readFileSync(`${DATA}boats.json`, 'utf8'));
  const focus = { x: 7000, z: 2900 };
  function replay(seed) {
    const sim = new WorldSim(data, { seed }), world = sim.traffic;
    sim.setBoats(boats);
    const snapshots = [];
    const snapshot = () => ({
      tick: world.tickNumber,
      coaches: [...world.trains.coaches()],
      vessels: world.boats.poses,
    });
    const advance = (ticks, hour) => {
      for (let i = 0; i < ticks; i++) update(sim, STEP, { hour, day: 200, focus, viewer: focus });
      snapshots.push(snapshot());
    };
    Math.random = noRandom;
    try {
      update(sim, STEP / 4, { hour: 10, day: 200, focus });
      check(world.tickNumber === 0 && !world.boats.poses.length, 'boats wait for the first world tick');
      advance(30, 10);
      advance(60, 10);
      sim.setWorld(null, { waterColumn: (x) => ({ water: localTop(x) }) }); // (the world's columns, two stretches)
      advance(2, 10);
      sim.setWorld(null, null);
      advance(2, 15);
      check(world.boats.previous.every((p) => world.boats.poses.some((q) =>
        p.kind === q.kind && p.id === q.id && Math.hypot(p.x - q.x, p.z - q.z) < 0.2)),
      'clock resets avoid interpolating between distant poses');
    } finally {
      Math.random = realRandom;
    }
    return snapshots;
  }
  const a = replay(SEED), c = replay(SEED + 1);
  check(JSON.stringify(a[0].vessels) !== JSON.stringify(c[0].vessels), 'the world seed changes river traffic');
  const rail = a[0].coaches.find((p) => a[1].coaches.some((q) => p.id === q.id && Math.hypot(p.x - q.x, p.z - q.z) > 1));
  check(rail && rail.y > 0, 'the train publishes moving coach poses at rail height');
  const tour = a[0].vessels.find((p) => p.kind === 'boat' && p.underway);
  check(tour && a[1].vessels.some((p) => p.kind === 'boat' && p.id === tour.id && Math.hypot(p.x - tour.x, p.z - tour.z) > 1),
    'a boat on the timetable moves on the world tick');
  check(a[2].vessels.length && a[2].vessels.every((p) => p.y === localTop(p.x)),
    'each vessel floats on the water top under it');
  check(a[3].vessels.some((p) => p.kind === 'boat') && a[3].vessels.every((p) => p.y === 8 || p.y === 9),
    'without the columns a vessel keeps the last water top known');
  // the water known west of x 8100 only (another reach, 13 m): a vessel east of it, with no top of its own and none
  // known near it, floats at the default, not on another vessel's top from elsewhere
  {
    const sim = new WorldSim(data, { seed: SEED });
    sim.setBoats(boats);
    sim.setWorld(null, { waterColumn: (x) => (x < 8100 ? { water: 13 } : null) });
    Math.random = noRandom;
    try { update(sim, STEP, { hour: 10, day: 200, focus, viewer: focus }); } finally { Math.random = realRandom; }
    const v = sim.traffic.boats.poses, west = v.filter((p) => p.x < 8100), east = v.filter((p) => p.x >= 8100);
    check(west.length && east.length && west.every((p) => p.y === 13) && east.every((p) => p.y === 4),
      `a vessel where no top is known does not borrow another reach's (${west.length} at 13 m, east: ${[...new Set(east.map((p) => p.y))]})`);
  }
  results.transit = { coaches: a[0].coaches.length, vessels: a[0].vessels.length };
}

async function players() {
  const sim = new WorldSim(td, { seed: SEED }), T = sim.traffic, focus = { x: BRIDGE.x, z: BRIDGE.y };
  const tick = (seconds, f = focus, each) => {
    for (let i = 0, n = Math.round(seconds / STEP); i < n; i++) { each?.(i); update(sim, STEP, { hour: HOUR, focus: f }); }
  };
  const S = sessionsOf(sim, 'A', 'B');
  const send = (kind, player, more = {}) => S[player].send({ kind, ...more });
  Math.random = noRandom;
  try {
    tick(5);
    const ids = new Set([...T.people, ...T.riders].map((q) => q.id));
    check(ids.size === T.people.length + T.riders.length, `every person has an id of their own (${ids.size} for ${T.people.length + T.riders.length})`);
    const p = T.people.find((q) => !q.wait && q.v > 1), c = T.cars.find((q) => q.v > 1);
    if (!check(p && c, 'a walking person and a moving car near the bridge')) return;
    const other = T.people.find((q) => q !== p && !q.wait), o0 = other?.s;
    const P0 = T.personPoint(p, 0, { x: 0, y: 0, z: 0 }), at = { x: P0.x, y: P0.z, z: P0.y, h: 0, moving: false };
    // (A on foot as a request puts a player: their own avatar, by the person A follows)
    send('follow', 'A', { entity: { kind: 'person', id: p.id } });
    send('follow', 'B', { entity: { kind: 'car', id: c.id } });
    send('request', 'A', { request: { kind: 'walk', pose: at } });
    const before = sim.seat('A') === null && !T.held.person.size;
    tick(STEP);
    const mine = sim.seat('A'), avatar = mine?.entity;
    send('enterSeat', 'B', { entity: avatar ?? { kind: 'avatar', id: -1 }, role: 'walker', pose: at });
    tick(STEP);
    const okB = S.B.results('enterSeat', 'walker');
    check(before && S.A.results('walk')[0]?.ok && mine?.role === 'walker' && avatar?.kind === 'avatar' && okB.length === 1 && !okB[0].ok && okB[0].reason === 'taken',
      'the commands wait for the next update; A on foot is an avatar of their own, held by A alone: another\'s enterSeat is refused');
    check(sim.seat('B') === null && T.held.person.has(p.id) && T.held.person.size === 1, 'the follower holds no seat; the person followed is held, not walked');
    const pose = (pl) => sim.players.get(pl)?.walk?.pose ?? null, s0 = p.s;
    let last = at;
    tick(3, focus, (i) => { last = { ...at, x: at.x + (i + 1) * 0.04, h: 0.5, moving: true }; send('seatInput', 'A', { role: 'walker', input: last }); });
    check(pose('A')?.x === last.x && !S.A.results('seatInput', 'walker').length && (p.wait || p.s !== s0),
      'the avatar stands where the walk puts it; the person followed goes on their way');
    check(other && other.s !== o0, 'the crowd walks on meanwhile');
    // a walk pose out of reach (100 m across, 50 m up in a frame) is taken clamped, and the walk is told; a run's
    // step (7 m/s) from there is taken as it is
    send('seatInput', 'A', { role: 'walker', input: { ...last, x: last.x + 100, y: last.y + 50 } });
    tick(STEP);
    const w = pose('A'), B = sim.tuning.walk, clamped = S.A.results('seatInput', 'walker');
    const across = w.x - last.x, up = w.y - last.y;
    send('seatInput', 'A', { role: 'walker', input: { ...w, x: w.x + 7 * STEP } });
    tick(STEP);
    check(clamped.length === 1 && !clamped[0].ok && across > 0 && across <= B.speed * STEP + B.slack + 1e-9 && up > 0 && up <= B.climb * STEP + B.slack + 1e-9 &&
      pose('A').x === w.x + 7 * STEP && !S.A.results('seatInput', 'walker').length,
      `a teleporting walk pose is clamped (${across.toFixed(2)} m across, ${up.toFixed(2)} m up), a run from there is not`);
    const far = { x: focus.x + 3000, z: focus.z };
    tick(1, far);
    const kept = T.people.includes(p) && T.cars.includes(c);
    check(kept, 'the person and the car followed are kept when the focus moves 3 km away');
    send('leaveSeat', 'A');
    send('follow', 'A', { entity: null });
    send('follow', 'B', { entity: null });
    tick(STEP, far);
    check(pose('A') === null && sim.seat('A') === null && !sim.avatars.size && !T.held.person.size && !T.held.car.size, 'left and unfollowed: nothing held, the avatar gone');
    // the seat taken and left as events (sim/entities.ts Seat: role, index), each at the first tick after its command
    const seats = sim.eventsSince(-1).filter((e) => e.kind === 'seated' || e.kind === 'unseated');
    check(JSON.stringify(seats.map((e) => [e.kind, e.player, e.seat])) ===
      JSON.stringify([['seated', 'A', { entity: avatar, role: 'walker', index: 0 }], ['unseated', 'A', { entity: avatar, role: 'walker', index: 0 }]]) &&
      seats[1].tick === sim.tick, `the seat taken and left as events, the refused none (${seats.map((e) => `${e.kind}@${e.tick}`).join(' ')})`);
    tick(1, { x: far.x + 200, z: far.z });
    const gone = !T.people.includes(p) && !T.cars.includes(c);
    check(gone, 'let go, they leave with the circle');
    // a hole (a ground with nothing under the street round a person): the people there fall; two readers of the events, one every tick, one every 2 s, get the same ones with their ticks
    const sim2 = new WorldSim(td, { seed: SEED }), T2 = sim2.traffic;
    const tick2 = (seconds, each) => { for (let i = 0, n = Math.round(seconds / STEP); i < n; i++) { update(sim2, STEP, { hour: HOUR, focus }); each?.(i); } };
    tick2(5);
    const q = T2.people.find((r) => !r.wait), Q = q && T2.personPoint(q, 0, { x: 0, y: 0, z: 0 });
    if (!check(q, 'a person near the bridge')) return;
    const near = (x, z) => Math.hypot(x - Q.x, z - Q.y) < 40;
    const hole = { surface: (x, z, y) => y, support: (x, z, top) => (near(x, z) ? -1000 : top), blocked: () => false };
    sim2.setWorld(hole);
    sim2.edited([Q.x - 40, Q.y - 40, Q.x + 40, Q.y + 40]);
    // (its ways view told of an edit there: a sphere of 40 m round the person, in each node it meets)
    const W2 = T2.ways = new WAYS.Ways(T2.roads, T2.peds, T2.trains.tracks, frame, () => hole), op = worldOp({ kind: 'sphere', x: Math.floor(Q.x), y: Math.floor(Q.y), z: Q.z, r: 40, id: 0 }), nodes = [];
    for (let ty = Math.floor((Q.y - 40) / N); ty <= Math.floor((Q.y + 40) / N); ty++)
      for (let tx = Math.floor((Q.x - 40) / N); tx <= Math.floor((Q.x + 40) / N); tx++) nodes.push([tx, ty, { base: null, foliage: null, ops: [op] }]);
    W2.update({ seq: 0, box: null, nodes });
    const every = [], slow = [];
    let seen = sim2.tick, slowSeen = sim2.tick;
    const from = sim2.tick;
    tick2(4, (i) => {
      every.push(...sim2.eventsSince(seen)); seen = sim2.tick;
      if (i % 60 === 59) { slow.push(...sim2.eventsSince(slowSeen)); slowSeen = sim2.tick; }
    });
    const drops = every.filter((e) => e.kind === 'dropped');
    check(drops.length > 0, `the people over the hole fall (${drops.length})`);
    check(JSON.stringify(every.map((e) => [e.tick, e.kind, e.person?.id])) === JSON.stringify(slow.map((e) => [e.tick, e.kind, e.person?.id]))
      && every.every((e, k) => e.tick > from && (k === 0 || e.tick >= every[k - 1].tick)),
    'two readers of the events at different rates get the same ones, in tick order');
    results.players = { seat: 'one', clamped: `${across.toFixed(2)}m`, kept: kept ? 'yes' : 'no', released: gone ? 'yes' : 'no', dropped: drops.length };
  } finally {
    Math.random = realRandom;
  }
  await driverSeat();
}

// The driver's seat in the seat table (with the road physics): asked for before the road physics is in, refused
// ('loading', the load started by it: the host's), taken once it is in; a load that fails refused as 'failed'; one
// player a car, another's enterSeat refused; the driver out on foot beside it (the car parked where it is), taking
// the wheel again from there leaves the avatar; leaveSeat leaves whatever is held
async function driverSeat() {
  const sim = new WorldSim(td, { seed: SEED, loadPhysics: (tuning) => LP.LifePhysics.load(meta, {}, { model }, tuning.ride) });
  const T = sim.traffic, focus = { x: BRIDGE.x, z: BRIDGE.y };
  const tick = (seconds) => { for (let i = 0, n = Math.round(seconds / STEP); i < n; i++) update(sim, STEP, { hour: HOUR, focus }); };
  const S = sessionsOf(sim, 'A', 'B');
  let phys = null;
  Math.random = noRandom;
  try {
    tick(5);
    const c = T.cars.find((q) => q.v > 1 && !q.bus), p = T.people.find((q) => !q.wait);
    if (!check(c && p, 'seats: a moving car and a person near the bridge')) return;
    S.A.send({ kind: 'enterSeat', entity: { kind: 'car', id: c.id }, role: 'driver' });
    tick(STEP);
    const early = S.A.results('enterSeat', 'driver');
    check(early.length === 1 && !early[0].ok && early[0].reason === 'loading' && sim.seat('A') === null && !sim.physics,
      `seats: a car's seat asked for while the road physics is not in is refused as loading (${JSON.stringify(early)})`);
    phys = await sim.loadPhysics();
    await failedLoad();
    S.A.send({ kind: 'enterSeat', entity: { kind: 'car', id: c.id }, role: 'driver' });
    S.B.send({ kind: 'enterSeat', entity: { kind: 'car', id: c.id }, role: 'driver' });
    tick(STEP);
    const a = S.A.results('enterSeat', 'driver'), b = S.B.results('enterSeat', 'driver');
    check(a[0]?.ok && b.length === 1 && !b[0].ok && sim.seat('A')?.role === 'driver' && sim.seat('A').entity.id === c.id &&
      sim.driverSnapshot('A')?.entityId === c.id && sim.seat('B') === null, 'seats: the car holds one driver; another\'s enterSeat is refused');
    // the driver's note (as a tick of the road physics makes one: PlayerCar.note) is a drive event of the car, read
    // once by its driver's session (driverNotes)
    phys.players.get('A').note(sim.tick + 1, 'test', 100);
    tick(STEP);
    const notes = S.A.driverNotes(), drives = sim.eventsSince(-1).filter((e) => e.kind === 'drive');
    check(notes.length === 1 && notes[0].text === 'test' && !S.A.driverNotes().length && !S.B.driverNotes().length &&
      drives.length === 1 && drives[0].entity.kind === 'car' && drives[0].entity.id === c.id && drives[0].tick === notes[0].tick,
    `seats: the driver's note a drive event of the car, read once by its driver (${notes.length})`);
    const P = T.personPoint(p, 0, { x: 0, y: 0, z: 0 });
    // a person struck by the driven car (as a tick of the road physics records one: LifePhysics hitPeople) is a struck
    // event and the impact event of the person, by the car, at its speed and place, both of the tick it happened in
    const hit = { x: P.x, y: P.z, z: P.y, h: 0, pitch: 0, roll: 0 }, from = sim.tick;
    T.struck.push({ tick: sim.tick + 1, person: p.id, col: p.col, bike: !!p.bike, pose: hit, vx: 3, vz: 4, by: c.id });
    tick(STEP);
    const hits = sim.eventsSince(from).filter((e) => e.kind === 'struck' || e.kind === 'impact'), [struck, impact] = hits;
    check(hits.length === 2 && struck.kind === 'struck' && struck.person === p.id && impact.kind === 'impact' && impact.tick === struck.tick &&
      JSON.stringify([impact.entity, impact.by, impact.speed, impact.at]) ===
      JSON.stringify([{ kind: 'person', id: p.id }, { kind: 'car', id: c.id }, 5, { x: hit.x, y: hit.y, z: hit.z }]),
    `seats: a person struck by the driven car an impact event of the person, by the car (${hits.map((e) => e.kind).join(', ')})`);
    const C = sim.entities.pose({ kind: 'car', id: c.id });
    S.A.send({ kind: 'leaveSeat', pose: { x: C.x, y: C.y, z: C.z, h: 0, moving: false } });
    tick(STEP);
    const switched = sim.seat('A')?.role === 'walker' && sim.seat('A').entity.kind === 'avatar' && sim.driverSnapshot('A') === null && T.detachedCars.includes(c) && !phys.controlled(c);
    S.A.send({ kind: 'enterSeat', entity: { kind: 'car', id: c.id }, role: 'driver' });
    tick(STEP);
    const back = S.A.results('enterSeat', 'driver')[0]?.ok && sim.seat('A')?.role === 'driver' && !sim.avatars.size;
    S.A.send({ kind: 'leaveSeat' });
    tick(STEP);
    check(switched && back && sim.seat('A') === null && sim.driverSnapshot('A') === null && !phys.controlled(c),
      `seats: a driver out on foot leaves the car parked (${switched}), back at the wheel leaves the avatar (${back}); leaveSeat leaves the car`);
    results.players.seats = 'one';
  } finally {
    Math.random = realRandom;
    phys?.dispose();
  }
}

// (a world sim whose road physics cannot load: a car's seat refused as loading, then as failed, the load tried again)
async function failedLoad() {
  let tries = 0;
  const sim = new WorldSim(td, { seed: SEED, loadPhysics: () => { tries++; return Promise.reject(new Error('no road physics (test)')); } });
  const focus = { x: BRIDGE.x, z: BRIDGE.y }, step = () => update(sim, STEP, { hour: HOUR, focus });
  for (let i = 0; i < 10; i++) step();
  const c = sim.traffic.cars[0], ask = () => { sim.send('A', { kind: 'enterSeat', entity: { kind: 'car', id: c.id }, role: 'driver' }); step(); return sim.resultsSince('A', -1).at(-1); };
  if (!check(c, 'seats: a car near the bridge (a road physics that cannot load)')) return;
  const first = ask();
  await new Promise((r) => setImmediate(r));
  const then = ask();
  await new Promise((r) => setImmediate(r));
  check(first?.reason === 'loading' && then?.reason === 'failed' && !then.ok && tries === 2 && !sim.physics,
    `seats: a road physics that cannot load: refused as loading, then as failed, tried again (${first?.reason}, ${then?.reason}, ${tries} load(s))`);
}

// Crafts in the world sim: a world sim with the crafts' collisions over the node files (their own world model, the clock
// the ticks' time); each craft's tiles loaded before it is put down (findSpawn, as the boat's shell does), so no step
// waits. plan: [type, x, z, h, input(t), spot(collision)] per pilot; returns the sim, the crafts, its tick
const BOAT = await load('sim/craft/boat-motion.ts');
// a spot for a boat: on open water near (x, z) (as the boat's shell finds it); for one in the air: dy m over the ground
const afloat = (x, z, h) => (col) => BOAT.findSpawn(col, x, z, h, 48);
const aloft = (x, z, h, dy) => (col) => { const s = col.surface(x, z); return s && { x, y: s.top + dy, z, h }; };
async function craftWorld(plan, tuning) {
  let ms = 0;
  const sim = new WorldSim(td, { seed: SEED, tuning, crafts: { meta, model: new WM.WorldModel({ N, load: file }), now: () => ms } });
  const crafts = [];
  for (const [type, x, z, , , spot] of plan) {
    const c = sim.addCraft(type), zero = { x: 0, y: 0, z: 0 };
    const ready = () => [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every(([i, j]) => c.collision.surface(x + i * N, z + j * N) !== null);
    for (let i = 0; i < 4000 && !ready(); i++) { ms += 200; c.collision.prefetch({ x, y: 0, z }, zero); await new Promise((d) => setTimeout(d, 2)); }
    if (!check(ready(), `crafts: the tiles round ${type} at ${x}, ${z} load`)) return null;
    const at = spot(c.collision);
    if (!check(at, `crafts: a spot for the ${type} near ${x}, ${z}`)) return null;
    sim.placeCraft(c.id, at);
    crafts.push(c);
  }
  // (run: the frame, by default the sim's update; focus: the viewer's)
  const tick = (seconds, each, { focus = { x: BRIDGE.x, z: BRIDGE.y }, run = (dt, input) => update(sim, dt, input) } = {}) => {
    for (let i = 0, n = Math.round(seconds / STEP); i < n; i++) { each?.(i * STEP); ms += STEP * 1000; run(STEP, { hour: HOUR, focus }); }
  };
  return { sim, crafts, tick };
}

async function crafts() {
  // (a boat on the Danube by the Altstadt, the boat gate's spot; a helicopter 40 m over the street at STREET, climbing
  // and then flying on)
  const plan = [['boat', 8160.5, 2880.5, 1.8, (t) => ({ throttle: 1, steer: Math.sin(t * 0.7), drift: false }), afloat(8160.5, 2880.5, 1.8)],
    ['helicopter', STREET.x, STREET.y, 0, (t) => ({ lift: t < 2 ? 1 : 0, drive: t < 2 ? 0 : 1, turn: t > 4 ? -0.5 : 0, side: 0 }), aloft(STREET.x, STREET.y, 0, 40)]];
  const both = await craftWorld(plan);
  if (!both) return;
  const { sim, crafts: [a, b], tick } = both;
  const S = sessionsOf(sim, 'A', 'B', 'F');
  const send = (kind, player, more = {}) => S[player].send({ kind, ...more });
  // (B asks for A's craft after taking its own: refused, B keeps its own)
  send('enterSeat', 'A', { entity: { kind: 'craft', id: a.id }, role: 'pilot' });
  send('enterSeat', 'B', { entity: { kind: 'craft', id: b.id }, role: 'pilot' });
  send('enterSeat', 'B', { entity: { kind: 'craft', id: a.id }, role: 'pilot' });
  const foci = (sim2) => sim2.foci({ x: BRIDGE.x, z: BRIDGE.y }).length;
  Math.random = noRandom;
  let path;
  try {
    tick(6, (t) => { send('seatInput', 'A', { role: 'pilot', input: plan[0][4](t) }); send('seatInput', 'B', { role: 'pilot', input: plan[1][4](t) }); });
    const ra = S.A.results('enterSeat', 'pilot'), rb = S.B.results('enterSeat', 'pilot');
    check(ra.length === 1 && ra[0].ok && rb.length === 2 && rb[0].ok && !rb[1].ok,
      'crafts: each player takes a pilot\'s seat; the other\'s is refused');
    check(sim.seat('A')?.role === 'pilot' && sim.seat('A').entity.id === a.id && sim.seat('B')?.entity.id === b.id && sim.craftOf('B') === b &&
      a.pilot === 'A' && b.pilot === 'B', 'crafts: each pilot holds their own craft\'s seat (refused another, B keeps its own)');
    path = [a, b].map((c) => c.core.pose);
    const f0 = foci(sim);
    check(f0 === 3, `crafts: both pilots count as foci (${f0} with the viewer's)`);
    // each alone in the world: the same steps
    for (const k of [0, 1]) {
      const solo = await craftWorld([plan[k]]);
      if (!solo) return;
      solo.sim.send('A', { kind: 'enterSeat', entity: { kind: 'craft', id: solo.crafts[0].id }, role: 'pilot' });
      solo.tick(6, (t) => solo.sim.send('A', { kind: 'seatInput', role: 'pilot', input: plan[k][4](t) }));
      const p = solo.crafts[0].core.pose, q = path[k];
      check(near([p.x, p.z, p.h], [q.x, q.z, q.h]), `crafts: pilot ${'AB'[k]}'s craft moves as it does alone (${p.x.toFixed(2)}, ${p.z.toFixed(2)} / ${q.x.toFixed(2)}, ${q.z.toFixed(2)})`);
    }
    const moved = path.map((q, k) => Math.hypot(q.x - plan[k][1], q.z - plan[k][2]));
    check(moved[0] > 40 && moved[1] > 20, `crafts: both moved under their pilots' input (${moved.map((m) => m.toFixed(1)).join(', ')} m)`);
    // a craft followed (sim/entities.ts: an entity like a car or a person): where it is, a focus of its own
    send('follow', 'F', { entity: { kind: 'craft', id: b.id } });
    tick(STEP);
    const E = sim.entities.pose({ kind: 'craft', id: b.id }), there = E && E.x === b.core.pose.x && E.z === b.core.pose.z, fF = foci(sim);
    send('follow', 'F', { entity: null });
    tick(STEP);
    check(there && fF === 4 && foci(sim) === 3 && !sim.traffic.held.car.size && !sim.traffic.held.person.size,
      `crafts: a craft followed is an entity where its core is, a focus while followed (${fF})`);
    // A leaves: the seat empty, the boat coasts on hands off and slows (B's helicopter flies on)
    send('leaveSeat', 'A');
    const v0 = Math.abs(a.core.motion.speed);
    tick(2);
    check(sim.seat('A') === null && a.pilot === null && Math.abs(a.core.motion.speed) < v0 && sim.seat('B')?.entity.id === b.id,
      'crafts: left, the craft goes on hands off; the other pilot keeps theirs');
    // one seat a player: B, the helicopter's pilot, out on foot beside it (the helicopter left), then takes the
    // helicopter again (the avatar left)
    const H = b.core.pose;
    send('leaveSeat', 'B', { pose: { x: H.x, y: H.y, z: H.z, h: 0, moving: false } });
    tick(STEP);
    const walking = sim.seat('B')?.role === 'walker' && sim.seat('B').entity.kind === 'avatar' && b.pilot === null && sim.craftOf('B') === null;
    send('enterSeat', 'B', { entity: { kind: 'craft', id: b.id }, role: 'pilot' });
    tick(STEP);
    check(walking && sim.seat('B')?.role === 'pilot' && b.pilot === 'B' && ![...sim.avatars.values()].includes('B'),
      `crafts: a pilot out on foot leaves the craft (${walking}), back in the craft leaves the avatar`);
    sim.removeCraft(b.id);
    check(sim.seat('B') === null && !sim.crafts.has(b.id), 'crafts: a craft taken away leaves its pilot seatless');
    results.crafts = { pilots: 2, alone: 'same', moved: moved.map((m) => m.toFixed(1)).join('/') };
  } finally {
    Math.random = realRandom;
  }
}

// The crafts at three frame rates (the world's ticks step them, each tick STEP
// worth of its own fixed steps with that tick's input): a boat, a helicopter, a drone and a floatplane, four pilots,
// their input a function of the tick it is applied in (held over 6 ticks); run in frames of one tick, of two ticks,
// and of uneven times under a tick (1/144 .. 1/30 s). Each craft's pose and its drawn ends (drawn(0): where it was at
// the tick's start, drawn(1): where it is) within NEAR_M at every tick the runs share, the craft events too.
async function craftRates() {
  const tq = (tick) => Math.floor(tick / 6) * 6 * STEP;
  const plan = [['boat', 8160.5, 2880.5, 1.8, (t) => ({ throttle: 1, steer: Math.sin(t * 0.7), drift: t > 2 && t < 2.5 }), afloat(8160.5, 2880.5, 1.8)],
    ['helicopter', STREET.x, STREET.y, 0, (t) => ({ lift: t < 2 ? 1 : 0, drive: t < 2 ? 0 : 1, turn: t > 3 ? -0.5 : 0, side: 0 }), aloft(STREET.x, STREET.y, 0, 40)],
    ['drone', STREET.x + 60, STREET.y, 0, (t) => ({ roll: 0.05, pitch: t < 0.4 ? 0.2 : 0, yaw: 0.1, throttle: 0.5 }), aloft(STREET.x + 60, STREET.y, 0, 30)],
    ['floatplane', STREET.x - 60, STREET.y, 0, (t) => ({ turn: Math.sin(t), pitch: 0.2, throttle: 0.8 }), aloft(STREET.x - 60, STREET.y, 0, 120)]];
  const pilots = ['A', 'B', 'C', 'D'], END = 120, focus = { x: STREET.x, z: STREET.y };
  const replay = async (frames) => {
    const w = await craftWorld(plan);
    if (!w) return null;
    const { sim, crafts: cs } = w, states = new Map();
    cs.forEach((c, k) => sim.send(pilots[k], { kind: 'enterSeat', entity: { kind: 'craft', id: c.id }, role: 'pilot' }));
    for (let i = 0; sim.tick < END; i++) {
      const at = tq(sim.tick);
      cs.forEach((c, k) => sim.send(pilots[k], { kind: 'seatInput', role: 'pilot', input: plan[k][4](at) }));
      const t0 = sim.tick;
      update(sim, frames[i % frames.length], { hour: HOUR, focus });
      if (sim.tick > t0) states.set(sim.tick, structuredClone(cs.map((c) => [c.core.pose, c.core.drawn(0), c.core.drawn(1)])));
    }
    return { states, end: sim.tick, events: structuredClone(sim.eventsSince(-1).filter((e) => e.kind === 'craft')), moved: cs.map((c, k) => Math.hypot(c.core.pose.x - plan[k][1], c.core.pose.z - plan[k][2])) };
  };
  Math.random = noRandom;
  try {
    const runs = [];
    for (const frames of [[STEP], [2 * STEP], [1 / 144, 1 / 60, STEP, 1 / 120, 1 / 90, 1 / 75, 1 / 144, 1 / 144, STEP * 0.99]]) {
      const r = await replay(frames);
      if (!r) return;
      runs.push(r);
    }
    const [a, ...others] = runs;
    let shared = 0, differ = 0;
    for (const r of others) for (const [t, s] of r.states) if (a.states.has(t)) { shared++; if (!near(a.states.get(t), s)) differ++; }
    check(runs.every((r) => r.end === END && near(r.states.get(END), a.states.get(END))) && !differ && shared > END,
      `rates: four crafts within ${NEAR_M} at every tick shared by one-tick, two-tick and uneven frames (${shared} ticks, ${differ} differ)`);
    check(runs.every((r) => near(r.events, a.events)), 'rates: the craft events the same at the three rates');
    check(a.moved.every((m) => m > 5), `rates: each craft moved under its pilot (${a.moved.map((m) => m.toFixed(1)).join(', ')} m)`);
    results.rates = { crafts: 4, ticks: END, shared };
  } finally {
    Math.random = realRandom;
  }
}

async function left() {
  const { MirrorSimClient, CloneLink } = await load('client/sim-client.ts');
  const { DEFAULT_TUNING } = await load('sim/tuning.ts');
  const keeping = { radius: 300, after: 10 };
  const plan = [['boat', 8160.5, 2880.5, 1.8, null, afloat(8160.5, 2880.5, 1.8)], ['helicopter', STREET.x, STREET.y, 0, null, aloft(STREET.x, STREET.y, 0, 40)]];
  const w = await craftWorld(plan, { ...DEFAULT_TUNING, presence: keeping });
  if (!w) return;
  const { sim, crafts: [boat, heli], tick } = w, server = new SimServer(sim), A = server.connect('A'), C = server.connect('C');
  const link = sessionLink(server.connect('B'));
  const client = new MirrorSimClient(new CloneLink(link), unpackTraffic(JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8'))), null, ownHello);
  // (every frame: player B's commands through the client, the others' through their sessions on the server; the
  // world's update, its snapshot to the client; the crafts' poses kept by tick, for the client's drawn tick)
  const poses = new Map();
  const near = { focus: { x: STREET.x, z: STREET.y }, run: (dt, input) => {
    look(sim, input); client.update(dt); server.update(dt); link.deliver();
    poses.set(sim.tick, new Map([...sim.crafts.values()].map((c) => [c.id, { ...c.core.pose }])));
    poses.delete(sim.tick - 10);
  } };
  const away = { ...near, focus: { x: BRIDGE.x, z: BRIDGE.y } };
  Math.random = noRandom;
  try {
    const hy = heli.core.pose.y;
    C.send({ kind: 'enterSeat', entity: { kind: 'craft', id: boat.id }, role: 'pilot' });
    A.send({ kind: 'enterSeat', entity: { kind: 'craft', id: heli.id }, role: 'pilot' });
    tick(3, () => {
      C.send({ kind: 'seatInput', role: 'pilot', input: { throttle: 1, steer: 0, drift: false } });
      A.send({ kind: 'seatInput', role: 'pilot', input: { lift: 1, drive: 0, turn: 0, side: 0 } });
    }, near);
    // a parked car by the street (as the road physics leaves one: out of the traffic, where it stands)
    const T = sim.traffic, at = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
    const car = T.cars.map((c) => { T.carPose(c, c.s, c.off, at); return { c, pose: { ...at, roll: 0 }, d: Math.hypot(at.x - STREET.x, at.z - STREET.y) }; })
      .sort((a, b) => a.d - b.d)[0];
    check(car && car.d < keeping.radius && T.detachCar(car.c, car.pose), `left: a car parked near the street (${car?.d.toFixed(0)} m)`);
    const y0 = heli.core.pose.y, b0 = { ...boat.core.pose }, v0 = Math.abs(boat.core.motion.speed);
    check(y0 > hy + 10 && v0 > 3, `left: the helicopter climbed (${y0.toFixed(1)} m), the boat under way (${v0.toFixed(1)} m/s)`);
    A.send({ kind: 'leaveSeat' });
    C.send({ kind: 'leaveSeat' });
    tick(6, null, near);
    const listed = client.crafts();
    check(sim.crafts.has(boat.id) && sim.crafts.has(heli.id) && boat.pilot === null && heli.pilot === null && sim.seat('A') === null &&
      listed.length === 2 && listed.every((c) => c.pilot === null), `left: both crafts stay in the world, empty (the client lists ${listed.length})`);
    const moved = Math.hypot(boat.core.pose.x - b0.x, boat.core.pose.z - b0.z);
    check(moved > 3 && Math.abs(boat.core.motion.speed) < v0 && heli.core.pose.y < y0 - 10,
      `left: stepped hands off: the boat coasts on (${moved.toFixed(1)} m, ${Math.abs(boat.core.motion.speed).toFixed(1)} m/s), the helicopter lets down (${(y0 - heli.core.pose.y).toFixed(1)} m)`);
    // the boat is 1.7 km from the focus, the helicopter and the car by it: past the delay the boat goes
    tick(keeping.after, null, near);
    check(!sim.crafts.has(boat.id) && sim.crafts.has(heli.id) && client.crafts().length === 1 && T.detachedCars.includes(car.c) && heli.core.motion.grounded,
      `left: with no focus near it, the empty boat goes; the helicopter (on its skids: ${heli.core.motion.grounded}) and the car by the focus stay`);
    // B takes the helicopter's seat through the client, A asks for it after; B flies it up
    client.send({ kind: 'enterSeat', entity: { kind: 'craft', id: heli.id }, role: 'pilot' });
    A.results();
    tick(STEP, null, near);
    tick(STEP, () => A.send({ kind: 'enterSeat', entity: { kind: 'craft', id: heli.id }, role: 'pilot' }), near);
    const mine = client.craftOf(), refused = A.results('enterSeat', 'pilot');
    check(client.seat()?.role === 'pilot' && mine?.id === heli.id && client.results('enterSeat', 'pilot')[0]?.ok === true &&
      refused.length === 1 && !refused[0].ok && heli.pilot === 'B', 'left: another player enters the empty helicopter (the client sees its seat); the first is refused it');
    const g = heli.core.pose.y;
    tick(2, () => client.send({ kind: 'seatInput', role: 'pilot', input: { lift: 1, drive: 0, turn: 0, side: 0 } }), near);
    client.update(0);
    // (within the core's rounding on the wire, sim/agent-wire.ts wireCore: a tick off is decimetres)
    const p = poses.get(client.time.tick)?.get(heli.id), q = client.craftOf().core.pose, near1 = (a, b) => Math.abs(a - b) <= 1e-4;
    check(heli.core.pose.y > g + 5 && p && near1(p.x, q.x) && near1(p.y, q.y) && near1(p.z, q.z) && near1(p.h, q.h),
      `left: B flies it up (${(heli.core.pose.y - g).toFixed(1)} m); the client's copy is where the sim's was in the tick it draws`);
    // the viewer's focus away: B in the helicopter keeps the car by it; once B has left it too, both go after the delay
    tick(keeping.after + 1, () => client.send({ kind: 'seatInput', role: 'pilot', input: { lift: 0, drive: 0, turn: 0, side: 0 } }), away);
    const kept = T.detachedCars.includes(car.c) && sim.crafts.has(heli.id);
    client.send({ kind: 'leaveSeat' });
    tick(keeping.after - 1, null, away);
    const stays = T.detachedCars.includes(car.c) && sim.crafts.has(heli.id);
    tick(2, null, away);
    check(kept && stays && !T.detachedCars.includes(car.c) && !sim.crafts.has(heli.id) && client.crafts().length === 0 && client.seat() === null,
      `left: the focus away, B in the helicopter keeps the car by it (${kept}); B out, both stay the delay (${stays}), then go`);
    results.left = { stays: 'boat,helicopter,car', entered: 'B', dropped: 'boat,car,helicopter' };
  } finally {
    Math.random = realRandom;
  }
}

// A craft's events as the world's (craft: tick and entity), through a SimServer and a client of its snapshots: a drone
// 30 m over the street, its pilot B (through the client) cutting the throttle, falls and hits the ground (DroneEvent
// impact); B reads them once (craftEvents) from the client as from the sim; C, entering it after B leaves, none of B's
async function craftEvents() {
  const { MirrorSimClient, CloneLink } = await load('client/sim-client.ts');
  const w = await craftWorld([['drone', STREET.x, STREET.y, 0, null, aloft(STREET.x, STREET.y, 0, 30)]]);
  if (!w) return;
  // (B's client over its session; B2 a second session of B's, read here; C another player's)
  // (the host's tiles for the edits: every op touches node 0_0, each hold counted)
  const holds = [], tiles = { nodes: () => [[0, 0]], ready: (nodes) => { holds.push(nodes.length); return Promise.resolve(() => {}); } };
  const { sim, crafts: [drone], tick } = w, server = new SimServer(sim, undefined, null, tiles), B = server.connect('B'), B2 = server.connect('B'), C = server.connect('C');
  const link = sessionLink(B);
  const client = new MirrorSimClient(new CloneLink(link), unpackTraffic(JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8'))), null, ownHello);
  const via = { focus: { x: STREET.x, z: STREET.y }, run: (dt, input) => { look(sim, input); client.update(dt); server.update(dt); link.deliver(); } };
  const cut = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
  Math.random = noRandom;
  try {
    client.send({ kind: 'enterSeat', entity: { kind: 'craft', id: drone.id }, role: 'pilot' });
    const mine = [], direct = [];
    tick(5, () => {
      client.send({ kind: 'seatInput', role: 'pilot', input: cut });
      mine.push(...client.craftEvents());
      direct.push(...B2.craftEvents());
    }, via);
    mine.push(...client.craftEvents());
    direct.push(...B2.craftEvents());
    const logged = sim.eventsSince(-1).filter((e) => e.kind === 'craft'), mirrored = client.eventsSince(-1).filter((e) => e.kind === 'craft');
    check(mine.length > 0 && mine.every((x) => x.craft === 'drone' && x.e.kind === 'impact') && JSON.stringify(mine) === JSON.stringify(direct) &&
      JSON.stringify(logged) === JSON.stringify(mirrored) && logged.every((e) => e.entity.kind === 'craft' && e.entity.id === drone.id) &&
      JSON.stringify(logged.map(({ craft, e }) => ({ craft, e }))) === JSON.stringify(mine) && !client.craftEvents().length,
    `events: the drone's impacts the world's craft events, read once by its pilot, the client's as the sim's (${mine.length})`);
    // (each seat input numbered by the client; the snapshot acks the last one taken, the tick it was applied in)
    const ack = client.ack(), n = Math.round(5 / STEP);
    check(ack?.seq === n && ack.tick === sim.tick && JSON.stringify(ack) === JSON.stringify(B.ack()) && B2.ack() === null,
      `events: the pilot's seat inputs acked: seq ${ack?.seq} of ${n}, tick ${ack?.tick} of ${sim.tick}, the client's as its session's (the other session of B: ${JSON.stringify(B2.ack())})`);
    client.send({ kind: 'leaveSeat' });
    tick(STEP, null, via);
    C.send({ kind: 'enterSeat', entity: { kind: 'craft', id: drone.id }, role: 'pilot' });
    tick(STEP, null, via);
    check(sim.seat('C')?.entity.id === drone.id && !C.craftEvents().length && sim.eventsSince(-1).some((e) => e.kind === 'craft'),
      'events: another pilot after it reads none of the first\'s');
    // the controls, turned through the client: B's request for the drone to go (B its pilot again first) is done, an
    // edit refused (the host's edits off)
    C.send({ kind: 'leaveSeat' });
    client.send({ kind: 'enterSeat', entity: { kind: 'craft', id: drone.id }, role: 'pilot' });
    client.send({ kind: 'request', request: { kind: 'dropCraft' } });
    let edit = 'pending';
    client.edit({ kind: 'sphere', col: 0, row: 0, z: 0, r: 1, colour: 0 }).then(() => { edit = 'made'; }, () => { edit = 'refused'; });
    tick(STEP, null, via);
    // (the edit is held by the host until its nodes are in, then applied in the next tick: A9)
    await new Promise((d) => setTimeout(d, 0));
    tick(STEP, null, via);
    await new Promise((d) => setTimeout(d, 0));
    const dropped = client.results('dropCraft'), edits = client.results('edit');
    check(dropped.length === 1 && dropped[0].ok && !sim.crafts.has(drone.id) && client.crafts().length === 0 &&
      client.seat() === null && edit === 'refused' && edits.length === 1 && !edits[0].ok && !holds.length,
    `events: a request through the client is done (the drone dropped: ${!sim.crafts.has(drone.id)}), refuses an edit (${edit}; its nodes held ${holds.length} time(s))`);
    results.events = { impacts: mine.length, read: 'once' };
  } finally {
    Math.random = realRandom;
  }
}

// Two players through sessions of one SimServer (docs/adr/0009-layers-and-owners.md): A and B each through a client of
// its own session, its snapshots through a CloneLink (a link that sends the frame's commands and takes the session's
// snapshot, the world ticked once a frame by the host: two clients on one world); A2 a second session of A's, read here.
// Two drones over the street, one each; the pilots cut the throttle (A every tick, B every other) and their drones fall.
async function sessions() {
  const { MirrorSimClient, CloneLink } = await load('client/sim-client.ts');
  const w = await craftWorld([['drone', STREET.x, STREET.y, 0, null, aloft(STREET.x, STREET.y, 0, 30)],
    ['drone', STREET.x + 60, STREET.y, 0, null, aloft(STREET.x + 60, STREET.y, 0, 45)]]);
  if (!w) return;
  const { sim, crafts: [da, db], tick } = w, server = new SimServer(sim);
  const sA = server.connect('A'), sB = server.connect('B'), A2 = server.connect('A');
  // (the host advances the world once a frame and each session's snapshot goes to its client; then the clients' frames,
  // their commands for the next)
  const la = sessionLink(sA), lb = sessionLink(sB), traffic = () => unpackTraffic(JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8')));
  const ca = new MirrorSimClient(new CloneLink(la), traffic(), null, ownHello), cb = new MirrorSimClient(new CloneLink(lb), traffic(), null, ownHello);
  let clients = [[ca, la], [cb, lb]];
  const frame = { focus: { x: STREET.x, z: STREET.y }, run: (dt, input) => {
    look(sim, input); server.update(dt);
    for (const [, l] of clients) l.deliver();
    for (const [c] of clients) c.update(dt);
  } };
  const cut = { roll: 0, pitch: 0, yaw: 0, throttle: 0 }, of = (d) => (e) => e.kind === 'craft' && e.entity.id === d.id;
  Math.random = noRandom;
  try {
    // each into their drone; B also asks for A's (refused: B keeps its own); the results each client's own
    ca.send({ kind: 'enterSeat', entity: { kind: 'craft', id: da.id }, role: 'pilot' });
    cb.send({ kind: 'enterSeat', entity: { kind: 'craft', id: db.id }, role: 'pilot' });
    cb.send({ kind: 'enterSeat', entity: { kind: 'craft', id: da.id }, role: 'pilot' });
    tick(2 * STEP, null, frame);
    const ra = ca.results('enterSeat', 'pilot'), rb = cb.results('enterSeat', 'pilot'), r2 = A2.results('enterSeat', 'pilot');
    check(ca.player === 'A' && cb.player === 'B' && ra.length === 1 && ra[0].ok && rb.length === 2 && rb[0].ok && !rb[1].ok &&
      JSON.stringify(r2) === JSON.stringify(ra) && da.pilot === 'A' && db.pilot === 'B' && ca.seat()?.entity.id === da.id && cb.seat()?.entity.id === db.id,
    `sessions: each client named its player by its snapshots (${ca.player}, ${cb.player}), its own results (A ${ra.length}, B ${rb.length}); A's second session reads A's`);
    // the throttle cut: the drones fall; each reads its own drone's events, the second session of A the same as A's client
    const mine = { A: [], B: [], A2: [] };
    let nb = 0;
    tick(5, (t) => {
      ca.send({ kind: 'seatInput', role: 'pilot', input: cut });
      if (Math.round(t / STEP) % 2 === 0) { cb.send({ kind: 'seatInput', role: 'pilot', input: cut }); nb++; }
      mine.A.push(...ca.craftEvents()); mine.B.push(...cb.craftEvents()); mine.A2.push(...A2.craftEvents());
    }, frame);
    tick(STEP, null, frame);
    mine.A.push(...ca.craftEvents()); mine.B.push(...cb.craftEvents()); mine.A2.push(...A2.craftEvents());
    const pair = ({ craft, e }) => ({ craft, e }), logA = sim.eventLog.filter(of(da)).map(pair), logB = sim.eventLog.filter(of(db)).map(pair), n = Math.round(5 / STEP);
    check(mine.A.length > 0 && mine.B.length > 0 && JSON.stringify(mine.A) === JSON.stringify(logA) && JSON.stringify(mine.B) === JSON.stringify(logB) &&
      JSON.stringify(mine.A2) === JSON.stringify(logA) && JSON.stringify(logA) !== JSON.stringify(logB),
    `sessions: each reads its own drone's events (A ${mine.A.length}, B ${mine.B.length}; A's second session ${mine.A2.length})`);
    const ackA = ca.ack(), ackB = cb.ack();
    check(ackA?.seq === n && ackB?.seq === nb && ackA.tick > ackB.tick && A2.ack() === null &&
      JSON.stringify(ackA) === JSON.stringify(sA.ack()) && JSON.stringify(ackB) === JSON.stringify(sB.ack()),
    `sessions: each its own ack (A seq ${ackA?.seq} of ${n}, B seq ${ackB?.seq} of ${nb}; A's second session, no input sent: ${JSON.stringify(A2.ack())})`);
    // a command claiming another player (a field the contract does not have: through JSON it arrives) acts as the
    // session's: B's leaveSeat "as A" leaves B's seat, A keeps theirs
    cb.send({ kind: 'leaveSeat', player: 'A' });
    tick(2 * STEP, null, frame);
    check(sim.seat('A')?.entity.id === da.id && da.pilot === 'A' && sim.seat('B') === null && db.pilot === null && cb.seat() === null && ca.seat()?.entity.id === da.id,
      'sessions: a command claiming another player acts as its session\'s (B left its own seat, A keeps theirs)');
    // leaving: A's second session first (A keeps the seat: a session of A's is left), then A's client's (the seat freed);
    // B takes the drone A left
    A2.leave();
    tick(2 * STEP, null, frame);
    const kept = sim.seat('A')?.entity.id === da.id && sim.players.has('A');
    sA.leave();
    clients = [[cb, lb]];
    tick(2 * STEP, null, frame);
    const freed = sim.seat('A') === null && da.pilot === null && sim.crafts.has(da.id) && !sim.players.has('A');
    cb.send({ kind: 'enterSeat', entity: { kind: 'craft', id: da.id }, role: 'pilot' });
    tick(2 * STEP, null, frame);
    check(kept && freed && cb.results('enterSeat', 'pilot')[0]?.ok === true && da.pilot === 'B' && cb.craftOf()?.id === da.id,
      `sessions: leaving a session frees its player's seat and drops the player once none of the player's is left (kept: ${kept}, freed: ${freed}); another takes it`);
    results.sessions = { clients: 2, of: 'A,B', second: 'A', left: 'freed' };
  } finally {
    Math.random = realRandom;
  }
}

// (the keeper's module graph, with its own world edits: tools load each graph apart)
async function keep() {
  const EK = await load('sim/edit-keeper.ts'), WE2 = EK.worldEdits, live = new WM.WorldModel({ N, load: file });
  WE2.initWorldEdits({ model: live, frame, ...meta.tiles.levels[0] });
  const tx = Math.floor(BRIDGE.x / N) + 1, [col, row] = LY.mapToGrid(frame, tx * N, BRIDGE.y);
  await WE2.apply({ kind: 'sphere', col, row, z: LY.cellToAbsZ(frame, 20), r: 3, colour: 0 });
  const K = new EK.EditKeeper({ radius: 10, after: 10 }, N), far = { x: BRIDGE.x - 1000, z: BRIDGE.y }, inA = { x: (tx - 1) * N + 28, z: BRIDGE.y };
  const steps = [[0, [far], 0], [30, [far, inA], 0], [39, [far], 0], [40, [far], 2]].map(([t, foci, want]) => {
    const n = K.update(t, foci);
    check(n === want, `keep: at ${t} s with foci ${foci.map((f) => `(${f.x}, ${f.z})`).join(' ')}, ${n} node(s) dropped, not ${want}`);
    return `${n}/${live.editedCount}`;
  });
  check(live.editedCount === 0, `keep: every edit dropped in the end (${live.editedCount} left)`);
  // a blast's crater (last) stays with no one near, as long as the host runs
  const blast = { kind: 'sphere', col, row, z: LY.cellToAbsZ(frame, 20), r: 3, colour: 0 };
  await WE2.apply(blast);
  K.last(blast);
  const held = live.editedCount, gone = K.update(50, [far]) + K.update(200, [far]);
  check(held > 0 && gone === 0 && live.editedCount === held, `keep: a blast's crater stays with no focus near (${live.editedCount} of ${held} node(s), ${gone} dropped)`);
  log(`keep: a crater over nodes ${tx - 1}/${tx}_${Math.floor(BRIDGE.y / N)}: dropped/left ${steps.join(' ')}`);
  results.keep = { steps: steps.join(' ') };
}

const want = (k) => !only.length || only.includes(k);
const costs = [], chunks = [], bodies = [];
const done = (ctx) => {
  if (!ctx) return;
  costs.push(...ctx.costs); chunks.push(ctx.phys.terrain.stats.builds); bodies.push(ctx.phys.stats.spawned);
  ctx.phys.dispose(); clearEdits();
};
if (want('dig')) done(await dig());
if (want('block')) done(await block());
if (want('wreck')) done(await wreck());
if (want('moto')) done(await motorbike());
if (want('transit')) transit();
if (want('players')) await players();
if (want('crafts')) await crafts();
if (want('rates')) await craftRates();
if (want('left')) await left();
if (want('events')) await craftEvents();
if (want('sessions')) await sessions();
if (want('keep')) await keep();
const cost = `bodies' tick with edits: avg ${f2(avg(costs))} p99 ${f2(pct(costs, 0.99))} max ${f2(Math.max(0, ...costs))} ms; ${bodies.join('/')} bodies, ${chunks.join('/')} chunks built per run; 0 ms before any edit`;
if (bad.length) { console.log(`FAIL life-edit: ${bad.length} check(s) failed; ${cost}`); process.exit(1); }
console.log(`PASS life-edit: ${Object.entries(results).map(([k, v]) => `${k} ${typeof v === 'string' ? v : Object.entries(v).map(([a, b]) => `${a}=${b}`).join(',')}`).join('; ')}; ${cost}`);
process.exit(0);
