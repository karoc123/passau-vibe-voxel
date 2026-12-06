import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';
console.log('PLAN 7');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { Kit } = await imp('src/sim/kit.ts');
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
const A = add('near shooter', 0, 0, 'doublebarrel'), B = add('near', 3, 0), O = add('observer', 4, 6);
const F = add('far shooter', 0, 30, 'doublebarrel'), G = add('far', 22, 30);
const C = add('cadence shooter', 0, -40, 'doublebarrel');
tick(4);
const w = weaponById('doublebarrel'), pump = weaponById('pumpgun');
check(w?.kit === 'primary' && A.kit()?.held[0] === 'doublebarrel' && w.cycle && w.magazine.size === 2 && w.damage.points > pump.damage.points && w.range < pump.range,
  `the double-barrel is a primary (key 1) of two shots, each harder than the pump gun's (${w.damage.points} against ${pump.damage.points}), reaching less far (${w.range} m against ${pump.range})`);
const start = sim.tick, fire = (c, h = Math.PI / 2) => c.send({ kind: 'fire', slot: 1, h, pitch: 0 });
const volleys = (c, p, since = start) => c.eventsSince(since).filter((e) => e.kind === 'volley' && e.player === p.player && e.weapon === 'doublebarrel');
const round = (c, i) => c.kit()?.rounds.find(([id]) => id === 'doublebarrel')?.[i];
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;

fire(A); fire(F);
tick();
const near = volleys(A, A)[0], far = volleys(F, F)[0];
check(near?.hits.length === 1 && near.hits[0].id === B.seat()?.entity.id && 100 - hp(B) >= 70 && round(A, 1) === 1 &&
  JSON.stringify(volleys(O, A)) === JSON.stringify(volleys(A, A)), `one barrel's volley hits hard at 3 m (${100 - hp(B)} damage), one round left, seen nearby`);
check(far?.kind === 'volley' && hp(G) < 100 && 100 - hp(G) < (100 - hp(B)) / 4, `its pellets spread and fade by 22 m (${100 - hp(G)} damage)`);

// the trigger held (a command each tick) till a third shot: two a quarter second apart, then the reload before it
let empty = null;
for (let i = 0; i < Math.ceil((w.magazine.reload + 1) / STEP) && volleys(C, C).length < 3; i++) {
  fire(C, Math.PI); fire(C, Math.PI); tick();
  if (!empty && volleys(C, C).length === 2) empty = [round(C, 1), round(C, 3)];
}
const held = volleys(C, C), gap = (held[1]?.tick - held[0]?.tick) * STEP, pause = (held[2]?.tick - held[1]?.tick) * STEP;
check(held.length === 3 && gap >= 1 / w.rate - 1e-8 && gap <= 1 / w.rate + STEP + 1e-8 && pause >= w.magazine.reload - 1e-8 && pause <= w.magazine.reload + STEP + 1e-8,
  `a held trigger fires exactly two barrels ${gap.toFixed(2)} s apart, then waits ${pause.toFixed(2)} s for the reload before the third`);
check(empty?.[0] === 0 && empty[1] === 1 && round(C, 1) === 1, 'after the second barrel both are empty and reloading; after the third one is loaded');

// put down with one barrel spent for another primary and taken up again: one barrel loaded still
{
  const k = new Kit(), other = weaponById('assault');
  k.take(w, 0);
  k.spend(w, 0);
  const down = k.take(other, 10);
  k.take(w, 11, down?.kept);
  check(down?.item === 'doublebarrel' && down.kept?.left === 1 && k.wire(11).rounds[0][1] === 1,
    'a double-barrel put down with one barrel spent keeps the other loaded, taken up again it holds it');
}

const camera = new THREE.PerspectiveCamera(), hand = new THREE.Group(), own = new WeaponsView(new THREE.Scene(), A), seen = new WeaponsView(new THREE.Scene(), O);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
own.drawHeld(capture, camera, 'doublebarrel', 0);
const av = O.traffic.avatars.find((a) => a.player === A.player);
seen.update(0, [{ player: A.player, pose: av?.pose, arm: av?.pose.arm, hand }], camera.position, false);
const body = (o) => o?.getObjectByName('doublebarrel-body')?.geometry;
check(body(capture.scene) && body(capture.scene) === body(hand) && body(hand).userData.parts >= 25, 'the double-barrel is one detailed model, the same in hand and for a nearby observer');

process.exitCode = checks.every(Boolean) ? 0 : 1;
