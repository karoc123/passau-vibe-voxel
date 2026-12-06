// A craft crashes, through the real host (host/node.ts nodeHost, a client per player over a CloneLink) on a synthetic
// world with a wall and a pond: every plane type flown into the wall leaves its wreck at the wall's foot under where
// it hit (not put back in the air), the wall broken there (one crater, as a weapon's), its pilot on foot beside it,
// hurt and standing, both told to the page; flown into the pond, the wreck afloat there and its pilot swimming beside
// it; T on one flying puts it back and leaves it whole. A helicopter flown into the wall at its top speed, with a
// passenger: the same, both out beside it. A bump breaks nothing. One crash alone never kills whoever sits in a whole
// vehicle, by every type's numbers.
// usage (in web/): node tools/crash.mjs; prints PASS lines, or FAIL and exit 1
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 37');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { HEALTH } = await imp('src/sim/health.ts');
const { FLOAT } = await imp('src/sim/swim.ts');
const { makeCore, craftOf } = await imp('src/sim/crafts/index.ts');
const { DEFAULT_TUNING } = await imp('src/sim/tuning.ts');
const { craftSolids, reach } = await imp('src/sim/solids.ts');
const { SPAWN_HEIGHT } = await imp('src/sim/craft/craft-collision.ts');
const { frameOf, gridToMap, absToCellZ } = await imp('src/core/layers.ts');

const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));

// flat land, a wall across the planes' way (x 600), a pond along the south edge
const G = 5, WATER = G - 2, WALL = { x0: 600, x1: 620, z0: 150, z1: 480, y0: G, y1: G + 90, mat: 'wall' };
const pond = (x, z) => x > 250 && x < 730 && z > 25 && z < 95;
const { dir, data } = await synthData({ size: [768, 512], ground: (x, z) => (pond(x, z) ? WATER : G), surface: (x, z) => (pond(x, z) ? 'water' : 'grass'), boxes: [WALL] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, stands: false }, data), sim = host.sim;
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
// the craters the host hands on (the weapons' path, WorldSim.takeDamage), each with its tick and its middle in map metres
const frame = frameOf(data.meta), take = sim.takeDamage.bind(sim), craters = [];
sim.takeDamage = () => {
  const d = take();
  for (const { op } of d) if (op.kind === 'sphere') { const [x, z] = gridToMap(frame, op.col, op.row); craters.push({ tick: sim.tick, x, y: absToCellZ(frame, op.z), z, r: op.r }); }
  return d;
};
const cratersSince = (t) => craters.filter((c) => c.tick > t);
// a wrecking crash into the wall: one crater, a metre or more into the wall's face near where it hit, sized between
// its clamps
const broke = (since, at) => {
  const c = cratersSince(since);
  return { ok: c.length === 1 && c[0].x - c[0].r < WALL.x0 && c[0].x + c[0].r > WALL.x0 + 1 && Math.hypot(c[0].x - at.x, c[0].z - at.z) < 15 && c[0].r >= 1.5 && c[0].r <= 4,
    text: c.map((q) => `r ${q.r} at x ${q.x}, ${q.y - G} m up, ${f1(Math.hypot(q.x - at.x, q.z - at.z))} m from the craft`).join('; ') || 'none' };
};
const all = [];
const add = (name) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  const p = { c, link, name };
  all.push(p);
  return p;
};
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) { for (const p of all) p.c.update(STEP); host.update(STEP); for (const p of all) p.link.deliver(); await settle(); }
};
const hp = (name) => sim.lives.hp(`player:${name}`) ?? HEALTH.player.max;
let players = 0;
// a player made the pilot of a new craft of type put down at spot; the host's craft
const fly = async (type, spot) => {
  const P = add(`p${players++}`), before = new Set(sim.crafts.keys());
  P.c.send({ kind: 'view', view: { focus: { x: spot.x, z: spot.z } } });
  P.c.send({ kind: 'request', request: { kind: 'craft', type, spot } });
  await tick(3);
  P.craft = [...sim.crafts.values()].find((c) => !before.has(c.id));
  return P;
};
// ticks with the pilot's input until done (at most n); whether it was
const until = async (P, input, done, n = 600) => {
  for (let i = 0; i < n; i++) {
    if (done()) return true;
    if (input && P.c.seat()?.role === 'pilot') P.c.send({ kind: 'seatInput', role: 'pilot', input: typeof input === 'function' ? input() : input });
    await tick();
  }
  return done();
};
// m from a walker's pose to the craft's middle (a wing's tip is 5 m out); Infinity: the walker stands in one of its boxes
const NEAR = 8;
const off = (c, w) => (craftSolids(c.type, c.core.pose).some((b) => reach(b, w.x, w.z, w.y) > 0) ? Infinity : Math.hypot(w.x - c.core.pose.x, w.z - c.core.pose.z));
// what a crash left, read on the host and on the pilot's page: the wreck, where; the pilot, where and how
const left = async (P, crashAt, since) => {
  const c = P.craft, id = { kind: 'craft', id: c.id };
  const out = await until(P, null, () => sim.players.get(P.name)?.seat?.role === 'walker', 900);
  await tick(5);
  const at = { ...c.core.pose }, w = sim.players.get(P.name).walk?.pose;
  await tick(120);
  const later = c.core.pose, seen = P.c.crafts().find((q) => q.id === c.id);
  const told = P.c.eventsSince(since).find((e) => e.kind === 'back' && e.player === P.name);
  return { out, w, at, told, wreck: sim.wrecked(id) && seen?.wreck === true && P.c.health(`craft:${c.id}`)?.hp === 0,
    moved: Math.hypot(at.x - crashAt.x, at.z - crashAt.z), drift: Math.hypot(later.x - at.x, later.y - at.y, later.z - at.z),
    beside: w ? off(c, w) : Infinity, hp: hp(P.name), page: P.c.health(`player:${P.name}`)?.hp ?? null, role: P.c.seat()?.role, down: sim.isDown(P.name) };
};
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : String(v));

