// The player craft motion laws against the same swept voxel probes as the viewer; and every craft core's wire state
// (docs/adr/0009-layers-and-owners.md: save(), load(); sim/craft/core-state.ts): each field it holds stirred to a
// value of its own, a client's copy loaded from save() (structured-cloned) holds the same but for what core-state.ts
// lists as not on the wire, draws and stands where the core does, and save() shares no object with the core.
// The jetpack's core worn: up onto a roof, its charge's seconds of thrust and on its feet back, empty or unlit falling.
// The wingsuit worn: off the tower into a glide, about 6:1 at about 30 m/s hands off, faster diving, a flare's climb,
// a skid down onto the ground no crash and a wall met at speed one (the host's rule: the speed a tick loses).
// Run from web/ with node tools/craft-motion.mjs.
import { load } from './real-city.mjs';
import { imp } from './lib.mjs';
console.log('PLAN 100');

const { makeWorld, fetchedCollision } = await imp('checks/world.ts');
const { craftWorld, CRAFT_RADIUS, SPAWN_HEIGHT } = await load('sim/craft/craft-collision.ts');
const { CraftMotion } = await load('sim/craft/craft-motion.ts');
const { craftOf } = await load('sim/crafts/index.ts'), law = (kind) => craftOf(kind).tuning.law;
const { meta } = await makeWorld({
  size: [128, 128],
  ground: (_x, z) => z < 40 ? 5 : 6,
  surface: (_x, z) => z < 40 ? 'water' : 'road',
  // (the wall; in the hovercraft's lane at x 30: a voxel of kerb under its right side only, then a step two voxels high)
  boxes: [{ x0: 8, x1: 108, z0: 90, z1: 92, y0: 6, y1: 19, mat: 'wall' },
    { x0: 31, x1: 33, z0: 54, z1: 55, y0: 6, y1: 7, mat: 'wall' }, { x0: 20, x1: 40, z0: 66, z1: 72, y0: 6, y1: 8, mat: 'wall' },
    // (the jetpack's tower, 14 m over the road)
    { x0: 100, x1: 116, z0: 50, z1: 70, y0: 6, y1: 20, mat: 'wall' }],
});

const out = [];
const check = (name, pass) => out.push({ name, pass });
const dt = 1 / 60;
const neutral = { drive: 0, lift: 0, turn: 0, side: 0 };

async function craft(kind) {
  const col = fetchedCollision(meta, { radius: CRAFT_RADIUS[kind] });
  for (let i = 0; i < 1000; i++) {
    col.prefetch({ x: 64, y: 0, z: 64 }, { x: 0, y: 0, z: 0 });
    if (col.surface(64, 64)) return { motion: new CraftMotion(kind, law(kind)), world: craftWorld(kind, col) };
    await new Promise((done) => setTimeout(done, 5));
  }
  throw new Error('Synthetic craft collision tiles did not load');
}

function run({ motion, world }, seconds, input = {}) {
  let result;
  for (let frame = 0; frame < Math.round(seconds / dt); frame++) {
    result = motion.step({ ...neutral, ...input }, dt, world);
    if (result === 'landed' || result === 'splash' || result === 'loading') return result;
  }
  return result;
}

