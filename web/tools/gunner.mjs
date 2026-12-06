// The speedboat's gunner, through the real host (host/node.ts nodeHost, a session per player, a client each over a
// CloneLink) on a synthetic world (a long pond, land beside it). What a player notices: from the gun of a boat going
// ~15 m/s, over a link that holds commands and snapshots 2 ticks each way (~150 ms round trip with the drawing behind),
// at least 8 of 10 shots aimed on the page (nav/gunner.ts aimPoint, nav/arms.ts) hit a player standing ~60 m off the
// bow, and that player is hurt; the same shots with a direction alone miss (or the gate would prove nothing); a shot
// aimed astern or straight up leaves within the mount's swing; the pilot's seat fires nothing; a player alone goes
// from the wheel to the gun (C: nav/board.ts changeSeat), fires from the mount, the boat drifting on without its pilot,
// and back to the wheel, which steers it again. The armoured car's turret (a car's mount): its gunner's MG hits a
// player off its side from the mount on its roof, its driver fires nothing; where its gunner aims (fired, or looked
// round, held within the gun's swing) is the turret's aim on another page, on their own at once. Its gun hits harder
// than the carried MG, runs hot under a held trigger and stops, fires again once cooled, and never runs dry.
// usage (in web/): node tools/gunner.mjs; prints PASS lines, or FAIL and exit 1
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 24');

// (Boarding listens for its keys on the window: none here)
globalThis.addEventListener ??= () => {};

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { SEATS, mountOf, mountPoint } = await imp('src/sim/seats.ts');
const { aimDir } = await imp('src/sim/weapons/weapon.ts');
const { aimPoint } = await imp('src/nav/gunner.ts');
const { Arms } = await imp('src/nav/arms.ts');
const { Boarding } = await imp('src/nav/board.ts');

const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));

const G = 5;
// the pond: z under 60, the land beyond it
const pond = (x, z) => z < 60 && x < 500;
const { dir, data } = await synthData({ size: [512, 128], ground: (x, z) => (pond(x, z) ? G - 1 : G), surface: (x, z) => (pond(x, z) ? 'water' : 'road'), boxes: [] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 400 }, data);
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const GUN = mountOf(SEATS.craft.boat, { role: 'passenger', index: 0 });

// a client whose link holds what it sends `up` ticks and what it is sent `down` ticks (snapshots cloned when sent)
let n = 0;
const all = [];
const add = (name, up = 0, down = 0) => {
  const inner = sessionLink(host.connect(name)), out = [], back = [];
  const link = {
    onHello() {}, onSnapshot() {},
    send(cmds) { out.push({ at: n + up, cmds }); },
    close() { inner.close(); },
    flush() { while (out.length && out[0].at <= n) inner.send(out.shift().cmds); },
    deliver() {
      inner.onHello = (h) => link.onHello(h);
      inner.onSnapshot = (s) => back.push({ at: n + down, s: structuredClone(s) });
      inner.deliver();
      while (back.length && back[0].at <= n) link.onSnapshot(back.shift().s);
    },
  };
  const c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  const p = { c, link, name };
  all.push(p);
  return p;
};
const tick = async (k = 1, each = () => {}) => {
  for (let i = 0; i < k; i++) {
    each();
    for (const p of all) p.c.update(STEP);
    for (const p of all) p.link.flush();
    host.update(STEP);
    n++;
    for (const p of all) p.link.deliver();
    await settle();
  }
};
const walk = (p, x, z, h = 0) => {
  p.c.send({ kind: 'view', view: { focus: { x, z } } });
  p.c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h, moving: false } } });
};
const craft = (id) => host.sim.crafts.get(id);
const spawnBoat = async (p, x, z) => {
  walk(p, x, z + 4);
  await tick(3);
  p.c.send({ kind: 'request', request: { kind: 'craft', type: 'boat', spot: { x, y: G - 1, z, h: Math.PI / 2 } } });
  await tick(30);
  return p.c.craftOf();
};
const enter = async (p, id, role) => {
  p.c.results('enterSeat');
  p.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id }, role });
  await tick(6);
  return p.c.results('enterSeat');
};
const shotsOf = (name, since) => host.sim.eventsSince(since).filter((e) => e.kind === 'shot' && e.player === name);