const PLANES = ['floatplane', 'jet', 'fighter'];
const LEVEL = { turn: 0, pitch: 0, throttle: 1 };
let z = 190;
for (const type of PLANES) {
  const cfg = makeCore(type, DEFAULT_TUNING.crafts).cfg;

  // into the wall, 40 m up
  {
    const P = await fly(type, { x: 430, y: G + 40, z, h: Math.PI / 2 }), f = P.craft.core.flight, since = sim.tick;
    const crashed = await until(P, LEVEL, () => f.state === 'crashed'), crashAt = { ...P.craft.core.pose }, kmh = Math.round(f.v * 3.6);
    const r = await left(P, crashAt, since), ground = r.at.y - G;
    check(crashed && crashAt.x > WALL.x0 - 12 && crashAt.y > G + 30 && r.wreck && r.moved < 0.01 && r.drift < 0.01 && ground > 0 && ground < cfg.RADIUS + 0.1 && f.state === 'crashed',
      `${type} into a wall at ${kmh} km/h: a wreck at the wall's foot under where it hit, not put back (hit at x ${f1(crashAt.x)}, ${f1(crashAt.y - G)} m up; lies ${f1(r.moved)} m from there, ${f1(ground)} m over the ground; a wreck on the host and the page: ${r.wreck})`);
    const b = broke(since, crashAt);
    check(b.ok, `${type} into a wall at ${kmh} km/h: the wall broken where it hit, one crater (${b.text})`);
    check(r.out && r.role === 'walker' && r.beside < NEAR && r.w && Math.abs(r.w.y - G) < 0.3 && !r.w.swim,
      `${type} into a wall: its pilot on foot on the ground beside the wreck (${f1(r.beside)} m from it, feet ${f1((r.w?.y ?? NaN) - G)} m over the ground; the page's seat: ${r.role})`);
    check(r.hp < HEALTH.player.max && r.hp > 0 && !r.down && r.page === Math.ceil(r.hp) && r.told && Math.hypot(r.told.to.x - r.w.x, r.told.to.z - r.w.z) < 0.01,
      `${type} into a wall: its pilot hurt and standing (${f1(r.hp)} of ${HEALTH.player.max}; ${r.page} on the page), the page told where (${JSON.stringify(r.told?.to)})`);
  }

  // into the pond, nose down
  {
    const P = await fly(type, { x: 300, y: WATER + 45, z: 40 + 20 * PLANES.indexOf(type), h: Math.PI / 2 }), f = P.craft.core.flight, since = sim.tick;
    const crashed = await until(P, { turn: 0, pitch: -1, throttle: 1 }, () => f.state === 'crashed'), crashAt = { ...P.craft.core.pose };
    const r = await left(P, crashAt, since);
    check(crashed && pond(crashAt.x, crashAt.z) && r.wreck && r.moved < 0.01 && r.drift < 0.01 && Math.abs(r.at.y - WATER - cfg.FLOAT_H) < 0.05,
      `${type} into the water: a wreck afloat where it came down (x ${f1(crashAt.x)}; lies ${f1(r.moved)} m from there, ${f1(r.at.y - WATER)} m over the water)`);
    check(r.out && r.role === 'walker' && r.beside < NEAR && r.w?.swim === true && pond(r.w.x, r.w.z) && r.w.y <= WATER + 0.01 && r.w.y >= WATER - FLOAT - 0.01 && r.hp > 0 && r.hp < HEALTH.player.max && !r.down,
      `${type} into the water: its pilot swimming beside the wreck (${f1(r.beside)} m from it, feet ${f1(WATER - (r.w?.y ?? NaN))} m under its top, swim: ${r.w?.swim}; health ${f1(r.hp)})`);
  }

  // T on one flying: put back, whole, its pilot at the controls
  {
    const P = await fly(type, { x: 150, y: G + 80, z: 120, h: Math.PI / 2 }), f = P.craft.core.flight, id = { kind: 'craft', id: P.craft.id };
    await until(P, LEVEL, () => false, 150);
    const x = f.p.x, jumps = f.jumps;
    P.c.results('resetCraft');
    P.c.send({ kind: 'request', request: { kind: 'resetCraft' } });
    await tick(4);
    const ok = P.c.results('resetCraft');
    check(ok.length === 1 && ok[0].ok && f.jumps === jumps + 1 && f.p.x < x - 50 && f.state === 'air' && !sim.wrecked(id) && P.c.seat()?.role === 'pilot' && hp(P.name) === HEALTH.player.max,
      `${type} flying, T: put back ${f1(x - f.p.x)} m along its way, flying and whole, its pilot at the controls (${JSON.stringify(ok)})`);
    sim.removeCraft(P.craft.id);
    await tick(2);
  }
  z += 100;
}

