// Air defence: the lookout and the anti-aircraft gun.
// The lookout, air defence's first step (a spawner's NPC with Tuning.lookout's long sight and tight spread; players in
// vehicles as targets in sim/world-sim.ts, sim/enemies/foes.ts) through a real host in Node (host/node.ts nodeHost, a client over a
// CloneLink) on a synthetic world: a spawner with its lookout alone, a row of houses south of it. A helicopter flown 20 s
// at 60 m past it 150 m off in clear sight loses health (its pilot a share); the same flight behind the houses loses
// none; with the lookout dead none; a second run loses exactly as much as the first (the spread is seeded). The spawner
// mans its lookout when the pilot comes near and takes it away when they are far.
// The gun (sim/crafts/aaGun, its NPC in sim/world-sim.ts and sim/gunner-mind.ts) on the same world: a spawner with its
// gun alone mans it on the ground, its gunner drawn in its seat; a helicopter held in its reach is fired at after its
// reaction time, from the mount, and loses health; a player on foot shoots the gunner off it (the gun whole, its fire
// stopped), takes its seat and hits the helicopter from the mount; a player in orbit gets one from the garage, standing on
// the ground, at its gun. On the real data (when there): the Oberhaus's gun, a helicopter 60 m over the old town side of
// it: the gun stands high, the host holds the voxels between, its gunner fires, the helicopter loses health. Printed:
// what a pass costs, the long sight's cost a tick.
// usage (in web/): node tools/lookout.mjs; prints PASS lines, or FAIL and exit 1
import { cpuMs, imp, sessionLink, synthData } from './lib.mjs';
import { DATA, hasData } from './real-city.mjs';
console.log('PLAN 18');

const { nodeHost, readHostData } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { DEFAULT_TUNING } = await imp('src/sim/tuning.ts');
const { HEALTH } = await imp('src/sim/health.ts');
const { EYE } = await imp('src/sim/figure.ts');
const { SEATS, mountPoint } = await imp('src/sim/seats.ts');
const GUN_MOUNT = SEATS.craft.aaGun[0].mount;

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const settle = () => new Promise((r) => setImmediate(r));
const MAX = HEALTH.craft.helicopter.max;

// flat ground; the spawner's lookout at L on the ground; houses 20 m high in a row 20..30 m south of it
const G = 5, L = { x: 384.5, z: 256.5 }, SPAWNER = { name: 'test', x: L.x, z: L.z, h: 0, lookout: { x: L.x, z: L.z, h: 0 } };
const HOUSES = [];
for (let x = L.x - 240; x < L.x + 240; x += 14) HOUSES.push({ x0: Math.floor(x), x1: Math.floor(x) + 12, z0: Math.floor(L.z) - 30, z1: Math.floor(L.z) - 20, y0: G, y1: G + 20, mat: 'wall' });
const { dir, data } = await synthData({ size: [768, 512], ground: () => G, surface: () => 'earth', boxes: HOUSES });
// (the lookout alone: the squad's fire would muddle what the lookout does)
const tuning = { ...DEFAULT_TUNING, spawners: { ...DEFAULT_TUNING.spawners, squad: [0] } };

// a host with the spawner and a pilot P in a helicopter held at (x, y, z); fly(): along +x from there at speed for secs,
// placed each tick (its own laws would need a pilot's hand: the flight's line is the point here)
async function pilot(at, host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, tuning, spawners: [SPAWNER] }, data), traffic = { roads: [], peds: [], ctrls: [] }) {
  const sim = host.sim, link = sessionLink(host.connect('p')), c = new MirrorSimClient(new CloneLink(link), traffic, null, host.hello);
  let spot = { ...at, h: Math.PI / 2 }, id = null;
  const tick = async (n = 1, each) => {
    for (let i = 0; i < n; i++) {
      each?.();
      if (id !== null) sim.placeCraft(id, spot);
      c.update(STEP); host.update(STEP); link.deliver(); await settle();
    }
  };
  c.send({ kind: 'view', view: { focus: { x: at.x, z: at.z } } });
  c.send({ kind: 'request', request: { kind: 'craft', type: 'helicopter', spot } });
  await tick(10);
  id = [...sim.crafts.values()][0]?.id ?? null;
  const lookout = () => [...sim.npcs.all.values()].find((n) => n.brain?.duty.kind === 'lookout' && n.dead === null) ?? null;
  for (let i = 0; i < 300 && !lookout() && !sim.gunners.size; i++) await tick();
  await tick(30);
  const hp = () => sim.lives.hp(`craft:${id}`) ?? MAX, me = () => sim.lives.hp('player:p') ?? HEALTH.player.max;
  return {
    host, sim, c, lookout, hp, me, tick,
    put: (p) => { spot = { ...spot, ...p }; },
    async fly(speed, secs, each) {
      const x0 = spot.x;
      for (let i = 1; i <= secs / STEP; i++) await tick(1, () => { spot = { ...spot, x: x0 + speed * i * STEP }; each?.(); });
    },
  };
}

