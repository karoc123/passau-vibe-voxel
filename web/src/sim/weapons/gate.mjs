// Every weapon is seen to fire (view/weapons/weapon-view.ts FireSign, drawn by weapons-view.ts and muzzle-flash.ts),
// all of them in one run through a real host on a synthetic world (open ground). For each weapon of the lists
// (sim/weapons/index.ts, view/weapons/index.ts): it has a view and declares its sign; a muzzle lies on its model's
// front; fired by a player on foot through the page's arms, its flash shows on the player's own page where the gun in
// their hand is seen (first person), and on another page at the gun in their figure's hand (third person), with a
// tracer where it fires bullets; a weapon without a muzzle shows its swing (the weapon in the figure's hand moves),
// its throw (the hand's throw, and what it threw drawn) or its pour (drawn) instead. Every vehicle's gun (a seat's mount) shows its flash at the
// mount on another page, a dropped bomb its fall; every gun at a passenger's seat is drawn turned with its gunner's
// aim (view/mount-guns.ts) and its shot flashes at the muzzle as drawn.
// usage (in web/): node src/sim/weapons/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink } from '../../../tools/lib.mjs';
console.log('PLAN 28');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById, CARRIED } = await imp('src/sim/weapons/index.ts');
const { KIT_SLOTS } = await imp('src/sim/contract/snapshot.ts');
const { SEATS } = await imp('src/sim/seats.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { WEAPON_VIEWS } = await imp('src/view/weapons/index.ts');
const { MountGuns, gunLooks } = await imp('src/view/mount-guns.ts');
const { laid } = await imp('src/sim/seats.ts');
const { aimDir } = await imp('src/sim/weapons/weapon.ts');
const { hoseEnd } = await imp('src/sim/hose.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), sim = new WorldSim(traffic());
const ground = { surface: () => 0, support: () => 0, raycast: () => Infinity };
sim.setWorld(ground, null, ground);
const server = new SimServer(sim, null, { nodes: () => [], ready: async () => () => {} });
const all = [];
const add = (name, x, z, h = 0) => {
  const link = sessionLink(server.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h, moving: false } } });
  all.push({ c, link });
  return c;
};
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const p of all) p.c.update(STEP);
    server.update(STEP);
    for (const p of all) p.link.deliver();
  }
};
// (visible meshes of a scene by name; a scene's visible meshes, points and lines in all)
const named = (scene, name) => { const out = []; scene.traverse((o) => { if (o.visible && o.name === name && o.parent?.visible !== false) out.push(o); }); return out; };
const shown = (root) => { let n = 0; root.traverseVisible((o) => { if ((o.isMesh || o.isPoints) && !(o.isInstancedMesh && o.count === 0)) n++; }); return n; };

const views = WEAPON_VIEWS.map((make) => make()), ids = views.map((v) => v.id);
const mountIds = [...Object.values(SEATS.car), ...Object.values(SEATS.craft)].flat().map((s) => s.mount?.weapon).filter(Boolean);
check([...CARRIED.map((w) => w.id), 'fists', ...mountIds].every((id) => ids.includes(id)) && new Set(ids).size === ids.length &&
  views.every((v) => weaponById(v.id) && v.fire && ('muzzle' in v.fire || v.fire.by)),
  `every weapon (${ids.length}) has a view declaring how it is seen to fire`);

// a muzzle on its model: inside its box (3 cm spare), at its front
const onModel = (v) => {
  if (!('muzzle' in v.fire) || !v.model) return true;
  const box = new THREE.Box3().setFromObject(v.model()).expandByScalar(0.03), p = new THREE.Vector3(...v.fire.muzzle);
  return box.containsPoint(p) && p.z >= box.max.z - 0.09;
};
const off = views.filter((v) => !onModel(v)).map((v) => v.id);
check(off.length === 0, `every muzzle is at its model's front (off: ${off.join(', ') || 'none'})`);