// a wreck is not put back by T: a floatplane shot to 0 in the air glides down with its pilot in it
{
  const P = await fly('floatplane', { x: 150, y: G + 80, z: 120, h: Math.PI / 2 }), f = P.craft.core.flight;
  await until(P, LEVEL, () => false, 150);
  // (the host's own hurt, as a hit's: aiming a weapon at a plane in flight is the fighter gate's)
  sim.hurt({ kind: 'craft', id: P.craft.id }, 'bullet', 1e4);
  await tick(3);
  const x = f.p.x, jumps = f.jumps;
  P.c.results('resetCraft');
  P.c.send({ kind: 'request', request: { kind: 'resetCraft' } });
  await tick(4);
  const no = P.c.results('resetCraft');
  check(sim.wrecked({ kind: 'craft', id: P.craft.id }) && no.length === 1 && !no[0].ok && f.jumps === jumps && f.p.x > x,
    `a floatplane shot to a wreck in the air, T: not taken, it glides on (${JSON.stringify(no)})`);
  sim.removeCraft(P.craft.id);
  await tick(2);
}

// a helicopter into the wall at its top speed, a passenger aboard: wrecked, let down, both out beside it
{
  const top = DEFAULT_TUNING.crafts.helicopter.law.accel / DEFAULT_TUNING.crafts.helicopter.law.drag;
  const P = await fly('helicopter', { x: 150, y: G + SPAWN_HEIGHT.helicopter, z: 440, h: Math.PI / 2 }), c = P.craft, id = { kind: 'craft', id: c.id };
  const Q = add('q');
  Q.c.send({ kind: 'view', view: { focus: { x: 150, z: 440 } } });
  Q.c.send({ kind: 'request', request: { kind: 'walk', pose: { x: 150, y: G, z: 443, h: 0, moving: false } } });
  await tick(3);
  Q.c.send({ kind: 'enterSeat', entity: id, role: 'passenger' });
  await tick(3);
  const since = sim.tick, aboard = sim.players.get('q')?.seat?.role === 'passenger';
  let speed = 0;
  const wrecked = await until(P, () => ({ turn: 0, drive: 1, lift: c.core.pose.y < G + 30 ? 1 : 0, side: 0 }), () => { if (!sim.wrecked(id)) speed = Math.max(speed, c.core.motion.speed); return sim.wrecked(id); }, 1200);
  const crashAt = { ...c.core.pose };
  const r = await left(P, crashAt, since), q = sim.players.get('q'), qw = q?.walk?.pose, b = broke(since, crashAt);
  check(b.ok, `a helicopter into a wall at ${Math.round(speed * 3.6)} km/h: the wall broken where it hit, one crater (${b.text})`);
  check(aboard && wrecked && crashAt.x > WALL.x0 - 12 && r.wreck && r.moved < 2 && r.drift < 0.01 && c.core.motion.grounded,
    `a helicopter into a wall at ${Math.round(speed * 3.6)} km/h (its top ${Math.round(top * 3.6)}), a passenger aboard: a wreck let down at the wall's foot (hit at x ${f1(crashAt.x)}; lies ${f1(r.moved)} m from there, on its skids: ${c.core.motion.grounded})`);
  check(r.out && r.beside < NEAR && Math.abs(r.w.y - G) < 0.3 && r.hp > 0 && r.hp < HEALTH.player.max && !r.down,
    `a helicopter into a wall: its pilot on foot beside the wreck, hurt and standing (${f1(r.beside)} m from it, health ${f1(r.hp)})`);
  check(q?.seat?.role === 'walker' && qw && off(c, qw) < NEAR && Math.hypot(qw.x - r.w.x, qw.z - r.w.z) > 0.5 && hp('q') > 0 && hp('q') < HEALTH.player.max && Q.c.seat()?.role === 'walker',
    `a helicopter into a wall: its passenger on foot beside the wreck too, not where the pilot stands (${f1(qw ? off(c, qw) : NaN)} m from it, ${f1(qw ? Math.hypot(qw.x - r.w.x, qw.z - r.w.z) : NaN)} m from the pilot, health ${f1(hp('q'))})`);
}

