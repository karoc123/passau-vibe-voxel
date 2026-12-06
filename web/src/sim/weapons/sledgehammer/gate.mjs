import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';
console.log('PLAN 6');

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
// (with walls and water, open everywhere: the ground a body is knocked over)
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
const S = add('hammerer', 0, 0, 'sledgehammer'), T = add('hit', 0, 2), O = add('observer', 4, 4);
const X = add('axeman', 30, 0, 'axe'), V = add('hit by the axe', 30, 2);
const H = add('held hammerer', 60, 0, 'sledgehammer');
tick(4);
const w = weaponById('sledgehammer'), blades = ['katana', 'crowbar', 'bat', 'axe', 'knife'].map(weaponById);
check(w?.kit === 'secondary' && S.kit()?.held[1] === 'sledgehammer' && blades.every((b) => b.rate > w.rate && b.damage.points < w.damage.points),
  `the sledgehammer is carried in the secondary slot (key 2): slower (${w.rate}/s) and harder (${w.damage.points}) than every other blade`);
const start = sim.tick, swing = (c, h = 0) => c.send({ kind: 'fire', slot: 2, h, pitch: 0 });
const swings = (c, p, since = start) => c.eventsSince(since).filter((e) => e.kind === 'swing' && e.player === p.player);
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;
const at = (c) => { const p = sim.players.get(c.player)?.walk?.pose; return p && { x: p.x, z: p.z }; };
// (a blow lands its windup after the pull)
const LAND = 1 + Math.ceil(Math.max(w.swing.windup, weaponById('axe').swing.windup) / STEP);

const t0 = at(T), v0 = at(V);
swing(S); swing(X);
tick(LAND + 2);
const hit = swings(S, S)[0], axed = swings(X, X)[0];
const thrown = Math.hypot(at(T).x - t0.x, at(T).z - t0.z), shoved = Math.hypot(at(V).x - v0.x, at(V).z - v0.z);
check(hit?.weapon === 'sledgehammer' && hit.hits.length === 1 && hit.hits[0].id === T.seat()?.entity.id && hp(T) === 100 - w.damage.points &&
  (hit.tick - start) * STEP >= w.swing.windup - 1e-8 && JSON.stringify(swings(O, S)) === JSON.stringify(swings(S, S)),
  `a blow at 2 m lands after its ${w.swing.windup} s windup for ${w.damage.points}, seen nearby`);
check(axed?.hits.length === 1 && thrown > w.swing.knock - 0.3 && at(T).z > t0.z && thrown > 2 * shoved,
  `it knocks the body hit ${thrown.toFixed(2)} m back, away from the blow (the axe ${shoved.toFixed(2)} m)`);
const seenAt = O.traffic.avatars.find((a) => a.player === T.player)?.pose;
check(seenAt && seenAt.z > t0.z + 3 && T.eventsSince(start).some((e) => e.kind === 'back' && e.player === T.player), 'the body hit is told it was thrown back, and another page sees it there');

// the trigger held (a command each tick) for 3 s: its rate, no more
const held = sim.tick;
for (let i = 0; i < Math.round(3 / STEP); i++) { swing(H, Math.PI); tick(); }
const blows = swings(H, H, held), gap = Math.min(...blows.slice(1).map((b, i) => b.tick - blows[i].tick)) * STEP;
check(blows.length >= 3 * w.rate - 1 && blows.length <= 3 * w.rate + 1 && gap >= 1 / w.rate - 0.1 - STEP,
  `a held trigger brings it down ${blows.length} times in 3 s, at least ${gap.toFixed(2)} s apart`);

const camera = new THREE.PerspectiveCamera(), hand = new THREE.Group(), own = new WeaponsView(new THREE.Scene(), S), seen = new WeaponsView(new THREE.Scene(), O);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
own.drawHeld(capture, camera, 'sledgehammer', 0);
const av = O.traffic.avatars.find((a) => a.player === S.player);
seen.update(0, [{ player: S.player, pose: av?.pose, arm: av?.pose.arm, hand }], camera.position, false);
const body = (o) => o?.getObjectByName('sledgehammer-body')?.geometry;
check(body(capture.scene) && body(capture.scene) === body(hand) && body(hand).userData.parts >= 8, 'the sledgehammer is one detailed model, the same in hand and for a nearby observer');

process.exitCode = checks.every(Boolean) ? 0 : 1;
