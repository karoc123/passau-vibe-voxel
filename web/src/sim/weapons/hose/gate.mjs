// The fire engine's hose (sim/hose.ts, sim/weapons/hose/, view/weapons/hose/) through a host on a synthetic world:
// pulled only beside where it leaves a parked fire engine, by one player at a time, in place of what the utility slot
// holds (kept under it); the line drawn from the engine to the nozzle on the holder's page and to the hand of their
// figure on another's, sagging to the ground and never under it; its stream puts a fire out and knocks an enemy back
// unharmed; walked out past its length it winds back, the line gone on both pages.
// usage (in web/): node src/sim/weapons/hose/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 9');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { HOSE, hoseEnd } = await imp('src/sim/hose.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { TAIL } = await imp('src/view/weapons/hose/hose-model.ts');
const { OUT_S } = await imp('src/sim/fires.ts');
const { EYE: SEEN_FROM } = await imp('src/sim/figure.ts');

// (m above its feet the host fires a walker's shots from)
const G = 5, X = 30, Z = 30, EYE = 1.28;
const { dir, data } = await synthData({ size: [128, 128], ground: () => G, surface: () => 'road', boxes: [] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, spawners: [], interest: 150 }, data), sim = host.sim;
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const players = [], checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const walk = (c, x, z, h = 0, arm, y = G) => c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y, z, h, moving: false, arm } } });
const add = (name, x, z) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  c.send({ kind: 'view', view: { focus: { x, z } } });
  walk(c, x, z);
  const scene = new THREE.Scene(), view = new WeaponsView(scene, c);
  // (a car where the page has it)
  view.poseOf = (e) => { const k = c.traffic.detachedCars.find((q) => q.id === e.id)?.detachedPose; return k ? { x: k.x, y: k.y, z: k.z, h: k.h } : null; };
  players.push({ c, link });
  return { c, scene, view };
};
const tick = async (n, before = () => {}) => {
  for (let i = 0; i < n; i++) {
    before();
    for (const p of players) p.c.update(STEP);
    host.update(STEP);
    for (const p of players) p.link.deliver();
    await new Promise((resolve) => setImmediate(resolve));
  }
};
// the engine parked facing +z, the hose leaving its tail
const id = 301, pose = { x: X, y: G, z: Z, h: 0, pitch: 0, roll: 0 };
sim.traffic.detachedCars.push({ kind: 'car', id, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1,
  len: 8, bus: false, vt: 'fireEngine', col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null,
  geo: { px: 0, py: 0, cx: X, cy: Z, z: G, fx: 0, fy: 1 }, detachedPose: { ...pose } });
const end = hoseEnd({ vt: 'fireEngine', bus: false }, pose);
// (the holder walks straight back from the engine's tail, -z)
const back = (d) => [end.x, end.z - d];
const A = add('holder', ...back(6)), B = add('observer', end.x + 4, end.z - 3);
const held = (c) => c.kit()?.held[2];
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 1000);
// each page's frame: the holder's own (first person, its gun in hand), the observer's with the holder's figure, its hand
const hand = new THREE.Group();
B.scene.add(hand);
const frame = () => {
  const me = sim.players.get(A.c.player)?.walk?.pose;
  camera.position.set(me.x, me.y + SEEN_FROM, me.z);
  camera.lookAt(me.x, me.y + SEEN_FROM, me.z - 10);
  camera.updateMatrixWorld(true);
  A.view.update(STEP, [], camera.position, false, { weapon: 'hose', camera });
  hand.position.set(me.x + 0.2, me.y + 1.3, me.z);
  hand.rotation.y = Math.PI;
  hand.updateMatrixWorld(true);
  const a = B.c.traffic.avatars.find((q) => q.player === A.c.player);
  B.view.update(STEP, a ? [{ player: A.c.player, pose: a.pose, arm: a.pose.arm, hand }] : [], camera.position, false);
};
const line = (scene) => scene.getObjectByName('hose-line');
// (from segment `from` on)
const lowest = (scene, from = 0) => {
  const l = line(scene), m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  let y = Infinity;
  for (let i = from; i < l.count; i++) {
    l.getMatrixAt(i, m);
    m.decompose(p, q, s);
    const half = new THREE.Vector3(0, s.y / 2, 0).applyQuaternion(q);
    y = Math.min(y, p.y - Math.abs(half.y));
  }
  return y;
};