const hover = await craft('hovercraft');
hover.motion.reset({ x: 64, y: 5 + SPAWN_HEIGHT.hovercraft, z: 20 }, 0);
run(hover, 4.5, { drive: 1 });
check('hovercraft crosses a low bank from water to land', hover.motion.p.z > 45 && hover.motion.p.y >= 6 + SPAWN_HEIGHT.hovercraft - 0.03);
run(hover, 16, { drive: -1 });
check('hovercraft crosses from land back to water', hover.motion.p.z < 39 && hover.motion.p.y < 5 + SPAWN_HEIGHT.hovercraft + 0.12);
hover.motion.reset({ x: 64, y: 6 + SPAWN_HEIGHT.hovercraft, z: 75 }, 0);
check('hovercraft stops at a wall, not lifted in front of it', run(hover, 3, { drive: 1 }) === 'blocked' && hover.motion.p.z < 88.1 && hover.motion.p.y < 6 + SPAWN_HEIGHT.hovercraft + 0.05);
{
  // along x 30 from the bank: over the kerb under its side, up the step two voxels high and down again
  const m = hover.motion, at = (z) => 6 + SPAWN_HEIGHT.hovercraft + (z >= 66 && z < 72 ? 2 : 0);
  m.reset({ x: 30, y: at(46), z: 46 }, 0, 8);
  let blocked = 0, jump = 0, kerb = Infinity, top = 0, low = Infinity;
  for (let i = 0; i < 12 * 60 && m.p.z < 82; i++) {
    const y = m.p.y, r = m.step({ ...neutral, drive: 0.6 }, dt, hover.world);
    if (r === 'blocked') blocked++;
    jump = Math.max(jump, Math.abs(m.p.y - y));
    if (m.p.z > 47 && m.p.z < 62) kerb = Math.min(kerb, m.speed);
    if (m.p.z > 66 && m.p.z < 72) { top = Math.max(top, m.p.y); low = Math.min(low, m.p.y - at(m.p.z)); }
  }
  check(`hovercraft passes over a voxel of kerb under its side (slowest ${kerb.toFixed(1)} m/s, blocked ${blocked})`, kerb > 7 && blocked === 0);
  check(`hovercraft climbs a step two voxels high and comes down behind it (to ${top.toFixed(2)}, least ${low.toFixed(2)} over its hover there, at z ${m.p.z.toFixed(0)}, y ${m.p.y.toFixed(2)})`,
    m.p.z >= 82 && blocked === 0 && low > -0.03 && Math.abs(m.p.y - at(82)) < 0.1);
  check(`hovercraft rises and sinks without a jump (the most in a step ${(jump * 100).toFixed(0)} cm)`, jump < 0.15);
}
hover.motion.reset({ x: 64, y: 5 + SPAWN_HEIGHT.hovercraft, z: 8 }, 0, 20);
run(hover, 1, { drive: 1, turn: 1 });
{
  const m = hover.motion, across = Math.abs(-m.velocity.x * Math.cos(m.heading) + m.velocity.z * Math.sin(m.heading));
  check('hovercraft turns right on D (the heading falls) and drifts across its nose', m.heading < -0.6 && across > 3);
}
hover.motion.reset({ x: 64, y: 5 + SPAWN_HEIGHT.hovercraft, z: 8 }, 0, 20);
const glideResult = run(hover, 1);
check('hovercraft glides on with the throttle let go', glideResult === 'moving' && hover.motion.speed > 15 && hover.motion.speed < 19);

// (each kind on the helicopter's law, from the height it is put down at: its skids on the ground, not in it)
for (const kind of ['helicopter', 'gunship', 'fireHelicopter']) {
  const heli = await craft(kind), H = law(kind), top = H.accel / H.drag;
  heli.motion.reset({ x: 64, y: 6 + SPAWN_HEIGHT[kind], z: 50 }, 0);
  run(heli, 2.5, { lift: 1 });
  const altitude = heli.motion.p.y;
  check(`${kind} takes off vertically`, altitude > 6 + SPAWN_HEIGHT[kind] + 0.6 * H.climb * 2.5 && heli.motion.p.x === 64 && heli.motion.p.z === 50);
  run(heli, 5);
  const hoverY = heli.motion.p.y;
  run(heli, 2);
  check(`${kind} holds a steady hover`, Math.abs(heli.motion.p.y - hoverY) < 0.01 && heli.motion.speed < 0.01);
  run(heli, 1.1, { drive: 1 });
  check(`${kind} flies forward above the wall height, nose down`, heli.motion.p.z > 53 && heli.motion.p.y > 20 &&
    heli.motion.pitch < -0.1);
  run(heli, 3, { drive: 1 });
  const fast = heli.motion.speed;
  check(`${kind} gathers speed over seconds, not at once`, fast > 0.45 * top && fast < 0.85 * top);
  run(heli, 6);
  check(`${kind} settles into a hover with the stick let go`, heli.motion.speed < 1);
  run(heli, 1, { turn: 1 });
  check(`${kind} turns right on D (the heading falls)`, heli.motion.heading < -0.5);
  heli.motion.reset({ x: 64, y: 22, z: 50 }, 0);
  run(heli, 2, { side: 1 });
  check(`${kind} slides sideways to the right on E (toward -x at heading 0)`, heli.motion.p.x < 58 && heli.motion.bank > 0.05);
  heli.motion.reset({ x: 64, y: heli.motion.p.y, z: 65 }, 0);
  run(heli, 12, { lift: -1 });
  check(`${kind} lands and remains supported`, Math.abs(heli.motion.p.y - (6 + SPAWN_HEIGHT[kind])) < 0.05 && heli.motion.grounded);
  const parked = { ...heli.motion.p };
  run(heli, 2, { drive: 1, turn: 1 });
  check(`${kind} does not taxi or turn on its skids`, Math.hypot(heli.motion.p.x - parked.x, heli.motion.p.z - parked.z) < 0.01 &&
    heli.motion.heading === 0);
  run(heli, 3, { lift: 1 });
  check(`${kind} can take off again`, heli.motion.p.y > 20);
}

