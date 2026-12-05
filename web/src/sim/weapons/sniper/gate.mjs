import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 10');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById, CARRIED } = await imp('src/sim/weapons/index.ts');
const { flight } = await imp('src/sim/weapons/projectile.ts');
const { BULLET_SECONDS } = await imp('src/sim/weapons/sniper/sniper.ts');
const { EYE, CHEST } = await imp('src/sim/figure.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { WALK_FOV } = await imp('src/nav/foot.ts');
const { Glide } = await imp('src/nav/glide.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

const checks = [];
const check = (ok, text) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`); };
const G = 6, X = 12, FAR = 150;
const { dir, data } = await synthData({ size: [256, 256], ground: () => G, surface: () => 'grass',
  // The guard can hear the shooter through this wall, but cannot see any of the players.
  boxes: [{ x0: 0, x1: 128, z0: 12, z1: 13, y0: G, y1: G + 10, mat: 'wall' }] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 200 }, data);
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), all = [];
const add = (name, x, z, arm) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h: Math.PI / 2, moving: false, arm } } });
  if (arm) c.send({ kind: 'request', request: { kind: 'arm', weapon: arm } });
  all.push({ c, link });
  return c;
};
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const { c } of all) c.update(STEP);
    host.update(STEP);
    for (const { link } of all) link.deliver();
    await new Promise((ok) => setImmediate(ok));
  }
};
const weapon = weaponById('sniper');
check(weapon?.kit === 'primary' && weapon.cycle && CARRIED.includes(weapon),
  'the sniper rifle is a primary (key 1), found as loot and offered by the Debug menu, worked by its bolt after each shot');

try {
  const near = add('near shooter', X, 20, 'sniper'), N = add('near target', X + 20, 20);
  const body = add('body shooter', X, 40, 'sniper'), B = add('body target', X + 20, 40);
  const far = add('far shooter', X, 60, 'sniper'), F = add('far target', X + FAR, 60);
  const held = add('holdover shooter', X, 80, 'sniper'), H = add('holdover target', X + FAR, 80);
  const O = add('observer', X + 6, 16), R = add('revolver', X, 100, 'revolver');
  const g = host.sim.addNpc({ x: 8, y: G, z: 8 }, 0, { kind: 'guard', x: 8, z: 8, h: Math.PI });
  const guard = host.sim.npcs.all.get(g).brain;
  const fire = (c, pitch = 0) => c.send({ kind: 'fire', slot: 1, h: Math.PI / 2, pitch });
  const events = (c, p, since) => c.eventsSince(since).filter((e) => 'weapon' in e && e.weapon === 'sniper' && e.player === p.player);
  const end = (c, since) => events(c, c, since).find((e) => e.kind === 'projectileEnd');
  const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;
  await tick(28);

  // the scope, as the page's player looks through it
  const camera = new THREE.PerspectiveCamera(), arms = new Arms(), fov = () => arms.fov(WALK_FOV);
  arms.update(0, near, 0, 0, camera);
  arms.select(1);
  const steps = [fov()];
  for (let i = 0; i < 3; i++) { arms.scope(); steps.push(fov()); }
  const mag = (f) => Math.tan(WALK_FOV * Math.PI / 360) / Math.tan(f * Math.PI / 360);
  check(steps[0] === WALK_FOV && Math.abs(mag(steps[1]) - 4) < 1e-6 && Math.abs(mag(steps[2]) - 8) < 1e-6 && steps[3] === WALK_FOV,
    `the right button steps the scope through two zoom levels and back (fov ${steps.map((f) => f.toFixed(1)).join(' > ')})`);
  // the page's camera on foot (nav/glide.ts, as nav/foot.ts places it each frame) takes each step's field of view within
  // three quarters of a second, the glide in from the map long over: the scope once stepped but the camera kept its own
  const glide = new Glide(camera), pos = new THREE.Vector3(), q = new THREE.Quaternion();
  camera.fov = WALK_FOV;
  glide.start(300);
  const frames = (n) => { for (let i = 0; i < n; i++) glide.place(pos, q, fov(), 1 / 60); };
  const glide0 = performance.now();
  while (performance.now() - glide0 < 320) frames(1);
  const seenMag = [];
  for (let i = 0; i < 3; i++) { arms.scope(); frames(45); seenMag.push(mag(camera.fov)); }
  check(Math.abs(seenMag[0] / 4 - 1) < 0.03 && Math.abs(seenMag[1] / 8 - 1) < 0.03 && Math.abs(seenMag[2] - 1) < 0.03,
    `the camera on foot zooms with it: first right click ${seenMag[0].toFixed(2)}x, second ${seenMag[1].toFixed(2)}x, third out of the scope ${seenMag[2].toFixed(2)}x`);
  arms.scope();
  arms.select(2);
  const away = fov();
  arms.select(1);
  const pistol = new Arms();
  pistol.update(0, R, 0, 0, camera);
  pistol.select(1);
  pistol.scope();
  check(away === WALK_FOV && fov() === WALK_FOV && pistol.weapon?.id === 'revolver' && pistol.fov(WALK_FOV) === WALK_FOV,
    'another slot in hand drops the scope, and a weapon without one does not zoom');

  // close up the bullet goes where the crosshair is: level from the eyes into a head 20 m off
  const scene = new THREE.Scene(), seen = new WeaponsView(scene, O);
  let start = host.sim.tick;
  fire(near);
  await tick(1);
  const launch = events(near, near, start).find((e) => e.kind === 'launch');
  seen.update(0.03, [], camera.position, false);
  const expected = launch && flight(launch.at, launch.v, 0.03);
  let streak = null;
  scene.traverse((o) => { if (o.name === 'sniper-tracer' && o.visible) streak = o; });
  check(launch && streak && streak.position.distanceTo(expected) < 0.01 && JSON.stringify(events(O, near, start)) === JSON.stringify(events(near, near, start)),
    'a nearby player is sent the same shot and sees the bullet in flight on its path');
  await tick(5);
  check(end(near, start)?.hit?.id === N.seat()?.entity.id && hp(N) === 0, 'one hit in the head 20 m off fells a player at full health');
  check(guard.state !== 'post' || guard.cue !== null, 'the shot is heard: a guard behind a wall comes to look');

  // a body needs two
  const chest = Math.atan2(CHEST - EYE, 20);
  start = host.sim.tick;
  fire(body, chest);
  await tick(4);
  const first = hp(B);
  for (let i = 0; i < Math.ceil(1 / (weapon.rate * STEP)) + 4; i++) { fire(body, chest); await tick(); }
  const shots = events(body, body, start).filter((e) => e.kind === 'projectileEnd' && e.hit?.id === B.seat()?.entity.id);
  check(first === 100 - weapon.damage.points && first > 0 && shots.length === 2 && hp(B) === 0,
    `a body hit leaves ${first} of 100, the second fells (bunched commands fired ${shots.length}, one a cycle)`);

  // at range the bullet falls: level at a head 150 m off it lands in the body, by its drop; held over by that, the head
  const drop = 0.5 * 9.81 * (FAR / (weapon.range / BULLET_SECONDS)) ** 2;
  start = host.sim.tick;
  fire(far);
  fire(held, Math.atan2(drop, FAR));
  await tick(16);
  const low = end(far, start), high = end(held, start), fell = low && low.from.y - low.at.y;
  check(low?.hit?.id === F.seat()?.entity.id && Math.abs(fell - drop) < 0.06 && drop > 0.5 && hp(F) === 100 - weapon.damage.points,
    `level at a head ${FAR} m off the bullet has fallen ${fell?.toFixed(2)} m (${drop.toFixed(2)} expected) and hits the body`);
  check(high?.hit?.id === H.seat()?.entity.id && hp(H) === 0, `held over by its drop at ${FAR} m it hits the head and fells`);
} finally { host.dispose(); }
process.exitCode = checks.every(Boolean) ? 0 : 1;
