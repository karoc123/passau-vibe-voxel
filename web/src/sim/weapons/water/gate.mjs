import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 13');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { SEATS, mountOf } = await imp('src/sim/seats.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { incoming } = await imp('src/client/incoming.ts');
const { OUT_S } = await imp('src/sim/fires.ts');
const { FireView } = await imp('src/view/fire-view.ts');

const G = 5, X = 34, Z = 26, WALL_Z = 52;
const { dir, data } = await synthData({
  size: [128, 128], ground: () => G, surface: () => 'road',
  boxes: [{ x0: 19, x1: 73, z0: WALL_Z, z1: WALL_Z + 1, y0: G, y1: 21, mat: 'wall' }],
});
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 150 }, data);
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const players = [], checks = [];
const check = (condition, name) => { checks.push(!!condition); console.log(`${condition ? 'PASS' : 'FAIL'} ${name}`); };
const add = (name, x, z) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h: 0, moving: false } } });
  const scene = new THREE.Scene(), view = new WeaponsView(scene, c);
  players.push({ c, link, view });
  return { c, scene, view };
};
const D = add('driver', X + 2, Z), P = add('pump', X - 2, Z), C = add('cabin', X + 2, Z - 2), O = add('observer', X - 4, Z - 3);
const id = 301, ref = { kind: 'car', id };
const car = { kind: 'car', id, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1,
  len: 4.6, bus: false, col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null,
  geo: { px: 0, py: 0, cx: X, cy: Z, z: G, fx: 0, fy: 1 }, detachedPose: { x: X, y: G, z: Z, h: 0, pitch: 0, roll: 0 } };
host.sim.traffic.detachedCars.push(car);
const mount = mountOf(SEATS.car.fireEngine, { role: 'passenger', index: 0 }), water = weaponById('water');
const origins = new Map(), eye = new THREE.Vector3(X - 4, G + 2, Z - 3);
const tick = async (count, before = () => {}) => {
  for (let i = 0; i < count; i++) {
    before();
    for (const p of players) p.c.update(STEP);
    const pose = car.detachedPose;
    const turn = new THREE.Euler(-pose.pitch, pose.h, pose.roll, 'YXZ');
    origins.set(host.sim.tick + 1, new THREE.Vector3().copy(mount.at).applyEuler(turn).add(pose));
    host.update(STEP);
    for (const p of players) { p.link.deliver(); p.view.update(STEP, [], eye, false); }
    await new Promise((resolve) => setImmediate(resolve));
  }
};
const shots = (since) => host.sim.eventsSince(since).filter((e) => e.kind === 'shot' && e.weapon === 'water');
const observed = (p, since) => p.c.eventsSince(since).filter((e) => e.kind === 'shot' && e.weapon === 'water');
const viewEffects = (scene) => {
  const streams = [];
  scene.traverse((object) => { if (object.name === 'water-stream' && object.visible) streams.push(object); });
  return { streams, drops: scene.getObjectByName('water-splash')?.count ?? 0 };
};