// The fire helicopter's bucket on its line (sim/craft/bucket.ts): hovered low over the river it fills in its fill time,
// hovered higher (its bottom in the water, not deep enough) or over the road it does not; flown fast it trails back;
// over the road with the line slack it lies on the ground beside the skids; a full one let go in its sixteenths
{
  const fh = await craft('fireHelicopter'), F = craftOf('fireHelicopter'), b = F.core(F.tuning).bucket, T = b.t, m = fh.motion;
  const at = { x: 0, y: 0, z: 0 }, still = { x: 0, y: 0, z: 0 }, top = fh.world.surface(64, 20).height;
  const hold = (y, z, s, v = still) => { m.reset({ x: 64, y, z }, 0); for (let t = 0; t < s - 1e-9; t += dt) b.step(m.p, v, 0, dt, fh.world); };
  hold(top + T.line - T.dip / 2, 20, 3);
  const shallow = b.load;
  hold(top + T.line - 1, 20, T.fill / 2);
  const half = b.load;
  hold(top + T.line - 1, 20, T.fill);
  check(`fire helicopter's bucket fills dipped ${T.dip} m into the river: half in ${T.fill / 2} s (${half.toFixed(2)}), full after ${T.fill} s more (${b.load.toFixed(2)}), not with its bottom ${T.dip / 2} m in (${shallow.toFixed(2)})`,
    b.water && shallow === 0 && Math.abs(half - 0.5) < 0.02 && b.load === 1);
  hold(6 + T.line + 3, 50, 0.1);
  b.where(m.p, still, 0, at);
  const hangs = m.p.y - at.y;
  b.where(m.p, { x: 0, y: 0, z: 30 }, 0, at);
  const back = m.p.z - at.z;
  hold(6 + 3, 50, 0.1);
  const rests = b.where(m.p, still, 0, at), beside = Math.hypot(at.x - 64, at.z - 50);
  check(`fire helicopter's bucket hangs ${hangs.toFixed(1)} m under it, trails ${back.toFixed(1)} m back flown at 108 km/h, lies on the road ${beside.toFixed(1)} m beside it landed (at ${at.y.toFixed(2)})`,
    !b.water && Math.abs(hangs - T.line) < 1e-6 && back > 4 && back < T.line && rests && Math.abs(at.y - 6) < 0.01 && beside > 2 && beside <= T.side + 1e-6 && b.load === 1);
  let shares = 0;
  while (b.empty(1 / 16) && shares < 99) shares++;
  check(`a full bucket lets its water go in 16 shares, the next refused (${shares})`, shares === 16 && b.load === 0);
}

{
  const airship = await craft('airship'), m = airship.motion;
  m.reset({ x: 64, y: 6 + SPAWN_HEIGHT.airship, z: 50 }, 0);
  run(airship, 5, { lift: 1 });
  check('airship climbs vertically from its gondola skids', m.p.y > 16 && m.p.y < 21 && m.p.z === 50);
  run(airship, 4, { drive: 1, turn: 0.3 });
  check('airship gathers way and turns slowly', m.speed > 5 && m.speed < 7 && m.heading < -0.3 && m.heading > -0.55);
  run(airship, 6);
  const height = m.p.y;
  run(airship, 3);
  check('airship settles into a steady hover', m.speed < 0.1 && Math.abs(m.p.y - height) < 0.02);
  m.reset({ x: 64, y: 22, z: 50 }, 0);
  run(airship, 13, { lift: -1 });
  check('an airship landing is supported by its gondola', m.grounded && Math.abs(m.p.y - (6 + SPAWN_HEIGHT.airship)) < 0.04);
  const underOverhang = await craft('airship');
  underOverhang.motion.reset({ x: 64, y: 23, z: 77 }, 0, 6);
  const hit = underOverhang.world.sweep({ x: 64, y: 23, z: 77 }, { x: 0, y: 0, z: 12 }, 0, 0);
  const lower = underOverhang.world.sweep({ x: 64, y: 15, z: 77 }, { x: 0, y: 0, z: 12 }, 0, 0);
  check('the envelope stops against a wall before the gondola, but clears it at altitude',
    lower !== 'loading' && !!lower.hit && lower.fraction < 0.5 && hit !== 'loading' && !hit.hit);
}

const glider = await craft('paraglider');
glider.motion.reset({ x: 70, y: 23, z: 45 }, 0, 13);
run(glider, 2, { turn: 1 });
check('paraglider turns right on D and glides toward a landing site', glider.motion.heading < -0.8 &&
  glider.motion.p.x < 66 && glider.motion.p.z > 55 && glider.motion.p.y < 21);
