import { craftOf, CRAFT_TYPES, makeCore } from '../src/sim/crafts';
import { PlaneCore } from '../src/sim/craft/plane-core';
import { findRunwayStart, PLANE, PlaneFlight, type PlaneConfig, type PlaneWorld } from '../src/sim/craft/plane-flight';
import { DEFAULT_TUNING } from '../src/sim/tuning';
import type { PlaneEvent } from '../src/sim/contract/crafts';
import type { PlaneInput } from '../src/sim/contract/inputs';
import type { Check } from './check';
import { BoxWorld } from './world';
import { MAT, type PaletteEntry } from '../src/core/materials';
import { Thermals, type SunColumns, type Thermal } from '../src/sim/thermals';

const GYROPLANE = craftOf('gyroplane').tuning.law, GLIDER = craftOf('glider').tuning.law;

// Headless checks of the plane's flight (plane-flight.ts; web/tools/plane.mjs). A synthetic world of boxes (ground,
// hills, walls, roofs, a river whose water is the ground's top as in the voxels: world.ts BoxWorld), swept as
// VoxelCollision sweeps the fuselage's cube, so the checks cover any map size without node files. The limits come from PLANE, not literals, where PLANE sets them. The real data's flights are in
// the tool (they need the node files on disk).

const r1 = (v: number) => Math.round(v * 10) / 10;
const kmh = (v: number) => Math.round(v * 3.6);
const deg = (v: number) => r1(v * 180 / Math.PI);
const deg2 = (v: number) => Math.round(v * 18000 / Math.PI) / 100;
const HANDS_OFF = (throttle: number): PlaneInput => ({ turn: 0, pitch: 0, throttle });

// runs `secs` of fixed steps, input from a function of the flight; returns the events and the lowest and highest points
export function fly(f: PlaneFlight, w: PlaneWorld, secs: number, input: (f: PlaneFlight, t: number) => PlaneInput, stop?: (f: PlaneFlight, e: PlaneEvent[]) => boolean) {
  const events: PlaneEvent[] = [];
  let minY = Infinity, maxY = -Infinity, minV = Infinity, maxV = 0, waits = 0;
  for (let t = 0; t < secs; t += f.cfg.STEP) {
    if (!f.step(input(f, t), f.cfg.STEP, w)) waits++;
    events.push(...f.events.splice(0));
    if (f.state !== 'crashed') { minY = Math.min(minY, f.p.y); maxY = Math.max(maxY, f.p.y); minV = Math.min(minV, f.v); maxV = Math.max(maxV, f.v); }
    if (stop?.(f, events)) break;
  }
  return { events, minY, maxY, minV, maxV, waits };
}

// a pitch input that holds the flight path at `gamma` (rad): what a pilot's hand does, for the checks
export const holdPath = (f: PlaneFlight, gamma: number, k = 4) => Math.max(-1, Math.min(1, (gamma - f.gamma) * k / f.cfg.PITCH_RATE));

// the level speed at a throttle: where thrust meets drag (n = 1), the faster root
export function levelSpeed(c: PlaneConfig, throttle: number) {
  let best = 0;
  for (let v = c.V_STALL; v < c.V_MAX; v += 0.01) {
    const drag = c.CD0 * v * v + c.KI * c.G * c.G / (v * v);
    if (drag <= throttle * c.THRUST) best = v;
  }
  return best;
}

function open(c = PLANE) {
  return new BoxWorld(6000, 3000, 173, 10, c.RADIUS);
}