// A drives, B is at the gun over a ~150 ms link, T stands on the land ahead and to the left
const A = add('A'), B = add('B', 2, 2), T = add('T');
const T_AT = { x: 300, z: 68 };
walk(T, T_AT.x, T_AT.z);
const boat = await spawnBoat(A, 40, 30);
check(boat?.type === 'boat', 'a speedboat made, its maker at the wheel');
const id = boat.id;
walk(B, 40, 33);
await tick(4);
let r = await enter(B, id, 'passenger');
check(r.some((x) => x.ok) && B.c.seat()?.role === 'passenger', `B takes the seat beside the wheel, the gun's (${JSON.stringify(r)})`);
const tAvatar = () => B.c.traffic.avatars.find((a) => a.player === 'T');
check(!!tAvatar(), 'B\'s page has T standing on the land');

// a run at ~15 m/s along the pond; B fires 10 shots once T is ~60 m off, aimed on its page as it draws boat and T
const hold = () => {
  const m = craft(id).core.motion;
  A.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: m.speed < 15 ? 1 : 0.25, steer: 0, drift: false } });
  const q = craft(id).core.pose;
  for (const p of [A, B]) p.c.send({ kind: 'view', view: { focus: { x: q.x, z: q.z } } });
};
// what B's page aims at: from the mount on the boat as drawn, to T's chest as drawn; to: the point under the crosshair
const aim = () => {
  const c = B.c.crafts().find((q) => q.id === id), d = c.core.drawn(B.c.time.alpha), from = mountPoint(GUN, d);
  const a = tAvatar(), t = B.c.traffic.avatarPose(a, B.c.time.alpha, { x: 0, y: 0, z: 0, h: 0 });
  const dx = t.x - from.x, dy = t.y + 1.2 - from.y, dz = t.z - from.z, h = Math.atan2(dx, dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
  return { from, h, pitch, dist: Math.hypot(dx, dz), bow: Math.atan2(Math.sin(h - d.h), Math.cos(h - d.h)) };
};
const water = { raycast: (o, d, max) => (d.y < 0 ? Math.min(max, (o.y - (G - 1)) / -d.y) : Infinity) };
let lowest = 100;
const probe = async (withTo) => {
  // (each probe a run of its own: the boat put back at the start, at speed by the time T is 60 m off)
  A.c.send({ kind: 'request', request: { kind: 'placeCraft', spot: { x: 40, y: G - 1, z: 30, h: Math.PI / 2 } } });
  await tick(10);
  if (B.c.seat()?.role !== 'passenger') return { sent: 0, shots: 0, hits: 0, speed: 0, dist: 0, bow: 0 };
  for (let i = 0; i < 2000 && aim().dist > 60; i++) await tick(1, hold);
  const arms = new Arms(), t0 = host.sim.tick, speeds = [], at = aim();
  let shots = 0;
  for (let i = 0; i < 60 && shots < 10; i++) {
    await tick(1, () => {
      hold();
      const a = aim();
      const before = arms.wait;
      if (withTo) arms.update(STEP, B.c, a.h, a.pitch, null, true, { weapon: GUN.weapon, to: () => aimPoint(B.c, water, a.from, aimDir(a.h, a.pitch)) });
      else arms.update(STEP, B.c, a.h, a.pitch, null, true, { weapon: GUN.weapon, to: () => undefined });
      if (arms.wait > before) shots++;
      speeds.push(craft(id).core.motion.speed);
      // (T kept on their feet: the heavy machine gun downs them in 5 hits, and a body lying is the aim's miss, not the gun's)
      const left = host.sim.lives.hp('player:T') ?? 100;
      lowest = Math.min(lowest, left);
      if (left <= 40) host.sim.lives.heal('player:T');
    });
  }
  await tick(8, hold);
  const s = shotsOf('B', t0), hits = s.filter((e) => e.hit?.kind === 'avatar' && e.hit.id === tAvatar().id).length;
  return { sent: shots, shots: s.length, hits, speed: Math.min(...speeds), dist: at.dist, bow: (at.bow * 180) / Math.PI };
};
// (the direction alone first: T unhurt, standing for both)
const dirOnly = await probe(false);
lowest = 100;
const withTo = await probe(true);
check(withTo.speed > 13.5 && withTo.dist > 55 && withTo.sent === 10 && withTo.hits >= 8,
  `from a boat at ${withTo.speed.toFixed(1)} m/s, T ${withTo.dist.toFixed(0)} m off and ${Math.abs(withTo.bow).toFixed(0)}° off the bow, ~150 ms link: ${withTo.hits} of ${withTo.shots} shots hit (at least 8 of 10)`);
check(lowest < 100, `T is hurt by them (down to ${lowest})`);
check(dirOnly.shots === 10 && dirOnly.hits <= 3, `the same shots with a direction alone: ${dirOnly.hits} of ${dirOnly.shots} hit (the aim point is what makes them land)`);

// out of the swing: astern and straight up, within it (the boat brought to a stop first)
await tick(45, () => A.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: craft(id).core.motion.speed > 0.5 ? -1 : 0, steer: 0, drift: false } }));
const DEG = 180 / Math.PI;
const swing = async (to) => {
  const t0 = host.sim.tick;
  await tick(10);
  const p = craft(id).core.pose, from = mountPoint(GUN, p);
  B.c.send({ kind: 'fire', slot: 1, h: 0, pitch: 0, to: to(p, from) });
  await tick(6);
  const s = shotsOf('B', t0)[0];
  if (!s) return null;
  const dx = s.to.x - s.at.x, dy = s.to.y - s.at.y, dz = s.to.z - s.at.z, h = Math.atan2(dx, dz);
  return { off: Math.atan2(Math.sin(h - p.h), Math.cos(h - p.h)) * DEG, pitch: Math.atan2(dy, Math.hypot(dx, dz)) * DEG, from: Math.hypot(s.at.x - from.x, s.at.z - from.z) };
};
const astern = await swing((p, f) => ({ x: f.x - Math.sin(p.h) * 100, y: f.y, z: f.z - Math.cos(p.h) * 100 }));
const up = await swing((p, f) => ({ x: f.x + Math.sin(p.h) * 5, y: f.y + 100, z: f.z + Math.cos(p.h) * 5 }));
check(!!astern && Math.abs(astern.off) <= GUN.arc * DEG + 1 && Math.abs(astern.off) > 90 && astern.from < 1,
  `a shot aimed astern leaves at the swing's stop, from the mount (${astern && `${astern.off.toFixed(0)}° off the bow, ${astern.from.toFixed(2)} m from it`})`);