glider.motion.reset({ x: 64, y: 40, z: 45 }, 0, 11);
run(glider, 3);
check('paraglider glides about 8:1 hands up', glider.motion.p.z - 45 > 30 && 40 - glider.motion.p.y < 5);
glider.motion.reset({ x: 64, y: 16, z: 50 }, 0, 11);
check('paraglider touches down on dry ground', run(glider, 20, { drive: -1 }) === 'landed' &&
  Math.abs(glider.motion.p.y - 6.45) < 0.3);
glider.motion.reset({ x: 64, y: 8, z: 30 }, Math.PI, 8);
check('paraglider reports a water landing', run(glider, 4, { drive: -1 }) === 'splash');

// the jetpack as the host steps it (its core: the charge with the motion), worn: input never the core's own neutral
{
  const { makeCore } = await load('sim/crafts/index.ts'), { DEFAULT_TUNING } = await load('sim/tuning.ts');
  const { LEVELS } = await load('sim/tank.ts');
  const col = fetchedCollision(meta, { radius: CRAFT_RADIUS.jetpack });
  for (let i = 0; i < 1000 && !col.surface(108, 60); i++) {
    col.prefetch({ x: 100, y: 0, z: 60 }, { x: 0, y: 0, z: 0 });
    await new Promise((done) => setTimeout(done, 5));
  }
  const core = makeCore('jetpack', DEFAULT_TUNING.crafts), m = core.motion, tank = core.tank, J = law('jetpack');
  const FOOT = 6 + SPAWN_HEIGHT.jetpack, ROOF = 20 + SPAWN_HEIGHT.jetpack;
  // steps while until() is false, at most `seconds`; the seconds it took
  const wear = (seconds, input = {}, until = () => false) => {
    let n = 0;
    for (; n < Math.round(seconds / dt) && !until(); n++) core.step({ ...neutral, ...input }, dt, col);
    return n * dt;
  };
  core.reset({ x: 94, y: FOOT, z: 60, h: Math.PI / 2 });
  wear(0.5);
  check(`jetpack stands on the road (y ${m.p.y.toFixed(2)})`, m.grounded && Math.abs(m.p.y - FOOT) < 0.05);
  // up beside the tower, across onto its roof holding the height, down onto it
  wear(3, { lift: 1 });
  const up = m.p.y;
  wear(1.5, { drive: 1 });
  const held = m.p.y;
  wear(6, { lift: -1 }, () => m.grounded);
  check(`jetpack thrust lifts onto a roof 14 m up (up to ${up.toFixed(1)} in 3 s, across at ${held.toFixed(1)}, stands at x ${m.p.x.toFixed(1)}, y ${m.p.y.toFixed(2)}; charge left ${(tank.share * 100).toFixed(0)} %)`,
    up > 20 && held > 20 && m.grounded && m.p.x > 101 && m.p.x < 115 && Math.abs(m.p.y - ROOF) < 0.05 && tank.power);
  const roofed = wear(5, {}, () => tank.level >= LEVELS);
  check(`jetpack charge comes back standing on the roof (full after ${roofed.toFixed(2)} s)`, tank.level >= LEVELS && roofed < 4.2);
  const full = tank.level;
  wear(6, { drive: 1 }, () => m.grounded && m.p.y < FOOT + 0.05);
  check(`jetpack walked off the roof unlit falls, not held up there (at y ${m.p.y.toFixed(2)}, x ${m.p.x.toFixed(1)}; charge burnt ${full - tank.level})`,
    m.grounded && Math.abs(m.p.y - FOOT) < 0.05 && m.p.x > 116 && tank.level === full);
  // full thrust from the road: the charge's seconds, then a fall
  core.reset({ x: 64, y: FOOT, z: 60, h: 0 });
  tank.level = LEVELS;
  const lasted = wear(12, { lift: 1 }, () => !tank.power), top = m.p.y;
  check(`jetpack charge empties in about 8 s of full thrust (${lasted.toFixed(2)} s, ${top.toFixed(0)} m up)`, lasted > 7.8 && lasted < 8.2);
  let fastest = 0;
  const fell = wear(10, { lift: 1 }, () => (fastest = Math.max(fastest, -m.velocity.y), m.grounded));
  check(`jetpack empty falls, thrust held (to the road in ${fell.toFixed(2)} s, down at ${fastest.toFixed(0)} m/s at the last; the walker's gravity ${J.gravity})`,
    m.grounded && Math.abs(m.p.y - FOOT) < 0.05 && fastest > 25 && fell < Math.sqrt(2 * top / J.gravity) + 1);
  const x0 = m.p.z;
  const back = wear(5, { drive: 1 }, () => tank.level >= LEVELS);
  check(`jetpack empty still walks, and the charge comes back on its feet in about 4 s (full after ${back.toFixed(2)} s, ${(m.p.z - x0).toFixed(1)} m walked)`,
    tank.level >= LEVELS && back > 3.8 && back < 4.2 && m.p.z - x0 > 0.8 * J.walk * back);
  // held in the air with the stick let go, it holds the height and burns the hold's share
  core.reset({ x: 64, y: FOOT, z: 60, h: 0 });
  tank.level = LEVELS;
  wear(1, { lift: 1 });
  wear(1);
  const hy = m.p.y, before = tank.level;
  wear(2);
  check(`jetpack holds the height with the stick let go (${(m.p.y - hy).toFixed(2)} m in 2 s), on less than full thrust's charge`,
    Math.abs(m.p.y - hy) < 0.1 && before - tank.level < 2 * LEVELS / 8 && before - tank.level > 0);
  // not worn (the core's own input): no thrust, it drops
  core.reset({ x: 64, y: FOOT + 10, z: 60, h: 0 });
  for (let i = 0; i < 240 && !m.grounded; i++) core.step(core.neutral, dt, col);
  check('jetpack left in the air with no one in it falls to the ground', m.grounded && Math.abs(m.p.y - FOOT) < 0.05);
  // on foot, over the kerb a voxel high: stepped up, not stopped
  core.reset({ x: 32, y: FOOT, z: 50, h: 0 });
  let topY = 0;
  wear(2, { drive: 1 }, () => (topY = Math.max(topY, m.p.y), false));
  check(`jetpack walks up a kerb a voxel high (over it to z ${m.p.z.toFixed(1)}, up to y ${topY.toFixed(2)})`, m.p.z > 56 && topY > FOOT + 0.9);
}

