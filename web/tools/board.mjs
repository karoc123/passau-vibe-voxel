// Getting into a vehicle from foot, through the real host (host/node.ts nodeHost, SimServer sessions, a client per
// player over a CloneLink, so commands cross as JSON): on a synthetic flat world a helicopter left by its pilot is got
// into by a player on foot beside it; one 30 m off is refused as far; one beside it once it is taken is refused as taken; another player sees the
// walker's body gone while it pilots, and back beside the helicopter after it gets out, however far off the page asked
// to be put down. A paraglider let go of in the air glides down empty and lands with nothing told (only a pilot reads a
// craft's events). A walk asked for far over the crafts' ceiling, under the ground or at no number starts within the
// world's height or not at all. A parked camper is reached from off its nose by its real length, a motorbike not from
// as far. A player on a motorbike drawn sitting on its saddle, the one rider on it, on their own page and another's:
// got on by walking up to it, out of the garage, or from its pillion by the seat switch; one on a bicycle on its saddle,
// pedalling once it goes. One ridden into a wall at ~45
// km/h throws its rider off, on foot beside it, hurt, the bike lying there and ridden again; one bumped into it at ~15
// km/h keeps its rider. Neither breaks the wall; one ridden into it worn, so the crash wrecks it, breaks it there. Then on the real data (when there): the same as the helicopter's for a car of the traffic, its seat taken
// with the road physics, and the car left parked with the walker beside it; a car rolling slowly and one going at
// the street's speed each got into from beside it, going on under its new driver; a motorbike of the traffic taken, its
// rider put off on the footway beside it, running.
// usage (in web/): node tools/board.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from './lib.mjs';
import { DATA, hasData } from './real-city.mjs';
console.log('PLAN 37');

const { nodeHost, readHostData } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { DEFAULT_TUNING } = await imp('src/sim/tuning.ts');
const BOARD = DEFAULT_TUNING.walk.board;
// m/s: faster than anyone runs beside a door
const FAST = 8;

const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));

// a host's players: a client each, ticked together (each tick after one frame of commands); watch(p): p's page drawing
// its street life every tick (view/life.ts, three.js in Node, no renderer)
function players(host, traffic) {
  const all = [], lives = [];
  const add = (name) => {
    const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
    const p = { c, link, name };
    all.push(p);
    return p;
  };
  const tick = async (n = 1) => {
    for (let i = 0; i < n; i++) {
      for (const p of all) p.c.update(STEP);
      host.update(STEP);
      for (const p of all) p.link.deliver();
      for (const l of lives) l.update(STEP, 0, { x: 0, z: 0 });
      await settle();
    }
  };
  const watch = (p) => {
    const scene = new THREE.Scene(), life = new StreetLife(scene, p.c);
    lives.push(life);
    return { scene, life };
  };
  return { add, tick, watch };
}
const walk = (p, x, y, z, h = 0) => {
  p.c.send({ kind: 'view', view: { focus: { x, z } } });
  p.c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y, z, h, moving: false } } });
};
const avatarOf = (c, name) => c.traffic.avatars.find((a) => a.player === name);
// how far (m, across) a pose is from a footprint's sides (sim/walk-bounds.ts)
const { fromBox } = await imp('src/sim/walk-bounds.ts');
const { craftBox, carShape } = await imp('src/sim/solids.ts');
const { frameOf, gridToMap, absToCellZ } = await imp('src/core/layers.ts');
const { CEILING } = await imp('src/sim/craft/voxel-collision.ts');
const { SPAWN_HEIGHT } = await imp('src/sim/craft/craft-collision.ts');
const { PALETTE, VEHICLES } = await imp('src/sim/vehicles.ts');
const { StreetLife } = await imp('src/view/life.ts');
const { HIPS } = await imp('src/view/avatars.ts');
const { FIGURE_SCALE } = await imp('src/sim/figure.ts');

