// What rests on the world falls when the world under it is blown away, on a synthetic world (flat ground, a bridge's
// deck 12 m over it with a one-lane road along it: tools/lib.mjs synthData) through a real host in Node (host/node.ts
// nodeHost, its road physics loaded): one of each kind of thing a player finds resting on a bridge stands on the deck,
// then the launcher's craters (as its grenades' blasts hand them to the host: WorldSim.takeDamage) take the deck away
// under them all. Each must then be under the deck's height within a few seconds, on the host (what every client is
// sent): a car parked with no body (a stand's), a car a player drove there and left (its body at rest), a car of the
// traffic shot to a wreck, a car of the traffic held up behind it, a craft of every type left empty and one of every
// type asleep as the stands put them, an NPC standing, and a player on foot standing still (the page's walk on the
// host's voxels). Before that a crater takes the lane and the footway beside it away at GAP_X, the traffic running:
// no car and no person is on a metre over the hole (the host's ground asked, the walk's rule: sim/ways.ts wayAt) for
// OVER_S s or more without falling (a car's drawn pose under the deck, a person out of the crowd).
// usage (in web/): node tools/fall.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 38');

const { nodeHost } = await imp('src/host/node.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { frameOf, mapToGrid, cellToAbsZ } = await imp('src/core/layers.ts');
const { CRAFT_TYPES } = await imp('src/sim/crafts/index.ts');
const { craftOf } = await imp('src/sim/crafts/index.ts');
const { Foot } = await imp('src/nav/foot.ts');
const { MoveKeys } = await imp('src/nav/move-keys.ts');
const { Glide } = await imp('src/nav/glide.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
// the ground, the deck's top, the lane's z and the row's beside it where the rest stand, the seconds a thing has to
// be under the deck (a free fall of 2 m takes 0.64 s)
const G = 5, DECK = 17, LANE = 124, ROW = 132, FALL_S = 4, UNDER = 2;
// the footway along the deck's edge, the hole in the lane and the footway, the seconds the traffic runs into it, the
// seconds an agent may be over it without falling
const WALK = 120, GAP_X = 330, GAP_S = 10, OVER_S = 1;
const deck = { x0: 4, x1: 380, z0: 118, z1: 155, y0: DECK - 1, y1: DECK, mat: 'road' };
// (a pier under its east end, where the craters come last: a deck held by nothing would fall as one piece at the first)
const pier = { x0: 377, x1: 380, z0: 118, z1: 155, y0: G, y1: DECK - 1, mat: 'wall' };
const { dir, data } = await synthData({ size: [384, 256], ground: () => G, surface: () => 'earth', boxes: [deck, pier] });
data.traffic.roads = [{ a: 0, b: 1, w: 1, lanes: 1, v: 12, c: 1, o0: 0, p: [[8, LANE, DECK], [376, LANE, DECK]] }];
data.traffic.peds = [{ a: 2, b: 3, w: 1, side: 1, p: [[8, WALK, DECK], [376, WALK, DECK]] }];
const server = nodeHost(dir, { world: 'tiles', stands: false, spawners: [], physics: { bodies: true }, interest: 400 }, data);
const sim = server.sim, T = sim.traffic;

const players = [];
const player = (name) => {
  const s = server.connect(name), link = sessionLink(s);
  s.send({ kind: 'view', view: { focus: { x: 128, z: 128 } } });
  players.push({ s, link });
  return s;
};
const tick = async () => {
  server.update(STEP);
  for (const p of players) p.link.deliver();
  await new Promise((r) => setImmediate(r));
};
const run = async (s, each = () => {}) => { for (let i = 0; i < s / STEP; i++) { await tick(); each(); } };

// the things on the deck: [what, where it stands, its height now]
const things = [];
const blank = (id, more) => ({ kind: 'car', id, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1, len: 4.6, bus: false, v0f: 1, ghost: 0,
  col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null, boxNode: -1, boxFrom: -1, boxTo: -1, boxLane: 0, boxT: 0, boxTurn: 0,
  geo: { px: 0, py: 0, cx: 0, cy: 0, z: DECK, fx: 1, fy: 0 }, ...more });
const carY = (c) => () => (c.detachedPose ? c.detachedPose.y : sim.entities.pose({ kind: 'car', id: c.id })?.y ?? NaN);

const watcher = player('watcher');
await run(0.2);
await sim.loadPhysics({ x: 128, z: 128 });

// a car parked as a stand's is: out of the traffic, no body
const parked = T.parkAgain({ len: 4.6, bus: false, col: '#888888' }, { x: 20, y: DECK, z: ROW, h: Math.PI / 2, pitch: 0, roll: 0 }, 9001);
things.push(['a parked car (no body)', { x: 20, z: ROW }, carY(parked)]);

// the launcher's craters (r 3 m) at map points, handed to the host as its blasts' are, 40 a tick
// (the host's own left out: the planes put down empty crash onto the deck at their flying speed, which breaks it under
// them, sim/world-sim.ts crashCrater; here the deck goes only when these take it away under everything at once)
const frame = frameOf(data.meta), take = sim.takeDamage.bind(sim), craters = [];
sim.takeDamage = () => { take(); return craters.splice(0, 40); };
const crater = (x, y, z) => {
  const [col, row] = mapToGrid(frame, Math.floor(x), Math.floor(z));
  craters.push({ player: watcher.player, op: { kind: 'sphere', col, row, z: cellToAbsZ(frame, y), r: 3, colour: 0 } });
};

// a car a player drove a few metres and left: its body come to rest, kept (fixed) by a crater in the ground near it
crater(36, G, 100);
const left = T.parkAgain({ len: 4.6, bus: false, col: '#888888' }, { x: 36, y: DECK, z: ROW, h: Math.PI / 2, pitch: 0, roll: 0 }, 9002);
const driver = player('driver');
driver.send({ kind: 'request', request: { kind: 'walk', pose: { x: 36, y: DECK, z: ROW + 2, h: 0, moving: false } } });
await run(0.3);
driver.send({ kind: 'enterSeat', entity: { kind: 'car', id: left.id }, role: 'driver' });
await run(0.5);
const drove = sim.seat(driver.player)?.role === 'driver';
driver.send({ kind: 'seatInput', role: 'driver', input: { gas: 0.5, brake: 0, steer: 0, handbrake: false } });
await run(1);
driver.send({ kind: 'seatInput', role: 'driver', input: { gas: 0, brake: 1, steer: 0, handbrake: false } });
await run(1.5);
driver.send({ kind: 'leaveSeat' });
driver.send({ kind: 'request', request: { kind: 'walk', pose: { x: 128, y: G, z: 200, h: 0, moving: false } } });
things.push(['a car a player drove and left', { x: left.detachedPose.x, z: left.detachedPose.z }, carY(left)]);

// two cars of the traffic in the lane: the first shot to a wreck, the second held up behind it
const road = T.roads[0];
const wreck = blank(9003, { s: 200, v: 0 }), queued = blank(9004, { s: 170, v: 8 });
for (const c of [wreck, queued]) { road.lists[0].push(c); T.cars.push(c); }
await run(0.2);
sim.hurt({ kind: 'car', id: wreck.id }, 'bullet', Infinity);
things.push(['a car of the traffic shot to a wreck', { x: 8 + 200 - 2.3, z: LANE }, carY(wreck)]);
things.push(['a car of the traffic held up behind it', null, carY(queued)]);

// a craft of every type that comes to lie on land (a boat floats: the water is not blown away), put down empty: the
// planes with no wheels crash there and lie as wrecks, the paraglider lands, the others stand (on wheels too); and one
// of each that stands on land asleep, as the stands put theirs (not stepped until touched)
const types = CRAFT_TYPES.filter((t) => t !== 'boat' && t !== 'jetski');
const plane = (t) => craftOf(t).family === 'plane' && !craftOf(t).tuning.law.GEAR;
const crashed = [];
types.forEach((type, k) => {
  for (const asleep of plane(type) ? [false] : [false, true]) {
    // (a row along the deck, ending short of the NPC's place at its end: 26 m apart, closer when more types)
    const x = 368 - (types.length - 1 - k) * Math.min(26, (368 - 30) / (types.length - 1)), z = asleep ? ROW + 13 : ROW, c = sim.addCraft(type), gear = craftOf(type).tuning.law?.GEAR;
    const at = gear ? { y: DECK + gear.height, ground: true } : { y: DECK };
    sim.placeCraft(c.id, { x, z, h: Math.PI / 2, ...at });
    const state = sim.crafts.get(c.id);
    if (asleep) { state.asleep = true; state.collision.release(); }
    if (plane(type)) crashed.push(c);
    things.push([`${asleep ? 'an asleep' : plane(type) ? 'a crashed' : 'an empty'} ${type}`, { x, z }, () => (sim.crafts.get(c.id)?.core.pose.y ?? NaN) - (gear?.height ?? 0)]); // (one on wheels: their foot)
  }
});

// an NPC standing
const npc = sim.addNpc({ x: 354, y: DECK, z: ROW });
things.push(['an NPC standing', { x: 354, z: ROW }, () => sim.npcs.all.get(npc)?.pose.y ?? NaN]);

// a player on foot standing still: the page's walk (nav/foot.ts) on the host's voxels, its poses sent to the host
const walker = player('walker');
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
const foot = new Foot(camera, { target: new THREE.Vector3() }, new MoveKeys(), new Glide(camera), () => sim.ground, () => []);
foot.pos.set(369, DECK, ROW);
foot.feet = DECK;
walker.send({ kind: 'request', request: { kind: 'walk', pose: { x: 369, y: DECK, z: ROW, h: 0, moving: false } } });
const walk = () => {
  foot.updateWalk(STEP, null);
  walker.send({ kind: 'seatInput', role: 'walker', input: { x: foot.pos.x, y: foot.feet, z: foot.pos.z, h: foot.yaw, moving: false } });
};
things.push(['a player on foot standing still', { x: 369, z: ROW }, () => sim.players.get(walker.player)?.walk?.pose.y ?? NaN]);

// all at rest on the deck
await run(6, walk);
const up = things.filter(([, , y]) => !(Math.abs(y() - DECK) < 1.5));
const B = sim.physics.bodies;
check(drove && up.length === 0 && !B.has(parked.id) && B.get(left.id)?.state === 'rest' && crashed.every((c) => c.core.flight.state === 'crashed') && T.cars.includes(queued) && queued.v < 0.1 && !T.cars.includes(wreck) && sim.wrecked({ kind: 'car', id: wreck.id }),
  `${things.length} things rest on the deck at ${DECK} m, the parked car no body, the car left a body at rest (${B.get(left.id)?.state}), the planes crashed, the traffic's car held up behind the wreck (not on it: ${up.map(([w, , y]) => `${w} at ${y().toFixed(2)}`).join(', ') || 'none'})`);
things[3][1] = { x: queued.geo.cx, z: queued.geo.cy };

// the hole in the lane and the footway, the traffic running into it: each car and person over it (the ground asked)
// timed while it has not fallen
{
  const { wayAt, GAP } = await imp('src/sim/ways.ts'), P = { x: 0, y: 0, z: 0 };
  // two cars of the traffic east of the wreck and two of the footway's people heading for the hole, a few seconds short
  // of it (on so short a road the spawns are too few to wait for; people moved, not added: the crowd's count is kept to
  // the footway's target, the ones over it trimmed)
  const at = GAP_X - 8;
  for (const [id, s] of [[9005, at - 40], [9006, at - 25]]) { const c = blank(id, { s, v: 10 }); road.lists[0].push(c); T.cars.push(c); }
  T.people.slice(0, 2).forEach((p, k) => Object.assign(p, { s: k ? at + 5 : at - 4, dir: k ? -1 : 1, v: 1.3, lat: 0.5, wait: false }));
  const before = { cars: T.cars.filter((c) => c.s > 210).length, people: T.people.length };
  crater(GAP_X, DECK - 1, WALK + 2.5);
  while (craters.length) await tick();
  // (a person who fell is gone from the crowd, last seen at the hole: the host's dropped events are sent and cleared
  // within the tick)
  const over = new Map(), fell = new Set(), people = new Set(), seen = new Map();
  let worst = 0, who = '';
  await run(GAP_S, () => {
    walk();
    const now = new Set();
    for (const c of T.cars) {
      T.pathPoint(c, c.s - c.len / 2, P);
      if (wayAt(sim.ground, P.x, P.y, P.z) !== GAP) continue;
      if ((sim.entities.pose({ kind: 'car', id: c.id })?.y ?? P.z) < P.z - 0.5) { fell.add(c.id); continue; }
      now.add(`car ${c.id}`);
    }
    for (const c of T.detachedCars) if (c.detachedPose.y < DECK - UNDER && Math.abs(c.detachedPose.x - GAP_X) < 6) fell.add(c.id);
    const crowd = new Set();
    for (const p of [...T.people, ...T.riders]) {
      T.personPoint(p, 0, P, true);
      crowd.add(p.id);
      seen.set(p.id, Math.hypot(P.x - GAP_X, P.y - WALK - 2.5));
      if (wayAt(sim.ground, P.x, P.y, P.z) === GAP) now.add(`person ${p.id}`);
    }
    for (const [id, d] of seen) if (!crowd.has(id)) { if (d < 4) people.add(id); seen.delete(id); }
    for (const k of over.keys()) if (!now.has(k)) over.delete(k);
    for (const k of now) {
      const t = (over.get(k) ?? 0) + STEP;
      over.set(k, t);
      if (t > worst) { worst = t; who = k; }
    }
  });
  check(before.cars > 0 && before.people > 0 && fell.size > 0 && people.size > 0 && worst < OVER_S,
    `a hole in the lane and the footway at ${GAP_X} m, the traffic running (${before.cars} cars east of the wreck, ${before.people} people): in ${GAP_S} s ${fell.size} cars and ${people.size} people fell into it, none over it ${OVER_S} s without falling (longest ${worst.toFixed(2)} s${who ? `, ${who}` : ''})`);
}

// the deck blown away under them all
for (let x = deck.x0 + 1; x < deck.x1; x += 3) for (let z = deck.z0 + 1; z < deck.z1; z += 3) crater(x, DECK - 1, z);
const n = craters.length;
const t0 = sim.tick;
while (craters.length) await tick();
await run(0.3, walk);
const holes = things.filter(([, at]) => sim.ground.support(at.x, at.z, DECK + 1) > G + 0.5);
check(holes.length === 0, `${n} craters took the deck away under each (still there under: ${holes.map(([w]) => w).join(', ') || 'none'})`);
const down = new Map();
await run(FALL_S, () => { walk(); for (const [what, , y] of things) if (!down.has(what) && y() < DECK - UNDER) down.set(what, (sim.tick - t0) * STEP); });
for (const [what, , y] of things) {
  check(down.has(what), `${what} falls: ${UNDER} m under the deck ${down.get(what)?.toFixed(1) ?? `not within ${FALL_S}`} s after the craters (at ${y().toFixed(2)} m now, the deck was at ${DECK})`);
}

server.dispose();
if (fail.length) { console.log(`FAIL ${fail.length}`); process.exit(1); }