// the wingsuit as the host steps it, worn
{
  const { makeCore } = await load('sim/crafts/index.ts'), { DEFAULT_TUNING } = await load('sim/tuning.ts');
  const col = fetchedCollision(meta, { radius: CRAFT_RADIUS.wingsuit });
  for (const [x, z] of [[100, 60], [64, 64], [16, 64], [64, 100]]) {
    for (let i = 0; i < 1000 && !col.surface(x, z); i++) {
      col.prefetch({ x, y: 0, z }, { x: 0, y: 0, z: 0 });
      await new Promise((done) => setTimeout(done, 5));
    }
  }
  const core = makeCore('wingsuit', DEFAULT_TUNING.crafts), m = core.motion, safe = craftOf('wingsuit').health.safe;
  const FOOT = 6 + SPAWN_HEIGHT.wingsuit, ROOF = 20 + SPAWN_HEIGHT.wingsuit, TICK = 3;
  const speed = () => Math.hypot(m.velocity.x, m.velocity.y, m.velocity.z);
  // steps while until() is false, at most `seconds`: the most velocity a host's tick (TICK steps) lost or turned
  // (and the steps of the tick it stopped in, its tick taken to its end)
  const wear = (seconds, input = {}, until = () => false) => {
    let most = 0, was = { ...m.velocity }, n = 0;
    const tick = () => {
      most = Math.max(most, Math.hypot(m.velocity.x - was.x, m.velocity.y - was.y, m.velocity.z - was.z));
      was = { ...m.velocity };
    };
    for (; n < Math.round(seconds / dt) && !until(); n++) {
      core.step({ ...neutral, ...input }, dt, col);
      if (n % TICK === TICK - 1) tick();
    }
    for (; n % TICK; n++) core.step({ ...neutral, ...input }, dt, col);
    tick();
    return most;
  };
  // walked off the tower's west edge (x 100), hands off once in the air, down onto the road
  core.reset({ x: 104, y: ROOF, z: 60, h: -Math.PI / 2 });
  wear(0.5);
  check(`wingsuit stands on the roof, its wings folded (y ${m.p.y.toFixed(2)}, wings ${m.throttle.toFixed(2)})`,
    m.grounded && Math.abs(m.p.y - ROOF) < 0.05 && m.throttle < 0.05);
  wear(2, { drive: 1 }, () => !m.grounded);
  let fastest = 0;
  const landing = wear(8, {}, () => (fastest = Math.max(fastest, speed()), m.grounded));
  const out = 100 - m.p.x;
  check(`wingsuit walked off a roof 14 m up glides out and touches down unhurt (${out.toFixed(0)} m out, at most ${(fastest * 3.6).toFixed(0)} km/h, a tick's loss ${landing.toFixed(1)} m/s, safe ${safe})`,
    m.grounded && out > 25 && landing < safe && Math.abs(m.p.y - FOOT) < 0.1);
  wear(3);
  check(`wingsuit skids out on its feet and stands (at ${speed().toFixed(2)} m/s, wings ${m.throttle.toFixed(2)})`, speed() < 0.5 && m.throttle < 0.1);
  // Space for a moment (the touch Jump's 150 ms): off its feet, up and ahead, and down again
  let high = 0, off = false;
  const z0 = m.p.z, x0 = m.p.x;
  wear(0.15, { lift: 1 }, () => (off ||= !m.grounded, false));
  wear(3, {}, () => (high = Math.max(high, m.p.y - FOOT), off ||= !m.grounded, off && m.grounded));
  check(`wingsuit jumps on Space held a moment (off its feet ${off}, ${high.toFixed(2)} m up, ${Math.hypot(m.p.x - x0, m.p.z - z0).toFixed(1)} m on, down again ${m.grounded})`,
    off && high > 0.8 && m.grounded);
  // hands off high up: the glide settles
  const glide = (input, from = 30) => {
    core.reset({ x: 4, y: 110, z: 64, h: Math.PI / 2, speed: from });
    m.velocity.y = -from / 6;
    wear(1, input);
    const x0 = m.p.x, y0 = m.p.y;
    wear(2, input);
    return { ratio: (m.p.x - x0) / (y0 - m.p.y), kmh: speed() * 3.6, sink: (y0 - m.p.y) / 2 };
  };
  const flat = glide({}), dive = glide({ drive: 1 });
  check(`wingsuit glides about 6:1 at about 108 km/h hands off (${flat.ratio.toFixed(1)}:1 at ${flat.kmh.toFixed(0)} km/h)`,
    flat.ratio > 5 && flat.ratio < 7 && flat.kmh > 95 && flat.kmh < 120);
  check(`wingsuit dives faster and steeper on W (${dive.ratio.toFixed(1)}:1 at ${dive.kmh.toFixed(0)} km/h, sinking ${dive.sink.toFixed(1)} m/s against ${flat.sink.toFixed(1)})`,
    dive.kmh > flat.kmh + 15 && dive.ratio < 4);
  // out of a dive's speed S flares: a climb, the speed paid for it, never over the top
  core.reset({ x: 4, y: 100, z: 64, h: Math.PI / 2, speed: 45 });
  m.velocity.y = -12;
  let top = 0, steepest = -Infinity;
  wear(2.5, { drive: -1 }, () => (top = Math.max(top, m.p.y), steepest = Math.max(steepest, Math.atan2(m.velocity.y, Math.hypot(m.velocity.x, m.velocity.z))), false));
  check(`wingsuit flares into a climb on S, not a loop (up to ${(top - 100).toFixed(1)} m over where it started, climbing at most ${steepest.toFixed(2)} rad, ${(speed() * 3.6).toFixed(0)} km/h left)`,
    top > 101 && steepest < Math.PI / 3 && m.velocity.x > 0);
  // the turn: the way turns with it
  core.reset({ x: 30, y: 100, z: 64, h: Math.PI / 2, speed: 30 });
  wear(1.5, { turn: 1 });
  check(`wingsuit turns on D in the air (heading ${m.heading.toFixed(2)}, its way along it)`,
    m.heading < Math.PI / 2 - 1 && Math.abs(Math.atan2(m.velocity.x, m.velocity.z) - m.heading) < 0.1);
  // a wall at speed: stopped there, the tick's loss a crash
  core.reset({ x: 64, y: 14, z: 60, h: 0, speed: 30 });
  m.velocity.y = -5;
  const wall = wear(2, {}, () => m.grounded);
  check(`wingsuit flown into a wall at 108 km/h stops at it and crashes (a tick's loss ${wall.toFixed(0)} m/s, at z ${m.p.z.toFixed(1)})`,
    wall > safe + 10 && m.p.z < 90);
}