// player name's figure as page W draws it on motorbike id, or what is wrong: its hips in the bike's frame as W draws the
// bike (x left, y up, z ahead) on its saddle (the look's: 0.3 m wide, its top 0.86 m up, from 0.69 m behind the middle to
// 0.03 m; a bicycle's 0.13 m wide, its top 1.06 m up, from 0.30 m behind to 0.04 m), and a ray at its head from the side
// and from behind meeting this figure first (no other rider drawn on it)
const ray = new THREE.Raycaster();
const MOTO_SADDLE = { y0: 0.8, y1: 1, z0: -0.69, z1: -0.03 }, BICYCLE_SADDLE = { y0: 1, y1: 1.2, z0: -0.3, z1: -0.04 };
function riderOn(W, name, id, saddle = MOTO_SADDLE) {
  const f = W.life.avatars.figure(name), d = W.life.drawn('car', id);
  for (let o = f?.group; o; o = o.parent) if (!o.visible) return 'figure hidden';
  if (!f?.group.parent || !d) return f ? 'figure not in the scene' : 'no figure';
  if (W.life.avatarsDrawn().some((a) => a.player === name)) return 'drawn on foot';
  W.scene.updateMatrixWorld(true);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(d.pitch ?? 0), d.h ?? 0, (d.roll ?? 0) + (d.lean ?? 0), 'YXZ'));
  const hips = f.group.localToWorld(new THREE.Vector3(0, HIPS, 0)).sub(new THREE.Vector3(d.x, d.y, d.z)).applyQuaternion(q.clone().invert());
  const where = [hips.x, hips.y, hips.z].map((v) => v.toFixed(2)).join(' ');
  if (Math.abs(hips.x) > 0.15 || hips.y < saddle.y0 || hips.y > saddle.y1 || hips.z < saddle.z0 || hips.z > saddle.z1) return `hips off the saddle (${where})`;
  const head = f.group.localToWorld(new THREE.Vector3(0, HIPS + 0.75 * FIGURE_SCALE, 0));
  W.scene.traverse((o) => { if (o.isInstancedMesh) o.boundingSphere = null; });
  for (const dir of [[1, 0, 0], [-1, 0, 0], [0, 0.2, -1]]) {
    const from = head.clone().add(new THREE.Vector3(...dir).normalize().applyQuaternion(q).multiplyScalar(4));
    ray.set(from, head.clone().sub(from).normalize());
    ray.far = 5;
    const hit = ray.intersectObject(W.scene, true).find((h) => !h.object.material.transparent)?.object;
    let mine = false;
    for (let o = hit; o; o = o.parent) if (o === f.group) mine = true;
    if (!mine) return `from ${dir}: ${hit?.type ?? 'nothing'} met first`;
  }
  return null;
}

// the scenario on one vehicle: ref, its footprint now (box()), the seat's role; wait: ticks for a seat's answer
async function scenario(what, host, P, ref, role, box, wait = 2) {
  const { add, tick } = P;
  const near = add(`${what}-near`), far = add(`${what}-far`), late = add(`${what}-late`);
  const b0 = box();
  // (near: 1 m off its left side; far: 30 m; late: 1 m off its right side)
  const side = (d) => ({ x: b0.x + Math.cos(b0.h) * (b0.r + d), z: b0.z - Math.sin(b0.h) * (b0.r + d) });
  const n = side(1), f = side(30), l = side(-2 * b0.r - 1);
  walk(near, n.x, b0.y, n.z); walk(far, f.x, b0.y, f.z); walk(late, l.x, b0.y, l.z);
  await tick(3);
  check([near, far, late].every((p) => p.c.seat()?.role === 'walker'), `${what}: three players on foot round it`);

  far.c.send({ kind: 'enterSeat', entity: ref, role });
  await tick(wait);
  let r = far.c.results('enterSeat');
  check(r.length === 1 && !r[0].ok && r[0].reason === 'far' && far.c.seat()?.role === 'walker', `${what}: a player 30 m off is refused as far, still on foot (${JSON.stringify(r)})`);

  near.c.send({ kind: 'enterSeat', entity: ref, role });
  await tick(wait);
  r = near.c.results('enterSeat');
  const s = near.c.seat();
  check(r.some((x) => x.ok) && s?.role === role && s.entity.kind === ref.kind && s.entity.id === ref.id, `${what}: a player beside it gets the ${role}'s seat (${JSON.stringify(r)})`);
  check(!avatarOf(late.c, near.name) && !!avatarOf(late.c, far.name), `${what}: another page sees the walker gone into it`);

  late.c.send({ kind: 'enterSeat', entity: ref, role });
  await tick(wait);
  r = late.c.results('enterSeat');
  check(r.length === 1 && !r[0].ok && r[0].reason === 'taken' && late.c.seat()?.role === 'walker', `${what}: a player beside it once taken is refused as taken (${JSON.stringify(r)})`);

  await tick(10);
  const b1 = box();
  // (out onto foot asked 50 m away: the host puts the body down beside the vehicle)
  near.c.send({ kind: 'leaveSeat', pose: { x: b1.x + 50, y: b1.y, z: b1.z, h: 0, moving: false } });
  await tick(2);
  const a = avatarOf(late.c, near.name), b2 = box();
  const d = a ? fromBox(a.pose, b2) : Infinity;
  check(near.c.seat()?.role === 'walker' && near.c.seat()?.entity.kind === 'avatar' && d <= BOARD + 0.01 && d > BOARD - 0.5,
    `${what}: out on foot beside it (${d.toFixed(2)} m from its side, seen by another page), not where the page asked`);
  late.c.send({ kind: 'enterSeat', entity: ref, role });
  await tick(wait);
  check(host.sim.entities.exists(ref) && late.c.seat()?.role === role, `${what}: left in the world, its seat taken by the next player beside it`);
}

