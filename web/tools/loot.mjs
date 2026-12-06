// What players find lying about (sim/loot.ts, its taking in sim/world-sim.ts, sim/kit.ts find) through a real host on
// a flat synthetic world with one long footway: at the usual density things lie along the footway on its floor, the
// same ones each time, a page near them is sent them and draws them (view/loot-view.ts), every kind lying flat and
// still on its floor; at density 0 none; walked over, a bandage, a weapon for an empty slot and rounds for a weapon
// held are taken (gone from the host and the page), a weapon whose slot holds another is left, offered, and G swaps
// it, the old one put down there; a weapon put down keeps its rounds (every type: taken up again with the same rounds,
// sent so to the page and a page joining late) and swapping two back and forth refills neither; a spot emptied fills again only once no player is near. A supply drop called by a
// player's request (sim/supply-drop.ts, view/supply-drop-view.ts): its plane passes over the spot, its crate comes down
// slowly under its canopy onto the floor there, smoke rises off it, its load lies beside it and a player takes it.
// A walk along a hilly footway whose ground comes in late: what the page draws lies on the floor, all the host holds
// near, at the rate set in one place (sim/loot.ts PER_100M). Weapons and rounds are not scarce (owner): along a long
// footway a gun with rounds for it beside it lies a short walk from most spots, and round a place players fight (a
// spawner) more lies about than elsewhere.
// usage (in web/): node tools/loot.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink } from './lib.mjs';
console.log('PLAN 22');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { LootView } = await imp('src/view/loot-view.ts');
const { WEAPON_VIEWS } = await imp('src/view/weapons/index.ts');
const { SupplyDropView } = await imp('src/view/supply-drop-view.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const Z = 64, traffic = () => ({ roads: [], peds: [{ p: [[10, Z, 0], [1400, Z, 0]], a: 0, b: 1, w: 2 }], ctrls: [] });
const sim = new WorldSim(traffic(), { loot: 1 });
// (dry everywhere: the ground known, where a supply crate may come down)
const world = { surface: () => 0, support: () => 0, raycast: () => Infinity, waterColumn: () => ({ water: -1 }) };
sim.setWorld(world, world, world);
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

// a supply drop called over a spot off the footway by a player with nothing carried, who steps 15 m off it to watch
const SX = 900, SZ = Z + 40, B = add('b', SX, SZ);
tick(2);
B.send({ kind: 'request', request: { kind: 'supplyDrop', x: SX, z: SZ } });
at(B, SX + 15, SZ);
const dv = new SupplyDropView(scene, B), seen = [];
const part = (name) => { const o = dv.group.getObjectByName(name); return o?.visible && o.parent?.visible !== false ? o.getWorldPosition(new THREE.Vector3()) : null; };
for (let s = 0; s < 90; s += 0.5) {
  tick(Math.round(0.5 / STEP));
  dv.update();
  dv.group.updateMatrixWorld(true);
  seen.push({ s, plane: part('supply-plane'), crate: part('supply-crate'), chute: part('supply-chute') });
  if (seen.at(-1).crate && !seen.at(-1).chute) break;
}
const overhead = seen.filter((q) => q.plane).map((q) => Math.hypot(q.plane.x - SX, q.plane.z - SZ));
const high = seen.filter((q) => q.plane).every((q) => q.plane.y > 100);
check(B.held('drops').length === 1 && overhead.length > 10 && Math.min(...overhead) < 40 && Math.max(...overhead) > 300 && high,
  `the request calls a supply plane: it flies in high (over 100 m) from ${Math.max(...overhead).toFixed(0)} m off and passes ${Math.min(...overhead).toFixed(0)} m from the spot`);
const hanging = seen.filter((q) => q.crate && q.chute), fall = hanging.slice(1).map((q, i) => (hanging[i].crate.y - q.crate.y) / 0.5);
const fell = hanging.length ? hanging[0].crate.y - hanging.at(-1).crate.y : 0;
check(fell > 80 && fall.every((v) => v > 1 && v < 10) && hanging.length * 0.5 > 10,
  `the crate comes down ${fell.toFixed(0)} m under its canopy over ${hanging.length * 0.5} s, 1..10 m/s throughout (${Math.min(...fall).toFixed(1)}..${Math.max(...fall).toFixed(1)})`);
const lies = seen.at(-1).crate;
check(!!lies && !seen.at(-1).chute && Math.abs(lies.y) < 0.01 && Math.hypot(lies.x - SX, lies.z - SZ) < 0.1,
  `it lies on the floor at the spot, its canopy gone: ${lies ? [lies.x - SX, lies.y, lies.z - SZ].map((v) => v.toFixed(2)) : 'no crate'}`);
// (the view's own smoke: a module imported here apart would be another one)
const puffs = (wreckSmoke = dv.smoke) => {
  wreckSmoke.update(0.5, { x: SX, y: 0, z: SZ });
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), near = [];
  for (let i = 0; i < wreckSmoke.mesh.count; i++) { wreckSmoke.mesh.getMatrixAt(i, m); p.setFromMatrixPosition(m); if (Math.hypot(p.x - SX, p.z - SZ) < 8) near.push(p.y); }
  return near;
};
for (let i = 0; i < 4; i++) { tick(Math.round(1 / STEP)); dv.update(); }
const smoke = puffs();
check(smoke.length >= 5 && Math.max(...smoke) > 8, `smoke rises off it (${smoke.length} puffs over it, up to ${Math.max(0, ...smoke).toFixed(0)} m)`);
const load = lying().filter((s) => Math.hypot(s.x - SX, s.z - SZ) < 2), strong = load.find((s) => ['mg', 'launcher', 'pumpgun'].includes(s.item));
check(!!strong && load.length === 5 && load.every((s) => s.y === 0) && load.filter((s) => s.item === `ammo:${strong.item}`).length === 2 &&
  load.filter((s) => s.item === 'bandage').length === 2 && load.every((s) => B.pickups().some(([id]) => id === s.id)),
  `its load lies on the floor beside it and is sent to the page: ${load.map((s) => s.item).join(', ')}`);
