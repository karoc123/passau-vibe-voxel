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
const A = add('shooter', 0, 0, 'pistol'), B = add('target', 8, 0), O = add('observer', 4, 6);
tick(4);
const w = weaponById('pistol'), revolver = weaponById('revolver');
check(w?.kit === 'secondary' && A.kit()?.held[1] === 'pistol' && A.kit()?.held[0] === null && w.rate > revolver.rate && w.damage.points < revolver.damage.points &&
  w.magazine.size > revolver.magazine.size && w.magazine.reload < revolver.magazine.reload,
  `the pistol is carried in the secondary slot (key 2): quicker than the revolver (${w.rate}/s against ${revolver.rate}), weaker a shot (${w.damage.points} against ${revolver.damage.points})`);
const start = sim.tick, fire = (c, h = Math.PI / 2) => c.send({ kind: 'fire', slot: 2, h, pitch: 0 });
const shots = (c, since = start) => c.eventsSince(since).filter((e) => e.kind === 'shot' && e.player === A.player && e.weapon === 'pistol');
const round = (i) => A.kit()?.rounds.find(([id]) => id === 'pistol')?.[i];
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;

fire(A);
tick();
const hit = shots(A)[0];
check(hit?.hit?.kind === 'avatar' && hit.hit.id === B.seat()?.entity.id && hp(B) === 100 - w.damage.points && round(1) === w.magazine.size - 1 &&
  JSON.stringify(shots(O)) === JSON.stringify(shots(A)), `a pistol ray from key 2 hits through the host for ${w.damage.points}, spends a round and is seen nearby`);

// (the first two may come closer: the trigger's slack for commands bunched on the way)
for (let i = 0; i < 200 && round(1) !== 0; i++) { fire(A, 0); fire(A, 0); tick(); }
const mag = shots(A), spent = mag.at(-1)?.tick, gap = Math.round(1 / (w.rate * STEP));
check(mag.length === w.magazine.size && round(3) === 1 && mag.every((s, i) => i < 2 || s.tick - mag[i - 1].tick >= gap),
  `bunched requests spend exactly ${w.magazine.size} rounds, ${(gap * STEP).toFixed(2)} s apart, then the magazine reloads`);
const resumed = () => shots(A).find((s) => s.tick > spent);
for (let i = 0; i < 90 && !resumed(); i++) { fire(A, 0); tick(); }
const pause = (resumed()?.tick - spent) * STEP;
check(pause >= w.magazine.reload - 1e-8 && pause <= w.magazine.reload + STEP + 1e-8 && round(1) === w.magazine.size - 1,
  `the next shot waits for the reload (${pause.toFixed(2)} s)`);

// put down for a knife (key 2 then the knife's) and taken up again: the same rounds
{
  const k = new Kit(), knife = weaponById('knife');
  k.take(w, 0);
  for (let i = 0, now = 0; i < 5; i++, now += 1) k.spend(w, now);
  const down = k.take(knife, 10), slot2 = k.weapon(2)?.id;
  k.take(w, 11, down?.kept);
  check(down?.item === 'pistol' && down.kept?.left === w.magazine.size - 5 && slot2 === 'knife' && k.wire(11).rounds[0][1] === w.magazine.size - 5,
    'a pistol put down for a knife keeps its rounds, taken up again it holds them');
}

const camera = new THREE.PerspectiveCamera(), hand = new THREE.Group(), own = new WeaponsView(new THREE.Scene(), A), seen = new WeaponsView(new THREE.Scene(), O);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
own.drawHeld(capture, camera, 'pistol', 0);
const av = O.traffic.avatars.find((a) => a.player === A.player);
seen.update(0, [{ player: A.player, pose: av?.pose, arm: av?.pose.arm, hand }], camera.position, false);
const body = (o) => o?.getObjectByName('pistol-body')?.geometry;
check(body(capture.scene) && body(capture.scene) === body(hand) && body(hand).userData.parts >= 25, 'the pistol is one detailed model, the same in hand and for a nearby observer');

process.exitCode = checks.every(Boolean) ? 0 : 1;
