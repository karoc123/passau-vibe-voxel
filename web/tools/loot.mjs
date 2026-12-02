// What players find lying about (sim/loot.ts, its taking in sim/world-sim.ts, sim/kit.ts find) through a real host on
// a flat synthetic world with one long footway: at the usual density things lie along the footway on its floor, the
// same ones each time, a page near them is sent them and draws them (view/loot-view.ts), every kind lying flat and
// still on its floor; at density 0 none; walked over, a bandage, a weapon for an empty slot and rounds for a weapon
// held are taken (gone from the host and the page), a weapon whose slot holds another is left, offered, and G swaps
// it, the old one put down there; a spot emptied fills again only once no player is near.
// usage (in web/): node tools/loot.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink } from './lib.mjs';

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { LootView } = await imp('src/view/loot-view.ts');
const { WEAPON_VIEWS } = await imp('src/view/weapons/index.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const Z = 64, traffic = () => ({ roads: [], peds: [{ p: [[10, Z, 0], [1400, Z, 0]], a: 0, b: 1, w: 2 }], ctrls: [] });
const sim = new WorldSim(traffic(), { loot: 1 });
const world = { surface: () => 0, support: () => 0, raycast: () => Infinity };
sim.setWorld(world, null, world);
const server = new SimServer(sim, null, { nodes: () => [], ready: async () => () => {} });
const all = [];
const add = (name, x, z) => {
  const link = sessionLink(server.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h: 0, moving: false } } });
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
// (the player put down at x on the footway's side, 3 m off it: nothing walked over)
const at = (c, x, z = Z + 3) => {
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 0, z, h: 0, moving: false } } });
  tick(2);
};
const lying = () => [...sim.loot.near(400, Z, 1000)];
const A = add('a', 100, Z + 3);
tick(4);

const first = lying(), ids = first.map((s) => `${s.id}:${s.item}`).join();
check(first.length >= 4 && first.every((s) => Math.abs(s.z - Z) < 0.01 && s.y === 0) && A.pickups().length > 0 &&
  A.pickups().every(([, , x, , z]) => Math.hypot(x / 100 - 100, z / 100 - Z) <= 61), `things lie along the footway on its floor (${first.length} near), a page near them is sent those within its reach`);
sim.loot.density = 0;
tick(2);
const none = lying().length, sentNone = A.pickups().length;
sim.loot.density = 1;
tick(2);
check(none === 0 && sentNone === 0 && lying().map((s) => `${s.id}:${s.item}`).join() === ids, 'at density 0 nothing lies about; back at 1 the same things again');

const scene = new THREE.Scene(), view = new LootView(scene, A);
view.update();
check(view.group.children.length === A.pickups().length, `the page draws what it is sent (${view.group.children.length})`);
// (every item kind laid down once, so each model is looked at)
const kinds = [...new Set(['bandage', 'ammo:mg', ...WEAPON_VIEWS.map((make) => make()).filter((v) => v.model).map((v) => v.id)])];
kinds.forEach((item, i) => sim.loot.drop(item, 100 + i, 0, Z + 1));
tick(2);
view.update();
const box = new THREE.Box3(), size = new THREE.Vector3(), poses = new Map(), off = [];
for (const o of view.group.children) {
  o.updateMatrixWorld(true);
  box.setFromObject(o).getSize(size);
  poses.set(o, o.matrixWorld.clone());
  if (Math.abs(box.min.y) > 0.01 || size.y > Math.min(size.x, size.z) + 0.01) off.push(`${o.uuid.slice(0, 4)} bottom ${box.min.y.toFixed(2)} high ${size.y.toFixed(2)}`);
}
for (let i = 0; i < 5; i++) { tick(Math.ceil(1 / STEP)); view.update(); }
const moved = [...poses].filter(([o, m]) => o.parent && (o.updateMatrixWorld(true), !o.matrixWorld.equals(m))).length;
check(poses.size >= kinds.length && !off.length && moved === 0,
  `each of ${poses.size} items lies flat on the floor (its thinnest side up) and stays still over 5 s${off.length ? `: ${off.join('; ')}` : ''}${moved ? `: ${moved} moved` : ''}`);
for (const s of lying()) if (s.z === Z + 1) sim.loot.take(s.id);
tick(2);

// walked over: a bandage, a weapon for an empty slot taken (the footway's blocks looked at first, A walking along it)
for (let x = 100; x <= 1300; x += 150) at(A, x);
const find = (pred) => lying().find(pred);
const bandage = find((s) => s.item === 'bandage'), gun = find((s) => weaponById(s.item)?.kit === 'primary');
if (!bandage || !gun) fail.push('the footway holds a bandage and a primary weapon');
at(A, bandage.x, bandage.z);
at(A, gun.x, gun.z);
tick(2);
const kit = A.kit();
check(kit?.bandages === 1 && kit.held[0] === gun.item && !lying().some((s) => s.id === bandage.id || s.id === gun.id) &&
  !A.pickups().some(([id]) => id === bandage.id || id === gun.id), `walked over, a bandage and a ${gun.item} for the empty slot are taken, gone from host and page`);

// a different primary: left lying, offered, E swaps it and puts the old one down there
sim.loot.drop(gun.item === 'mg' ? 'revolver' : 'mg', gun.x + 20, 0, Z);
const other = lying().find((s) => s.x === gun.x + 20);
at(A, other.x, other.z);
tick(2);
const left = lying().some((s) => s.id === other.id), arms = new Arms();
arms.update(0, A, 0, 0, { getWorldDirection: () => ({}) });
const offered = arms.offer({ x: other.x, z: other.z });
A.send({ kind: 'take' });
tick(2);
const back = lying().find((s) => s.item === gun.item && Math.hypot(s.x - other.x, s.z - other.z) < 0.5);
check(left && offered?.weapon.id === other.item && A.kit()?.held[0] === other.item && !!back,
  `a ${other.item} for a full slot is left and offered; E takes it and puts the ${gun.item} down there`);

// rounds for the weapon held, walked over: carried
const ammo = find((s) => s.item === `ammo:${other.item}`);
if (ammo) {
  at(A, ammo.x, ammo.z);
  tick(2);
  check(A.kit()?.rounds.find(([id]) => id === other.item)?.[2] > 0, `rounds for the ${other.item} walked over are carried`);
} else {
  sim.loot.drop(`ammo:${other.item}`, other.x + 5, 0, Z);
  at(A, other.x + 5, Z);
  tick(2);
  check(A.kit()?.rounds.find(([id]) => id === other.item)?.[2] > 0, `rounds for the ${other.item} walked over are carried`);
}

// the bandage's spot: empty while A stands near after its refill time; filled once A is far off
at(A, bandage.x + 30);
tick(Math.ceil(250 / STEP));
const stillEmpty = !lying().some((s) => s.id === bandage.id);
at(A, bandage.x + 500);
tick(4);
check(stillEmpty && [...sim.loot.near(bandage.x, bandage.z, 0.1)].some((s) => s.id === bandage.id), 'an emptied spot fills again only once no player is near');

if (fail.length) process.exit(1);
