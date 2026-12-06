import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';
console.log('PLAN 5');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

const checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), sim = new WorldSim(traffic());
const world = { surface: () => 0, support: () => 0, raycast: () => Infinity };
sim.setWorld(world, null, world);
const server = new SimServer(sim, null, { nodes: () => [], ready: async () => () => {} });
const all = [];
const add = (name, x, z, arm) => {
  const link = sessionLink(server.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h: 0, moving: false, arm } } });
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
const S = add('stabber', 0, 0, 'knife'), T = add('near', 0, 1.3), O = add('observer', 4, 4);
const K = add('short stabber', 20, 0, 'knife'), U = add('out of reach', 20, 2.4);
const H = add('held stabber', 40, 0, 'knife');
tick(4);
const w = weaponById('knife'), blades = ['katana', 'crowbar', 'bat', 'axe', 'sledgehammer'].map(weaponById);
check(w?.kit === 'secondary' && S.kit()?.held[1] === 'knife' && blades.every((b) => b.rate < w.rate && b.swing.sweep.reach > w.swing.sweep.reach && b.swing.windup > w.swing.windup),
  `the knife is carried in the secondary slot (key 2): quicker (${w.rate}/s), shorter (${w.swing.sweep.reach} m) and sooner (${w.swing.windup} s) than every other blade`);
const start = sim.tick, swing = (c, h = 0) => c.send({ kind: 'fire', slot: 2, h, pitch: 0 });
const swings = (c, p, since = start) => c.eventsSince(since).filter((e) => e.kind === 'swing' && e.player === p.player && e.weapon === 'knife');
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;
// (a blow lands its windup after the pull)
const LAND = 1 + Math.ceil(w.swing.windup / STEP);

swing(S); swing(K);
tick(LAND);
const hit = swings(S, S)[0], miss = swings(K, K)[0];
check(hit?.hits.length === 1 && hit.hits[0].id === T.seat()?.entity.id && hp(T) === 100 - w.damage.points && hit.tick - start <= LAND &&
  JSON.stringify(swings(O, S)) === JSON.stringify(swings(S, S)), `a stab lands at 1.3 m for ${w.damage.points} within ${(LAND * STEP).toFixed(2)} s, seen nearby`);
check(miss && miss.hits.length === 0 && hp(U) === 100, 'a body at 2.4 m is out of its reach');

// the trigger held (a command each tick) for 2 s: its rate, no more
const held = sim.tick;
for (let i = 0; i < Math.round(2 / STEP); i++) { swing(H, Math.PI); tick(); }
const n = swings(H, H, held).length;
check(n >= 2 * w.rate - 1 && n <= 2 * w.rate + 1, `a held trigger stabs ${n} times in 2 s`);

const camera = new THREE.PerspectiveCamera(), hand = new THREE.Group(), own = new WeaponsView(new THREE.Scene(), S), seen = new WeaponsView(new THREE.Scene(), O);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
own.drawHeld(capture, camera, 'knife', 0);
const av = O.traffic.avatars.find((a) => a.player === S.player);
seen.update(0, [{ player: S.player, pose: av?.pose, arm: av?.pose.arm, hand }], camera.position, false);
const body = (o) => o?.getObjectByName('knife-body')?.geometry;
check(body(capture.scene) && body(capture.scene) === body(hand) && body(hand).userData.parts >= 8, 'the knife is one detailed model, the same in hand and for a nearby observer');

process.exitCode = checks.every(Boolean) ? 0 : 1;
