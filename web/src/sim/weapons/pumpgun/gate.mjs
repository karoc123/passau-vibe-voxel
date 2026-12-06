import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';
console.log('PLAN 13');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { PUMP_CYCLE, pumpDirections } = await imp('src/sim/weapons/pumpgun/pumpgun.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { incoming } = await imp('src/client/incoming.ts');

const checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), sim = new WorldSim(traffic());
const WALL = 3, world = {
  surface: () => 0, support: () => 0,
  raycast(o, d, max) {
    for (let t = 0; t < max; t += 0.01) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (x >= WALL && x < WALL + 0.7 && z >= 36 && z < 44 && y >= 0 && y <= 3) return t;
    }
    return Infinity;
  },
};
sim.setWorld(world, null, world);
const server = new SimServer(sim, null, { nodes: () => [], ready: async () => () => {} });
const all = [];
const add = (name, x, z, arm) => {
  const link = sessionLink(server.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h: Math.PI / 2, moving: false, arm } } });
  if (arm) c.send({ kind: 'request', request: { kind: 'arm', weapon: arm } });
  all.push({ c, link });
  return c;
};
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const { c } of all) c.update(STEP);
    server.update(STEP);
    for (const { link } of all) link.deliver();
  }
};
const A = add('near shooter', 0, 0, 'pumpgun'), B = add('near', 3, 0), observer = add('observer', 6, 8);
const F = add('far shooter', 0, 20, 'pumpgun'), G = add('far', 30, 20);
const W = add('wall shooter', 0, 40, 'pumpgun'), H = add('hidden', 7, 40);
const X = add('spread shooter', 0, 60, 'pumpgun'), L = add('left of aim', 8, 59.59), R = add('right of aim', 8, 60.41);
tick(4);
const w = weaponById('pumpgun');
check(w?.kit === 'primary' && A.kit()?.held[0] === 'pumpgun' && w.cycle && Math.abs(1 / w.rate - PUMP_CYCLE) < 1e-8, 'the pumpgun is carried as a primary (key 1) with its own full action cycle');
const since = sim.tick, fire = (c, h = Math.PI / 2) => c.send({ kind: 'fire', slot: 1, h, pitch: 0 });
const effects = (c, player, at = since) => c.eventsSince(at).filter((e) => 'weapon' in e && e.player === player && e.weapon === 'pumpgun');
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;

const cam = new THREE.PerspectiveCamera(), nearScene = new THREE.Scene(), otherScene = new THREE.Scene(), hand = new THREE.Group();
cam.position.set(0, 1.3, 0);
cam.lookAt(12, 1.3, 0);
cam.updateMatrixWorld(true);
const own = new WeaponsView(nearScene, A), remote = new WeaponsView(otherScene, observer);
const holder = () => {
  const a = observer.traffic.avatars.find((x) => x.player === A.player);
  return a ? [{ player: a.player, pose: a.pose, arm: a.pose.arm, hand }] : [];
};
remote.update(0, holder(), cam.position, false);
const carry = hand.getObjectByName('pumpgun-foregrip'), ghost = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
const held = () => {
  own.drawHeld(ghost, cam, 'pumpgun', 0);
  return ghost.scene.getObjectByName('pumpgun-foregrip');
};
const neutral = held().position.z, idle = held().parent.rotation.x;
check(carry && carry.position.z === neutral && held().geometry.userData.parts > 3 && held().geometry === carry.geometry && held().parent.children.length === carry.parent.children.length,
  'the held and carried models have a distinct ribbed foregrip');

for (const c of [A, F, W, X]) fire(c);
tick();
const near = effects(A, A.player), far = effects(F, F.player)[0], wall = effects(W, W.player)[0], spread = effects(X, X.player)[0];
check(near.length === 1 && near[0].kind === 'volley' && near[0].hits.length === 1 && near[0].hits[0].id === B.seat().entity.id &&
  near[0].stops.every((stop) => stop > 270 && stop < 310) && 100 - hp(B) >= 80 &&
  JSON.stringify(near) === JSON.stringify(effects(observer, A.player)), `one compact volley is seen on both pages and hits hard close up (${100 - hp(B)} damage)`);
check(far?.kind === 'volley' && far.hits.length === 1 && 100 - hp(G) >= 1 && 100 - hp(G) < (100 - hp(B)) / 5,
  `the pellets spread and lose damage at distance (${100 - hp(G)} damage)`);
check(wall?.kind === 'volley' && wall.stops.every((d) => Math.abs(d - WALL * 100) <= 2) && wall.hits.length === 0 && hp(H) === 100,
  'every pellet stops at the wall and the target behind it is protected');
check(spread?.kind === 'volley' && spread.hits.length === 2 && hp(L) < 100 && hp(R) < 100 && hp(X) === 100 &&
  incoming(spread, { player: R.player, body: R.seat().entity, at: cam.position })?.hit,
  'one spread can hit two exposed targets once each, and reports their actual hit');
const rays = pumpDirections(near[0].h, near[0].pitch);
check(rays.length === near[0].stops.length && rays.every((d) => Math.abs(Math.hypot(d.x, d.y, d.z) - 1) < 1e-8) &&
  JSON.stringify(rays) === JSON.stringify(pumpDirections(near[0].h, near[0].pitch)), 'the packet reconstructs the same normalized directions on each page');

const live = (scene, name) => {
  let n = 0;
  scene.traverse((o) => { if (o.name === name && o.visible && Math.abs(o.position.z) < 4) n++; });
  return n;
};
own.update(0.007, [], cam.position, false, { weapon: 'pumpgun', camera: cam });
remote.update(0.007, holder(), cam.position, false);
check(held().parent.rotation.x < idle - 0.22 && live(nearScene, 'pumpgun-muzzle-flash') === 1 &&
  live(otherScene, 'pumpgun-muzzle-flash') === 1 && live(otherScene, 'pumpgun-tracer') >= 3, 'one muzzle flash, visible recoil and multiple pellet trails are drawn');
own.update(0.34, [], cam.position, false);
remote.update(0.34, holder(), cam.position, false);
check(held().position.z < neutral - 0.18 && carry.position.z < neutral - 0.18, 'the foregrip pumps back on both pages after the shot');
own.update(0.60, [], cam.position, false);
remote.update(0.60, holder(), cam.position, false);
check(held().position.z === neutral && carry.position.z === neutral, 'the pump returns forward before the next shot');

const firstTick = near[0].tick, reloadTicks = Math.round(PUMP_CYCLE / STEP);
for (let i = 1; i < reloadTicks; i++) { fire(A, Math.PI); fire(A, Math.PI); tick(); }
check(effects(A, A.player).length === 1, 'bunched requests cannot shorten the host pump cycle');
fire(A, Math.PI); fire(A, Math.PI);
tick();
const renewed = effects(A, A.player)[1];
check(renewed?.tick - firstTick === reloadTicks && effects(A, A.player).length === 2,
  'the host accepts exactly one further shot after the full pump cycle');

tick(reloadTicks);
const t = sim.tick, arms = new Arms();
arms.update(0, F, Math.PI, 0, cam);
arms.select(1);
for (let i = 0; i < 75; i++) {
  arms.update(STEP, F, Math.PI, 0, cam, true);
  tick();
}
const heldShots = effects(F, F.player, t);
check(heldShots.length === 3 && heldShots.slice(1).every((e, i) => e.tick - heldShots[i].tick === reloadTicks),
  'the normal held trigger fires again when the host-approved pump cycle finishes');

process.exitCode = checks.every(Boolean) ? 0 : 1;
