import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';
console.log('PLAN 7');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

const checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), sim = new WorldSim(traffic());
const world = { surface: () => 0, support: () => 0, raycast: () => Infinity };
sim.setWorld(world, null, world);
const server = new SimServer(sim, null, { nodes: () => [], ready: async () => () => {} });
const add = (name, x, z, arm = 'revolver') => {
  const link = sessionLink(server.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h: 0, moving: false, arm } } });
  if (arm === 'revolver') c.send({ kind: 'request', request: { kind: 'arm', weapon: 'revolver' } });
  return { c, link };
};
const A = add('a', 0, 0), B = add('b', 8, 0, 'fists'), C = add('c', 14, 14), all = [A, B, C];
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const p of all) p.c.update(STEP);
    server.update(STEP);
    for (const p of all) p.link.deliver();
  }
};
const w = weaponById('revolver');
check(w?.kit === 'primary' && w.magazine?.size === 6 && w.damage.points > 3 * weaponById('mg').damage.points, 'the revolver is a six-shot primary with strong individual hits');
// (a player's rounds of the revolver in its magazine, and whether it reloads, as their page is told them)
const left = (p) => p.c.kit()?.rounds.find(([id]) => id === 'revolver')?.[1];
const reloading = (p) => p.c.kit()?.rounds.find(([id]) => id === 'revolver')?.[3] === 1;
tick(4);
const first = sim.tick, fire = (p, h = Math.PI, slot = 1) => p.c.send({ kind: 'fire', slot, h, pitch: 0 });
const shots = (p, player = A.c.player, since = first) => p.c.eventsSince(since).filter((e) => e.kind === 'shot' && e.player === player && e.weapon === 'revolver');

const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene(), own = new WeaponsView(scene, A.c);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
const held = () => { own.drawHeld(capture, camera, 'revolver', 0); return capture.scene.children[0].children[0]; };
const before = held().rotation.x;
const hand = new THREE.Group(), distantScene = new THREE.Scene(), distant = new WeaponsView(distantScene, C.c);
const av = () => C.c.traffic.avatars.find((a) => a.player === A.c.player);
distant.update(0, [{ player: A.c.player, pose: av()?.pose, arm: av()?.pose.arm, hand }], camera.position, false);
const figureModel = hand.children[0];
const modelShape = (o) => o.children.map((part) => [part.geometry.type, part.geometry.parameters, part.position.toArray()]);
check(figureModel && figureModel.children.some((o) => o.geometry?.type === 'CylinderGeometry') &&
  held().children.some((o) => o.geometry?.type === 'CylinderGeometry') && JSON.stringify(modelShape(figureModel)) === JSON.stringify(modelShape(held())),
  'the revolver has a drum and the same distinctive silhouette in hand and for a nearby observer');

// (the first through the page's arms: its kick drawn as the shot goes)
const arms = new Arms();
arms.view = own;
arms.update(0, A.c, 0, 0, camera);
arms.select(1);
arms.pull();
arms.update(0.01, A.c, Math.PI / 2, 0, camera);
tick();
const hit = shots(A)[0];
own.update(0.01, [], camera.position, false, { weapon: 'revolver', camera });
const firstRecoil = held().rotation.x;
const remoteShot = shots(C)[0];
distant.update(0.02, [{ player: A.c.player, pose: av()?.pose, arm: av()?.pose.arm, hand }], camera.position, false);
let flash = false;
distantScene.traverse((o) => { flash ||= o.name === 'revolver-muzzle-flash' && o.visible; });
check(hit?.hit?.kind === 'avatar' && hit.hit.id === B.c.seat()?.entity.id && B.c.health(`player:${B.c.player}`)?.hp === 100 - w.damage.points &&
  left(A) === 5 && JSON.stringify(remoteShot) === JSON.stringify(hit), 'a revolver ray hits through the host, spends a round and is seen nearby');
check(firstRecoil < before - 0.18 && flash, 'an accepted shot visibly kicks the held model and flashes for the observer');

for (let i = 0; i < 80 && left(A) !== 0; i++) { fire(A); fire(A); tick(); }
const six = shots(A), spent = six.at(-1)?.tick;
check(six.length === 6 && left(A) === 0 && reloading(A) && !reloading(C) &&
  six.every((s, i) => i === 0 || s.tick - six[i - 1].tick >= 6), 'bunched requests spend exactly six rounds, then only the owner sees an empty, reloading drum');
fire(C, 0);
fire(A, Math.PI, 2);
// (bare hands' blow lands once its windup is over)
for (let i = 0; i < 4; i++) tick();
check(shots(C, C.c.player).length === 1 && left(C) === 5 && left(B) === undefined &&
  left(A) === 0 && A.c.eventsSince(spent).some((e) => e.kind === 'swing' && e.weapon === 'fists' && e.player === A.c.player),
  'the reload neither consumes another player’s rounds nor prevents switching to bare hands');

const resumed = () => shots(A).find((s) => s.tick > spent);
for (let i = 0; i < 70 && !resumed(); i++) { fire(A); tick(); }
const pause = (resumed()?.tick - spent) * STEP;
check(pause >= w.magazine.reload - 1e-8 && pause <= w.magazine.reload + STEP + 1e-8 && left(A) === 5,
  `the seventh accepted shot waits for the full reload (${pause.toFixed(2)} s), then the next drum starts with five left`);

process.exitCode = checks.every(Boolean) ? 0 : 1;