export function runGyroplaneChecks(): Check[] {
  const c = GYROPLANE, f = new PlaneFlight(c), w = open(c);
  const x = 100, z = 1500, h = Math.PI / 2;
  const start = findRunwayStart(w, x, z, h, GYROPLANE);
  if (!start) throw new Error('no gyroplane start in the open meadow');
  f.reset(start);
  const idle = fly(f, w, 2, () => ({ pitch: 1, turn: 0, throttle: 0 }));
  const idleAtGround = f.state === 'ground' && f.v === 0 && f.p.x === x && !idle.events.length;
  const launch = fly(f, w, 10, () => ({ pitch: 0.7, turn: 0, throttle: 1 }), (q) => q.state === 'air');
  const run = f.p.x - x;
  const tookOff = launch.events.some((e) => e.type === 'takeoff') && !f.stalled;
  const climb = fly(f, w, 4, (q) => ({ pitch: holdPath(q, 9 * Math.PI / 180), throttle: 0.83, turn: 0 }));
  const cruise = fly(f, w, 12, () => HANDS_OFF(0.73));
  const cruiseSpeed = f.v, cruiseHeight = f.p.y, cruisePath = f.gamma;
  const touchdown = fly(f, w, 25, (q) => ({ pitch: holdPath(q, -4 * Math.PI / 180), throttle: 0.28, turn: 0 }),
    (q) => q.state !== 'air');
  const landingX = f.p.x, landingV = f.v;
  const rolling = fly(f, w, 12, () => ({ pitch: -1, throttle: 0, turn: 0 }));
  const stop = f.p.x - landingX;

  const flooded = open(c);
  flooded.add({ x0: 20, x1: 205, z0: 1445, z1: 1555, kind: 'terrain', water: true, top: w.ground });
  const blocked = open(c);
  blocked.add({ x0: 20, x1: 205, z0: 1445, z1: 1555, kind: 'structure', top: w.ground + 12 });
  const inWater = findRunwayStart(flooded, x, z, h, GYROPLANE);
  const onRoof = findRunwayStart(blocked, x, z, h, GYROPLANE);
  const safeStart = [inWater, onRoof].every((p) => p === false || (p && w.ground + c.GEAR.height === p.y &&
    (p.x < 20 || p.x >= 205 || p.z < 1445 || p.z >= 1555)));

  return [
    { name: 'gyroplane_roll_takeoff', pass: idleAtGround && tookOff && run > 15 && run < 48 && climb.maxY > start.y + 5,
      detail: { idleAtGround, run_m: r1(run), climb_m: r1(climb.maxY - start.y) } },
    { name: 'gyroplane_slow_cruise', pass: cruiseSpeed >= 18 && cruiseSpeed < 36 && Math.abs(cruisePath) < 0.025 && cruiseHeight > start.y + 6 && !cruise.events.length,
      detail: { kmh: kmh(cruiseSpeed), agl_m: r1(cruiseHeight - w.ground), path_deg: deg(cruisePath) } },
    { name: 'gyroplane_meadow_landing', pass: touchdown.events.some((e) => e.type === 'groundTouchdown') && f.state === 'ground' &&
        Math.abs(f.p.y - start.y) < 0.02 && f.v < 0.05 && landingV > 10 && stop > 12 && stop < 55 && !rolling.events.length,
      detail: { touchdown_kmh: kmh(landingV), roll_m: r1(stop), final_kmh: kmh(f.v) } },
    { name: 'gyroplane_dry_ground_entry', pass: safeStart, detail: { inWater: !!inWater, onRoof: !!onRoof } },
  ];
}