try {
  await tick(6);
  A.c.send({ kind: 'request', request: { kind: 'arm', weapon: 'extinguisher' } });
  A.c.send({ kind: 'hose' });
  await tick(4);
  check(held(A.c) === 'extinguisher', `6 m from where the hose leaves the engine it is not pulled (reach ${HOSE.reach} m)`);

  walk(A.c, ...back(1.5), Math.PI, 'hose');
  await tick(3);
  A.c.send({ kind: 'hose' });
  await tick(4);
  B.c.send({ kind: 'request', request: { kind: 'walk', pose: { x: end.x + 1, y: G, z: end.z - 1, h: 0, moving: false } } });
  await tick(2);
  B.c.send({ kind: 'hose' });
  await tick(4);
  check(held(A.c) === 'hose' && sim.players.get(A.c.player).kit.held.utility === 'extinguisher' && held(B.c) !== 'hose',
    'beside its end it is pulled into the hands in place of the extinguisher (kept under it); another beside it gets none');

  walk(B.c, end.x + 4, end.z - 3);
  walk(A.c, ...back(10), Math.PI, 'hose');
  await tick(6);
  frame();
  const own = line(A.scene).userData.hoses[0], seen = line(B.scene).userData.hoses[0];
  const tip = hand.children[0]?.localToWorld(new THREE.Vector3(...TAIL));
  check(own && own.from.distanceTo(new THREE.Vector3(end.x, end.y, end.z)) < 0.05 && own.to.distanceTo(camera.position) < 1 && line(A.scene).count > 0,
    `the holder's page draws it from the engine's tail to the nozzle before the eyes (${own ? own.to.distanceTo(camera.position).toFixed(2) : '-'} m)`);
  check(seen && seen.player === A.c.player && seen.from.distanceTo(new THREE.Vector3(end.x, end.y, end.z)) < 0.05 && tip && seen.to.distanceTo(tip) < 0.01,
    'another page draws it from the engine\'s tail to the nozzle in the holder\'s figure\'s hand');
  const low = lowest(B.scene);
  // (the holder up on a kerb above the road the engine stands on: the line's last stretch on the kerb, not in it)
  const KERB = 0.25;
  walk(A.c, ...back(10), Math.PI, 'hose', G + KERB);
  await tick(4);
  frame();
  const kerb = Math.min(lowest(A.scene, line(A.scene).count - 3), lowest(B.scene, line(B.scene).count - 3)) - G - KERB;
  check(low >= G - 0.01 && low < G + 0.2 && kerb >= -0.01 && kerb < 0.2,
    `with 30 m to spare it sags to the ground and never under it (lowest ${(low - G).toFixed(2)} m above it; held on a kerb ${KERB} m up, its last metre ${kerb.toFixed(2)} m above the kerb)`);
  walk(A.c, ...back(10), Math.PI, 'hose');
  await tick(4);

  // a fire lit 8 m on: the stream on it puts it out
  const me = () => sim.players.get(A.c.player).walk.pose;
  const spot = { x: me().x, y: G, z: me().z - 8 };
  A.c.send({ kind: 'request', request: { kind: 'light', x: spot.x, z: spot.z } });
  await tick(4);
  const lit = sim.fires.all.size === 1;
  let out = null;
  for (let i = 0; i < 6 / STEP && out === null; i++) {
    await tick(1, () => A.c.send({ kind: 'fire', slot: 3, h: Math.PI, pitch: -Math.atan2(EYE, 8) }));
    if (!sim.fires.all.size) out = (i + 1) * STEP;
  }
  check(lit && out !== null && out < OUT_S + 1, `its stream puts a fire 8 m off out (${out?.toFixed(2)} s)`);

  // an enemy coming on: the stream knocks it back, unharmed
  A.c.send({ kind: 'request', request: { kind: 'enemy', enemy: 'walker', count: 1 } });
  await tick(2);
  const n = [...sim.npcs.all.values()].find((q) => q.dead === null);
  n.body.pos.x = me().x; n.body.pos.z = me().z - 6;
  n.body.fallAt({ x: n.body.pos.x, y: G, z: n.body.pos.z }, { x: 0, y: 0, z: 0 }, 0);
  await tick(2);
  const d0 = Math.hypot(n.body.pos.x - me().x, n.body.pos.z - me().z), shots = sim.tick, hp0 = sim.lives.hp(`npc:${n.id}`);
  await tick(Math.round(1 / STEP), () => A.c.send({ kind: 'fire', slot: 3, h: Math.PI, pitch: 0 }));
  const d1 = Math.hypot(n.body.pos.x - me().x, n.body.pos.z - me().z), hits = sim.eventsSince(shots).filter((e) => e.kind === 'shot' && e.hit?.kind === 'avatar').length;
  check(hits > 5 && d1 > d0 + 1 && sim.lives.hp(`npc:${n.id}`) === hp0 && n.dead === null,
    `a second of it knocks an enemy coming on from ${d0.toFixed(1)} m back to ${d1.toFixed(1)} m (${hits} hits), unharmed`);

  walk(A.c, ...back(HOSE.length - 1.5), Math.PI, 'hose');
  await tick(4);
  const still = held(A.c) === 'hose';
  walk(A.c, ...back(HOSE.length + 1), Math.PI, 'hose');
  await tick(4);
  frame();
  check(still && held(A.c) === 'extinguisher' && line(A.scene).count === 0 && line(B.scene).count === 0 && sim.hoseOf(A.c.player) === null,
    `it holds out to ${HOSE.length} m; walked past that it winds back, the extinguisher in the slot again, no line on either page`);

  walk(A.c, ...back(1.5), Math.PI, 'hose');
  await tick(3);
  A.c.send({ kind: 'hose' });
  await tick(4);
  const again = held(A.c) === 'hose';
  A.c.send({ kind: 'hose' });
  await tick(4);
  check(again && held(A.c) === 'extinguisher', 'pulled again and put back with E beside its end');
} finally { host.dispose(); }
process.exitCode = checks.every(Boolean) ? 0 : 1;
