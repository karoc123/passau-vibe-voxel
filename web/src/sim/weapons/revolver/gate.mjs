import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { sandbox } = await imp('src/sim/modes/sandbox.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { FOOT_WEAPONS, weaponIn } = await imp('src/sim/weapons/index.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

const checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), sim = new WorldSim(traffic());
const world = { surface: () => 0, support: () => 0, raycast: () => Infinity };
sim.setWorld(world, null, world);
const server = new SimServer(sim, sandbox(), null, { nodes: () => [], ready: async () => () => {} });
const add = (name, x, z, arm = 1) => {
  const link = sessionLink(server.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h: 0, moving: false, arm } } });
  return { c, link };
};
const A = add('a', 0, 0, 3), B = add('b', 8, 0), C = add('c', 14, 14), all = [A, B, C];
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const p of all) p.c.update(STEP);
    server.update(STEP);
    for (const p of all) p.link.deliver();
  }
};
const w = weaponIn(3), arms = new Arms(), slots = FOOT_WEAPONS.map((g) => g.slot);
check(slots.slice(0, 3).join(',') === '1,2,3' && w?.id === 'revolver' &&
  w.magazine?.size === 6 && w.damage.points > 3 * weaponIn(1).damage.points, 'slot 3 selects a six-shot revolver with strong individual hits');
const cycled = [];
for (let i = 0; i < FOOT_WEAPONS.length; i++) { arms.cycle(1); cycled.push(arms.slot); }
arms.cycle(-1);
const backwards = arms.slot;
arms.select(2);
arms.select(99);
check(cycled.join(',') === [...slots.slice(1), slots[0]].join(',') && backwards === slots.at(-1) && arms.slot === 2, 'selection retains both old slots, cycles in either direction and ignores absent slots');
arms.select(3);
tick(4);
const first = sim.tick, fire = (p, h = Math.PI, slot = 3) => p.c.send({ kind: 'fire', slot, h, pitch: 0 });
const shots = (p, player = A.c.player, since = first) => p.c.eventsSince(since).filter((e) => e.kind === 'shot' && e.player === player && e.weapon === 'revolver');

const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene(), own = new WeaponsView(scene, A.c);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
const held = () => { own.drawHeld(capture, camera, 3, 0); return capture.scene.children[0].children[0]; };
const before = held().rotation.x;
const hand = new THREE.Group(), distantScene = new THREE.Scene(), distant = new WeaponsView(distantScene, C.c);
const av = () => C.c.traffic.avatars.find((a) => a.player === A.c.player);
distant.update(0, [{ player: A.c.player, pose: av()?.pose, arm: av()?.pose.arm, hand }], camera.position, false);
const figureModel = hand.children[0];
const modelShape = (o) => o.children.map((part) => [part.geometry.type, part.geometry.parameters, part.position.toArray()]);
check(figureModel && figureModel.children.some((o) => o.geometry?.type === 'CylinderGeometry') &&
  held().children.some((o) => o.geometry?.type === 'CylinderGeometry') && JSON.stringify(modelShape(figureModel)) === JSON.stringify(modelShape(held())),
  'the revolver has a drum and the same distinctive silhouette in hand and for a nearby observer');

fire(A, Math.PI / 2);
tick();
const hit = shots(A)[0];
own.update(0.01, [], camera.position, false, { slot: 3, camera });
const firstRecoil = held().rotation.x;
const remoteShot = shots(C)[0];
distant.update(0.02, [{ player: A.c.player, pose: av()?.pose, arm: av()?.pose.arm, hand }], camera.position, false);
let flash = false;
distantScene.traverse((o) => { flash ||= o.name === 'revolver-muzzle-flash' && o.visible; });
check(hit?.hit?.kind === 'avatar' && hit.hit.id === B.c.seat()?.entity.id && B.c.health(`player:${B.c.player}`)?.hp === 100 - w.damage.points &&
  A.c.rounds(w.id) === 5 && JSON.stringify(remoteShot) === JSON.stringify(hit), 'a revolver ray hits through the host, spends a round and is seen nearby');
check(firstRecoil < before - 0.18 && flash, 'an accepted shot visibly kicks the held model and flashes for the observer');

for (let i = 0; i < 80 && A.c.rounds(w.id) !== 0; i++) { fire(A); fire(A); tick(); }
const six = shots(A), spent = six.at(-1)?.tick;
check(six.length === 6 && A.c.rounds(w.id) === 0 && arms.rounds(A.c) === 0 &&
  six.every((s, i) => i === 0 || s.tick - six[i - 1].tick >= 6), 'bunched requests spend exactly six rounds, then only the owner sees an empty, reloading drum');
fire(C, 0);
fire(A, Math.PI, 1);
tick();
check(shots(C, C.c.player).length === 1 && C.c.rounds(w.id) === 5 && B.c.rounds(w.id) === undefined &&
  A.c.rounds(w.id) === 0 && A.c.eventsSince(spent).some((e) => e.kind === 'shot' && e.weapon === 'mg' && e.player === A.c.player),
  'the reload neither consumes another player’s rounds nor prevents switching to the MG');

const resumed = () => shots(A).find((s) => s.tick > spent);
for (let i = 0; i < 70 && !resumed(); i++) { fire(A); tick(); }
const pause = (resumed()?.tick - spent) * STEP;
check(pause >= w.magazine.reload - 1e-8 && pause <= w.magazine.reload + STEP + 1e-8 && A.c.rounds(w.id) === 5,
  `the seventh accepted shot waits for the full reload (${pause.toFixed(2)} s), then the next drum starts with five left`);

process.exitCode = checks.every(Boolean) ? 0 : 1;