// a pass: 20 s at 20 m/s and 60 m up, 150 m to one side of the lookout (south: behind the houses)
const pass = async (side, kill = false) => {
  const z = L.z + side * 150, P = await pilot({ x: L.x - 200, y: G + 60, z });
  const n = P.lookout();
  if (kill && n) P.sim.npcs.kill(n.id);
  const h0 = P.hp(), m0 = P.me(), minds = P.sim.foes.think.bind(P.sim.foes), shoot = P.sim.shoot.bind(P.sim);
  let ms = 0, ticks = 0, shots = 0, hits = 0, back = false;
  P.sim.foes.think = (now) => { const t = cpuMs(); minds(now); ms += cpuMs() - t; ticks++; };
  P.sim.shoot = (by, ...a) => { if (String(by).startsWith('npc')) shots++; shoot(by, ...a); };
  const hurt = P.sim.hurt.bind(P.sim);
  P.sim.hurt = (life, kind, pts) => { if (life.kind === 'craft' && kind === 'bullet') hits++; hurt(life, kind, pts); };
  await P.fly(20, 20, () => { if (kill && P.lookout()) back = true; });
  delete P.sim.foes.think; delete P.sim.shoot; delete P.sim.hurt;
  return { P, manned: !!n, lost: h0 - P.hp(), hurt: m0 - P.me(), shots, hits, msTick: ms / ticks, back };
};

const open = await pass(1);
console.log(`a pass in clear sight: ${open.shots} shots, ${open.hits} hits, the helicopter ${open.lost.toFixed(0)} of ${MAX}, its pilot ${open.hurt.toFixed(1)}; the lookout's mind ${(open.msTick * 1000).toFixed(0)} us a tick`);
check(open.manned, 'the spawner mans its lookout when a helicopter comes near');
check(open.lost > 0 && open.lost < MAX && open.hurt > 0, `a helicopter 20 s at 60 m past the lookout in clear sight loses health (${open.lost.toFixed(0)} of ${MAX}), its pilot a share (${open.hurt.toFixed(1)})`);
check(open.msTick < 0.2, `the lookout's long sight costs the host under 0.2 ms a tick (${(open.msTick * 1000).toFixed(0)} us)`);
// gone far: the lookout taken away with the spawner
open.P.put({ x: L.x + 600, z: L.z + 200 });
await open.P.tick(30);
check(!open.P.lookout() && open.P.sim.npcs.all.size === 0, `the pilot far, the spawner's lookout is taken away (${open.P.sim.npcs.all.size} NPCs)`);
open.P.host.dispose();

const again = await pass(1);
check(again.lost === open.lost && again.shots === open.shots, `a second run loses as much (${again.lost.toFixed(0)} and ${open.lost.toFixed(0)}, ${again.shots} and ${open.shots} shots)`);
again.P.host.dispose();

const hidden = await pass(-1);
check(hidden.manned && hidden.lost === 0 && hidden.shots === 0, `the same flight behind a row of houses loses none (${hidden.lost.toFixed(0)}, ${hidden.shots} shots)`);
hidden.P.host.dispose();

const dead = await pass(1, true);
check(dead.manned && dead.lost === 0 && !dead.back, `with the lookout dead it loses none, and none is put back (${dead.lost.toFixed(0)})`);
dead.P.host.dispose();