export function runPlaneChecks(c: PlaneConfig = PLANE): Check[] {
  const out: Check[] = [];
  const add = (name: string, pass: boolean, detail: Record<string, unknown>) => out.push({ name, pass, detail });

  // Both flight laws divide by airspeed, including the first step of a stationary airborne placement.
  const airborne: Record<string, boolean> = {};
  for (const type of CRAFT_TYPES) {
    const core = makeCore(type, DEFAULT_TUNING.crafts);
    if (!(core instanceof PlaneCore)) continue;
    const f = core.flight, cfg = f.cfg, w = open(cfg);
    core.reset({ x: 100, y: 80, z: 1500, h: Math.PI / 2, speed: 0 });
    const moved = f.step(HANDS_OFF(0), cfg.STEP, w);
    airborne[type] = moved && f.state === 'air' && f.p.x > 100 && f.p.y < 80 &&
      [f.p.x, f.p.y, f.p.z, f.heading, f.v].every(Number.isFinite);
  }
  add('stationary_airborne_placement', Object.values(airborne).every(Boolean), airborne);

  // level: hands off at 60 % for 30 s: height and heading held, the speed settles at thrust = drag
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 500, y: 200, z: 1500, heading: Math.PI / 2, speed: 45 });
    f.engine = 0.6;
    const r = fly(f, w, 40, () => HANDS_OFF(0.6));
    const want = levelSpeed(c, 0.6);
    add('level', Math.abs(f.p.y - 200) < 0.5 && Math.abs(f.heading - Math.PI / 2) < 0.1 * Math.PI / 180 && Math.abs(f.v - want) < 1 && !r.events.length,
      { dy: r1(f.p.y - 200), dheading: deg(f.heading - Math.PI / 2), kmh: kmh(f.v), want: kmh(want) });
  }

  // throttle: level at 100 %, 50 %, 25 %: the top speed 230..260 km/h, above the drone's 197; less throttle, slower
  {
    const speeds: number[] = [];
    for (const t of [1, 0.5, 0.25]) {
      const w = open(c), f = new PlaneFlight(c);
      f.reset({ x: 300, y: 300, z: 1500, heading: Math.PI / 2, speed: 50 });
      f.engine = t;
      fly(f, w, 90, () => HANDS_OFF(t));
      speeds.push(f.v);
    }
    const [top, half, quarter] = speeds.map(kmh);
    add('throttle', top >= 230 && top <= 260 && half < top - 40 && quarter < half, { full: top, half, quarter, drone: 197 });
  }

  // throttle_lever: the engine follows the lever stepless; the lever is the input's (plane.ts moves it gradually)
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 300, y: 300, z: 1500, heading: Math.PI / 2, speed: 50 });
    f.engine = 0;
    fly(f, w, 0.5, () => HANDS_OFF(0.37));
    const mid = f.engine;
    fly(f, w, 4, () => HANDS_OFF(0.37));
    add('throttle_lever', mid > 0.1 && mid < 0.37 && Math.abs(f.engine - 0.37) < 0.01, { after05s: r1(mid * 100) + '%', after45s: r1(f.engine * 100) + '%' });
  }

  // stall: throttle off, hands off at 300 m: it slows past the stall, sinks and drops its nose; full throttle and the
  // nose down, then eased back to level, recovers it (fast again, level) within 20 s
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 300, y: 300, z: 1500, heading: Math.PI / 2, speed: 40 });
    f.engine = 0;
    let stalled = false, minGamma = 0, sink = 0, minV = Infinity;
    for (let t = 0; t < 40; t += c.STEP) {
      f.step({ turn: 0, pitch: 0.3, throttle: 0 }, c.STEP, w); // (the pilot holding the nose up as it slows)
      stalled ||= f.stalled; minGamma = Math.min(minGamma, f.gamma); minV = Math.min(minV, f.v);
      sink = Math.max(sink, -f.velocity().y);
    }
    const lost = 300 - f.p.y, y0 = f.p.y;
    let recovered = -1;
    for (let t = 0; t < 20; t += c.STEP) {
      f.step({ turn: 0, pitch: t < 1.5 ? -0.6 : holdPath(f, 0, 1.5), throttle: 1 }, c.STEP, w);
      if (recovered < 0 && t > 2 && f.v > c.V_STALL * 1.25 && f.velocity().y >= -0.5) recovered = t;
    }
    add('stall', stalled && minV < c.V_STALL && sink > 3 && minGamma < -10 * Math.PI / 180 && lost > 30 && recovered > 0 && f.state === 'air',
      { minKmh: kmh(minV), stallKmh: kmh(c.V_STALL), maxSink: r1(sink), noseDown: deg(minGamma), lost: Math.round(lost), recoveredAfter: r1(recovered), lostInRecovery: Math.round(y0 - f.p.y) });
  }

  // climb_costs: at 70 % a 15° climb loses speed, a 15° dive gains it
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 300, y: 250, z: 1500, heading: Math.PI / 2, speed: levelSpeed(c, 0.7) });
    f.engine = 0.7;
    const v0 = f.v;
    fly(f, w, 8, (g) => ({ turn: 0, pitch: holdPath(g, 15 * Math.PI / 180), throttle: 0.7 }));
    const vc = f.v, yc = f.p.y;
    fly(f, w, 8, (g) => ({ turn: 0, pitch: holdPath(g, -15 * Math.PI / 180), throttle: 0.7 }));
    const vd = f.v;
    add('climb_costs', vc < v0 - 8 && vd > vc + 15 && yc > 250 + 40, { startKmh: kmh(v0), afterClimbKmh: kmh(vc), climbed: Math.round(yc - 250), afterDiveKmh: kmh(vd) });
  }

  // turn: full stick at cruise: banked to BANK_MAX within 1.5 s, holding height (lift suffices); a full circle's radius
  {
    const w = open(c), f = new PlaneFlight(c);
    const v0 = levelSpeed(c, 0.6);
    f.reset({ x: 3000, y: 300, z: 1500, heading: 0, speed: v0 });
    f.engine = 0.6;
    let tBank = -1, turned = 0, last = f.heading, t = 0;
    const r = fly(f, w, 40, (g, tt) => { t = tt; if (tBank < 0 && g.bank > c.BANK_MAX * 0.95) tBank = tt; turned += last - g.heading; last = g.heading; return { turn: 1, pitch: 0, throttle: 0.6 }; },
      () => turned >= 2 * Math.PI);
    const rate = turned / t, radius = f.v / rate;
    add('turn', tBank > 0 && tBank < 1.5 && Math.abs(f.p.y - 300) < 15 && turned >= 2 * Math.PI,
      { bankAfter: r1(tBank), degPerS: deg(rate), radius: Math.round(radius), dy: r1(f.p.y - 300), lapS: r1(t), kmhEnd: kmh(f.v), maxBank: deg(r.maxV ? f.bank : 0) });
  }

  // hands_off_bank: let go in a bank: wings level within 2.5 s
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 3000, y: 300, z: 1500, heading: 0, speed: 45 });
    f.engine = 0.6;
    fly(f, w, 2, () => ({ turn: -1, pitch: 0, throttle: 0.6 }));
    const b0 = f.bank;
    fly(f, w, 2.5, () => HANDS_OFF(0.6));
    add('hands_off_bank', Math.abs(f.bank) < 3 * Math.PI / 180, { from: deg(b0), after25s: deg(f.bank) });
  }

  // pitch_smooth: at cruise, W held 2 s (nose down) and let go 3 s, then S held 2 s (nose up) and let go 3 s, then a
  // full roll in and out: the drawn attitude (nose = path + alpha, bank) moves continuously, never in a step (the most
  // per step, and the most its per-step change itself changes, at the presses and releases), and the path lags the
  // nose: 0.4 s into the pull the nose has risen clearly more than the path, which then follows it
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 3000, y: 400, z: 1500, heading: 0, speed: 45 });
    f.engine = 0.6;
    const at = (t: number): PlaneInput => ({ turn: t >= 10 && t < 12 ? 1 : 0, pitch: t < 2 ? -1 : t >= 5 && t < 7 ? 1 : 0, throttle: 0.6 });
    let nose = f.gamma + f.alpha, bank = f.bank, dn0 = 0, db0 = 0, maxStep = 0, maxJerk = 0, maxRoll = 0, maxRollJerk = 0;
    let lead = 0, pathRise = 0, nose5 = 0, gamma5 = 0, alphaEnd = 0;
    for (let k = 0; k < 15 * 60; k++) {
      const t = k * c.STEP;
      if (k === 5 * 60) { nose5 = nose; gamma5 = f.gamma; }
      f.step(at(t), c.STEP, w);
      const n = f.gamma + f.alpha, dn = n - nose, db = f.bank - bank;
      if (k > 0) { maxJerk = Math.max(maxJerk, Math.abs(dn - dn0)); maxRollJerk = Math.max(maxRollJerk, Math.abs(db - db0)); }
      maxStep = Math.max(maxStep, Math.abs(dn)); maxRoll = Math.max(maxRoll, Math.abs(db));
      if (k === Math.round(5.4 * 60)) { lead = (n - nose5) - (f.gamma - gamma5); pathRise = f.gamma - gamma5; }
      if (k === Math.round(6.4 * 60)) pathRise = f.gamma - gamma5;
      nose = n; bank = f.bank; dn0 = dn; db0 = db;
      if (k === 10 * 60 - 1) alphaEnd = f.alpha;
    }
    const D1 = Math.PI / 180;
    add('pitch_smooth', f.state === 'air' && maxStep < 1 * D1 && maxJerk < 0.1 * D1 && maxRoll < 2 * D1 && maxRollJerk < 0.15 * D1 && lead > 2 * D1 && pathRise > 5 * D1 &&
      alphaEnd < 6 * D1,
      { maxNosePerStep: deg2(maxStep), maxNoseJerk: deg2(maxJerk), maxBankPerStep: deg2(maxRoll), maxBankJerk: deg2(maxRollJerk),
        noseLeads04s: deg(lead), pathUp14s: deg(pathRise), alphaSettled: deg(alphaEnd) });
  }

  // boundary: full throttle at the east edge, then the north edge and the corner: never out, never a crash
  {
    const w = open(c), f = new PlaneFlight(c);
    const lim = { maxX: 0, maxZ: 0, minX: Infinity, edge: false };
    let crashes = 0;
    for (const [x, z, h] of [[5800, 1500, Math.PI / 2], [3000, 2800, 0], [5900, 2900, Math.PI / 4], [200, 200, -3 * Math.PI / 4]] as const) {
      f.reset({ x, y: 300, z, heading: h, speed: 60 });
      f.engine = 1;
      const r = fly(f, w, 12, () => HANDS_OFF(1));
      crashes += r.events.filter((e) => e.type === 'crash').length;
      lim.maxX = Math.max(lim.maxX, f.p.x); lim.maxZ = Math.max(lim.maxZ, f.p.z); lim.minX = Math.min(lim.minX, f.p.x); lim.edge ||= f.atEdge;
    }
    add('boundary', lim.maxX <= w.W - c.EDGE + 1e-6 && lim.maxZ <= w.D - c.EDGE + 1e-6 && lim.minX >= c.EDGE - 1e-6 && lim.edge && !crashes,
      { maxX: r1(lim.maxX), maxZ: r1(lim.maxZ), minX: r1(lim.minX), wall: `${c.EDGE} m in`, crashes });
  }

  // ceiling: full throttle, holding 20° up for 150 s: stays under meta.H + CEILING
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 300, y: 300, z: 1500, heading: Math.PI / 2, speed: 50 });
    let maxY = 0;
    for (let t = 0; t < 150; t += c.STEP) {
      f.step({ turn: Math.sin(t * 0.05) * 0.4, pitch: holdPath(f, 20 * Math.PI / 180), throttle: 1 }, c.STEP, w);
      maxY = Math.max(maxY, f.p.y);
    }
    add('ceiling', maxY <= w.H + c.CEILING + 1e-6 && f.state === 'air', { maxY: Math.round(maxY), ceiling: w.H + c.CEILING });
  }

  // a river along x (z 1300..1700, water at 5, banks at 12)
  const riverWorld = () => {
    const w = new BoxWorld(6000, 3000, 173, 5, c.RADIUS);
    w.add({ x0: 0, z0: 0, x1: 6000, z1: 1300, top: 12, kind: 'terrain' });
    w.add({ x0: 0, z0: 1700, x1: 6000, z1: 3000, top: 12, kind: 'terrain' });
    w.add({ x0: 0, z0: 1300, x1: 6000, z1: 1700, top: 5, kind: 'terrain', water: true });
    return w;
  };
  const approach = (sink: number, throttle: number) => (g: PlaneFlight): PlaneInput =>
    ({ turn: 0, pitch: holdPath(g, Math.asin(-Math.min(sink, g.v * 0.5) / g.v)), throttle });

  // water_landing: a 1.5 m/s descent at ~110 km/h onto the river: it floats; then it taxis (turns on the spot's
  // water, slowly); then full throttle and the stick pulled past the takeoff speed: it flies again and climbs
  {
    const w = riverWorld(), f = new PlaneFlight(c);
    f.reset({ x: 500, y: 40, z: 1500, heading: Math.PI / 2, speed: 32 });
    f.engine = 0.2;
    const land = fly(f, w, 60, approach(1.5, 0.2), (g) => g.state !== 'air');
    const landed = f.state === 'water' && land.events.some((e) => e.type === 'touchdown');
    const touchKmh = kmh(f.v);
    const h0 = f.heading;
    fly(f, w, 12, (_g, t) => ({ turn: t < 6 ? 1 : 0, pitch: 0, throttle: 0.08 }));
    const turned = deg(Math.abs(f.heading - h0)), taxiKmh = kmh(f.v);
    const afloat = f.state === 'water' && Math.abs(f.p.y - (5 + c.FLOAT_H)) < 1e-6;
    // back along the river (heading +x), then away
    f.heading = Math.PI / 2;
    let tOff = -1;
    const off = fly(f, w, 40, (g, t) => { if (tOff < 0 && g.state === 'air') tOff = t; return { turn: 0, pitch: g.v > c.V_TAKEOFF ? 0.6 : 0, throttle: 1 }; },
      (g) => g.state === 'air' && g.p.y > 5 + 30);
    add('water_landing', landed && afloat && turned > 30 && f.state === 'air' && f.p.y > 35 && !off.events.some((e) => e.type === 'crash'),
      { touchdownKmh: touchKmh, taxiTurned: turned, taxiEndKmh: taxiKmh, takeoffAfter: r1(tOff), takeoffKmh: kmh(c.V_TAKEOFF), climbedTo: Math.round(f.p.y) });
  }

  // water_stop: afloat, throttle off: it slows to a stop; into the bank slowly: it stops there, no crash
  {
    const w = riverWorld(), f = new PlaneFlight(c);
    f.reset({ x: 500, y: 5 + c.FLOAT_H, z: 1500, heading: Math.PI / 2, speed: 20, water: true });
    fly(f, w, 40, () => HANDS_OFF(0));
    const stopped = f.v < 1;
    f.heading = 0; // towards the north bank, 200 m off
    const r = fly(f, w, 120, () => HANDS_OFF(0.1));
    add('water_stop', stopped && f.state === 'water' && !r.events.some((e) => e.type === 'crash') && f.p.z > 1690 && f.p.z < 1700,
      { stoppedKmh: kmh(stopped ? 0 : f.v), atBankZ: r1(f.p.z), bumps: r.events.filter((e) => e.type === 'bump').length });
  }

  // crash_water: onto the water at 200 km/h, 10° down: a crash ('water'); the wreck lies afloat where it came down,
  // never put back, and T does not fly it again
  {
    const w = riverWorld(), f = new PlaneFlight(c);
    f.reset({ x: 500, y: 120, z: 1500, heading: Math.PI / 2, speed: 55 });
    f.engine = 0.8;
    const trail: [number, number, number, number][] = [];
    const r = fly(f, w, 30, (g, t) => { trail.push([t, g.p.x, g.p.y, g.p.z]); return { turn: 0, pitch: t < 4 ? 0 : holdPath(g, -10 * Math.PI / 180), throttle: 0.8 }; },
      (_g, e) => e.some((x) => x.type === 'crash'));
    const crash = r.events.find((e) => e.type === 'crash') as { what: string; kmh: number } | undefined;
    const at = trail[trail.length - 1], xCrash = f.p.x, zCrash = f.p.z;
    const after = fly(f, w, 5, () => HANDS_OFF(0.8)), moved = Math.hypot(f.p.x - xCrash, f.p.z - zCrash), t = f.respawn(w);
    add('crash_water', crash?.what === 'water' && f.state === 'crashed' && f.lying && moved < 0.01 && Math.abs(f.p.y - 5 - c.FLOAT_H) < 0.01 && xCrash > at[1] - 2 &&
      !t && !after.events.some((e) => e.type === 'respawn') && !f.events.length,
      { what: crash?.what, kmh: crash?.kmh, state: f.state, lying: f.lying, movedM: r1(moved), overWater: r1(f.p.y - 5), resetTaken: t });
  }

  // crash_water_steep: slow but steep (sinking 6 m/s) onto the water: a crash too
  {
    const w = riverWorld(), f = new PlaneFlight(c);
    f.reset({ x: 500, y: 60, z: 1500, heading: Math.PI / 2, speed: 30 });
    f.engine = 0;
    const r = fly(f, w, 30, approach(6, 0), (_g, e) => e.some((x) => x.type === 'crash' || x.type === 'touchdown'));
    const e = r.events.find((x) => x.type === 'crash' || x.type === 'touchdown') as PlaneEvent & { what?: string };
    add('crash_water_steep', e?.type === 'crash' && e.what === 'water', { event: e?.type, what: e?.what });
  }

  // crash_land: into a 60 m wall at cruise, 40 m up: a crash ('structure'); the wreck drops to the ground at the
  // wall's foot and lies there, never put back, and T does not fly it again
  {
    const w = open(c), f = new PlaneFlight(c);
    w.add({ x0: 1500, z0: 1000, x1: 1520, z1: 2000, top: 70, kind: 'structure' });
    f.reset({ x: 300, y: 50, z: 1500, heading: Math.PI / 2, speed: 50 });
    f.engine = 0.6;
    const r = fly(f, w, 40, () => HANDS_OFF(0.6), (_g, e) => e.some((x) => x.type === 'crash'));
    const crash = r.events.find((x) => x.type === 'crash') as { what: string } | undefined;
    const xCrash = f.p.x, yCrash = f.p.y, aloft = f.aloft;
    const after = fly(f, w, 6, () => HANDS_OFF(0.6)), over = f.p.y - w.surface(f.p.x, f.p.z).top, t = f.respawn(w);
    add('crash_land', crash?.what === 'structure' && xCrash > 1490 && yCrash > 40 && aloft && f.state === 'crashed' && f.lying && !f.aloft && Math.abs(f.p.x - xCrash) < 0.01 &&
      over >= c.RADIUS - 0.01 && over < c.RADIUS + 0.1 && !t && !after.events.some((e) => e.type === 'respawn'),
      { what: crash?.what, atX: Math.round(xCrash), atY: Math.round(yCrash), state: f.state, lying: f.lying, lyingX: Math.round(f.p.x), overGround: r1(over), resetTaken: t });
  }

  // reset: T on a plane flying: back at a safe pose >= SAFE_AGE old, >= RESPAWN_AGL over the top, level
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 300, y: 80, z: 1500, heading: Math.PI / 2, speed: 50 });
    f.engine = 0.6;
    fly(f, w, 10, () => ({ turn: 0.3, pitch: 0, throttle: 0.6 }));
    const x = f.p.x, v = f.v, t = f.respawn(w), top = w.surface(f.p.x, f.p.z).top;
    add('reset', t && f.state === 'air' && x - f.p.x >= c.SAFE_AGE * v * 0.7 && f.p.y - top >= c.RESPAWN_AGL - 1e-6 && f.gamma === 0 && f.bank === 0 &&
      f.events.some((e) => e.type === 'respawn'), { taken: t, backM: Math.round(x - f.p.x), agl: Math.round(f.p.y - top), state: f.state });
  }

  // crash_ground: hands off, nose held down into flat ground: a crash ('terrain')
  {
    const w = open(c), f = new PlaneFlight(c);
    f.reset({ x: 300, y: 150, z: 1500, heading: Math.PI / 2, speed: 50 });
    f.engine = 0.6;
    const r = fly(f, w, 30, (g) => ({ turn: 0, pitch: holdPath(g, -25 * Math.PI / 180), throttle: 0.6 }), (_g, e) => e.some((x) => x.type === 'crash'));
    const crash = r.events.find((x) => x.type === 'crash') as { what: string } | undefined;
    add('crash_ground', crash?.what === 'terrain', { what: crash?.what });
  }

  // skim: a 3° descent onto a wide flat roof: a bounce ("Careful!"), not a crash
  {
    const w = open(c), f = new PlaneFlight(c);
    w.add({ x0: 1000, z0: 1300, x1: 2500, z1: 1700, top: 40, kind: 'structure' });
    f.reset({ x: 900, y: 40 + c.RADIUS + 8, z: 1500, heading: Math.PI / 2, speed: 45 });
    f.engine = 0.5;
    const r = fly(f, w, 12, (g) => ({ turn: 0, pitch: holdPath(g, -3 * Math.PI / 180), throttle: 0.5 }), (_g, e) => e.some((x) => x.type === 'crash' || x.type === 'skim'));
    const e = r.events.find((x) => x.type === 'crash' || x.type === 'skim');
    add('skim', e?.type === 'skim' && f.state === 'air', { event: e?.type, kmh: kmh(f.v) });
  }

  // loading: a block not loaded ahead: the step is not taken (nothing moves) until it arrives
  {
    const w = open(c), f = new PlaneFlight(c);
    const b = w.add({ x0: 600, z0: 1400, x1: 700, z1: 1600, top: 30, kind: 'structure', loading: true });
    f.reset({ x: 500, y: 31.5 + c.RADIUS, z: 1500, heading: Math.PI / 2, speed: 50 });
    f.engine = 0.6;
    const r = fly(f, w, 3, () => HANDS_OFF(0.6));
    const held = f.p.x;
    b.loading = false;
    fly(f, w, 1, () => HANDS_OFF(0.6));
    add('loading', r.waits > 0 && held <= 600 && f.p.x > held + 20 && f.waiting === false, { waits: r.waits, heldAtX: r1(held), afterX: r1(f.p.x) });
  }

  // fuzz: 10 min of seeded random input over hills, walls and a river: no NaN, always inside the map and under the
  // ceiling, every crash's wreck come to lie where it crashed (then a new flight from the start). Crashes per minute
  // are printed (no gate)
  {
    const w = riverWorld(), f = new PlaneFlight(c);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 60; i++) {
      const x = rnd() * 5800, z = rnd() * 2800;
      if (z > 1250 && z < 1750) continue;
      w.add({ x0: x, z0: z, x1: x + 20 + rnd() * 200, z1: z + 20 + rnd() * 200, top: 20 + rnd() * 150, kind: rnd() < 0.5 ? 'terrain' : 'structure' });
    }
    f.reset({ x: 500, y: 200, z: 1500, heading: Math.PI / 2, speed: 45 });
    let inp: PlaneInput = HANDS_OFF(0.6), bad = '', crashes = 0, lying = 0, at = { x: 0, z: 0 };
    for (let t = 0; t < 600 && !bad; t += c.STEP) {
      if (rnd() < 0.02) inp = { turn: Math.round(rnd() * 2 - 1), pitch: Math.round(rnd() * 2 - 1) * (rnd() < 0.5 ? 1 : 0), throttle: rnd() };
      f.step(inp, c.STEP, w);
      for (const e of f.events.splice(0)) if (e.type === 'crash') { crashes++; at = { x: f.p.x, z: f.p.z }; }
      const p = f.p;
      if (f.state === 'crashed' && (p.x !== at.x || p.z !== at.z)) bad = `a wreck moved at ${r1(t)}`;
      if (f.state === 'crashed' && f.lying) { lying++; f.reset({ x: 500, y: 200, z: 1500, heading: Math.PI / 2, speed: 45 }); continue; }
      if (![p.x, p.y, p.z, f.v, f.heading, f.gamma, f.bank].every(Number.isFinite)) bad = `NaN at ${r1(t)}`;
      else if (p.x < c.EDGE - 1e-6 || p.x > w.W - c.EDGE + 1e-6 || p.z < c.EDGE - 1e-6 || p.z > w.D - c.EDGE + 1e-6) bad = `outside at ${r1(t)}`;
      else if (p.y > w.H + c.CEILING + 1e-6) bad = `over the ceiling at ${r1(t)}`;
    }
    const pending = f.state === 'crashed' ? 1 : 0;
    add('fuzz', !bad && crashes > 0 && crashes === lying + pending, { minutes: 10, crashes, lying, perMinute: r1(crashes / 10), ...(bad ? { bad } : {}) });
  }
  return out;
}

