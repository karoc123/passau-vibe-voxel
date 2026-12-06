import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';
console.log('PLAN 6');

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
const A = add('shooter', 0, 0, 'assault'), B = add('target', 30, 0), O = add('observer', 10, 6);
tick(4);
const w = weaponById('assault'), mg = weaponById('mg'), revolver = weaponById('revolver');
check(w?.kit === 'primary' && A.kit()?.held[0] === 'assault' && w.rate < mg.rate && w.rate > revolver.rate &&
  w.damage.points > mg.damage.points && w.damage.points < revolver.damage.points && w.magazine.size === 30,
  `the assault rifle is a primary (key 1) between the MG and the revolver: ${w.rate}/s for ${w.damage.points} (MG ${mg.rate}/s for ${mg.damage.points}), 30 rounds`);
const start = sim.tick, fire = (c, h = Math.PI / 2, pitch = 0) => c.send({ kind: 'fire', slot: 1, h, pitch });
const shots = (c, since = start) => c.eventsSince(since).filter((e) => e.kind === 'shot' && e.player === A.player && e.weapon === 'assault');
const round = (i) => A.kit()?.rounds.find(([id]) => id === 'assault')?.[i];
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;

// (at the chest a little below the eyes, then at the head level with them)
fire(A, Math.PI / 2, -0.02);
tick();
const hit = shots(A)[0], body1 = 100 - hp(B);
tick(4);
fire(A);
tick();
const head = 100 - hp(B) - body1;
check(hit?.hit?.kind === 'avatar' && hit.hit.id === B.seat()?.entity.id && body1 === w.damage.points && head === w.damage.head && round(1) === w.magazine.size - 2 &&
  JSON.stringify(shots(O)) === JSON.stringify(shots(A)), `rays at 30 m hit through the host for ${body1} at the chest, ${head} at the head, spend their rounds and are seen nearby`);

// the trigger held (a command each tick): the rate held, the magazine emptied, then the reload
for (let i = 0; i < 300 && round(1) !== 0; i++) { fire(A, 0); tick(); }
const mag = shots(A), spent = mag.at(-1)?.tick, span = (spent - mag[0]?.tick) * STEP;
check(mag.length === w.magazine.size && round(3) === 1 && Math.abs(span - (mag.length - 1) / w.rate) < 0.15 + STEP,
  `a held trigger empties the ${w.magazine.size} rounds in ${span.toFixed(2)} s (${w.rate}/s), then the magazine reloads`);
const resumed = () => shots(A).find((s) => s.tick > spent);
for (let i = 0; i < 120 && !resumed(); i++) { fire(A, 0); tick(); }
const pause = (resumed()?.tick - spent) * STEP;
check(pause >= w.magazine.reload - 1e-8 && pause <= w.magazine.reload + STEP + 1e-8 && round(1) === w.magazine.size - 1,
  `the next shot waits for the reload (${pause.toFixed(2)} s)`);

// put down for another primary and taken up again: the same rounds
{
  const k = new Kit(), other = weaponById('pumpgun');
  k.take(w, 0);
  for (let i = 0, now = 0; i < 7; i++, now += 1) k.spend(w, now);
  const down = k.take(other, 10);
  k.take(w, 11, down?.kept);
  check(down?.item === 'assault' && down.kept?.left === w.magazine.size - 7 && k.wire(11).rounds[0][1] === w.magazine.size - 7,
    'an assault rifle put down for another primary keeps its rounds, taken up again it holds them');
}

const camera = new THREE.PerspectiveCamera(), hand = new THREE.Group(), own = new WeaponsView(new THREE.Scene(), A), seen = new WeaponsView(new THREE.Scene(), O);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
own.drawHeld(capture, camera, 'assault', 0);
const av = O.traffic.avatars.find((a) => a.player === A.player);
seen.update(0, [{ player: A.player, pose: av?.pose, arm: av?.pose.arm, hand }], camera.position, false);
const body = (o) => o?.getObjectByName('assault-body')?.geometry;
check(body(capture.scene) && body(capture.scene) === body(hand) && body(hand).userData.parts >= 25, 'the assault rifle is one detailed model, the same in hand and for a nearby observer');

process.exitCode = checks.every(Boolean) ? 0 : 1;
