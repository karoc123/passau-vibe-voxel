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
const A = add('shooter', 0, 0, 'semiauto'), B = add('chest', 40, 0), O = add('observer', 12, 6);
const D = add('head shooter', 0, 20, 'semiauto'), E = add('head', 40, 20);
const C = add('cadence shooter', 0, -40, 'semiauto');
tick(4);
const w = weaponById('semiauto'), sniper = weaponById('sniper');
check(w?.kit === 'primary' && A.kit()?.held[0] === 'semiauto' && w.scope?.length > 0 && w.rate >= 3 * sniper.rate && w.damage.points < sniper.damage.points && w.magazine.size === 10,
  `the semi-automatic rifle is a scoped primary (key 1): ${w.rate}/s for ${w.damage.points} against the sniper rifle's ${sniper.rate.toFixed(2)}/s for ${sniper.damage.points}, 10 rounds`);
const start = sim.tick, fire = (c, h = Math.PI / 2, pitch = 0) => c.send({ kind: 'fire', slot: 1, h, pitch });
const events = (c, p, since = start) => c.eventsSince(since).filter((e) => 'weapon' in e && e.weapon === 'semiauto' && e.player === p.player);
const round = (c, i) => c.kit()?.rounds.find(([id]) => id === 'semiauto')?.[i];
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;

// (at the chest a little below the eyes, and at the head level with them)
fire(A, Math.PI / 2, -0.012); fire(D);
tick(8);
const launch = events(A, A).find((e) => e.kind === 'launch'), end = events(A, A).find((e) => e.kind === 'projectileEnd');
check(launch && end?.projectile === launch.projectile && end.hit?.id === B.seat()?.entity.id && end.tick > launch.tick && hp(B) === 100 - w.damage.points &&
  round(A, 1) === w.magazine.size - 1 && JSON.stringify(events(O, A)) === JSON.stringify(events(A, A)),
  `its bullet flies ${((end?.tick - launch?.tick) * STEP).toFixed(2)} s to a chest at 40 m for ${w.damage.points}, seen nearby`);
check(events(D, D).some((e) => e.kind === 'projectileEnd' && e.hit?.id === E.seat()?.entity.id) && hp(E) === 100 - w.damage.head,
  `a head hit counts ${w.damage.head}`);

// the trigger held (a command each tick) till the eleventh shot: ten at its rate, the reload, then the eleventh
let empty = null;
for (let i = 0; i < 400 && events(C, C).filter((e) => e.kind === 'launch').length < 11; i++) {
  fire(C, Math.PI); tick();
  if (!empty && round(C, 1) === 0) empty = round(C, 3);
}
const shots = events(C, C).filter((e) => e.kind === 'launch'), gaps = shots.slice(1).map((s, i) => (s.tick - shots[i].tick) * STEP);
const pause = gaps.at(-1);
check(shots.length === 11 && empty === 1 && gaps.slice(1, -1).every((g) => g >= 1 / w.rate - 1e-8 && g <= 1 / w.rate + STEP + 1e-8),
  `a held trigger fires ten rounds ${gaps[2]?.toFixed(2)} s apart, then the magazine reloads`);
check(pause >= w.magazine.reload - 1e-8 && pause <= w.magazine.reload + STEP + 1e-8, `the eleventh waits for the reload (${pause?.toFixed(2)} s)`);

// put down for another primary and taken up again: the same rounds
{
  const k = new Kit(), other = weaponById('bow');
  k.take(w, 0);
  k.ammo(w, 15);
  for (let i = 0, now = 0; i < 3; i++, now += 1) k.spend(w, now);
  const down = k.take(other, 10);
  k.take(w, 11, down?.kept);
  const [, left, reserve] = k.wire(11).rounds[0];
  check(down?.item === 'semiauto' && left === w.magazine.size - 3 && reserve === 15, 'a semi-automatic rifle put down keeps its magazine and its rounds carried, taken up again it holds them');
}

const camera = new THREE.PerspectiveCamera(), hand = new THREE.Group(), own = new WeaponsView(new THREE.Scene(), A), seen = new WeaponsView(new THREE.Scene(), O);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
own.drawHeld(capture, camera, 'semiauto', 0);
const av = O.traffic.avatars.find((a) => a.player === A.player);
seen.update(0, [{ player: A.player, pose: av?.pose, arm: av?.pose.arm, hand }], camera.position, false);
const body = (o) => o?.getObjectByName('semiauto-body')?.geometry;
check(body(capture.scene) && body(capture.scene) === body(hand) && body(hand).userData.parts >= 25, 'the semi-automatic rifle is one detailed model, the same in hand and for a nearby observer');

process.exitCode = checks.every(Boolean) ? 0 : 1;