// on foot: each weapon of a kit fired by a shooter facing +x (each on a row of their own, out of the others' fire), seen on their own page and on an observer's beside them;
// the hose too, pulled off a fire engine parked behind them
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 1000);
const rows = [];
let n = 0;
for (const v of views) {
  const w = weaponById(v.id);
  if (!w?.kit && v.id !== 'hose') continue;
  const z0 = 60 * n++, x0 = 0, slot = w.kit ? KIT_SLOTS.indexOf(w.kit) + 1 : 3;
  const A = add(`shooter-${v.id}`, x0, z0, Math.PI / 2), O = add(`observer-${v.id}`, x0 + 3, z0 + 4, Math.PI);
  A.send({ kind: 'request', request: { kind: 'walk', pose: { x: x0, y: 0, z: z0, h: Math.PI / 2, moving: false, arm: v.id } } });
  if (v.id === 'hose') {
    // (its end 1.5 m behind the shooter, the engine beyond)
    const off = hoseEnd({ vt: 'fireEngine', bus: false }, { x: 0, y: 0, z: 0, h: Math.PI / 2 }), x = x0 - 1.5 - off.x, z = z0 - off.z;
    sim.traffic.detachedCars.push({ kind: 'car', id: 900 + n, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1,
      len: 8, bus: false, vt: 'fireEngine', col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null,
      geo: { px: 0, py: 0, cx: x, cy: z, z: 0, fx: 0, fy: 1 }, detachedPose: { x, y: 0, z, h: Math.PI / 2, pitch: 0, roll: 0 } });
    tick(2);
    A.send({ kind: 'hose' });
  } else if (v.id !== 'fists') A.send({ kind: 'request', request: { kind: 'arm', weapon: v.id } });
  tick(4);
  const ownScene = new THREE.Scene(), seenScene = new THREE.Scene(), own = new WeaponsView(ownScene, A), seen = new WeaponsView(seenScene, O);
  camera.position.set(x0, 1.6, z0);
  camera.lookAt(x0 + 10, 1.6, z0);
  camera.updateMatrixWorld(true);
  // the shooter's figure as the observer's page draws it: its hand at the shooter's right, chest high
  const hand = new THREE.Group();
  hand.position.set(x0 + 0.2, 1.3, z0 + 0.25);
  hand.rotation.y = Math.PI / 2;
  seenScene.add(hand);
  const figure = () => { const a = O.traffic.avatars.find((q) => q.player === A.player); return [{ player: A.player, pose: a?.pose, arm: a?.pose.arm, hand }]; };
  seen.update(0, figure(), camera.position, false);
  const carried = hand.children[0], pivot = () => carried?.children[0] && JSON.stringify([carried.children[0].position.toArray(), carried.children[0].rotation.toArray()]);
  const rest = pivot(), before = shown(seen.views.get(v.id).group);
  const arms = new Arms();
  arms.view = own;
  arms.update(0, A, Math.PI / 2, 0, camera);
  arms.select(slot);
  arms.pull();
  arms.update(STEP, A, Math.PI / 2, 0, camera);
  // (the own flash as soon as the trigger goes, or with the host's word for a cycling weapon)
  let ownFlash = named(ownScene, `${v.id}-muzzle-flash`)[0]?.position.clone();
  let theirFlash = null, tracer = false, moved = false, drawn = 0;
  for (let i = 0; i < 1 + Math.ceil((w.swing?.windup ?? 0) / STEP) + 2; i++) {
    tick();
    own.update(STEP / 4, [], camera.position, false, { weapon: v.id, camera });
    seen.update(STEP / 4, figure(), camera.position, false);
    ownFlash ??= named(ownScene, `${v.id}-muzzle-flash`)[0]?.position.clone();
    theirFlash ??= named(seenScene, `${v.id}-muzzle-flash`)[0]?.position.clone();
    tracer ||= named(seenScene, `${v.id}-tracer`).length > 0;
    for (let k = 0; k < 6; k++) {
      seen.update(0.03, figure(), camera.position, false);
      moved ||= !!carried && pivot() !== rest;
      drawn = Math.max(drawn, shown(seen.views.get(v.id).group) - before);
    }
  }
  const sign = v.fire;
  let ok, why;
  if ('muzzle' in sign) {
    // first person: where the gun in the hand's muzzle is seen (the held camera's view at rest), within 4 % of the screen
    own.drawHeld({ autoClear: true, setRenderTarget() {}, clearDepth() {}, render() {} }, camera, v.id, 0);
    const held = own.held.get(v.id), H = own.heldCamera;
    held.position.set(0, 0, 0); held.rotation.set(0, 0, 0);
    held.updateWorldMatrix(true, false);
    const want = held.localToWorld(new THREE.Vector3(...sign.muzzle)).project(H);
    const got = ownFlash?.clone().project(camera);
    const firstPerson = !!got && Math.hypot(got.x - want.x, got.y - want.y) < 0.08;
    // third person: at the gun in the figure's hand
    carried?.updateWorldMatrix(true, false);
    const at = carried?.localToWorld(new THREE.Vector3(...sign.muzzle));
    const thirdPerson = !!theirFlash && !!at && theirFlash.distanceTo(at) < 0.2;
    ok = firstPerson && thirdPerson && (!sign.tracer || tracer);
    why = `${sign.flash} flash, own ${firstPerson ? 'at the held muzzle' : `off (${got ? `${got.x.toFixed(2)},${got.y.toFixed(2)} for ${want.x.toFixed(2)},${want.y.toFixed(2)}` : 'none'})`}, another's ${thirdPerson ? 'at the figure\'s muzzle' : `off (${theirFlash ? theirFlash.distanceTo(at).toFixed(2) + ' m' : 'none'})`}${sign.tracer ? `, tracer ${tracer ? 'drawn' : 'none'}` : ''}`;
  } else if (sign.by === 'swing') { ok = moved; why = `swing ${moved ? 'seen in the figure\'s hand' : 'not seen'}`; }
  else if (sign.by === 'throw') { ok = drawn > 0 && moved; why = `throw ${moved ? 'seen in the figure\'s hand' : 'not seen in the hand'}, ${drawn > 0 ? 'what it threw drawn' : 'nothing drawn'}`; }
  else { ok = drawn > 0; why = `${sign.by} ${drawn > 0 ? `drawn (${drawn} more shown)` : 'not drawn'}`; }
  rows.push({ id: v.id, ok, why });
}
for (const r of rows) check(r.ok, `${r.id} fired on foot: ${r.why}`);