// a synthetic flat world, ground at y 5
{
  const G = 5;
  // (a wall across a motorbike's way)
  const WALL = { x0: 330, x1: 380, z0: 60, z1: 64, y0: G, y1: G + 2, mat: 'wall' };
  const { dir, data } = await synthData({ size: [384, 256], ground: () => G, boxes: [WALL] });
  const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false } }, data);
  const traffic = () => ({ roads: [], peds: [], ctrls: [] }), P = players(host, traffic);
  const pilot = P.add('pilot');
  walk(pilot, 100, G, 100);
  await P.tick(3);
  pilot.c.send({ kind: 'request', request: { kind: 'craft', type: 'helicopter', spot: { x: 100, y: G + SPAWN_HEIGHT.helicopter, z: 100, h: 0.3 } } });
  await P.tick(30);
  const heli = pilot.c.craftOf();
  check(!!heli && heli.type === 'helicopter', 'a helicopter made, its maker its pilot');
  pilot.c.send({ kind: 'leaveSeat' });
  await P.tick(30);
  const id = heli.id, ref = { kind: 'craft', id };
  const box = () => craftBox('helicopter', host.sim.crafts.get(id).core.pose);
  await scenario('helicopter', host, P, ref, 'pilot', box);

  // (each tick's events gathered: the log keeps a few seconds)
  const glider = P.add('glider');
  walk(glider, 200, G, 60);
  await P.tick(3);
  glider.c.send({ kind: 'request', request: { kind: 'craft', type: 'paraglider', spot: { x: 200, y: G + 40, z: 60, h: 0 } } });
  await P.tick(10);
  const pg = glider.c.craftOf(), told = [];
  glider.c.send({ kind: 'leaveSeat' });
  let landed = false;
  // (on till a few ticks after it ended: its 'landed' comes the step it touches)
  for (let i = 0, after = 0; i < 1200 && after < 10; i++) {
    await P.tick(1);
    told.push(...host.sim.eventsSince(host.sim.tick - 1).filter((e) => e.kind === 'craft' && e.entity.id === pg?.id));
    landed = !!pg && !!host.sim.crafts.get(pg.id)?.core.ended;
    if (landed) after++;
  }
  check(!!pg && landed && told.length === 0, `a paraglider let go of in the air lands empty, nothing told (${JSON.stringify(told.map((e) => e.e))})`);

  // (asked by a player's own page: the start is its word)
  const top = data.meta.H + CEILING, jumper = P.add('jumper');
  // (straight to the host's session: a client checks its own commands are plain numbers, JSON turns NaN into null)
  const startAt = async (y) => {
    jumper.c.results('walk');
    jumper.link.send([{ kind: 'request', request: { kind: 'walk', pose: { x: 220, y, z: 60, h: 0, moving: false } } }]);
    await P.tick(2);
    return { ok: jumper.c.results('walk').some((r) => r.ok), y: avatarOf(jumper.c, 'jumper')?.pose.y };
  };
  let a = await startAt(1e7);
  check(a.ok && a.y <= top + 0.01 && a.y > top - 1, `a walk asked 10000 km up starts at the crafts' ceiling (${a.y})`);
  a = await startAt(-500);
  check(a.ok && Math.abs(a.y - G) < 0.01, `a walk asked 500 m under the ground starts on it (${a.y})`);
  a = await startAt(null);
  check(!a.ok && Math.abs(a.y - G) < 0.01, `a walk asked at no height is refused, the body where it was (${a.y})`);

  // (parked side by side, nose to +z; a walker that far off its nose, in its line)
  const park = (vt, x) => host.sim.traffic.parkAgain({ len: VEHICLES[vt].len, bus: false, vt, col: '#808080' }, { x, y: G, z: 160, h: 0, pitch: 0, roll: 0 });
  const camper = park('camper', 260), moto = park('moto', 280);
  const offNose = async (car, d, name) => {
    const p = P.add(name), hz = carShape(car).hz;
    walk(p, car.detachedPose.x, G, 160 + hz + d);
    await P.tick(3);
    p.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: car.id }, role: 'driver' });
    await P.tick(2);
    return p.c.results('enterSeat');
  };
  let r = await offNose(camper, BOARD - 0.4, 'camper');
  check(r.length === 1 && r[0].reason !== 'far', `a camper reached from ${(BOARD - 0.4).toFixed(1)} m off its nose (${carShape(camper).hz.toFixed(2)} m from its middle: ${JSON.stringify(r)})`);
  r = await offNose(moto, BOARD + 0.4, 'moto');
  check(r.length === 1 && r[0].reason === 'far', `a motorbike not reached from ${(BOARD + 0.4).toFixed(1)} m off its nose (${JSON.stringify(r)})`);

  // a player on a motorbike is drawn sitting on it, on their own page from the chase view and on another's: got on by
  // walking up to it, as one out of the garage (a car beside them taken as a motorbike), and from its pillion by the
  // seat switch once its rider got off
  await host.sim.loadPhysics({ x: 300, z: 160 });
  const car = park('car', 310), seen = P.add('bike-watch'), V = P.watch(seen);
  walk(seen, 295, G, 150);
  const onBike = async (name, ref, get) => {
    const p = P.add(name), W = P.watch(p);
    walk(p, ref.detachedPose.x + 1.5, G, 160);
    await P.tick(3);
    const id = await get(p);
    await P.tick(10);
    const s = p.c.seat(), bike = V.life.agent({ kind: 'car', id }); 
    const wrong = s?.role !== 'driver' || s.entity.id !== id ? `not at its controls (${JSON.stringify(s)})` : bike?.vt !== 'moto' ? `a ${bike?.vt ?? 'car'}, no motorbike` : null;
    return { p, own: wrong ?? riderOn(W, name, id), other: wrong ?? riderOn(V, name, id) };
  };
  const enter = (ref, extra = {}) => async (p) => { p.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: ref.id }, role: 'driver', ...extra }); return ref.id; };
  const ways = [['walked up to', await onBike('bike-walk', moto, enter(moto))], ['out of the garage', await onBike('bike-garage', car, enter(car, { choice: 'moto' }))]];
  const pillion = P.add('bike-pillion'), WP = P.watch(pillion), rider = ways[0][1].p;
  walk(pillion, 278.5, G, 160);
  await P.tick(3);
  pillion.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: moto.id }, role: 'passenger' });
  await P.tick(5);
  rider.c.send({ kind: 'leaveSeat' });
  await P.tick(5);
  pillion.c.send({ kind: 'changeSeat' });
  await P.tick(10);
  const s = pillion.c.seat(), off = s?.role !== 'driver' ? `not at its controls (${JSON.stringify(s)})` : null;
  ways.push(['moved up from its pillion', { own: off ?? riderOn(WP, 'bike-pillion', moto.id), other: off ?? riderOn(V, 'bike-pillion', moto.id) }]);
  for (const [how, w] of ways) check(w.own === null && w.other === null,
    `a motorbike ${how}: its rider drawn sitting on it, on their own page (${w.own ?? 'seen'}) and on another's (${w.other ?? 'seen'})`);

  // a player on a bicycle is drawn on its saddle on both pages, and pedalling once it goes: the legs swung in turn
  const bicycle = park('bicycle', 290), cyclist = P.add('cyclist'), WC = P.watch(cyclist);
  walk(cyclist, 291.5, G, 160);
  await P.tick(3);
  cyclist.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: bicycle.id }, role: 'driver' });
  await P.tick(10);
  const cs = cyclist.c.seat(), cOff = cs?.role !== 'driver' || cs.entity.id !== bicycle.id ? `not at its controls (${JSON.stringify(cs)})` : null;
  const sat = { own: cOff ?? riderOn(WC, 'cyclist', bicycle.id, BICYCLE_SADDLE), other: cOff ?? riderOn(V, 'cyclist', bicycle.id, BICYCLE_SADDLE) };
  const swing = { own: [], other: [] }, legOf = (W) => W.life.avatars.figure('cyclist')?.legs[0].rotation.x ?? NaN;
  for (let i = 0; i < 60; i++) {
    cyclist.c.send({ kind: 'seatInput', role: 'driver', input: { gas: 1, brake: 0, steer: 0, handbrake: false } });
    await P.tick(1);
    swing.own.push(legOf(WC)); swing.other.push(legOf(V));
  }
  const span = (a) => Math.max(...a) - Math.min(...a), went = Math.abs(host.sim.driverSnapshot('cyclist')?.kmh ?? 0);
  check(sat.own === null && sat.other === null && span(swing.own) > 0.3 && span(swing.other) > 0.3,
    `a bicycle walked up to: its rider drawn on its saddle, on their own page (${sat.own ?? 'seen'}) and on another's (${sat.other ?? 'seen'}), pedalling at ${went.toFixed(0)} km/h (a leg swung ${span(swing.own).toFixed(2)} and ${span(swing.other).toFixed(2)} rad)`);
  cyclist.c.send({ kind: 'leaveSeat' });

  // a motorbike ridden into the wall: at ~25 km/h or more its rider thrown off beside it (no room ahead), on foot, hurt
  // by the speed, told so on their page, the bike left lying there on its side and ridden again, picked up; a bump
  // slower than that leaves its rider on it, whole
  // (the craters the host hands on, WorldSim.takeDamage: a crash that wrecks breaks what it hits, one that does not
  // leaves it whole)
  const sim = host.sim, take = sim.takeDamage.bind(sim), craters = [], frame = frameOf(data.meta);
  sim.takeDamage = () => {
    const d = take();
    for (const { op } of d) if (op.kind === 'sphere') { const [x, z] = gridToMap(frame, op.col, op.row); craters.push({ x, y: absToCellZ(frame, op.z), z, r: op.r }); }
    return d;
  };
  // worn: the bike's health shot down to before the ride
  const crashInto = async (name, x, kmh, worn = 0) => {
    const bike = host.sim.traffic.parkAgain({ len: VEHICLES.moto.len, bus: false, vt: 'moto', col: '#808080' }, { x, y: G, z: WALL.z0 - 30, h: 0, pitch: 0, roll: 0 });
    const p = P.add(name), ref = { kind: 'car', id: bike.id }, broke = craters.length;
    if (worn) host.sim.hurt(ref, 'bullet', worn);
    walk(p, x + 1.5, G, WALL.z0 - 30);
    await P.tick(3);
    p.c.send({ kind: 'enterSeat', entity: ref, role: 'driver' });
    await P.tick(10);
    const on = () => host.sim.seat(name)?.role === 'driver', now = () => Math.abs(host.sim.driverSnapshot(name)?.kmh ?? 0);
    let top = 0;
    for (let i = 0; i < 600 && on() && !(top > kmh - 2 && now() < 1); i++) {
      top = Math.max(top, now());
      p.c.send({ kind: 'seatInput', role: 'driver', input: { gas: now() < kmh ? 1 : 0, brake: 0, steer: 0, handbrake: false } });
      await P.tick(1);
    }
    await P.tick(10);
    const pose = host.sim.entities.pose(ref), drawn = V.life.drawn('car', bike.id), at = host.sim.players.get(name)?.walk?.pose;
    return { p, ref, top, pose, roll: drawn?.roll ?? NaN, at, hp: p.c.health(`player:${name}`)?.hp ?? null, role: p.c.seat()?.role, craters: craters.slice(broke) };
  };
  const fast = await crashInto('bike-fast', 340, 45), slow = await crashInto('bike-slow', 360, 15), f1 = (v) => v?.toFixed(1);
  const worn = await crashInto('bike-worn', 370, 45, 70), c = worn.craters;
  check(!fast.craters.length && !slow.craters.length && host.sim.lives.hp(`car:${fast.ref.id}`) > 0,
    `a motorbike into the wall at ${f1(fast.top)} km/h, hurt (${f1(host.sim.lives.hp(`car:${fast.ref.id}`))}) not wrecked, breaks nothing, nor one bumped into it: no crater (${fast.craters.length}, ${slow.craters.length})`);
  check(host.sim.wrecked(worn.ref) && c.length === 1 && c[0].z + c[0].r > WALL.z0 + 0.5 && c[0].z - c[0].r < WALL.z0 && Math.abs(c[0].x - 370) < 2 && c[0].r >= 1.5 && c[0].r <= 4,
    `a worn motorbike into the wall at ${f1(worn.top)} km/h, wrecked (${host.sim.wrecked(worn.ref)}): the wall broken where it hit, one crater (${c.map((q) => `r ${q.r} at x ${q.x}, z ${q.z}, ${q.y - G} m up`).join('; ') || 'none'})`);
  const nose = (r) => r.pose.z + carShape(host.sim.carById(r.ref.id)).hz, apart = fast.at && Math.hypot(fast.at.x - fast.pose.x, fast.at.z - fast.pose.z);
  check(fast.top > 25 && fast.role === 'walker' && apart < 2.5 && fast.at.z < WALL.z0 && fast.hp !== null && fast.hp < 100 && !host.sim.isDown('bike-fast'),
    `a motorbike into a wall at ${f1(fast.top)} km/h: its rider thrown off, on foot beside it (${fast.role}, ${f1(apart)} m from it, short of the wall), hurt (health ${f1(fast.hp)}), on their page`);
  check(Math.abs(fast.roll) > 1.2 && Math.abs(host.sim.carById(fast.ref.id).detachedPose.roll) > 1.2 && WALL.z0 - nose(fast) < 1,
    `the motorbike its rider came off lies where it hit, on its side (rolled ${f1(fast.roll)} on another page; its nose ${f1(WALL.z0 - nose(fast))} m off the wall)`);
  fast.p.c.send({ kind: 'enterSeat', entity: fast.ref, role: 'driver' });
  await P.tick(10);
  const back = fast.p.c.seat(), up = V.life.drawn('car', fast.ref.id)?.roll ?? NaN;
  check(back?.role === 'driver' && back.entity.id === fast.ref.id && Math.abs(up) < 0.3, `the motorbike ridden again, picked up (${JSON.stringify(back)}, rolled ${f1(up)})`);
  check(slow.top > 10 && slow.top < 25 && WALL.z0 - nose(slow) < 0.6 && slow.role === 'driver' && slow.hp === null,
    `a motorbike bumped into the wall at ${f1(slow.top)} km/h (its nose ${f1(WALL.z0 - nose(slow))} m off it): its rider still on it (${slow.role}), whole (${slow.hp ?? 'full'})`);
  // (a car's seat asked for starts the road physics loading: not disposed under it)
  for (let i = 0; i < 6000 && !host.sim.physics && !host.sim.physFailed; i++) await settle();
  host.dispose();
}