check(!!up && up.pitch <= GUN.pitch[1] * DEG + 0.5, `a shot aimed straight up leaves at the pitch's stop (${up?.pitch.toFixed(1)}°)`);
const t1 = host.sim.tick;
A.c.send({ kind: 'fire', slot: 1, h: 0, pitch: 0 });
await tick(6);
check(shotsOf('A', t1).length === 0, 'the wheel fires nothing');

// a player alone: from the wheel to the gun with C (nav/board.ts), fires, the boat drifting on; back to the wheel
const S = add('S');
const solo = await spawnBoat(S, 60, 15);
const sid = solo.id;
for (let i = 0; i < 90; i++) await tick(1, () => S.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: 1, steer: 0, drift: false } }));
let rode = null, boarded = null;
const shell = { id: 'boat', boards: ['boat'], board: (c, from) => { boarded = { c, from }; return true; } };
const nav = { sim: S.c, craft: shell, onFoot: false };
const swapper = new Boarding(nav, () => [shell], () => {}, () => ({ ride: (ref, type, label, from) => { rode = { ref, type, from }; return true; } }));
const v0 = craft(sid).core.motion.speed;
check(swapper.changeSeat(), 'C at the wheel of a boat asks for its gun');
for (let i = 0; i < 8 && !rode; i++) { await tick(1); swapper.update(); }
check(S.c.seat()?.role === 'passenger' && rode?.ref.id === sid && rode.from === shell && craft(sid).pilot === null,
  `alone, from the wheel to the gun: the gunner's shell takes over from the boat's (${JSON.stringify(S.c.seat())})`);
