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
// (with walls and water, open everywhere: the ground the guard stands on)
const world = { surface: () => 0, support: () => 0, blocked: () => false, waterColumn: () => null, raycast: () => Infinity };
sim.setWorld(world, world, world);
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
const A = add('archer', 0, 0, 'bow'), B = add('target', 20, 0), O = add('observer', 8, 6);
const C = add('cadence archer', 0, -60, 'bow');
tick(4);
// a guard 10 m off, facing away: an MG fired there alerts it (below), the bow does not
const g = sim.addNpc({ x: 0, y: 0, z: 10 }, 0, { kind: 'guard', x: 0, z: 10, h: 0 }), guard = sim.npcs.all.get(g).brain;
tick(2);
const w = weaponById('bow'), crossbow = weaponById('crossbow');
check(w?.kit === 'primary' && A.kit()?.held[0] === 'bow' && w.cycle && w.rate > crossbow.rate && w.damage.points < crossbow.damage.points,
  `the bow is a primary (key 1), drawn again in ${(1 / w.rate).toFixed(2)} s (the crossbow spanned in ${(1 / crossbow.rate).toFixed(2)} s), an arrow harming ${w.damage.points} (a bolt ${crossbow.damage.points})`);
const start = sim.tick, fire = (c, h = Math.PI / 2, pitch = 0) => c.send({ kind: 'fire', slot: 1, h, pitch });
const events = (c, p, since = start) => c.eventsSince(since).filter((e) => 'weapon' in e && e.weapon === 'bow' && e.player === p.player);
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;

// (aimed a little high: the arrow falls over its flight)
fire(A, Math.PI / 2, 0.04);
tick(25);
const launch = events(A, A).find((e) => e.kind === 'launch'), end = events(A, A).find((e) => e.kind === 'projectileEnd');
const flown = (end?.tick - launch?.tick) * STEP;
check(launch && end?.projectile === launch.projectile && end.hit?.id === B.seat()?.entity.id && flown > 0.3 && hp(B) === 100 - w.damage.points &&
  JSON.stringify(events(O, A)) === JSON.stringify(events(A, A)), `an arrow flies ${flown.toFixed(2)} s to a body at 20 m for ${w.damage.points}, seen nearby`);
check(guard.state === 'post' && guard.cue === null, 'the bow does not alert a guard 10 m off');

// the trigger held (a command each tick) for 3 s: an arrow each draw, no sooner
const held = sim.tick;
for (let i = 0; i < Math.round(3 / STEP); i++) { fire(C, Math.PI); fire(C, Math.PI); tick(); }
const arrows = events(C, C, held).filter((e) => e.kind === 'launch'), draw = Math.round(1 / (w.rate * STEP));
check(arrows.length === Math.floor(3 * w.rate) + 1 && arrows.slice(1).every((a, i) => a.tick - arrows[i].tick === draw),
  `a held trigger looses ${arrows.length} arrows in 3 s, ${(draw * STEP).toFixed(2)} s apart`);

// put down for another primary and taken up again: the same arrows carried
{
  const k = new Kit(), other = weaponById('assault');
  k.take(w, 0);
  k.ammo(w, 9);
  const down = k.take(other, 10);
  k.take(w, 11, down?.kept);
  const [, left, reserve] = k.wire(11).rounds[0];
  check(down?.item === 'bow' && left === 1 && reserve === 9, 'a bow put down keeps its arrows, taken up again it holds them');
}

A.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
tick();
fire(A, Math.PI / 2);
tick(3);
check(guard.state !== 'post' || guard.cue !== null, 'an MG fired in the same place does alert that guard');

const camera = new THREE.PerspectiveCamera(), hand = new THREE.Group(), own = new WeaponsView(new THREE.Scene(), C), seen = new WeaponsView(new THREE.Scene(), O);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
own.drawHeld(capture, camera, 'bow', 0);
const av = O.traffic.avatars.find((a) => a.player === C.player);
seen.update(0, [{ player: C.player, pose: av?.pose, arm: av?.pose.arm, hand }], camera.position, false);
const body = (o) => o?.getObjectByName('bow-body')?.geometry;
check(body(capture.scene) && body(capture.scene) === body(hand) && body(hand).userData.parts >= 25, 'the bow is one detailed model, the same in hand and for a nearby observer');

process.exitCode = checks.every(Boolean) ? 0 : 1;