// mounted: every vehicle's gun, its shot as another page is sent it, flashes at the mount (a bomb: seen falling)
const mounts = new Map();
for (const s of [...Object.values(SEATS.car), ...Object.values(SEATS.craft)].flat()) if (s.mount) mounts.set(s.mount.weapon, s.mount);
const mounted = [];
for (const [id, mount] of mounts) {
  const v = views.find((q) => q.id === id), w = weaponById(id), events = [];
  const cli = { player: 'observer', tick: 0, eventsSince: (since) => events.filter((e) => e.tick > since), send() {} };
  const scene = new THREE.Scene(), seen = new WeaponsView(scene, cli);
  const at = { x: 5, y: 3, z: 5 }, dir = { x: 0, y: 0, z: 1 };
  if (w.drops || v.fire.by === 'drop' || (w.fire({ voxels: null, bodies: () => [], along() {} }, at, dir).kind === 'projectile'))
    events.push({ tick: 1, kind: 'launch', weapon: id, player: 'gunner', projectile: 1, mounted: true, at, v: { x: 0, y: 0, z: 30 } });
  else events.push({ tick: 1, kind: 'shot', weapon: id, player: 'gunner', mounted: true, at, to: { x: 5, y: 3, z: 60 }, hit: null });
  const before = shown(scene);
  cli.tick = 1;
  seen.update(0.01, [], new THREE.Vector3(0, 2, 0), false);
  const f = named(scene, `${id}-muzzle-flash`)[0];
  const ok = 'muzzle' in v.fire ? !!f && f.position.distanceTo(new THREE.Vector3(at.x, at.y, at.z)) < 0.15 : shown(scene) > before;
  mounted.push(`${id} ${ok ? 'seen' : 'NOT seen'} (${mount.nose ? 'nose' : 'mount'})`);
  if (!ok) fail.push(id);
}
check(mounted.length >= 3 && mounted.every((m) => !m.includes('NOT')), `every vehicle's gun is seen to fire at its mount: ${mounted.join(', ')}`);