// a bump is no crash: each craft that can go slowly, driven into the wall at 30 km/h or more, is whole after, as is
// whoever flies it; a plane skimming the ground (its law's bounce, 15 % of its speed gone in a tick), or landing on its
// wheels, likewise
const whole = (P) => sim.lives.hp(`craft:${P.craft.id}`) === undefined && hp(P.name) === HEALTH.player.max;
{
  const bumps = sim.tick;
  const BUMP = { helicopter: { y: 10, input: { turn: 0, drive: 0.2, lift: 0, side: 0 } }, fireHelicopter: { y: 12, input: { turn: 0, drive: 0.2, lift: 0, side: 0 } }, gunship: { y: 10, input: { turn: 0, drive: 0.25, lift: 0, side: 0 } },
    hovercraft: { y: SPAWN_HEIGHT.hovercraft, input: { turn: 0, drive: 0.5, lift: 0, side: 0 } }, paraglider: { y: 40, input: { turn: 0, drive: 0, lift: 0, side: 0 } } };
  let bz = 200;
  for (const [type, b] of Object.entries(BUMP)) {
    const P = await fly(type, { x: 560, y: G + b.y, z: bz += 50, h: Math.PI / 2, speed: 9.5 }), v = P.craft.core.velocity;
    let was = Math.hypot(v.x, v.z), lost = 0;
    await until(P, b.input, () => { const now = Math.hypot(v.x, v.z); lost = Math.max(lost, was - now); was = now; return lost > 5; }, 300);
    await tick(10);
    check(lost * 3.6 >= 30 && whole(P), `a ${type} bumped into a wall, ${Math.round(lost * 3.6)} km/h lost at once: whole, as is its pilot (craft ${f1(sim.lives.hp(`craft:${P.craft.id}`) ?? HEALTH.craft[type].max)} of ${HEALTH.craft[type].max}, pilot ${f1(hp(P.name))})`);
    sim.removeCraft(P.craft.id);
    await tick(2);
  }
  for (const type of PLANES) {
    const P = await fly(type, { x: 150, y: G + 5, z: 440, h: Math.PI / 2 }), f = P.craft.core.flight, since = sim.tick;
    const skim = () => P.c.eventsSince(since).some((e) => e.kind === 'craft' && e.e.type === 'skim');
    let v = 0, sink = 0;
    const met = await until(P, { turn: 0, pitch: -0.03, throttle: 1 }, () => { if (!skim() && f.state === 'air') { v = f.v; sink = -f.v * Math.sin(f.gamma); } return skim() || f.state !== 'air'; }, 400);
    await tick(5);
    // (one on wheels met gently enough for them lands on them instead)
    const landed = !!P.craft.core.cfg.GEAR && f.state === 'ground' && P.c.eventsSince(since).some((e) => e.kind === 'craft' && e.e.type === 'groundTouchdown');
    check(met && (skim() && f.state === 'air' || landed) && whole(P), `a ${type} ${landed ? 'lands on its wheels' : 'skims the ground'} at ${Math.round(v * 3.6)} km/h, sinking ${f1(sink)} m/s, and ${landed ? 'rolls' : 'flies'} on (${f.state}): whole, as is its pilot`);
    sim.removeCraft(P.craft.id);
    await tick(2);
  }
  check(cratersSince(bumps).length === 0, `no bump, skim or landing breaks anything: no crater (${cratersSince(bumps).length})`);
}

// by the numbers: the most one crash passes on to whoever sits in a whole vehicle of any type is under a player's health
{
  const P = HEALTH.player, bad = [];
  for (const [kind, types] of [['car', HEALTH.car], ['craft', HEALTH.craft]]) for (const [type, t] of Object.entries(types)) {
    // (a type that takes no crash, the gun that stands, passes none on)
    const most = t.take.crash > 0 ? t.max * t.through * P.take.crash : 0;
    // (what is worn or stood on, not sat in, the jetpack, the wingsuit and the skateboard: its crash passes whole to its wearer, as a fall on foot
    // is theirs, and a long one kills as that does)
    if (kind === 'craft' && craftOf(type).worn ? t.through !== 1 : !(most < P.max)) bad.push(`${kind} ${type}: ${most}`);
  }
  check(!bad.length, `one crash alone never kills a healthy player in a vehicle, by every type's numbers (${Object.keys(HEALTH.car).length} cars, ${Object.keys(HEALTH.craft).length} crafts) ${bad.join('; ')}`);
}

host.dispose();
if (fail.length) { for (const f of fail) console.log(`FAIL ${f}`); process.exit(1); }
console.log('PASS crash');