for (const s of [strong, ...load.filter((s) => s !== strong)]) if (s) at(B, s.x, s.z);
tick(2);
const bk = B.kit();
check(!!strong && bk?.held[0] === strong.item && bk.bandages === 2 && bk.rounds.find(([id]) => id === strong.item)?.[2] > 0 &&
  !lying().some((s) => load.includes(s)), `walked over, the player takes the ${strong?.item}, its rounds and the bandages: none left lying`);

// A weapon put down keeps its rounds, every weapon type: a player of its own takes it fresh (its magazine full) and
// rounds for it, fires some (aimed up: friendly fire is on), swaps it for another of its slot and back (sim/kit.ts
// take, the one place a weapon leaving a kit gets its state). Lying, the host, the page and a page joining late hold
// the rounds it had; taken up again it has exactly those, and swapping the two back and forth refills neither.
{
  const { CARRIED } = await imp('src/sim/weapons/index.ts');
  const { KIT_SLOTS } = await imp('src/sim/contract/snapshot.ts');
  const WZ = Z - 40, kept = [], refilled = [];
  const roundsOf = (c, id) => { const r = c.kit()?.rounds.find(([w]) => w === id); return r ? `${r[1]}/${r[2]}` : 'none'; };
  const lyingAt = (x, id) => [...sim.loot.near(x, WZ, 0.5)].find((s) => s.item === id);
  const sent = (c, s) => { const p = s && c.pickups().find(([id]) => id === s.id); return !p ? 'not sent' : p[5] ? p[5].join('/') : 'none'; };
  const left = [];
  CARRIED.forEach((w, i) => {
    const x = 200 + 20 * i, C = add(`w${i}`, x, WZ), slot = KIT_SLOTS.indexOf(w.kit) + 1, M = w.magazine;
    const other = CARRIED.find((o) => o.kit === w.kit && o.id !== w.id);
    tick(2);
    sim.loot.drop(w.id, x, 0, WZ);
    if (M?.carry) sim.loot.drop(`ammo:${w.id}`, x, 0, WZ);
    tick(4);
    const shots = !M ? 0 : M.size >= 2 ? 2 : M.carry > 0 ? 1 : 0;
    for (let k = 0; k < shots; k++) { C.send({ kind: 'fire', slot, h: 0, pitch: 1.3 }); tick(Math.ceil(1 / (w.rate * STEP)) + 2); }
    // (a reload begun by the shot done first, so what the page reads is what is put down)
    tick(Math.ceil(4 / STEP));
    const had = roundsOf(C, w.id), ok = C.kit()?.held[slot - 1] === w.id && (!M || (had !== `${M.size}/0` || shots === 0));
    sim.loot.drop(other.id, x + 0.5, 0, WZ);
    tick(2);
    C.send({ kind: 'take' });
    tick(2);
    const down = lyingAt(x, w.id), hostHolds = down?.kept ? `${down.kept.left}/${down.kept.reserve}` : 'none';
    const pageSees = sent(C, down);
    C.send({ kind: 'take' });
    tick(2);
    const back = roundsOf(C, w.id);
    const fine = ok && C.kit()?.held[slot - 1] === w.id && hostHolds === (M ? had : 'none') && pageSees === hostHolds && back === had;
    if (!fine) kept.push(`${w.id}: had ${had} (${shots} fired), lying ${hostHolds}, page ${pageSees}, back ${back}`);
    // (back and forth twice more: the other was taken fresh, its magazine full; neither comes back with more)
    const otherHad = other.magazine ? `${other.magazine.size}/0` : 'none';
    const seen = [];
    for (let k = 0; k < 2; k++) {
      C.send({ kind: 'take' }); tick(2); seen.push(`${other.id} ${roundsOf(C, other.id)}`);
      C.send({ kind: 'take' }); tick(2); seen.push(`${w.id} ${roundsOf(C, w.id)}`);
    }
    if (seen.some((s, k) => s !== (k % 2 ? `${w.id} ${had}` : `${other.id} ${otherHad}`))) refilled.push(`${w.id}<->${other.id}: ${seen.join(', ')}`);
    // (put down once more, for the page joining late)
    C.send({ kind: 'take' });
    tick(2);
    left.push({ x, id: w.id, had: M ? had : 'none' });
  });
  // a page joining now, looking at each spot from orbit (nothing taken): sent each weapon lying with its rounds
  const link = sessionLink(server.connect('late')), L = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null)), wrong = [];
  all.push({ c: L, link });
  for (const { x, id, had } of left) {
    L.send({ kind: 'view', view: { focus: { x, z: WZ } } });
    tick(2);
    const s = lyingAt(x, id), got = sent(L, s);
    if (got !== had) wrong.push(`${id}: ${got}, had ${had}`);
  }
  check(!kept.length, `every weapon type (${CARRIED.length}) fired, put down and taken up again has the rounds it had (${left.filter((l) => l.had !== 'none').map((l) => `${l.id} ${l.had}`).join(', ')}), held by the host and sent to the page while it lies${kept.length ? `: ${kept.join('; ')}` : ''}`);
  check(!refilled.length, `swapping two weapons back and forth refills neither${refilled.length ? `: ${refilled.join('; ')}` : ''}`);
  check(!wrong.length, `a page joining late is sent each weapon lying with the rounds it had${wrong.length ? `: ${wrong.join('; ')}` : ''}`);
}