try {
  await tick(8);
  let since = host.sim.tick;
  P.c.send({ kind: 'fire', slot: 0, h: 0, pitch: 0 });
  await tick(5);
  check(water.kit === undefined && shots(since).length === 0,
    'walking players have no water cannon slot');
  await host.sim.loadPhysics({ x: X, z: Z });
  D.c.send({ kind: 'enterSeat', entity: ref, role: 'driver', choice: 'fireEngine' });
  await tick(10);
  P.c.send({ kind: 'enterSeat', entity: ref, role: 'passenger' });
  C.c.send({ kind: 'enterSeat', entity: ref, role: 'passenger' });
  await tick(8);
  check(D.c.seat()?.role === 'driver' && P.c.seat()?.index === 0 && C.c.seat()?.index === 1
    && O.c.traffic.detachedCars.find((c) => c.id === id)?.vt === 'fireEngine',
    'the sandbox choice is a fire engine with a driver, roof operator and cabin passenger');
  since = host.sim.tick;
  for (const p of [D, C]) p.c.send({ kind: 'fire', slot: 1, h: 0, pitch: 0 });
  await tick(4);
  check(shots(since).length === 0, 'only the roof operator can spray');

  const arms = new Arms();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(200, 200, 200);
  P.view.fired('mg', camera); // a former first-person muzzle must not move the mounted stream
  arms.view = P.view;
  await tick(25, () => D.c.send({ kind: 'seatInput', role: 'driver', input: { gas: 0.65, steer: 0, brake: 0, handbrake: false } }));
  since = host.sim.tick;
  const target = { x: X + 5, y: G + 2.4, z: WALL_Z };
  await tick(12, () => {
    D.c.send({ kind: 'seatInput', role: 'driver', input: { gas: 0.65, steer: 0, brake: 0, handbrake: false } });
    arms.update(STEP, P.c, -Math.PI / 2, 0, camera, true, { weapon: water.id, to: () => target });
  });
  const stream = shots(since), hit = stream.find((e) => e.hit === 'world');
  const error = (e) => {
    const m = origins.get(e.tick);
    return Math.hypot(e.at.x - m.x, e.at.y - m.y, e.at.z - m.z);
  };
  check(stream.length >= 2 && car.detachedPose.z > Z + 1 && stream.every((e) => error(e) < 0.015),
    'the operator can spray from the authoritative roof mount while the other player drives');
  check(hit && Math.abs(hit.to.z - WALL_Z) < 0.03 && Math.abs(hit.to.x - target.x) < 0.15,
    'the spray aims at the supplied point and stops on the wall');
  check(observed(O, since).some((e) => e.hit === 'world') && observed(P, since).length === stream.length,
    'the operator and nearby observer receive the same spray events');
  const ownEffects = viewEffects(P.scene), otherEffects = viewEffects(O.scene);
  check(ownEffects.streams.some((o) => o.position.x < 60 && o.position.y < 15) && otherEffects.streams.length > 0,
    'both pages draw the stream from the truck instead of a former foot muzzle');
  D.c.send({ kind: 'seatInput', role: 'driver', input: { gas: 0, steer: 0, brake: 1, handbrake: true } });
  let splashed = otherEffects.drops > 0;
  for (let i = 0; i < 16; i++) { await tick(1); splashed ||= viewEffects(O.scene).drops > 0; }
  await tick(24);
  check(splashed && viewEffects(O.scene).streams.length === 0 && viewEffects(O.scene).drops === 0,
    'the wall impact makes a short splash and the stream clears after releasing the trigger');

  since = host.sim.tick;
  P.c.send({ kind: 'fire', slot: 0, h: 0, pitch: 1.55 });
  await tick(12);
  const up = shots(since)[0], pitch = up && Math.atan2(up.to.y - up.at.y, Math.hypot(up.to.x - up.at.x, up.to.z - up.at.z));
  check(up && Math.abs(pitch - mount.pitch[1]) < 0.005 && incoming(up, { player: O.c.player, body: null, at: up.to }) === null,
    'the host limits the roof mount elevation and observers get no incoming fire warning');

  const bodyAt = { x: car.detachedPose.x, y: G + 1, z: car.detachedPose.z + 14 };
  O.c.send({ kind: 'request', request: { kind: 'walk', pose: { ...bodyAt, y: G, h: 0, moving: false } } });
  await tick(8);
  since = host.sim.tick;
  P.c.send({ kind: 'fire', slot: 0, h: 0, pitch: 0, to: bodyAt });
  await tick(8);
  const clipped = shots(since)[0], avatar = O.c.seat()?.entity;
  check(clipped?.hit?.kind === 'avatar' && clipped.hit.id === avatar?.id && O.c.health(`player:${O.c.player}`) === null,
    'water splashes on a player without harming them');

  // a fire lit by the host control ahead of the truck: both pages hold it and the observer's draws it; the stream
  // beside it leaves it burning, on it puts it out in OUT_S s
  const fires = new FireView(O.scene, O.c), drawn = () => { fires.update(STEP, eye, 1); return fires.flames.count; };
  // (the driver on the handbrake alone: the brake held at a stop backs the truck off)
  D.c.send({ kind: 'seatInput', role: 'driver', input: { gas: 0, steer: 0, brake: 0, handbrake: true } });
  await tick(30);
  const spot = { x: car.detachedPose.x + 2, y: G, z: car.detachedPose.z + 9 };
  P.c.send({ kind: 'request', request: { kind: 'light', x: spot.x, z: spot.z } });
  await tick(4);
  const lit = [...host.sim.fires.all.values()][0];
  check(lit && Math.abs(lit.y - G) < 0.01 && O.c.held('fires').length === 1 && P.c.held('fires').length === 1 && drawn() > 0,
    `a fire lit by the host control burns on the ground where asked, both pages hold it, its flames drawn (${fires.flames.count})`);
  const spray = (at) => {
    P.c.send({ kind: 'fire', slot: 0, h: 0, pitch: 0, to: at });
  };
  await tick(30, () => spray({ ...spot, x: spot.x - 6 }));
  check(lit?.wet === 0 && host.sim.fires.all.size === 1, 'the stream 6 m beside the fire leaves it burning');
  let out = null;
  for (let i = 0; i < 6 / STEP && out === null; i++) {
    await tick(1, () => spray(spot));
    if (!host.sim.fires.all.size) out = (i + 1) * STEP;
  }
  await tick(4);
  check(out !== null && out > OUT_S - 0.5 && out < OUT_S + 1 && O.c.held('fires').length === 0 && drawn() === 0,
    `the stream on it puts it out in a few seconds (${out?.toFixed(2)} s), gone from the pages and drawn no more`);
} finally { host.dispose(); }
process.exitCode = checks.every(Boolean) ? 0 : 1;