// ---- the gun: a spawner of its gun alone; a helicopter P held 250 m off, out of its sight, then in its reach 150 m off
{
  const GUN = { name: 'gun', x: L.x, z: L.z, h: 0, gun: { x: L.x, z: L.z, h: 0 } };
  const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, tuning, spawners: [GUN] }, data), sim = host.sim;
  const P = await pilot({ x: L.x - 200, y: G + 60, z: L.z + 150 }, host);
  const [gunId, gunner] = [...sim.gunners][0] ?? [];
  const gun = sim.crafts.get(gunId), heli = [...sim.crafts.values()].find((c) => c.type === 'helicopter');
  check(gun && gun.type === 'aaGun' && Math.abs(gun.core.pose.y - G) < 0.01 && gunner,
    `the spawner mans its anti-aircraft gun, standing on the ground (${gun?.core.pose.y.toFixed(2)} m, the ground ${G})`);
  const others = [];
  const add = (name) => {
    const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), { roads: [], peds: [], ctrls: [] }, null, host.hello);
    others.push({ c, link });
    return c;
  };
  const tick = (n = 1, each) => P.tick(n, () => { for (const o of others) { o.c.update(STEP); o.link.deliver(); } each?.(); });
  const shots = [], shoot = sim.shoot.bind(sim);
  sim.shoot = (by, own, w, from, dir, run) => { shots.push({ by, own, from, t: sim.tick }); shoot(by, own, w, from, dir, run); };
  const mount = mountPoint(GUN_MOUNT, gun.core.pose), atMount = (f) => Math.hypot(f.x - mount.x, f.y - mount.y, f.z - mount.z) < 0.01;
  await tick(30);
  check(shots.length === 0, `the helicopter 250 m off, out of its sight: no shot (${shots.length})`);
  // in its reach: the first shot after the gunner's reaction time, from the mount, and hits
  P.put({ x: L.x });
  const t0 = sim.tick, h0 = P.hp();
  await tick(10 / STEP);
  const own = shots.filter((q) => q.by === gunner.name), first = own.length ? (own[0].t - t0) * STEP : Infinity;
  const k = DEFAULT_TUNING.lookout;
  check(first >= k.react - 0.15 && first < k.react + 0.5 && own.every((q) => q.own.kind === 'craft' && q.own.id === gunId && atMount(q.from)),
    `the helicopter 150 m off in its reach: the gunner fires ${first.toFixed(2)} s after (its reaction time ${k.react} s), from the gun's mount`);
  const tracers = sim.eventLog.filter((e) => e.kind === 'shot' && e.player === gunner.name && e.mounted);
  check(P.hp() < h0 && tracers.length > 0, `in 10 s it loses ${(h0 - P.hp()).toFixed(0)} of ${MAX}; its ${own.length} shots told as a mounted gun's (${tracers.length} in the last events)`);
  P.c.update(STEP);
  check(P.c.passengers().some(([kind, id, who]) => kind === 'craft' && id === gunId && who === gunner.name), 'the pilot\'s page has the gunner sitting at the gun');
  // B on foot 30 m north of it shoots it until its gunner is gone (kept on their feet: the gunner fires back)
  const B = add('b'), heal = sim.harm.bind(sim);
  sim.harm = () => { heal(); sim.lives.heal('player:b'); };
  B.send({ kind: 'view', view: { focus: { x: L.x, z: L.z + 30 } } });
  B.send({ kind: 'request', request: { kind: 'walk', pose: { x: L.x, y: G, z: L.z + 30, h: Math.PI, moving: false } } });
  B.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
  await tick(5);
  for (let i = 0; i < 5 / STEP && sim.gunners.size; i++) {
    B.send({ kind: 'fire', slot: 1, h: Math.PI, pitch: Math.atan2(G + 1 - (G + EYE), 30) });
    await tick();
  }
  const gunHp = sim.lives.hp(`craft:${gunId}`) ?? HEALTH.craft.aaGun.max;
  check(sim.gunners.size === 0 && sim.crafts.has(gunId) && !sim.wrecked({ kind: 'craft', id: gunId }),
    `B on foot shoots its gunner off it; the gun stands, whole (${gunHp.toFixed(0)} of ${HEALTH.craft.aaGun.max})`);
  const after = shots.length;
  await tick(3 / STEP);
  check(shots.length === after, `the gun silent with its gunner gone (${shots.length - after} shots in 3 s)`);
  // B walks up to it and takes its seat, then fires at the helicopter from its mount
  B.send({ kind: 'request', request: { kind: 'walk', pose: { x: L.x, y: G, z: L.z + 2, h: Math.PI, moving: false } } });
  await tick(3);
  B.send({ kind: 'enterSeat', entity: { kind: 'craft', id: gunId }, role: 'passenger' });
  await tick(3);
  // (whole again: the AA gun's gunner, hitting hard, may have shot it to pieces in the minute before)
  sim.lives.heal(`craft:${heli.id}`);
  const seat = sim.seat('b'), h1 = P.hp(), seated = sim.tick;
  // (aimed where the helicopter is at each shot: the AA gun fires slower than the carried MG, a second's shots apart)
  for (let i = 0; i < 30; i++) {
    const hc = P.c.crafts().find((c) => c.type === 'helicopter')?.core.pose ?? heli.core.pose;
    B.send({ kind: 'fire', slot: 0, h: 0, pitch: 0, to: { x: hc.x, y: hc.y, z: hc.z } });
    await tick();
  }
  const mine = shots.filter((q) => q.by === 'b' && q.t > seated);
  check(seat?.entity.id === gunId && seat.role === 'passenger' && mine.length > 0 && mine.every((q) => atMount(q.from)) && P.hp() < h1,
    `B takes the gun's seat (${seat?.role}) and fires from its mount: ${mine.length} shots, the helicopter loses ${(h1 - P.hp()).toFixed(0)}`);
  // C in orbit: a gun from the garage, C its gunner, down on the ground
  const C = add('c');
  C.send({ kind: 'view', view: { focus: { x: L.x + 40, z: L.z + 40 } } });
  C.send({ kind: 'request', request: { kind: 'craft', type: 'aaGun', spot: { x: L.x + 40, z: L.z + 40, h: 1 } } });
  await tick(10);
  const cs = sim.seat('c'), cg = cs && sim.crafts.get(cs.entity.id);
  check(cg?.type === 'aaGun' && cs.role === 'passenger' && cs.index === 0 && Math.abs(cg.core.pose.y - G) < 0.01,
    `from the garage: an anti-aircraft gun put down on the ground (${cg?.core.pose.y.toFixed(2)} m), C at its gun (${cs?.role})`);
  delete sim.shoot;
  host.dispose();
}