// A walk through a hilly town whose ground comes in late, as a page's host loads it (world/query.ts: a column not
// yet in reads as height 0): a car passes along the footway first (its focus only, nothing held), then a player walks
// it. What the page draws: every item on the floor under it, as many as the host holds within the page's reach, and
// along the footway at the rate set in one place (sim/loot.ts PER_100M).
{
  const { PER_100M } = await imp('src/sim/loot.ts');
  const HZ = 40, X0 = 10, X1 = 1400, CELL = 32, LATE = 30;
  const ground = (x) => 20 + 10 * Math.sin(x / 80);
  const hills = () => ({ roads: [], ctrls: [], peds: [{ p: Array.from({ length: (X1 - X0) / 10 + 1 }, (_, i) => [X0 + 10 * i, HZ, ground(X0 + 10 * i)]), a: 0, b: 1, w: 2 }] });
  // (a column asked for is in LATE ticks later)
  let now = 0;
  const asked = new Map(), cell = (x, z) => `${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`;
  const isIn = (x, z) => { const k = cell(x, z); if (!asked.has(k)) asked.set(k, now); return now - asked.get(k) >= LATE; };
  const late = { surface: (x, z) => (isIn(x, z) ? ground(x) : 0), support: (x, z) => (isIn(x, z) ? ground(x) : 0), hasColumn: isIn,
    raycast: () => Infinity, waterColumn: () => ({ water: -1 }) };
  const hsim = new WorldSim(hills(), { loot: 1 });
  hsim.setWorld(late, late, late);
  const hs = new SimServer(hsim, null, { nodes: () => [], ready: async () => () => {} });
  const link = sessionLink(hs.connect('w')), W = new MirrorSimClient(new CloneLink(link), hills(), null, hello(null));
  const step = () => { now++; W.update(STEP); hs.update(STEP); link.deliver(); };
  for (let x = X0; x <= X1; x += 1) { W.send({ kind: 'view', view: { focus: { x, z: HZ } } }); step(); }
  const wv = new LootView(new THREE.Scene(), W), drawn = new Map(), buried = [], short = [];
  const sizes = new THREE.Vector3(), b3 = new THREE.Box3();
  for (let x = X0; x <= X1; x += 0.25) {
    W.send({ kind: 'view', view: { focus: { x, z: HZ } } });
    W.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: ground(x), z: HZ, h: 0, moving: true } } });
    step();
    if (Math.round(x * 4) % 40) continue;
    wv.update();
    const held = [...hsim.loot.near(x, HZ, 60)].length;
    if (wv.group.children.length !== held) short.push(`${held} held, ${wv.group.children.length} drawn at x ${x}`);
    for (const o of wv.group.children) {
      const p = o.position, k = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      if (drawn.has(k)) continue;
      o.updateMatrixWorld(true);
      b3.setFromObject(o).getSize(sizes);
      drawn.set(k, p.y);
      if (Math.abs(p.y - ground(p.x)) > 0.02 || b3.isEmpty() || Math.max(sizes.x, sizes.z) < 0.1) buried.push(`${k} at ${p.y.toFixed(2)} (floor ${ground(p.x).toFixed(2)})`);
    }
  }
  check(!buried.length && drawn.size > 0, `a page walking a hilly footway whose ground came in late draws each of ${drawn.size} items on the floor under it${buried.length ? `: ${buried.length} not, ${buried.slice(0, 3).join('; ')}` : ''}`);
  check(!short.length, `it draws all the host holds within its reach at every step${short.length ? `: ${short.slice(0, 3).join('; ')}` : ''}`);
  const rate = (100 * drawn.size) / (X1 - X0);
  check(rate > 0.7 * PER_100M && rate < 1.4 * PER_100M, `walking it, the page meets ${rate.toFixed(2)} items per 100 m (the rate set: ${PER_100M})`);
}