// The skateboard on a street of its own: a ledge a voxel high across it, a low wall's rail (0.6 m) along it, and the
// rails as the host reads them off a street (its kerbs) and a few barriers (a fence none).
{
  const { SKATE_HEIGHT } = await load('sim/craft/craft-motion.ts'), { railsFrom, Rails } = await load('sim/rails.ts');
  const { meta: skate } = await makeWorld({ size: [128, 128], ground: () => 6, boxes: [{ x0: 40, x1: 90, z0: 60, z1: 62, y0: 6, y1: 7, mat: 'wall' }] });
  const col = fetchedCollision(skate, { radius: CRAFT_RADIUS.skateboard });
  for (let i = 0; i < 1000 && !(col.surface(64, 64) && col.surface(20, 100)); i++) {
    col.prefetch({ x: 64, y: 0, z: 64 }, { x: 0, y: 0, z: 0 });
    await new Promise((done) => setTimeout(done, 5));
  }
  const rails = new Rails();
  rails.add([20, 20], [20, 50], 0.6);
  // (the rails as the host gets them; given here, as the module that keeps them per map may be another copy)
  const world = Object.create(craftWorld('skateboard', col), { rails: { value: rails } });
  const m = new CraftMotion('skateboard', law('skateboard')), S = law('skateboard'), ROAD = 6 + SKATE_HEIGHT;
  const ride = (seconds, input = {}, until = () => false) => {
    let n = 0, r;
    for (; n < Math.round(seconds / dt) && !until(); n++) r = m.step({ ...neutral, ...input }, dt, world, true);
    return { t: n * dt, r };
  };
  const along = () => Math.abs(m.velocity.x * Math.cos(m.heading) - m.velocity.z * Math.sin(m.heading));
  // (a press of the jump: let go first, so it pops)
  const ollie = () => { ride(dt); ride(dt, { lift: 1 }); };

  m.reset({ x: 64, y: ROAD, z: 10 }, 0);
  ride(3, { drive: 1 });
  const pushed = m.speed;
  check(`skateboard pushed on the flat for 3 s rolls at about a run's pace, on its wheels (${pushed.toFixed(1)} m/s, ${S.pushTop} at most; y ${m.p.y.toFixed(2)})`,
    pushed > 6 && pushed < S.pushTop && m.grounded && Math.abs(m.p.y - ROAD) < 0.01);
  ride(3);
  const coasted = m.speed;
  ride(2, { drive: -1 }, () => m.speed < 0.2);
  const braked = m.speed;
  ride(1);
  check(`skateboard let go coasts on (${pushed.toFixed(1)} to ${coasted.toFixed(1)} m/s in 3 s), braked stops (${braked.toFixed(2)} m/s), stopped stays put`,
    coasted > pushed - 1.6 && coasted < pushed - 0.6 && braked < 0.2 && m.speed < 0.01);

  m.reset({ x: 64, y: ROAD, z: 20 }, 0, 6);
  ride(1, { turn: 1 });
  check(`skateboard carved turns at speed, the wheels holding (heading ${m.heading.toFixed(2)} rad in 1 s, ${along().toFixed(3)} m/s across it)`,
    Math.abs(m.heading) > 1.2 && along() < 0.05 && m.speed > 4);

  m.reset({ x: 64, y: ROAD, z: 50 }, 0, 6);
  let met = false;
  ride(3, {}, () => { met ||= m.velocity.z === 0; return false; });
  check(`skateboard rolled into a ledge a voxel high stops at it (at z ${m.p.z.toFixed(2)}, y ${m.p.y.toFixed(2)})`,
    met && m.p.z < 60 && m.p.z > 59 && Math.abs(m.p.y - ROAD) < 0.01 && m.speed < 0.01);

  m.reset({ x: 64, y: ROAD, z: 50 }, 0, 7);
  ride(1.1);
  ollie();
  let top = 0;
  ride(1.5, {}, () => { top = Math.max(top, m.p.y - ROAD); return m.grounded && m.p.y > ROAD + 0.5; });
  const onLedge = m.p.y, onZ = m.p.z;
  ride(1);
  check(`skateboard ollies onto the ledge (up ${top.toFixed(2)} m, ${S.ollie} m/s up at ${S.gravity} m/s²; on it at y ${onLedge.toFixed(2)}, z ${onZ.toFixed(1)}), and drops off its back to the road (y ${m.p.y.toFixed(2)})`,
    top > 1.1 && top < 1.3 && Math.abs(onLedge - ROAD - 1) < 0.01 && onZ > 60 && onZ < 62 && m.p.z > 62 && m.grounded && Math.abs(m.p.y - ROAD) < 0.01);

  m.reset({ x: 64, y: ROAD, z: 20 }, 0, 6);
  ride(2, { lift: -1 });
  const manual = m.speed, trick = m.trick;
  m.reset({ x: 64, y: ROAD, z: 20 }, 0, 6);
  ride(2);
  check(`skateboard held in a manual carries its speed (${manual.toFixed(2)} m/s after 2 s, rolling ${m.speed.toFixed(2)}; trick ${trick})`,
    trick === 3 && manual > m.speed + 0.4 && manual > 5.6);

  // along the rail, 0.2 m to its side, popped onto it
  m.reset({ x: 20.2, y: ROAD, z: 24 }, 0, 6);
  ollie();
  ride(1, {}, () => m.trick !== 0);
  const z0 = m.p.z, grind = m.trick, onRail = m.p.y - ROAD;
  ride(3);
  const after = m.speed, stillOn = m.trick === 1 && Math.abs(m.p.x - 20) < 1e-6;
  check(`skateboard popped onto a low wall's rail grinds along it (trick ${grind}, its feet ${onRail.toFixed(2)} m up, on it at x ${m.p.x.toFixed(3)} 3 s on; ${after.toFixed(2)} m/s, ${(m.p.z - z0).toFixed(1)} m along)`,
    grind === 1 && Math.abs(onRail - 0.6) < 0.01 && stillOn && after > 6 - 3 * S.grind - 0.4 && after < 6 - 3 * S.grind + 0.1);
  ride(4, {}, () => m.trick === 0);
  const end = m.p.z;
  ride(1.5);
  check(`skateboard leaves the rail at its end (off at z ${end.toFixed(2)}) and lands rolling on the road (y ${m.p.y.toFixed(2)})`,
    end > 49.9 && end < 50.3 && m.grounded && m.trick === 0 && Math.abs(m.p.y - ROAD) < 0.01 && m.speed > 1);

  m.reset({ x: 20.2, y: ROAD, z: 24 }, 0, 6);
  ollie();
  ride(1, {}, () => m.trick !== 0);
  ride(0.5);
  ride(dt);
  ride(dt, { lift: 1, turn: 1 });
  const hop = m.trick;
  ride(1.5, {}, () => m.grounded);
  check(`skateboard grinding jumps off the rail to the side held (trick ${hop}, landed at x ${m.p.x.toFixed(2)}, the road's height)`,
    hop === 0 && m.grounded && m.p.x < 19.4 && Math.abs(m.p.y - ROAD) < 0.01);

  // across the rail at 45 degrees: popped onto it, a slide (the board across), stopping sooner
  m.reset({ x: 17.3, y: ROAD, z: 30 }, Math.PI / 4, 6);
  ollie();
  ride(1, {}, () => m.trick !== 0);
  const slid = m.trick, across = Math.abs(Math.sin(m.heading)), at0 = m.p.z;
  ride(4, {}, () => m.trick === 0);
  check(`skateboard come onto the rail across it slides (trick ${slid}, the board ${across.toFixed(2)} across), and stalls off sooner (${(m.p.z - at0).toFixed(1)} m along)`,
    slid === 2 && across > 0.99 && m.p.z - at0 > 1 && m.p.z - at0 < 6);

  // a street with sidewalks both sides (8 m wide) crossing another at its middle node; a guard rail and a fence
  const r = railsFrom({ ways: [[32, 3, 0, 0, 400, 0, 400, 0], [32, 3, 400, -400, 0, 400, 0, 400]] }, { lines: [[4, 0, 0, 0, 1000], [3, 500, 0, 0, 1000]] });
  const kerbs = [], barriers = [];
  for (let i = 0; i < r.count; i++) (r.seg[5 * i + 4] < 0.2 ? kerbs : barriers).push(r.seg.slice(5 * i, 5 * i + 5));
  const westOff = kerbs.filter((s) => s[1] === s[3] && Math.max(s[0], s[2]) < 40).map((s) => Math.abs(s[1]).toFixed(2));
  check(`rails off the streets: the kerbs 4.1 m either side of an 8 m street, none round its crossing; a guard rail, no fence (${kerbs.length} kerbs, west at ${westOff.join(', ')}; ${barriers.length} barriers)`,
    kerbs.length === 8 && westOff.length === 2 && westOff.every((o) => o === '4.10') && kerbs.every((s) => Math.min(Math.hypot(s[0] - 40, s[1]), Math.hypot(s[2] - 40, s[3])) > 6.4)
    && barriers.length === 1 && barriers[0][4] === 0.75);
}

// the wire state: each craft type
const { CRAFT_TYPES, makeCore } = await load('sim/crafts/index.ts');
const { DEFAULT_TUNING } = await load('sim/tuning.ts');
const { stir, wireGaps, aliased } = await load('sim/craft/core-state.ts');
for (const type of CRAFT_TYPES) {
  const core = makeCore(type, DEFAULT_TUNING.crafts), copy = makeCore(type, DEFAULT_TUNING.crafts);
  core.reset({ x: 64, y: 20, z: 64, h: 0.3, speed: 5 });
  stir(type, core);
  const state = core.save();
  copy.load(structuredClone(state));
  const gaps = wireGaps(type, core, copy), shared = aliased(core, state);
  const seen = (c) => JSON.stringify([c.pose, c.velocity, c.drawn(0), c.drawn(0.37), c.drawn(1)]);
  check(`${type}: its wire state is all it holds (${gaps.length ? `not on the copy: ${gaps.join(', ')}` : 'save, load'}), the copy drawn alike${
    shared.length ? `; save() shares ${shared.join(', ')}` : ''}`, !gaps.length && !shared.length && seen(core) === seen(copy));
}

for (const { name, pass } of out) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
if (out.some(({ pass }) => !pass)) process.exitCode = 1;