// the real data: the Oberhaus's gun and a helicopter 60 m over the ground 205 m off towards the old town (within the
// spawner's wake, beyond its unseen)
if (hasData()) {
  const real = readHostData(DATA), host = nodeHost(DATA, { world: 'tiles', physics: { bodies: false } }, real), sim = host.sim;
  const C = sim.spawnerPlaces.find((c) => c.name === 'Veste Oberhaus'), K = C.gun, d = 205;
  // (the ground under the helicopter read once the host has it: the gun's own hold covers it)
  const tx = K.x + Math.sin(K.h) * d, tz = K.z + Math.cos(K.h) * d;
  const P = await pilot({ x: tx, y: 200, z: tz }, host, structuredClone(real.traffic));
  for (let i = 0; i < 300 && ![...sim.gunners.keys()].some((id) => sim.crafts.get(id)?.core.pose.y < 1000); i++) await P.tick();
  const ground = sim.npcs.world.support(tx, tz, 1e4);
  P.put({ y: ground + 60 });
  await P.tick(5);
  const gun = sim.crafts.get([...sim.gunners.keys()][0]), eyes = gun && mountPoint(GUN_MOUNT, gun.core.pose);
  const craft = [...sim.crafts.values()].find((c) => c.type === 'helicopter').core.pose;
  const dv = eyes && { x: craft.x - eyes.x, y: craft.y - eyes.y, z: craft.z - eyes.z }, len = dv ? Math.hypot(dv.x, dv.y, dv.z) : 0;
  const ready = !!dv && sim.voxels.ready(eyes, { x: dv.x / len, y: dv.y / len, z: dv.z / len }, len);
  const h0 = P.hp(), aim = sim.aimGuns.bind(sim);
  let ms = 0, ticks = 0;
  sim.aimGuns = () => { const t = cpuMs(); aim(); ms += cpuMs() - t; ticks++; };
  await P.tick(15 / STEP);
  delete sim.aimGuns;
  console.log(`Oberhaus: the gun stands at ${gun?.core.pose.y.toFixed(0)} m (the courtyard ~94), the helicopter ${len.toFixed(0)} m off at ${craft.y.toFixed(0)} m; its gunner ${(ms / ticks * 1000).toFixed(0)} us a tick`);
  check(!!gun && gun.core.pose.y > 100 && ready, `at the Oberhaus the anti-aircraft gun stands high (${gun?.core.pose.y.toFixed(0)} m), manned, and the host holds the voxels to a helicopter ${len.toFixed(0)} m off`);
  check(P.hp() < h0, `its gunner fires on the helicopter over the old town side and hits (${(h0 - P.hp()).toFixed(0)} in 15 s)`);
  host.dispose();
}

if (fail.length) { console.log(`FAIL ${fail.length}`); process.exit(1); }