// Weapons and rounds not scarce, on a sim of its own whose footway has a spawner's place at FX (its blocks looked at
// by foci alone, no player near: no guard manned). From every 10 m of the footway away from the fight, the walk along
// it to a gun lying with its rounds; every gun that fires lies with rounds for it within a metre.
{
  const { FIGHT_R } = await imp('src/sim/loot.ts');
  const FX = 1100, fsim = new WorldSim(traffic(), { loot: 1, spawners: [{ name: 'fight', x: FX, z: Z, h: 0 }] });
  for (let x = 0; x <= 1500; x += 50) fsim.loot.update(0, [{ x, z: Z }]);
  const all = [...fsim.loot.near(700, Z, 1000)];
  const guns = all.filter((s) => { const w = weaponById(s.item); return w?.kit === 'primary' && w.magazine?.carry; });
  const alone = guns.filter((g) => !all.some((a) => a.item === `ammo:${g.item}` && Math.hypot(a.x - g.x, a.z - g.z) < 1));
  const walks = [];
  for (let x = 20; x < FX - FIGHT_R; x += 10) walks.push(Math.min(Infinity, ...guns.map((g) => Math.abs(g.x - x))));
  walks.sort((a, b) => a - b);
  const med = walks[walks.length >> 1], p90 = walks[Math.floor(walks.length * 0.9)];
  check(guns.length > 0 && !alone.length && med <= 60 && p90 <= 150,
    `a gun with its rounds lies a short walk along the footway: median ${med.toFixed(0)} m, p90 ${p90.toFixed(0)} m from ${walks.length} spots (${guns.length} guns over 1390 m)${alone.length ? `; ${alone.length} without rounds beside them: ${alone.map((g) => g.item).join(', ')}` : ''}`);
  const per100 = (x0, x1) => (100 * all.filter((s) => s.x >= x0 && s.x < x1).length) / (x1 - x0);
  const fight = per100(FX - FIGHT_R + 10, FX + FIGHT_R - 10), away = per100(10, FX - FIGHT_R - 10);
  check(fight > 1.4 * away, `round the place players fight more lies about: ${fight.toFixed(2)} items per 100 m within ${FIGHT_R} m of it, ${away.toFixed(2)} away from it`);
}

if (fail.length) process.exit(1);
