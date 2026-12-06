import * as THREE from 'three';
import { imp, sessionLink } from '../../../../tools/lib.mjs';
console.log('PLAN 14');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { decodeLog } = await imp('src/world/log-wire.ts');
// (the world log's entries a snapshot carries)
const entries = (log) => (log ? decodeLog(log).reduce((n, m) => n + m.entries.length, 0) : 0);
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { incoming } = await imp('src/client/incoming.ts');

const checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), sim = new WorldSim(traffic());
const sx = 20, sz = 20;
const world = {
  surface: () => 0, support: () => 0,
  raycast(o, d, max) {
    for (let t = 0; t < max; t += 0.01) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (x > sx - 0.44 && x < sx + 0.44 && z > sz + 0.85 && z < sz + 1.02 && y >= 0 && y <= 2) return t;
    }
    return Infinity;
  },
};
sim.setWorld(world, null, world);
const server = new SimServer(sim, null, { nodes: () => [], ready: async () => () => {} });
server.trackEdits();
const all = [];
let edits = 0;
const add = (name, x, z, arm = 'mg') => {
  const link = sessionLink(server.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  const take = link.onSnapshot;
  link.onSnapshot = (s) => { edits += entries(s.log); take(s); };
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h: 0, moving: false, arm } } });
  if (arm === 'katana') c.send({ kind: 'request', request: { kind: 'arm', weapon: 'katana' } });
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
const S = add('sweeper', sx, sz, 'katana'), L = add('left', sx - 1.06, sz + 1.49), R = add('right', sx + 1.06, sz + 1.49);
const W = add('wall', sx, sz + 1.96), B = add('behind', sx, sz - 1.1), F = add('far', sx + 1.50, sz + 2.45);
const D = add('runner', 36, 24, 'katana'), T = add('forward', 36, 27.1), U = add('runner-side', 37.5, 26.0);
tick(4);
const sword = weaponById('katana');
// (a blow lands its windup after the pull)
const LAND = 1 + Math.ceil(sword.swing.windup / STEP);
check(sword?.kit === 'secondary' && S.kit()?.held[1] === 'katana', 'the katana is carried in the secondary slot (key 2)');
const start = sim.tick, swing = (c, h = 0, pitch = 0) => c.send({ kind: 'fire', slot: 2, h, pitch });
const attacks = (c, player = S.player, since = start) => c.eventsSince(since).filter((e) => e.kind === 'swing' && e.player === player);
const hurt = (c) => c.health(`player:${c.player}`)?.hp ?? 100;
const joined = (...c) => c.map((p) => p.seat()?.entity.id).sort((a, b) => a - b).join(',');
const hitIds = (e) => e?.hits.map((h) => h.id).sort((a, b) => a - b).join(',');

const eye = new THREE.Vector3(sx, 1.3, sz), camera = new THREE.PerspectiveCamera(), hand = new THREE.Group();
camera.position.copy(eye);
const playerView = new WeaponsView(new THREE.Scene(), S), observerView = new WeaponsView(new THREE.Scene(), L);
const capture = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
const held = (view = playerView) => {
  view.drawHeld(capture, camera, 'katana', 0);
  return capture.scene.getObjectByName('katana-pivot');
};
const avatar = () => L.traffic.avatars.find((a) => a.player === S.player);
const show = () => [{ player: S.player, pose: avatar()?.pose, arm: avatar()?.pose.arm, hand }];
observerView.update(0, show(), eye, false);
const carry = hand.getObjectByName('katana-pivot'), idle = held().rotation.y, otherIdle = carry?.rotation.y;
const blade = (o) => o?.getObjectByName('katana-body')?.geometry;
check(carry && blade(carry) && blade(carry) === blade(held()) && blade(carry).userData.parts >= 6 && blade(carry).boundingBox.getSize(new THREE.Vector3()).z > 1.2,
  'both pages draw the same long blade and hilt');

swing(S);
tick(LAND);
const e = attacks(S)[0], seen = attacks(L)[0];
check(e?.style === 'sweep' && hitIds(e) === joined(L, R) && [L, R].every((c) => hurt(c) === 100 - sword.damage.points),
  `a standing sweep hits both exposed targets once (${hitIds(e)})`);