// The glider (glider.ts) in a synthetic world whose air comes from the thermals (thermals.ts) over its ground: bare
// earth everywhere but a river. It glides about 30:1 in still air, the winch takes it up to its release height, a
// pilot circling in a field's thermal climbs, the same circles over the river sink, and it lands and stops.
class SoaringWorld extends BoxWorld implements SunColumns {
  readonly palette: PaletteEntry[] = [[160, 140, 110, MAT.SOIL], [60, 90, 110, MAT.WATER]];
  readonly thermals = new Thermals(this);
  still = false;
  topPal(x: number, z: number) { return this.water(x, z)! >= 0 ? 1 : 0; }
  air(x: number, y: number, z: number) { return this.still ? 0 : this.thermals.rise(x, y, z); }
}

export function runGliderChecks(): Check[] {
  const c = GLIDER, w = new SoaringWorld(6000, 3000, 173, 10, c.RADIUS);
  w.add({ x0: 0, x1: 6000, z0: 2400, z1: 2800, kind: 'terrain', water: true, top: w.ground });
  const out: Check[] = [];
  const add = (name: string, pass: boolean, detail: Record<string, unknown>) => out.push({ name, pass, detail });
  // a pilot holding a speed with the stick (nose up when fast) and a bank with the other hand
  const pilot = (v: number, turn: number) => (f: PlaneFlight): PlaneInput => ({ pitch: Math.max(-1, Math.min(1, (f.v - v) * 0.5)), turn, throttle: 0 });

  // still air, hands off: it settles at its trim speed and glides about 30:1
  {
    const f = new PlaneFlight(c);
    w.still = true;
    f.reset({ x: 300, y: 600, z: 1500, heading: Math.PI / 2, speed: c.TRIM_SPEED });
    fly(f, w, 20, () => HANDS_OFF(0));
    const x0 = f.p.x, y0 = f.p.y;
    const r = fly(f, w, 60, () => HANDS_OFF(0));
    w.still = false;
    const ratio = (f.p.x - x0) / (y0 - f.p.y);
    add('glider_glides_30_to_1', ratio > 26 && ratio < 34 && Math.abs(f.v - c.TRIM_SPEED) < 3 && !r.events.length,
      { ratio: r1(ratio), kmh: kmh(f.v), sink: r1((y0 - f.p.y) / 60) });
  }

  // the winch: at its stand, the lever up hooks it on; it climbs to its release height and lets go by itself
  {
    const f = new PlaneFlight(c), y0 = w.ground + c.GEAR!.height;
    f.reset({ x: 200, y: y0, z: 1500, heading: Math.PI / 2, ground: true });
    const idle = fly(f, w, 2, () => HANDS_OFF(0));
    const r = fly(f, w, 60, () => HANDS_OFF(1), (_, e) => e.some((x) => x.type === 'release'));
    const gain = f.p.y - y0, took = r.events.findIndex((e) => e.type === 'takeoff');
    add('glider_winch_launch', f.state === 'air' && !idle.events.length && r.events[0]?.type === 'winch' && took > 0 &&
        r.events.some((e) => e.type === 'release') && gain > c.WINCH!.height * 0.85 && gain < c.WINCH!.height * 1.1 && !f.tow && f.v > c.V_STALL,
      { events: r.events.map((e) => e.type).join(','), gain_m: r1(gain), kmh: kmh(f.v), run_m: r1(f.p.x - 200) });
  }

  // circling at 45 deg round a field's thermal's core climbs; the same circles over the river sink
  {
    let t: Thermal | null = null;
    for (let i = 1; i < 14 && !t; i++) for (let j = 1; j < 5 && !t; j++) {
      const q = w.thermals.at(i * 400 + 200, j * 400 + 200);
      if (q?.w) t = q;
    }
    if (!t) throw new Error('no thermal over the bare earth');
    const circle = (x: number, z: number, y: number) => {
      const f = new PlaneFlight(c);
      // (turning right from heading +z, rolling in, it circles round a centre 48 m to its -x and 22 m ahead)
      f.reset({ x: x + 48, y: y + 300, z: z - 22, heading: 0, speed: 22 });
      fly(f, w, 15, pilot(22, 0.9));
      const y0 = f.p.y, r = fly(f, w, 60, pilot(22, 0.9));
      return { rate: (f.p.y - y0) / 60, air: f.air, ok: f.state === 'air' && !r.events.length };
    };
    const up = circle(t.x, t.z, t.ground), down = circle(t.x, 2600, w.ground);
    add('glider_climbs_in_a_thermal', up.ok && up.rate > 0.8, { climb: r1(up.rate), core: r1(t.w), radius: r1(t.r) });
    add('glider_sinks_outside', down.ok && down.rate < -0.9 && down.rate > -2, { climb: r1(down.rate), air: r1(down.air) });
  }

  // landing: hands off from 40 m it comes down at its trim speed, touches down and slides to a stop on its skid
  {
    const f = new PlaneFlight(c), y0 = w.ground + c.GEAR!.height;
    f.reset({ x: 300, y: w.ground + 40, z: 1200, heading: Math.PI / 2, speed: c.TRIM_SPEED });
    const r = fly(f, w, 80, () => HANDS_OFF(0), (q) => q.state !== 'air');
    const v = f.v, at = f.p.x;
    const stop = fly(f, w, 20, () => ({ pitch: -1, turn: 0, throttle: 0 }));
    add('glider_lands', r.events.some((e) => e.type === 'groundTouchdown') && f.state === 'ground' && f.v < 0.05 &&
        Math.abs(f.p.y - y0) < 0.02 && !stop.events.length && f.p.x - at < 150,
      { touchdown_kmh: kmh(v), slide_m: r1(f.p.x - at) });
  }
  return out;
}