// turned: every vehicle with a gun at a passenger's seat (a mount whose weapon is seen by its muzzle) draws that gun
// turned and lifted by its gunner's aim, held at the mount's stops, and its shot flashes at the muzzle as drawn, the
// tracer from there
const turned = [];
const vehicleTypes = [...Object.keys(SEATS.car).map((t) => ['car', t]), ...Object.keys(SEATS.craft).map((t) => ['craft', t])];
let vid = 0;
for (const [kind, type] of vehicleTypes) {
  const list = kind === 'car' ? SEATS.car[type] : SEATS.craft[type];
  for (const s of list) {
    if (s.role !== 'passenger' || !s.mount) continue;
    const v = views.find((q) => q.id === s.mount.weapon);
    if (!('muzzle' in v.fire)) continue;
    const m = s.mount, name = `${type}'s ${m.weapon} (seat ${s.index})`, look = gunLooks(kind, type).find((g) => g.seat === s.index);
    if (!look) { turned.push(`${name} NOT drawn`); continue; }
    // the vehicle drawn at a pose of its own (not the world's axes, or a turn the wrong way round would pass)
    const guns = new MountGuns(), id = ++vid, h = 0.7, pos = new THREE.Vector3(10, 2, -4), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h);
    const drawn = [{ kind, id, type, pos, q, along: 1 }];
    let worst = 0, far = 0;
    const at = new THREE.Vector3(), dir = new THREE.Vector3(), mountAt = new THREE.Vector3(m.at.x, m.at.y, m.at.z).applyQuaternion(q).add(pos);
    for (const [yaw, pitch] of [[0, 0], [0.9, 0.3], [-2.5, -0.1], [m.arc * 0.5, m.pitch[1] + 0.5], [-m.arc - 0.5, m.pitch[0] - 0.5]]) {
      const [y, p] = laid(m, yaw, pitch);
      guns.update(drawn, [[kind, id, 'gunner', s.index, [y, p]]]);
      if (!guns.muzzleOf('gunner', at, dir)) { worst = Infinity; break; }
      const want = aimDir(h + m.yaw + y, p);
      worst = Math.max(worst, dir.angleTo(new THREE.Vector3(want.x, want.y, want.z)));
      far = Math.max(far, at.distanceTo(mountAt));
    }
    // its shot as another page is sent it, from the mount: the flash and the tracer at the muzzle drawn
    const from = { x: mountAt.x, y: mountAt.y, z: mountAt.z }, w = weaponById(m.weapon);
    const events = [w.fire({ voxels: null, bodies: () => [], along() {} }, from, { x: 0, y: 0, z: 1 }).kind === 'projectile'
      ? { tick: 1, kind: 'launch', weapon: m.weapon, player: 'gunner', projectile: 1, mounted: true, at: from, v: { x: 0, y: 0, z: 30 } }
      : { tick: 1, kind: 'shot', weapon: m.weapon, player: 'gunner', mounted: true, at: from, to: { x: 60, y: 2, z: 60 }, hit: null }];
    const cli = { player: 'observer', tick: 0, eventsSince: (since) => events.filter((e) => e.tick > since), send() {} };
    const scene = new THREE.Scene(), seen = new WeaponsView(scene, cli);
    seen.guns = guns;
    cli.tick = 1;
    guns.muzzleOf('gunner', at, dir);
    seen.update(0.01, [], new THREE.Vector3(0, 2, 0), false);
    const f = named(scene, `${m.weapon}-muzzle-flash`)[0], flashOff = f ? f.position.distanceTo(at) : Infinity;
    const ok = worst < 0.02 && far < 3 && flashOff < 0.15;
    turned.push(`${name} ${ok ? '' : 'NOT '}turned (barrel ${(worst * 180 / Math.PI).toFixed(1)}° off the aim, muzzle ${far.toFixed(1)} m from the mount, flash ${flashOff.toFixed(2)} m from it)`);
  }
}
check(turned.length >= 6 && turned.every((t) => !t.includes('NOT')), `every vehicle's gun turns with its gunner's aim and flashes at its muzzle: ${turned.join('; ')}`);

process.exitCode = fail.length ? 1 : 0;