check(JSON.stringify(e) === JSON.stringify(seen) && incoming(seen, { player: L.player, body: L.seat().entity, at: eye })?.hit &&
  [W, B, F, S].every((c) => hurt(c) === 100) && edits === 0, 'walls, rear angle and distance protect, and nearby players see the same swing without a world edit');
playerView.update(0.17, [], eye, false);
observerView.update(0.17, show(), eye, false);
check(Math.abs(held().rotation.y - idle) > 0.45 && Math.abs(carry.rotation.y - otherIdle) > 0.45,
  'an accepted sweep visibly accelerates through the held and nearby carried models');
playerView.update(0.4, [], eye, false);
observerView.update(0.4, show(), eye, false);
// (the held one at rest still sways a little)
check(Math.abs(held().rotation.y - idle) < 0.05 && carry.rotation.y === otherIdle, 'both weapon models settle after the swing');

for (let i = 0; i < 12; i++) { swing(S, Math.PI); tick(); }
check(attacks(S).length === 1, 'repeated commands cannot swing during cooldown');
for (let i = 0; i < 18 && attacks(S).length < 2; i++) { swing(S, Math.PI); tick(); }
check(attacks(S).length === 2, 'the katana is available again after its cooldown');

const runStart = sim.tick, runnerView = new WeaponsView(new THREE.Scene(), D);
D.send({ kind: 'seatInput', role: 'walker', input: { x: 36, y: 0, z: 24.62, h: 0, moving: true, arm: 'katana' } });
tick();
D.send({ kind: 'seatInput', role: 'walker', input: { x: 36, y: 0, z: 25.24, h: 0, moving: true, arm: 'katana' } });
swing(D);
tick(LAND);
const sprint = attacks(D, D.player, runStart)[0];
check(sprint?.style === 'dash' && hitIds(sprint) === joined(T) && hurt(T) === 100 - sword.damage.points && hurt(U) === 100,
  `the host's measured sprint makes one narrow forward strike (${sprint?.style}, ${hitIds(sprint)})`);
runnerView.update(0.10, [], eye, false);
check(held(runnerView).position.z > 0.28, 'the sprint strike extends the blade forward');
runnerView.update(0.13, [], eye, false);
check(held(runnerView).position.z === 0, 'the sprint strike recovers sooner than a sweep');

tick(28);
const stopped = sim.tick;
const pose = sim.players.get(D.player).walk.pose;
D.send({ kind: 'seatInput', role: 'walker', input: { ...pose, moving: true, arm: 'katana' } });
swing(D, Math.PI);
tick(LAND);
check(attacks(D, D.player, stopped)[0]?.style === 'sweep', 'a moving flag alone cannot select the running attack');

tick(24);
D.send({ kind: 'request', request: { kind: 'walk', pose: { x: 31, y: 5, z: 30, h: 0, moving: false, arm: 'katana' } } });
tick();
const airborne = sim.tick;
D.send({ kind: 'seatInput', role: 'walker', input: { x: 31, y: 4.9, z: 30.62, h: 0, moving: true, arm: 'katana' } });
swing(D);
tick(LAND);
check(attacks(D, D.player, airborne)[0]?.style === 'sweep', 'a fast airborne body is not treated as a sprint');

const of = (id, x, y, z) => ({ entity: { kind: 'avatar', id }, x, y, z, h: 0, r: 0.22, l: 0.22, ht: 1.4 });
const bodies = [of(1, 0, 0, 1.2), of(2, 0, 0, 1.9), of(3, -1.0, 2.0, 1.4), of(4, 1.49, 0, 1.95), of(5, -1.7, 0, 2.1)];
const bounds = sword.fire({ voxels: null, bodies: () => bodies }, { x: 0, y: 1.27, z: 0 }, { x: 0, y: 0, z: 1 });
check(bounds.hits.map((h) => h.id).sort().join(',') === '1,4',
  'a body shields the line behind it, elevated and distant bodies are out of range and a reachable edge can be hit');

process.exitCode = checks.every(Boolean) ? 0 : 1;
