import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 15');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { decodeLog } = await imp('src/world/log-wire.ts');
// (the world log's entries a snapshot carries)
const entries = (log) => (log ? decodeLog(log).reduce((n, m) => n + m.entries.length, 0) : 0);
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { flight } = await imp('src/sim/weapons/projectile.ts');
const { BOLT_SECONDS } = await imp('src/sim/weapons/crossbow/crossbow.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { crossbowView } = await imp('src/view/weapons/crossbow/crossbow-view.ts');
const { incoming } = await imp('src/client/incoming.ts');

const checks = [];
const check = (ok, text) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`); };
const G = 6, X = 12, WALL = 38;
const { dir, data } = await synthData({ size: [256, 256], ground: () => G, surface: () => 'grass',
  boxes: [
    { x0: WALL, x1: WALL + 1, z0: 46, z1: 54, y0: G, y1: G + 9, mat: 'wall' },
    // The guard can hear the shooter through this wall, but cannot see any of the players.
    { x0: 0, x1: 128, z0: 12, z1: 13, y0: G, y1: G + 10, mat: 'wall' },
  ] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 200 }, data);
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), all = [];
let edits = 0;
const walk = (c, x, z, y = G, arm) => c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y, z, h: Math.PI / 2, moving: false, arm } } });
const add = (name, x, z, y = G, arm) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  const take = link.onSnapshot;
  link.onSnapshot = (s) => { edits += entries(s.log); take(s); };
  c.send({ kind: 'view', view: { focus: { x, z } } });
  walk(c, x, z, y, arm);
  if (arm) c.send({ kind: 'request', request: { kind: 'arm', weapon: arm } });
  all.push({ c, link });
  return c;
};
const tick = async (n = 1, before = () => {}) => {
  for (let i = 0; i < n; i++) {
    before(i);
    for (const { c } of all) c.update(STEP);
    host.update(STEP);
    for (const { link } of all) link.deliver();
    await new Promise((ok) => setImmediate(ok));
  }
};
const weapon = weaponById('crossbow');
check(weapon?.kit === 'primary' && weapon.cycle, 'the crossbow is carried as a primary (key 1) and spanned after each bolt');

try {
  const A = add('shooter', X, 20, G, 'crossbow'), B = add('first target', 32, 20), behind = add('behind target', 36, 20);
  const W = add('wall shooter', X, 50, G, 'crossbow'), H = add('behind wall', 45, 50), O = add('observer', 19, 16);
  const N = add('unled shooter', X, 90, G, 'crossbow'), U = add('unled runner', 42, 90);
  const L = add('leading shooter', X, 120, G, 'crossbow'), R = add('led runner', 42, 120);
  const E = add('high shooter', X, 158, 52, 'crossbow');
  const g = host.sim.addNpc({ x: 8, y: G, z: 8 }, 0, { kind: 'guard', x: 8, z: 8, h: Math.PI });
  const guard = host.sim.npcs.all.get(g).brain;
  const fire = (c, h = Math.PI / 2, pitch = 0, slot = 1) => c.send({ kind: 'fire', slot, h, pitch });
  const events = (c, p, since) => c.eventsSince(since).filter((e) => 'weapon' in e && e.weapon === 'crossbow' && e.player === p.player);
  const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;
  const exact = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  await tick(28);
  const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene(), hand = new THREE.Group();
  const viewed = new WeaponsView(scene, O), held = new WeaponsView(new THREE.Scene(), A);
  const fakeRenderer = { autoClear: true, setRenderTarget() {}, clearDepth() {}, render(s) { this.scene = s; } };
  const carried = () => {
    const a = O.traffic.avatars.find((x) => x.player === A.player);
    return a ? [{ player: a.player, pose: a.pose, arm: a.pose.arm, hand }] : [];
  };
  viewed.update(0, carried(), camera.position, false);
  held.drawHeld(fakeRenderer, camera, 'crossbow', 0);
  const ownModel = fakeRenderer.scene.getObjectByName('crossbow-stock-and-limbs'), theirModel = hand.getObjectByName('crossbow-stock-and-limbs');
  check(ownModel && theirModel && new THREE.Box3().setFromObject(theirModel).getSize(new THREE.Vector3()).x > 0.9,
    'the stock, limbs and string are drawn in the held and carried model');

  const start = host.sim.tick;
  fire(A); fire(W, Math.PI / 2, 0.085);
  await tick(2);
  const launch = events(A, A, start)[0], wallLaunch = events(W, W, start)[0];
  const visible = () => {
    const bolts = [];
    scene.traverse((o) => { if (o.name === 'crossbow-bolt' && o.visible) bolts.push(o); });
    return bolts;
  };
  viewed.update(0.20, carried(), camera.position, false);
  const expected = launch && flight(launch.at, launch.v, 0.20), visibleBolt = visible().find((o) => Math.abs(o.position.z - 20) < 0.05);
  check(launch?.kind === 'launch' && visibleBolt && visibleBolt.position.distanceTo(expected) < 0.01 &&
    launch.at.y - visibleBolt.position.y > 0.18 && hp(B) === 100, 'an observer sees a falling bolt in flight before it can hit');
  await tick(17);
  const landed = events(A, A, start).find((e) => e.kind === 'projectileEnd');
  const wall = events(W, W, start).find((e) => e.kind === 'projectileEnd');
  check(landed?.projectile === launch?.projectile && landed?.hit?.id === B.seat().entity.id && landed.tick - launch.tick >= 10 &&
    landed.at.x > 31.7 && landed.at.x < 32 && hp(B) === 100 - weapon.damage.points && hp(behind) === 100,
    `the first body stops the bolt after ${((landed?.tick - launch?.tick) * STEP).toFixed(2)} s and takes direct damage`);
  check(wall?.projectile === wallLaunch?.projectile && wall?.hit === 'world' && Math.abs(wall.at.x - WALL) < 0.02 && hp(H) === 100 &&
    O.eventsSince(start).every((e) => e.kind !== 'blast') && edits === 0, 'a voxel wall stops the bolt without any blast, crater or damage behind cover');
  check(exact(events(O, A, start), events(A, A, start)) &&
    incoming(landed, { player: B.player, body: B.seat().entity, at: landed.at })?.from.x === launch.at.x &&
    !incoming(landed, { player: behind.player, body: behind.seat().entity, at: landed.at }),
    'nearby clients see the same endpoints and the actual victim sees the hit direction');
  viewed.update(0.01, carried(), camera.position, false);
  check(!visible().some((o) => Math.abs(o.position.z - 20) < 0.05) &&
    visible().some((o) => Math.abs(o.position.x - WALL) < 0.02 && Math.abs(o.position.z - 50) < 0.05),
    'the bolt disappears on the body and briefly stays visibly lodged at the wall');
  viewed.update(0.4, carried(), camera.position, false);
  check(!visible().length && guard.state === 'post' && guard.cue === null, 'the wall bolt expires and the shot does not alert a nearby guard');
  A.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
  await tick();
  fire(A, Math.PI / 2, 0, 1);
  await tick(3);
  check(guard.state !== 'post' || guard.cue !== null, 'an ordinary gunshot in the same place does alert that guard');

  const travel = 30 * BOLT_SECONDS / weapon.range, run = 4;
  const moveStart = host.sim.tick;
  fire(N, Math.PI / 2, 0.073);
  fire(L, Math.atan2(30, run * travel), 0.073);
  await tick(32, (i) => {
    for (const [c, z] of [[U, 90], [R, 120]]) {
      c.send({ kind: 'seatInput', role: 'walker', input: { x: 42, y: G, z: z + run * (i + 1) * STEP, h: 0, moving: true } });
    }
  });
  const miss = events(N, N, moveStart).find((e) => e.kind === 'projectileEnd');
  const lead = events(L, L, moveStart).find((e) => e.kind === 'projectileEnd');
  check(miss?.hit === 'world' && hp(U) === 100 && lead?.hit?.id === R.seat().entity.id && hp(R) === 100 - weapon.damage.points,
    'leading a moving target hits, while firing at its original position misses');

  const cycleStart = host.sim.tick, cycleTicks = Math.round(1 / (weapon.rate * STEP));
  fire(E, Math.PI / 2, 0.6);
  await tick();
  const long = events(E, E, cycleStart).find((e) => e.kind === 'launch');
  for (let i = 1; i < cycleTicks; i++) { fire(E, Math.PI / 2, 0.6); fire(E, Math.PI / 2, 0.6); await tick(); }
  check(events(E, E, cycleStart).length === 1, 'repeated commands cannot shorten the crossbow cycle');
  walk(E, WALL - 2, 50, G, 'crossbow');
  fire(E); fire(E);
  await tick(4);
  const two = events(E, E, cycleStart).filter((e) => e.kind === 'launch'), short = two[1];
  const shortEnd = events(E, E, cycleStart).find((e) => e.kind === 'projectileEnd');
  check(two.length === 2 && short?.tick - long?.tick === cycleTicks && shortEnd?.projectile === short.projectile && shortEnd.hit === 'world',
    'the next bolt is allowed after the full cycle and can hit before the previous bolt');
  const orderView = crossbowView();
  orderView.event(long, false);
  orderView.event(short, false);
  orderView.event(shortEnd, false);
  orderView.update(0.5, camera.position);
  check(orderView.group.children.filter((o) => o.visible).length === 1 && orderView.group.children.find((o) => o.visible).position.z > 150,
    'the newer impact removes only its own bolt');
  orderView.update(BOLT_SECONDS, camera.position);
  check(orderView.group.children.every((o) => !o.visible), 'the renderer also expires a bolt if its end leaves interest');
  await tick(90);
  const expiry = events(E, E, cycleStart).find((e) => e.kind === 'projectileEnd' && e.projectile === long?.projectile);
  check(expiry?.hit === null && (expiry.tick - long.tick) * STEP >= BOLT_SECONDS - 2 * STEP &&
    (expiry.tick - long.tick) * STEP <= BOLT_SECONDS + STEP && Math.hypot(expiry.at.x - long.at.x, expiry.at.z - long.at.z) <= weapon.range + 0.02,
    'a high bolt expires in the air within its finite time and reach');
} finally { host.dispose(); }
process.exitCode = checks.every(Boolean) ? 0 : 1;