// a car of the traffic on the real data
if (!hasData()) console.log(`SKIP board car: no ${DATA}meta.json / traffic.json`);
else {
  const data = readHostData(DATA), raw = structuredClone(data.traffic);
  const host = nodeHost(DATA, { seed: 3, world: 'tiles', eager: true, physics: { bodies: true } }, { ...data, traffic: structuredClone(raw) });
  const spot = data.meta.labels.find((l) => l.kind === 'cathedral') ?? { x: 8085, y: 2771 };
  const traffic = () => structuredClone(raw), P = players(host, traffic);
  const watcher = P.add('watch');
  watcher.c.send({ kind: 'view', view: { focus: { x: spot.x, z: spot.y } } });
  await P.tick(30);
  for (let i = 0; i < 6000 && !host.sim.physics; i++) await settle();
  const T = host.sim.traffic;
  // (one standing, at a light or in a queue: the street life spawns its cars on the move)
  for (let i = 0; i < 60 && !T.cars.some((c) => !c.bus && c.v < 0.1); i++) await P.tick(10);
  const car = T.cars.filter((c) => !c.bus).sort((a, b) => a.v - b.v)[0];
  check(!!host.sim.physics && !!car, `the road physics in, a car to get into (${car?.v.toFixed(1)} m/s)`);
  const ref = { kind: 'car', id: car.id };
  const box = () => { const p = host.sim.entities.pose(ref), s = carShape(car); return { ...p, r: s.hx, l: s.hz }; };
  await scenario('car', host, P, ref, 'driver', box, 30);

  // (beside one moving, 1 m off its side as the host has it; the walk and the seat asked together)
  const beside = async (name, moving, kind = (c) => !c.bus) => {
    const runner = P.add(name);
    walk(runner, spot.x + 30, 0, spot.y);
    await P.tick(3);
    const pick = () => T.cars.find((c) => kind(c) && moving(c.v));
    for (let i = 0; i < 300 && !pick(); i++) await P.tick(1);
    const car = pick();
    if (!car) return { car: null, v: 0, r: [], runner };
    const p = host.sim.entities.pose({ kind: 'car', id: car.id }), side = carShape(car).hx + 1, v = car.v;
    runner.c.send({ kind: 'request', request: { kind: 'walk', pose: { x: p.x + Math.cos(p.h) * side, y: p.y, z: p.z - Math.sin(p.h) * side, h: 0, moving: true } } });
    runner.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: car.id }, role: 'driver' });
    await P.tick(30);
    return { car, v, r: runner.c.results('enterSeat'), runner };
  };
  const slow = await beside('catcher', (v) => v > 2 && v < 6);
  check(!!slow.car && slow.r.length === 1 && slow.r[0].ok && slow.runner.c.seat()?.role === 'driver' && slow.car.v > 0.5,
    `a car rolling at ${slow.v.toFixed(1)} m/s got into from beside it, rolling on at ${slow.car?.v.toFixed(1)} m/s under its new driver (${JSON.stringify(slow.r)})`);
  const fast = await beside('runner', (v) => v > FAST);
  check(!!fast.car && fast.r.length === 1 && fast.r[0].ok && fast.runner.c.seat()?.role === 'driver' && fast.car.v > 0.5,
    `a car going ${fast.v.toFixed(1)} m/s (faster than a run) got into from beside it, going on at ${fast.car?.v.toFixed(1)} m/s under its new driver (${JSON.stringify(fast.r)})`);
  // the crowd as a shot meets it: a passer-by's and a rider's box as tall as the figure drawn (sim/figure.ts)
  const { BODY_HEAD, RIDER_TOP } = await imp('src/sim/figure.ts');
  const crowd = [...host.sim.shotWorld({ kind: 'car', id: -1 }).bodies([-1e6, -1e6, 1e6, 1e6])].filter((b) => b.entity.kind === 'person');
  const riders = new Set(T.riders.map((p) => p.id)), tall = (b) => (riders.has(b.entity.id) ? RIDER_TOP : BODY_HEAD);
  check(crowd.length > 0 && crowd.every((b) => b.ht === tall(b)),
    `the crowd's ${crowd.length} bodies as tall as the figure (${BODY_HEAD.toFixed(3)} m, a rider's head ${RIDER_TOP.toFixed(3)} m)`);
  // a motorbike of the traffic taken: its rider off it, a person on the footway beside it running
  const bike = await beside('biker', () => true, (c) => c.vt === 'moto');
  // (no shirt of the crowd's is the rider's jacket)
  const off = () => T.people.find((q) => q.col === PALETTE.jacket);
  if (bike.car) {
    const p = host.sim.entities.pose({ kind: 'car', id: bike.car.id }), q = off(), at = q && T.personPoint(q, 0, { x: 0, y: 0, z: 0 });
    check(bike.r.some((r) => r.ok) && !!q && q.v >= 5 && Math.hypot(at.x - p.x, at.y - p.z) < 40,
      `a motorbike of the traffic taken: its rider on the footway beside it (${at ? Math.hypot(at.x - p.x, at.y - p.z).toFixed(1) : '-'} m), running at ${q?.v.toFixed(1)} m/s (${JSON.stringify(bike.r)})`);
  } else console.log('SKIP board moto: no motorbike in the traffic near');
  host.dispose();
}

if (fail.length) { for (const f of fail) console.log(`FAIL ${f}`); process.exit(1); }
console.log('PASS board');