let t2 = host.sim.tick;
const sp = craft(sid).core.pose, sf = mountPoint(GUN, sp);
S.c.send({ kind: 'fire', slot: 1, h: sp.h, pitch: 0, to: { x: sf.x + Math.sin(sp.h) * 50, y: sf.y, z: sf.z + Math.cos(sp.h) * 50 } });
await tick(20);
const ss = shotsOf('S', t2), v1 = craft(sid).core.motion.speed;
check(ss.length === 1, `the gun fires for the player alone (${ss.length} shot)`);
check(v1 > 0.5 && v1 < v0, `the boat drifts on without its pilot (${v0.toFixed(1)} -> ${v1.toFixed(1)} m/s)`);
nav.craft = { id: 'passenger' };
check(swapper.changeSeat(), 'C at the gun asks for the free wheel');
for (let i = 0; i < 8 && !boarded; i++) { await tick(1); swapper.update(); }
check(S.c.seat()?.role === 'pilot' && boarded?.c.id === sid && boarded.from === nav.craft && craft(sid).pilot === 'S', 'back at the wheel: the boat\'s shell takes over from the gunner\'s');
const p0 = { ...craft(sid).core.pose };
for (let i = 0; i < 30; i++) await tick(1, () => S.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: 1, steer: 1, drift: false } }));
const p1 = craft(sid).core.pose;
check(Math.abs(p1.h - p0.h) > 0.2, `the wheel steers it again (turned ${(p1.h - p0.h).toFixed(2)} rad)`);

