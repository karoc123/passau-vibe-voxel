// What a player carries on foot (sim/kit.ts) through a real host on a flat synthetic world (WorldSim, SimServer, a
// client per player over a CloneLink): a new player has bare hands and nothing in the other slots; a weapon's
// magazine empties, reloads in its time from what is carried, runs dry when nothing is (rounds found are capped);
// one taken out of the orbit menu never runs dry; R reloads a part-spent magazine; a bandage gives health back after
// its time, is undone by walking off or a hit (the bandage kept); the page's slots skip empty ones and the HUD shows
// the rounds; every weapon a player can carry has a detailed model in the hand (view/weapons/*/*-model.ts).
// usage (in web/): node tools/kit.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink } from './lib.mjs';
console.log('PLAN 12');

const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { Kit, BANDAGE } = await imp('src/sim/kit.ts');
const { weaponById, CARRIED } = await imp('src/sim/weapons/index.ts');
const { WEAPON_VIEWS } = await imp('src/view/weapons/index.ts');
const { Arms } = await imp('src/nav/arms.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), sim = new WorldSim(traffic());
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
const tick = (n = 1, each = () => {}) => {
  for (let i = 0; i < n; i++) {
    each();
    for (const { c } of all) c.update(STEP);
    server.update(STEP);
    for (const { link } of all) link.deliver();
  }
};
const A = add('a', 0, 0), B = add('b', 0, 10);
tick(4);
const events = (c, kind, since) => c.eventsSince(since).filter((e) => e.kind === kind && e.player === c.player);
const rounds = (c, id) => c.kit()?.rounds.find(([w]) => w === id);
const hp = (c) => c.health(`player:${c.player}`)?.hp ?? 100;

// a new player: bare hands in the secondary slot, nothing to fire
let t = sim.tick;
A.send({ kind: 'fire', slot: 1, h: 0, pitch: 0 });
A.send({ kind: 'fire', slot: 3, h: 0, pitch: 0 });
tick();
A.send({ kind: 'fire', slot: 2, h: 0, pitch: 0 });
// (a blow lands once its windup is over)
for (let i = 0; i < 4; i++) tick();
check(events(A, 'shot', t).length === 0 && events(A, 'swing', t).map((e) => e.weapon).join() === 'fists',
  'a new player has bare hands (key 2) and nothing in the primary and utility slots');

// the magazine and the reserve, on the sim's own kit: found rounds capped, a reload from them, then dry
{
  const mg = weaponById('mg'), k = new Kit(), M = mg.magazine;
  k.take(mg, 0);
  const took = k.ammo(mg, 40), capped = k.ammo(mg, 1000);
  let now = 0, shots = 0;
  const fire = (n) => { for (let i = 0; i < n; i++, now += 0.1) if (k.ready(mg, now)) { k.spend(mg, now); shots++; } };
  fire(M.size);
  const emptied = k.wire(now).rounds[0];
  fire(5);
  check(took === 40 && capped === M.carry - 40 && emptied[1] === 0 && emptied[3] === 1 && shots === M.size,
    `found rounds are carried up to ${M.carry}; a spent magazine reloads on its own and fires nothing meanwhile`);
  now += M.reload;
  const reloaded = k.wire(now).rounds[0];
  check(reloaded[1] === M.size && reloaded[2] === M.carry - M.size && reloaded[3] === undefined, `after ${M.reload} s the magazine is full from what is carried`);
  const k2 = new Kit();
  k2.take(mg, 0);
  k2.ammo(mg, 10);
  now = 0; shots = 0;
  const fire2 = (n) => { for (let i = 0; i < n; i++, now += 0.1) if (k2.ready(mg, now)) { k2.spend(mg, now); shots++; } };
  fire2(M.size); now += M.reload; fire2(M.size); now += M.reload; fire2(M.size);
  check(shots === M.size + 10 && !k2.reload(mg, now) && k2.wire(now).rounds[0][1] === 0, 'with nothing left carried the weapon runs dry and cannot reload');
}

// the orbit menu's MG: in key 1, its rounds without end, a held trigger reloading on its own
A.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
tick();
const mg = weaponById('mg');
t = sim.tick;
tick(Math.ceil(6 / STEP), () => A.send({ kind: 'fire', slot: 1, h: Math.PI / 2, pitch: 0 }));
const held = events(A, 'shot', t);
const gap = Math.max(...held.slice(1).map((e, i) => e.tick - held[i].tick)) * STEP;
check(A.kit()?.held[0] === 'mg' && rounds(A, 'mg')?.[2] === -1 && held.length > mg.magazine.size && held.length < 2 * mg.magazine.size + 4 &&
  Math.abs(gap - mg.magazine.reload) < 2 * STEP, `the orbit menu's MG fires ${held.length} rounds in 6 s, pausing ${gap.toFixed(2)} s for a reload, and never runs dry`);

// R: a part-spent magazine reloaded
tick(Math.ceil(mg.magazine.reload / STEP) + 2);
tick(3, () => A.send({ kind: 'fire', slot: 1, h: Math.PI / 2, pitch: 0 }));
const part = rounds(A, 'mg')?.[1];
A.send({ kind: 'reload', slot: 1 });
tick();
const during = rounds(A, 'mg');
tick(Math.ceil(mg.magazine.reload / STEP) + 1);
check(part < mg.magazine.size && during?.[3] === 1 && rounds(A, 'mg')?.[1] === mg.magazine.size, `R reloads a magazine with ${part} left`);

// a bandage: refused at full health and without one; at 100 - 30 it gives health back after its time; walking off or
// a hit undoes it, the bandage kept
B.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
tick(2);
const shoot = (n) => { for (let i = 0; i < n; i++) { B.send({ kind: 'fire', slot: 1, h: Math.PI, pitch: -0.05 }); tick(4); } };
const kitA = sim.players.get(A.player).kit;
A.send({ kind: 'bandage' });
tick();
check(!A.kit()?.bandaging, 'no bandage is put on at full health');
shoot(3);
const hurt = hp(A);
A.send({ kind: 'bandage' });
tick();
check(hurt < 100 && !A.kit()?.bandaging, `no bandage without one carried (${hurt} health)`);
kitA.bandages = 2;
A.send({ kind: 'bandage' });
tick();
const wrapping = !!A.kit()?.bandaging;
tick(Math.ceil(BANDAGE.seconds / STEP) + 1);
check(wrapping && hp(A) === Math.min(100, hurt + BANDAGE.points) && A.kit()?.bandages === 1 && !A.kit()?.bandaging,
  `a bandage takes ${BANDAGE.seconds} s and gives ${BANDAGE.points} health back (${hurt} to ${hp(A)})`);
shoot(4);
const before = hp(A);
A.send({ kind: 'bandage' });
tick(10);
A.send({ kind: 'seatInput', role: 'walker', input: { x: 3, y: 0, z: 0, h: 0, moving: true } });
tick(Math.ceil(BANDAGE.seconds / STEP));
const walked = hp(A) === before && !A.kit()?.bandaging && A.kit()?.bandages === 1;
A.send({ kind: 'bandage' });
tick(10);
B.send({ kind: 'fire', slot: 1, h: Math.atan2(3, -10), pitch: -0.05 });
tick(Math.ceil(BANDAGE.seconds / STEP));
check(walked && hp(A) < before && !A.kit()?.bandaging && A.kit()?.bandages === 1, 'walking off or a hit undoes a bandage under way, the bandage kept');

// the page: keys select only slots with a weapon, the wheel skips the empty one, the HUD shows the rounds
{
  const arms = new Arms(), cam = { getWorldDirection: () => ({}) };
  arms.update(0, B, 0, 0, cam);
  arms.select(3);
  const stayed = arms.slot;
  arms.select(1);
  const one = arms.slot;
  arms.cycle(1);
  const next = arms.slot;
  arms.cycle(1);
  check(stayed === 2 && one === 1 && next === 2 && arms.slot === 1 && arms.weapon?.id === 'mg' && arms.rounds()?.reserve === -1,
    'the page selects only slots with a weapon and cycles past the empty one');
}

// every carried weapon's model in the hand (the same one a figure carries and a pickup shows): built of enough parts
// for its kind to read at a glance, at its kind's size, merged into a draw or three and its geometry built once
{
  // (the secondary slot holds a blade, a knife to a sledgehammer, or a sidearm)
  const MIN = { primary: { parts: 25, long: [0.5, 1.8] }, blade: { parts: 8, long: [0.25, 1.7] }, sidearm: { parts: 25, long: [0.2, 0.5] }, utility: { parts: 12, long: [0.1, 0.5] } };
  const kind = (w) => w.kit !== 'secondary' ? w.kit : w.swing ? 'blade' : 'sidearm';
  const views = WEAPON_VIEWS.map((f) => f()), bad = [];
  const meshes = (o) => { const out = []; o?.traverse((m) => m.isMesh && out.push(m)); return out; };
  for (const w of CARRIED) {
    const v = views.find((x) => x.id === w.id), a = v?.model?.(), b = v?.model?.(), min = MIN[kind(w)];
    const ms = meshes(a), parts = ms.reduce((n, m) => n + (m.geometry.userData.parts ?? 0), 0);
    const long = a ? Math.max(...new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3()).toArray()) : 0;
    const shared = ms.length > 0 && meshes(b).every((m, i) => m.geometry === ms[i]?.geometry);
    if (!min || parts < min.parts || long < min.long[0] || long > min.long[1] || ms.length > 3 || !shared ||
      ms.some((m) => m.geometry.userData.parts === undefined)) {
      bad.push(`${w.id} (${parts} parts, ${ms.length} meshes, ${long.toFixed(2)} m${shared ? '' : ', built anew'})`);
    }
  }
  check(CARRIED.length > 0 && bad.length === 0, `every carried weapon (${CARRIED.length}) has a detailed model in the hand${bad.length ? `: not ${bad.join(', ')}` : ''}`);
}

server.dispose?.();
if (fail.length) process.exit(1);