// the armoured car's turret (a car's gunner seat): its gunner's MG hits a player 40 m off its side from the mount on its
// roof; the driver's seat fires nothing
{
  const AX = 200, AZ = 90, cid = 9001, ref = { kind: 'car', id: cid }, TURRET = mountOf(SEATS.car.armouredCar, { role: 'passenger', index: 0 });
  host.sim.traffic.detachedCars.push({ kind: 'car', id: cid, vt: 'car', e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1, len: 4.6, bus: false,
    col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null, geo: { px: 0, py: 0, cx: AX, cy: AZ, z: G, fx: 0, fy: 1 },
    detachedPose: { x: AX, y: G, z: AZ, h: 0, pitch: 0, roll: 0 } });
  const D = add('AD'), Gn = add('AG'), U = add('AU');
  walk(D, AX + 2, AZ); walk(Gn, AX - 2, AZ); walk(U, AX + 40, AZ);
  await tick(5);
  await host.sim.loadPhysics({ x: AX, z: AZ });
  D.c.send({ kind: 'enterSeat', entity: ref, role: 'driver', choice: 'armouredCar' });
  await tick(6);
  Gn.c.send({ kind: 'enterSeat', entity: ref, role: 'passenger' });
  await tick(8);
  const u = () => Gn.c.traffic.avatars.find((a) => a.player === 'AU');
  const pose = () => host.sim.traffic.detachedCars.find((c) => c.id === cid).detachedPose;
  const t3 = host.sim.tick;
  for (let i = 0; i < 10; i++) {
    const p = pose(), from = mountPoint(TURRET, p), to = { x: AX + 40, y: G + 1.0, z: AZ };
    Gn.c.send({ kind: 'fire', slot: 1, h: Math.atan2(to.x - from.x, to.z - from.z), pitch: 0, to });
    D.c.send({ kind: 'fire', slot: 1, h: Math.PI / 2, pitch: 0, to });
    await tick(3);
  }
  await tick(4);
  const g = shotsOf('AG', t3), uid = u()?.id, hits = g.filter((e) => e.hit?.kind === 'avatar' && e.hit.id === uid).length;
  const from = mountPoint(TURRET, pose()), off = g[0] ? Math.hypot(g[0].at.x - from.x, g[0].at.y - from.y, g[0].at.z - from.z) : null;
  check(Gn.c.seat()?.role === 'passenger' && Gn.c.seat()?.index === 0 && g.length >= 8 && g.every((e) => e.weapon === TURRET.weapon) && hits >= 8 && off !== null && off < 0.05,
    `the armoured car's turret gunner fires its heavy machine gun from the roof mount (${g.length} shots, ${hits} hit a player 40 m off its side, the first ${off?.toFixed(2)} m from the mount)`);
  check(shotsOf('AD', t3).length === 0, 'the armoured car\'s driver fires nothing');

  // where the gunner aims is where the others' pages draw the turret turned (view/mount-guns.ts reads passengers()):
  // their shots to its side turn it there, their look round (aimMount) too, at once on their own page, a lift past the
  // gun's stop held at it
  const aimOn = (P) => P.c.passengers().find((q) => q[2] === 'AG')?.[4];
  const fired = aimOn(U), deg = (a) => a && `${(a[0] * DEG).toFixed(0)}°/${(a[1] * DEG).toFixed(0)}°`;
  const m = mountPoint(TURRET, pose()), down = Math.atan2(G + 1.0 - m.y, AX + 40 - m.x);
  check(!!fired && Math.abs(fired[0] - Math.PI / 2) < 0.05 && Math.abs(fired[1] - down) < 0.02,
    `another page has the turret turned where its gunner fired, to the car's left (${deg(fired)})`);
  Gn.c.aimMount(-1, 1.2);
  const own = aimOn(Gn);
  await tick(6);
  const looked = aimOn(U);
  check(!!own && own[0] === -1 && own[1] === 1.2 && !!looked && Math.abs(looked[0] + 1) < 0.01 && Math.abs(looked[1] - TURRET.pitch[1]) < 0.01,
    `the gunner looks round: on their page at once (${deg(own)}), on another's as the host holds it, the lift at the gun's stop (${deg(looked)})`);

  // the heavy machine gun hits harder than the carried MG's 10, never runs dry but runs hot: a trigger held through the page
  // (Arms, the real client) stops when the gun is full, sends nothing while the host says it is hot, and fires again
  // once it has cooled; the heat shows on the gunner's page (the HUD's bar reads it)
  const { weaponById } = await imp('src/sim/weapons/index.ts');
  const hmg = weaponById(TURRET.weapon), mg = weaponById('mg');
  // (U is down from the shots above: whole again to be hit once more)
  host.sim.whole('AU');
  await tick(2);
  const hpA = host.sim.lives.hp('player:AU') ?? 100;
  { const p = pose(), f = mountPoint(TURRET, p), to = { x: AX + 40, y: G + 1.0, z: AZ };
    Gn.c.send({ kind: 'fire', slot: 1, h: Math.atan2(to.x - f.x, to.z - f.z), pitch: 0, to }); }
  await tick(6);
  const hpB = host.sim.lives.hp('player:AU') ?? 100;
  check(hpA - hpB === hmg.damage.points && hmg.damage.points > mg.damage.points,
    `one heavy machine gun hit takes ${hpA - hpB} of a player's health (the carried MG's ${mg.damage.points})`);
  await tick(150);
  const arms = new Arms(), send = Gn.c.send.bind(Gn.c);
  const held = [];
  let sentHot = 0, sawHot = null, sawCool = null, maxHeat = 0;
  Gn.c.send = (c) => { if (c.kind === 'fire' && Gn.c.gunHeat()?.[1]) sentHot++; send(c); };
  arms.trigger = true;
  const away = { x: AX - 60, y: G + 1.0, z: AZ }, HOLD = 15 * 30;
  for (let i = 0; i < HOLD; i++) {
    await tick(1, () => {
      const f = mountPoint(TURRET, pose());
      arms.update(STEP, Gn.c, Math.atan2(away.x - f.x, away.z - f.z), 0, null, false, { weapon: TURRET.weapon, to: () => away });
    });
    // (the host keeps its events for a while only: the held trigger's shots gathered as they go)
    for (const e of shotsOf('AG', host.sim.tick - 3)) if (!held.includes(e.tick)) held.push(e.tick);
    const gh = Gn.c.gunHeat();
    maxHeat = Math.max(maxHeat, gh?.[0] ?? 0);
    if (gh?.[1] && sawHot === null) sawHot = i;
    if (sawHot !== null && sawCool === null && !gh?.[1]) sawCool = i;
  }
  arms.trigger = false;
  Gn.c.send = send;
  const gaps = held.slice(1).map((t, k) => t - held[k]);
  const lock = Math.max(0, ...gaps) / 30, firstLock = gaps.findIndex((d) => d / 30 > 1);
  check(sawHot !== null && sawHot < 8 * 30 && maxHeat === 20 && firstLock > 30,
    `held fire brings the heavy machine gun to full heat and it stops (${firstLock + 1} shots, hot on the page after ${(sawHot / 30).toFixed(1)} s)`);
  check(sentHot === 0 && lock > 1.5 && lock < 3,
    `while hot it fires nothing, the page sends no shot (${sentHot}); it is stopped ${lock.toFixed(1)} s`);
  check(sawCool !== null && held.length > firstLock + 10 && held.length > 2 * mg.magazine.size,
    `after cooling it fires again, ${held.length} shots in ${HOLD / 30} s held, never empty (the carried MG's magazine holds ${mg.magazine.size})`);
}

host.dispose?.();
if (fail.length) { for (const f of fail) console.log(`FAIL ${f}`); process.exit(1); }
process.exit(0);
