// The vehicle catalog (src/sim/vehicles.ts) driven headless on synthetic terrain (checks/scenarios.ts Sim),
// each type as the player drives it (car.ts RapierCar with the type's CarBuild):
//   top     -- full throttle from rest on a 1 km flat street: its top speed within the type's range (TOP), 0-50 km/h
//   curve   -- half lock at 50 km/h (a bus 30) for 4 s: turned, upright
//   fast    -- a third of the lock at 80 % of its top speed (at most 120 km/h) for 4 s: upright, still on the road
//   steep   -- a paved street rising 1 m every 5 m (20 %, voxel stairs under caps) for 40 m from rest: up it, upright
//   pasture -- the tractor climbs a raw 33 % voxel slope at a crawl, where a standard car bogs down
//   ape     -- one steering wheel and two driven wheels, with the inside rear wheel lifting and settling on hard turns
// the motorbike also:
//   bike_rest   -- 5 s standing, no input: upright
//   bike_lean   -- the fast curve both ways at half lock: upright (the body), drawn leaning into the turn (car.ts lean)
//                  by 0.3 rad or more, the right way (turning right: left side up)
//   bike_keys   -- a key (steer 1) held from straight at 60 km/h: the bars turned in over a fraction of a second (0.1 s
//                  in, under half the angle held), the turn held at no more than the type's latG sideways with a
//                  steady yaw rate (no slide, no wobble), straight again within 0.6 s of letting go; and a 0.15 s
//                  tap: short of full lean
//   bike_turn   -- full lock held at 10, 30 and 60 km/h: a bike's circle at walking pace (2.3-3.5 m), at every speed
//                  under 0.8 of the car's (the player turns a bike far tighter than a car, also at speed), the turn
//                  within 0.35 s, upright; 0-50 km/h quicker than the car; from 50 km/h stopped within 10 m, upright
//   bike_curb   -- a 0.3 m kerb across the way (a street's cap stepping up over a metre) at 40 km/h, square and at 30°;
//                  and a 1 m terrace (car.ts' wedge) at 30 km/h: over it, upright
//   bike_wall   -- into a wall at 50 km/h through the drive (physics/rapier/player-car.ts): the rider comes off (no input,
//                  drawn on its side; the note says why: a wall), then back on the road some way before it, upright,
//                  standing
//   bike_scrape -- glancing hits through the drive: a wall at 10° at 50 km/h, a voxel staircase wall at 10° met at
//                  20° at 50 km/h, a parked car's corner (1.2 m off the line) at 30 km/h: met, the rider stays on
// the bicycle also (pedalled: its curve, fast and steep at its own flat top, the steep climb given a minute):
//   bicycle pedal -- 20 s pedalled on a 5 % street up (10-18 km/h) and down (6 km/h over the flat's), and coasting
//                    down (over 20 km/h): slower up, faster down
//   bicycle lean  -- 0.6 lock both ways at 18 km/h: upright, drawn leaning into the turn
//   bicycle turn  -- full lock at 8 km/h: a circle under 3 m and 0.6 of the car's; from 22 km/h stopped within 6 m
//   bicycle rest  -- 5 s standing: upright
//   bicycle kerb  -- a footway's 0.15 m kerb square at 15 km/h: up on it, upright
//   bicycle gap   -- a one-voxel gap in a wall (bollards, a narrow lane) at 12 km/h: it passes, the car does not
//   bicycle wall  -- into a wall through the drive at 20 km/h: the rider comes off (a wall); at 8 km/h stays on
// the quad also:
//   quad hill   -- raw voxel stairs 1 m up every 1.6 m (62 %) from rest at 25 km/h: up them, not rolled over, every
//                  wheel driven; the off-roader does not get up
//   quad turn   -- full lock at 10 km/h: a circle under 0.6 of the car's
//   quad bounce -- 1 m terraces 5 m long at 40 km/h: over them at speed, upright, bouncing more than the off-roader
// and the mix:
//   mix         -- the types over 400 000 ids (counted up as the traffic's, and as the flow's, 64 a road): driving,
//                  each at its share within 10 % (MIX); parked, the same and the tractor, the Ape and the fire engine
//                  at theirs (taken from the cars); none of those three or a bus ever driving, the armoured car and
//                  the quad never in it
// The default car's own scenarios stay tools/rapier-car.mjs's.
// usage (in web/): node tools/vehicles.mjs [-v] [type ...]; one line a check, exit code 1 if one fails
import { load } from './real-city.mjs';
import { imp } from './lib.mjs';
console.log('PLAN 101');

const args = process.argv.slice(2), verbose = args.includes('-v');
const sc = await imp('checks/scenarios.ts');
const ds = await imp('checks/drive-scenarios.ts');
const { VEHICLES, trafficType, parkedType } = await load('sim/vehicles.ts');
const { FALL_MS } = await load('sim/contract/snapshot.ts');
const { LEVELS, Tank } = await load('sim/tank.ts');
const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
await RAPIER.init();

// km/h: the top speed each type should reach on the flat
const TOP = { car: [70, 85], city: [84, 92], coupe: [160, 185], classic: [122, 132], police: [137, 147], electric: [185, 196], fireEngine: [96, 106], tractor: [24, 31], ape: [32, 39], van: [85, 100], camper: [65, 78], pickup: [95, 115], offroad: [96, 106], bus: [55, 65], moto: [130, 150], bicycle: [20, 26], quad: [55, 64], armouredCar: [46, 50.5] };
// the share of the driving vehicles each type has (the rest cars), and of the parked those which never drive
const MIX = { city: 1 / 10, van: 1 / 12, coupe: 1 / 14, pickup: 1 / 16, moto: 1 / 20, electric: 1 / 25, offroad: 1 / 30, camper: 1 / 56, classic: 1 / 60, police: 1 / 80 };
const PARKED_ONLY = { tractor: 1 / 40, ape: 1 / 40, fireEngine: 1 / 80 };
const r2 = (x) => Math.round(x * 100) / 100;
const out = [];
const check = (name, pass, detail) => out.push({ name, pass, detail });
const minUp = (L) => r2(Math.min(...L.map((l) => l.up)));

const flat = sc.synthMap(16, () => ({ g: 10, mat: sc.STREET }));
const steep = sc.synthMap(2, (x, z) => {
  const g = 10 + Math.max(0, Math.min(8, Math.floor((z - 30) / 5)));
  return x >= 56 && x < 72 ? { g, mat: sc.STREET } : { g: g + 3 };
}, (_x, z) => sc.stairs(z, 10, 30, 5, 8));
const GAS = { gas: 1, brake: 0, steer: 0, handbrake: false };

const circle = (build, k) => {
  const q = new sc.Sim(flat, { x: 512, z: 512 }, 0, k / 3.6, build);
  q.run(6, (sim) => ({ ...sc.cruise(k)(sim), steer: sim.t > 0.5 ? 1 : 0 }));
  const H = q.log.filter((l) => l.t > 4);
  const v = H.reduce((o, l) => o + Math.hypot(l.vx, l.vz), 0) / H.length, w = Math.abs(H.reduce((o, l) => o + l.yr, 0) / H.length);
  const o = { r: v / w, lat: v * w / 9.81, t90: q.log.find((l) => Math.abs(l.yr) >= 0.9 * w).t - 0.5, up: minUp(q.log) };
  q.dispose();
  return o;
};

// the bicycle's own: pedalled speeds on grades, its lean, turn and brakes, a kerb, the rider thrown, a gap a car
// does not pass
function bicycle(b) {
  // a street rising k m per m from z 30 (its caps smooth), pedalled (or coasting) for 20 s: the speed of its last 5 s
  const ride = (k, input, v0) => {
    const map = sc.synthMap(8, (_x, z) => ({ g: Math.floor(100 + Math.max(0, z - 30) * k), mat: sc.STREET }), (_x, z) => 100 + Math.max(0, z - 30) * k - 0.5);
    const q = new sc.Sim(map, { x: 256, z: 40 }, 0, v0, b);
    q.run(20, input);
    const L = q.log.filter((l) => l.t > 15), o = { kmh: L.reduce((a, l) => a + l.kmh, 0) / L.length, up: minUp(q.log) };
    q.dispose();
    return o;
  };
  const coast = { ...GAS, gas: 0 };
  const flat_ = ride(0, GAS, 6), up = ride(0.05, GAS, 4), down = ride(-0.05, GAS, 6), freewheel = ride(-0.05, coast, 6);
  check('bicycle pedal', up.kmh > 10 && up.kmh < 18 && down.kmh > flat_.kmh + 6 && freewheel.kmh > 20 && [flat_, up, down, freewheel].every((o) => o.up > 0.98),
    { flat: r2(flat_.kmh), up5: r2(up.kmh), down5: r2(down.kmh), coastDown5: r2(freewheel.kmh) });
  // half lock both ways at 18 km/h: upright, drawn leaning into the turn
  const leanAt = (steer) => {
    const q = new sc.Sim(flat, { x: 256, z: 100 }, 0, 18 / 3.6, b);
    let most = 0;
    q.run(4, (sim) => { if (Math.abs(sim.car.lean) > Math.abs(most)) most = sim.car.lean; return { ...sc.cruise(18)(sim), steer }; });
    const o = { lean: most, up: minUp(q.log) };
    q.dispose();
    return o;
  };
  const R = leanAt(0.6), Lf = leanAt(-0.6);
  check('bicycle lean', R.lean > 0.15 && Lf.lean < -0.15 && R.up > 0.9 && Lf.up > 0.9, { right: r2(R.lean), left: r2(Lf.lean), minUp: Math.min(R.up, Lf.up) });
  // full lock at walking pace: a circle well inside the car's and the motorbike's; stopped from 22 km/h within 6 m
  const tight = circle(b, 8), car = circle(VEHICLES.car.build, 8);
  const s = new sc.Sim(flat, { x: 512, z: 100 }, 0, 22 / 3.6, b);
  let stopAt = null;
  s.run(4, (sim) => { if (stopAt === null && sim.car.kmh < 0.5) stopAt = sim.log.at(-1).z; return { gas: 0, brake: 1, steer: 0, handbrake: stopAt !== null }; });
  const stop = (stopAt ?? Infinity) - 100, stopUp = minUp(s.log);
  s.dispose();
  check('bicycle turn', tight.r < 3 && tight.r < 0.6 * car.r && tight.up > 0.99 && stop < 6 && stopUp > 0.99, { r8: r2(tight.r), carR8: r2(car.r), stop22m: r2(stop), stopUp });
  // at rest: upright
  const rest = new sc.Sim(flat, { x: 64, z: 64 }, 0, 0, b);
  rest.run(5, coast);
  check('bicycle rest', minUp(rest.log) > 0.99, { minUp: minUp(rest.log) });
  rest.dispose();
  // a footway's kerb (0.15 m) square at 15 km/h: up on it, upright
  const kerb = sc.synthMap(2, () => ({ g: 10, mat: sc.STREET }), (x, z) => 10 - 0.5 + (z >= 50.3 ? 0.15 : z <= 50 ? 0 : 0.5 * (z - 50)));
  const k = new sc.Sim(kerb, { x: 64, z: 30 }, 0, 15 / 3.6, b);
  k.run(7, sc.cruise(15));
  const ke = k.log.at(-1);
  check('bicycle kerb', ke.z > 58 && ke.y > 10 && minUp(k.log) > 0.9, { zEnd: r2(ke.z), yEnd: r2(ke.y), minUp: minUp(k.log), kmhEnd: r2(ke.kmh) });
  k.dispose();
  // through a one-voxel gap in a wall (a bollard row, a narrow lane): the bicycle passes, the car stops at it
  const gap = sc.synthMap(2, (x, z) => (z >= 50 && z < 52 && x !== 64 ? { g: 10, runs: [[10, 13, sc.WALL]] } : { g: 10, mat: sc.STREET }));
  const through = (build) => { const q = new sc.Sim(gap, { x: 64.5, z: 40 }, 0, 12 / 3.6, build); q.run(6, sc.cruise(12)); const z = q.log.at(-1).z; q.dispose(); return z; };
  const bz = through(b), cz = through(VEHICLES.car.build);
  check('bicycle gap', bz > 58 && cz < 50, { bicycleZ: r2(bz), carZ: r2(cz) });
  // into a wall through the drive at 20 km/h: the rider comes off (the wall); at 8 km/h stays on
  const hit = (kmh) => {
    const d = ds.takeOver((_x, z) => (z >= 60 && z < 63 ? { g: 10, runs: [[10, 16, sc.WALL]] } : { g: 10 }), 64, 40, kmh, [], false, 'bicycle');
    ds.run(d, 4, ds.cruise(kmh), (x) => !!x.snapshot?.fallMs);
    const o = { fell: !!d.snapshot?.fallMs, cause: d.notes.find((n) => n.fall)?.fall.kind ?? 'none' };
    if (d.snapshot) d.park();
    d.physics.dispose();
    return o;
  };
  const hard = hit(20), soft = hit(8);
  check('bicycle wall', hard.fell && hard.cause === 'wall' && !soft.fell, { at20: `${hard.fell ? 'off' : 'on'}/${hard.cause}`, at8: soft.fell ? 'off' : 'on' });
}

// the quad's own: a raw slope the off-roader gives up on, a tight turn, a bumpy track
function quad(b) {
  // raw voxel stairs, 1 m up every 1.6 m (62 %) for 12 m, from rest at a cruise of 25 km/h; past the top it brakes
  const hill = sc.synthMap(2, (_x, z) => ({ g: 10 + Math.max(0, Math.min(12, Math.floor((z - 34) / 1.6))) }));
  const climb = (build) => {
    const q = new sc.Sim(hill, { x: 64, z: 28 }, 0, 0, build);
    q.step(GAS);
    const front = q.car.controller.wheelEngineForce(0);
    q.run(20, (sim) => sim.log.at(-1).z > 61 ? { gas: 0, brake: 1, steer: 0, handbrake: true } : sc.cruise(25)(sim));
    const top = q.log.find((l) => l.y > 21.5)?.t ?? -1, r = { top, y: q.log.at(-1).y, up: minUp(q.log), front };
    q.dispose();
    return r;
  };
  const Q = climb(b), off = climb(VEHICLES.offroad.build);
  check('quad hill', Q.top >= 0 && Q.up > 0.5 && Q.front > 0 && off.top < 0,
    { sTop: r2(Q.top), yEnd: r2(Q.y), minUp: Q.up, frontWheelForce: r2(Q.front), offroadYEnd: r2(off.y) });

  // full lock at 10 km/h: a circle well inside the car's (a track's hairpin, turning round where a car shunts)
  const tight = circle(b, 10), car = circle(VEHICLES.car.build, 10);
  check('quad turn', tight.r < 0.6 * car.r && tight.up > 0.99, { r10: r2(tight.r), carR10: r2(car.r), up: tight.up });

  // a track of 1 m terraces, 5 m up and 5 m down, at 40 km/h: on over them at speed, upright, bouncing more than the
  // off-roader does (long soft springs on a light body)
  const bumps = sc.synthMap(2, (_x, z) => ({ g: 10 + (z > 40 && z < 110 && z % 10 < 5 ? 1 : 0) }));
  const ride = (build) => {
    const q = new sc.Sim(bumps, { x: 64, z: 30 }, 0, 40 / 3.6, build);
    q.run(9, sc.cruise(40));
    const L = q.log.filter((l) => l.z > 46 && l.z < 104);
    const r = { z: q.log.at(-1).z, up: minUp(q.log), kmh: Math.min(...L.map((l) => l.kmh)), vy: Math.max(...L.map((l) => Math.abs(l.vy))) };
    q.dispose();
    return r;
  };
  const R = ride(b), off4 = ride(VEHICLES.offroad.build);
  check('quad bounce', R.z > 110 && R.up > 0.85 && R.kmh > 30 && R.vy > off4.vy,
    { zEnd: r2(R.z), minUp: R.up, minKmh: r2(R.kmh), vyMax: r2(R.vy), offroadVyMax: r2(off4.vy) });
}

const ids = args.filter((a) => !a.startsWith('-'));
for (const [id, t] of Object.entries(VEHICLES)) {
  if (ids.length && !ids.includes(id)) continue;
  const b = t.build;
  // top speed
  let s = new sc.Sim(flat, { x: 20, z: 20 }, 0, 0, b), t50 = null;
  s.run(40, (sim) => { if (t50 === null && sim.car.kmh >= 50) t50 = sim.t; return GAS; });
  const G = s.log.filter((l) => l.wheels >= 2 && l.z < 1000), top = Math.max(...G.map((l) => l.kmh));
  check(`${id} top`, top >= TOP[id][0] && top <= TOP[id][1] && minUp(G) > 0.95, { kmh: r2(top), range: TOP[id].join('-'), t0to50: t50 === null ? 'n/a' : r2(t50), minUp: minUp(G) });
  s.dispose();
  // (pedalled: its top is the rider's, on the flat)
  const most = b.pedal ? TOP[id][0] : b.top * 3.6;
  // curve
  const k0 = Math.min(id === 'bus' ? 30 : 50, most * 0.9);
  s = new sc.Sim(flat, { x: 256, z: 100 }, 0, k0 / 3.6, b);
  s.run(4, (sim) => ({ ...sc.cruise(k0)(sim), steer: 0.5 }));
  let L = s.log, turn = Math.abs(L[L.length - 1].heading) * 180 / Math.PI;
  check(`${id} curve`, turn > 45 && minUp(L) > 0.9, { kmh: r2(k0), turnedDeg: r2(turn), minUp: minUp(L) });
  s.dispose();
  // fast
  const k1 = Math.min(120, most * 0.8);
  s = new sc.Sim(flat, { x: 256, z: 100 }, 0, k1 / 3.6, b);
  let lean = 0;
  s.run(4, (sim) => { lean = Math.max(lean, sim.car.lean); return { ...sc.cruise(k1)(sim), steer: 0.33 }; });
  L = s.log;
  check(`${id} fast`, minUp(L) > 0.9 && L.every((l) => l.wheels >= 2), { kmh: r2(k1), minUp: minUp(L), kmhEnd: r2(L[L.length - 1].kmh), minWheels: Math.min(...L.map((l) => l.wheels)) });
  if (id === 'moto') {
    s.dispose();
    s = new sc.Sim(flat, { x: 256, z: 100 }, 0, k1 / 3.6, b);
    let leanL = 0;
    s.run(4, (sim) => { leanL = Math.min(leanL, sim.car.lean); return { ...sc.cruise(k1)(sim), steer: -0.5 }; });
    const sL = s.log;
    s.dispose();
    s = new sc.Sim(flat, { x: 256, z: 100 }, 0, k1 / 3.6, b);
    lean = 0;
    s.run(4, (sim) => { lean = Math.max(lean, sim.car.lean); return { ...sc.cruise(k1)(sim), steer: 0.5 }; });
    check('moto bike_lean', lean > 0.3 && leanL < -0.3 && minUp(s.log) > 0.9 && minUp(sL) > 0.9, { right: r2(lean), left: r2(leanL), minUp: Math.min(minUp(sL), minUp(s.log)) });
    s.dispose();
    // a key held at 60 km/h from 0.5 s to 2 s, then let go; and a tap
    s = new sc.Sim(flat, { x: 256, z: 50 }, 0, 60 / 3.6, b);
    s.run(3, (sim) => ({ ...sc.cruise(60)(sim), steer: sim.t >= 0.5 && sim.t < 2 ? 1 : 0 }));
    const at = (t) => s.log.find((l) => l.t >= t - 1e-6), held = s.log.filter((l) => l.t > 1.5 && l.t < 2);
    const angle = Math.abs(at(1.95).steer), in01 = Math.abs(at(0.6).steer) / angle;
    const latG = Math.max(...held.map((l) => Math.abs(l.yr) * Math.hypot(l.vx, l.vz) / 9.81));
    const mean = held.reduce((q, l) => q + l.yr, 0) / held.length, wobble = Math.max(...held.map((l) => Math.abs(l.yr - mean)));
    const after = Math.abs(at(2.6).yr);
    s.dispose();
    s = new sc.Sim(flat, { x: 256, z: 50 }, 0, 60 / 3.6, b);
    let tap = 0;
    s.run(2, (sim) => { tap = Math.max(tap, Math.abs(sim.car.lean)); return { ...sc.cruise(60)(sim), steer: sim.t >= 0.5 && sim.t < 0.65 ? 1 : 0 }; });
    check('moto bike_keys', in01 < 0.45 && latG < b.tune.latG * 1.05 && wobble < 0.03 && after < 0.05 && tap < 0.65 && minUp(s.log) > 0.99,
      { in01: r2(in01), angle: Math.round(angle * 1000) / 1000, latG: r2(latG), wobble: Math.round(wobble * 1000) / 1000, yawAfter: r2(after), tapLean: r2(tap) });
  }
  s.dispose();
  // steep
  const k2 = Math.min(id === 'bus' ? 25 : 40, most);
  s = new sc.Sim(steep, { x: 64, z: 15 }, 0, 0, b);
  // (a bicycle's rider climbs a 20 % street at a crawl: given the time)
  s.run(b.pedal ? 60 : 14, sc.cruise(k2));
  // (up to the top's flat, 18 m past the climb: further on it runs off the map)
  const top_ = s.log.findIndex((l) => l.z > 88);
  L = s.log.slice(0, top_ < 0 ? s.log.length : top_ + 1);
  const end = L[L.length - 1], climb = L.filter((l) => l.z > 40 && l.z < 70);
  check(`${id} steep`, top_ >= 0 && end.y > 18 && minUp(L) > 0.8, { kmh: k2, reachedTop: top_ >= 0, yTop: r2(end.y), sTop: r2(end.t), minKmhClimbing: r2(Math.min(...climb.map((l) => l.kmh))), minUp: minUp(L) });
  s.dispose();
  if (id === 'city') {
    const tight = circle(b, 10), standard = circle(VEHICLES.car.build, 10);
    check('city turning_circle', tight.r < 3.4 && tight.r < standard.r * 0.65 && tight.up > 0.99,
      { radius: r2(tight.r), carRadius: r2(standard.r), minUp: tight.up });
  }
  if (id === 'classic') {
    // The drift angle is the difference between where the car points and where it is going.
    const slip = (f) => Math.atan2(f.vx * Math.cos(f.heading) - f.vz * Math.sin(f.heading),
      f.vx * Math.sin(f.heading) + f.vz * Math.cos(f.heading));
    const probe = (build, gas, countersteer = false) => {
      const q = new sc.Sim(flat, { x: 256, z: 100 }, 0, 33 / 3.6, build);
      q.run(0.6, { ...GAS, gas: 0, steer: 0.7 });
      const entry = slip(q.log.at(-1)), at = q.t;
      q.run(1.25, { ...GAS, gas, steer: 0.7 });
      const peak = Math.max(...q.log.filter((f) => f.t > at).map(slip)), exit = q.t;
      q.run(1.25, (v) => ({ ...GAS, gas: countersteer ? 0.35 : 0, steer: countersteer ? (v.t - exit < 0.25 ? -0.4 : 0) : 0.7 }));
      const after = Math.abs(slip(q.log.at(-1))), up = minUp(q.log);
      q.dispose();
      return { entry, peak, after, up };
    };
    const full = probe(b, 1), coast = probe(b, 0), standard = probe(VEHICLES.car.build, 1), counter = probe(b, 1, true);
    const deg = (angle) => r2(angle * 180 / Math.PI);
    check('classic power_slide', Math.abs(full.entry) < 0.14 && full.peak > 0.26 && full.peak < 0.85 && full.peak > coast.peak + 0.16
      && full.peak > standard.peak + 0.16 && full.after < full.peak * 0.5 && counter.after < 0.09 && Math.min(full.up, counter.up) > 0.95,
      { entryDeg: deg(full.entry), throttleDeg: deg(full.peak), coastDeg: deg(coast.peak), standardDeg: deg(standard.peak),
        liftDeg: deg(full.after), countersteerDeg: deg(counter.after), up: full.up });
  }
  if (id === 'electric') {
    const run = (build, start, input, seconds) => {
      const q = new sc.Sim(flat, { x: 256, z: 128 }, 0, start / 3.6, build);
      q.car.tank = new Tank({ full: 8, idle: 0.1 });
      q.car.tank.level = LEVELS / 2;
      q.run(seconds, input);
      const accelerating = q.log.find((f) => f.kmh >= 50);
      const result = { to50: accelerating?.t ?? Infinity, kmh: q.log.at(-1).kmh, charge: q.car.tank.level,
        regenerative: q.car.regenerating, up: minUp(q.log) };
      q.dispose();
      return result;
    };
    const sport = VEHICLES.coupe.build, handsOff = { ...GAS, gas: 0 };
    const launch = run(b, 0, GAS, 2), coupe = run(sport, 0, GAS, 2);
    check('electric launch', launch.to50 < 1.5 && launch.to50 < 0.8 * coupe.to50 && launch.up > 0.98,
      { zeroTo50: r2(launch.to50), coupeTo50: r2(coupe.to50), minUp: launch.up });
    const lifted = run(b, 50, handsOff, 2), coast = run(sport, 50, handsOff, 2), stopped = run(b, 0, handsOff, 1);
    check('electric lift', lifted.kmh < 35 && coast.kmh - lifted.kmh > 10 && lifted.kmh > 15 && lifted.charge > LEVELS / 2 && lifted.regenerative
      && stopped.charge === LEVELS / 2 && !stopped.regenerative,
      { liftEndsKmh: r2(lifted.kmh), coastEndsKmh: r2(coast.kmh), stepsRecovered: lifted.charge - LEVELS / 2, noPedalAtRest: stopped.charge });
  }
  if (id === 'tractor') {
    const pasture = sc.synthMap(2, (_x, z) => ({ g: 10 + Math.max(0, Math.min(7, Math.floor((z - 34) / 3))) }));
    const climb = (build) => {
      const q = new sc.Sim(pasture, { x: 64, z: 31 }, 0, 0, build);
      const clearance = q.car.chassis.translation().y - q.car.chassis.shape.halfExtents.y - 10;
      const frontRadius = q.car.controller.wheelRadius(0), rearRadius = q.car.controller.wheelRadius(2);
      q.run(19, sc.cruise(6));
      const { z, y } = q.log.at(-1), maxSpeed = Math.max(...q.log.map((f) => f.kmh)), up = minUp(q.log);
      const result = { z, y, maxSpeed, up, clearance, frontRadius, rearRadius };
      q.dispose();
      return result;
    };
    const field = climb(b), car = climb(VEHICLES.car.build);
    check('tractor pasture', field.y > 17 && field.z > 56 && field.up > 0.85 && field.z > car.z + 4
      && field.clearance > car.clearance + 0.2 && field.maxSpeed < 11 && field.rearRadius > field.frontRadius * 1.85,
      { z: r2(field.z), carZ: r2(car.z), y: r2(field.y), carY: r2(car.y), fastestKmh: r2(field.maxSpeed), up: field.up,
        clearance: r2(field.clearance), carClearance: r2(car.clearance), rearRadius: r2(field.rearRadius), frontRadius: r2(field.frontRadius) });
  }
  if (id === 'ape') {
    const corner = (kmh, steer) => {
      const q = new sc.Sim(flat, { x: 256, z: 128 }, 0, kmh / 3.6, b), c = q.car.controller;
      const front = c.wheelChassisConnectionPointCs(0), left = c.wheelChassisConnectionPointCs(1), right = c.wheelChassisConnectionPointCs(2);
      const layout = c.numWheels() === 3 && Math.abs(front.x) < 0.01 && right.x < 0 && left.x > 0 && left.z === right.z && front.z > left.z;
      const [inner, outer] = steer > 0 ? [2, 1] : [1, 2];
      let lifted = 0, worst = 0, outside = 0;
      q.run(0.65, (sim) => {
        const f = sim.log.at(-1), l = f?.roll ?? 0;
        worst = Math.max(worst, Math.abs(l));
        outside = Math.max(outside, -l * Math.sign(steer));
        if (c.wheelIsInContact(0) && c.wheelIsInContact(outer) && !c.wheelIsInContact(inner)) lifted++;
        return { ...sc.cruise(kmh)(sim), steer };
      });
      const angles = [0, 1, 2].map((i) => Math.abs(c.wheelSteering(i)));
      q.run(1, (sim) => sc.cruise(15)(sim));
      const recovered = q.log.at(-1);
      q.step(GAS);
      const drive = [0, 1, 2].map((i) => c.wheelEngineForce(i));
      q.dispose();
      return { lifted, worst, outside, layout, angles, drive, recovered };
    };
    const easy = corner(16, 0.4), right = corner(31, 1), left = corner(31, -1), hard = [right, left];
    const tires = t.model.filter((part) => part[6] === 'tyre');
    const match = tires.length === 3 && b.wheels.every((w) => tires.some((p) => p[3] === w.x && p[5] === w.z));
    check('ape three_wheels', match && easy.layout && easy.angles[0] > 0.1 && easy.angles[1] === 0 && easy.angles[2] === 0
      && easy.drive[0] === 0 && easy.drive[1] > 0 && easy.drive[2] > 0 && easy.lifted === 0 && easy.worst < 0.10 && easy.recovered.wheels === 3,
      { wheelsOnRoad: easy.recovered.wheels, frontSteer: r2(easy.angles[0]), easyRollDeg: r2(easy.worst * 180 / Math.PI) });
    check('ape hard_turn', hard.every((o) => o.lifted > 0 && o.outside > 0.10 && o.recovered.wheels === 3 && o.recovered.up > 0.95),
      { rightLiftFrames: right.lifted, leftLiftFrames: left.lifted, hardRollDeg: r2(right.worst * 180 / Math.PI),
        upAfter: r2(right.recovered.up), wheelsAfter: right.recovered.wheels });
  }
  if (id === 'offroad') {
    // At crawling speed the wheels stay on either side of the ridge. Its top is too high for the standard chassis.
    const ridge = sc.synthMap(2, (x, z) => x === 64 && z >= 48 && z < 58 ? { g: 11, mat: sc.STREET } : { g: 10 }, () => 10.54);
    const cross = (build) => {
      const q = new sc.Sim(ridge, { x: 64.5, z: 40 }, 0, 0, build);
      const belly = q.car.chassis.translation().y - q.car.chassis.shape.halfExtents.y - 10;
      q.run(12, sc.cruise(8));
      const { z, kmh } = q.log.at(-1), up = minUp(q.log);
      const lift = Math.max(...q.log.filter((v) => v.z > 46 && v.z < 60).map((v) => v.y)) - q.log[0].y;
      q.dispose();
      return { z, kmh, up, belly, lift };
    };
    const rough = cross(b), car = cross(VEHICLES.car.build);
    check('offroad ridge', rough.z > 61 && rough.up > 0.95 && rough.belly > car.belly + 0.2 && rough.lift + 0.1 < car.lift,
      { offroadZ: r2(rough.z), offroadClearance: r2(rough.belly), carClearance: r2(car.belly), lifted: r2(rough.lift), carLifted: r2(car.lift), kmh: r2(rough.kmh), up: rough.up });

    const cornerRoll = (build, turn) => {
      const q = new sc.Sim(flat, { x: 256, z: 100 }, 0, 50 / 3.6, build);
      q.run(3, (v) => ({ ...sc.cruise(50)(v), steer: turn * 0.5 }));
      const roll = q.log.at(-1).roll, contact = Math.min(...q.log.map((f) => f.wheels));
      q.dispose();
      return { roll, contact };
    };
    const left = cornerRoll(b, -1), right = cornerRoll(b, 1), standard = cornerRoll(VEHICLES.car.build, 1);
    check('offroad body_roll', left.roll > 0.06 && right.roll < -0.06 && Math.abs(right.roll) > Math.abs(standard.roll) * 1.5
      && left.contact >= 2 && right.contact >= 2,
      { leftDeg: r2(left.roll * 180 / Math.PI), rightDeg: r2(right.roll * 180 / Math.PI), carDeg: r2(standard.roll * 180 / Math.PI),
        minWheels: Math.min(left.contact, right.contact) });
  }
  if (id === 'bicycle') bicycle(b);
  if (id === 'quad') quad(b);
  if (id !== 'moto') continue;
  // full lock held at 10, 30, 60 km/h: the circle's radius (speed over yaw rate, its last 2 s), the yaw rate's 90 %
  // reached (s after the key), upright; 0-50 km/h against the car's; stopping from 50 km/h
  const lock = {}, carR = {};
  for (const k of [10, 30, 60]) { lock[k] = circle(b, k); carR[k] = circle(VEHICLES.car.build, k).r; }
  const zeroTo50 = (build) => {
    const q = new sc.Sim(flat, { x: 512, z: 100 }, 0, 0, build);
    let t = NaN;
    q.run(10, (sim) => { if (Number.isNaN(t) && sim.car.kmh >= 50) t = sim.t; return GAS; });
    q.dispose();
    return t;
  };
  s = new sc.Sim(flat, { x: 512, z: 100 }, 0, 50 / 3.6, b);
  let stopAt = null;
  s.run(6, (sim) => { if (stopAt === null && sim.car.kmh < 0.5) stopAt = sim.log.at(-1).z; return { gas: 0, brake: 1, steer: 0, handbrake: stopAt !== null }; });
  const stop = (stopAt ?? Infinity) - s.log[0].z, stopUp = minUp(s.log);
  s.dispose();
  const own50 = zeroTo50(b), car50 = zeroTo50(VEHICLES.car.build);
  check('moto bike_turn', lock[10].r > 2.3 && lock[10].r < 3.5 && [10, 30, 60].every((k) => lock[k].r < 0.8 * carR[k]) && Object.values(lock).every((o) => o.t90 < 0.35 && o.up > 0.99)
    && own50 < car50 && stop < 10 && stopUp > 0.99,
  { r10: r2(lock[10].r), r30: r2(lock[30].r), r60: r2(lock[60].r), car: [10, 30, 60].map((k) => r2(carR[k])).join('/'), g60: r2(lock[60].lat), t90: r2(Math.max(...Object.values(lock).map((o) => o.t90))),
    up30: lock[30].up, t0to50: r2(own50), car0to50: r2(car50), stop50m: r2(stop), stopUp });
  // the bike at rest
  s = new sc.Sim(flat, { x: 64, z: 64 }, 0, 0, b);
  s.run(5, { gas: 0, brake: 0, steer: 0, handbrake: false });
  check('moto bike_rest', minUp(s.log) > 0.99, { minUp: minUp(s.log), drift: r2(Math.hypot(s.log.at(-1).x - 64, s.log.at(-1).z - 64)) });
  s.dispose();
  // kerbs: a street whose cap steps up 0.3 m over the metre at z 50 (its voxels level)
  const kerb = sc.synthMap(2, () => ({ g: 10, mat: sc.STREET }), (x, z) => 10 - 0.5 + (z >= 51 ? 0.3 : z <= 50 ? 0 : 0.3 * (z - 50)));
  for (const deg of [0, 30]) {
    const a = deg * Math.PI / 180;
    s = new sc.Sim(kerb, { x: 64 - 25 * Math.tan(a), z: 25 }, a, 40 / 3.6, b);
    s.run(3, sc.cruise(40));
    const e = s.log.at(-1);
    check(`moto bike_curb_${deg}`, e.z > 58 && minUp(s.log) > 0.9 && e.y > 10, { zEnd: r2(e.z), yEnd: r2(e.y), minUp: minUp(s.log), kmhEnd: r2(e.kmh) });
    s.dispose();
  }
  const terrace = sc.synthMap(2, (_x, z) => ({ g: z >= 50 ? 11 : 10 }));
  s = new sc.Sim(terrace, { x: 64, z: 30 }, 0, 30 / 3.6, b);
  s.run(5, sc.cruise(30));
  const e = s.log.at(-1);
  check('moto bike_terrace', e.z > 58 && e.y > 11 && minUp(s.log) > 0.8, { zEnd: r2(e.z), yEnd: r2(e.y), minUp: minUp(s.log), steps: s.events.filter((v) => v.kind === 'step').length });
  s.dispose();
  // into a wall through the drive: the rider comes off, then back on the road
  const d = ds.takeOver((_x, z) => (z >= 60 && z < 63 ? { g: 10, runs: [[10, 16, sc.WALL]] } : { g: 10 }), 64, 20, 50, [], false, 'moto');
  ds.run(d, 4, ds.cruise(50), (x) => !!x.snapshot?.fallMs);
  const fell = !!d.snapshot?.fallMs, note = ds.said(d, 'Crash!'), cause = d.notes.find((n) => n.fall)?.fall.kind, at = d.traffic.t, held = (d.snapshot?.fallMs ?? 0) > FALL_MS - 1;
  ds.run(d, 0.6, ds.cruise(50));
  const side = Math.abs(d.pose(d.car).roll ?? 0);
  ds.run(d, (FALL_MS + 200) / 1000, ds.cruise(50));
  ds.run(d, 1, () => ({ gas: 0, brake: 0, steer: 0, handbrake: true }));
  const p = d.pose(d.car), snapshot = d.snapshot;
  const det = { fell, note, held, sideRoll: r2(side), backAfterS: r2(d.traffic.t - at), zBack: r2(p.z), onWheels: snapshot.onWheels, kmh: r2(d.kmh) };
  d.park();
  d.physics.dispose();
  check('moto bike_wall', fell && note && held && side > 1.2 && !d.snapshot && p.z < 50 && Math.abs(p.y - 10) < 0.5 && cause === 'wall', { ...det, cause });
  // glancing: a wall at 10° at 50 km/h, a voxel staircase wall at 10° met at 10° more, a parked car's corner at 30 km/h
  const wall = (x0) => (x) => (x >= x0 && x < x0 + 3 ? { g: 10, runs: [[10, 16, sc.WALL]] } : { g: 10 });
  const T10 = Math.tan(10 * Math.PI / 180);
  const stairs = (x, z) => { const w = 66 + Math.floor((z - 20) * T10); return x >= w && x < w + 3 ? { g: 10, runs: [[10, 16, sc.WALL]] } : { g: 10 }; };
  const glance = {};
  for (const [name, col, x, kmh, deg, others] of [['wall', wall(67), 64, 50, 10, []], ['stairs', stairs, 64.5, 50, 20, []],
    ['corner', () => ({ g: 10 }), 64, 30, 0, [Object.assign(ds.carAt(65.2, 10, 45), { len: 4.4 })]]]) {
    const g = ds.takeOver(col, x, 20, kmh, others, false, 'moto', undefined, deg * Math.PI / 180);
    ds.run(g, 4, ds.cruise(kmh));
    // (met: a wall turns it along itself; the car knocks)
    const turned = Math.abs(g.snapshot.pose.h * 180 / Math.PI - deg) > 5, touched = name === 'corner' ? ds.said(g, 'Crash!') : turned;
    glance[name] = { off: !!g.notes.find((n) => n.fall) || !!g.snapshot.fallMs, touched, kmh: r2(g.kmh) };
    g.physics.dispose();
  }
  check('moto bike_scrape', Object.values(glance).every((o) => !o.off && o.touched && o.kmh > 0.7 * 30),
    Object.fromEntries(Object.entries(glance).map(([k, o]) => [k, `${o.off ? 'off' : 'on'}/${o.touched ? 'met' : 'missed'}/${o.kmh}kmh`])));
}

{
  const N = 200000, draws = Array.from({ length: N }, (_, i) => i).concat(Array.from({ length: N }, (_, i) => (i >> 4) * 64 + (i & 15)));
  const tally = (f) => { const n = {}; for (const id of draws) { const t = f(id); n[t] = (n[t] ?? 0) + 1; } for (const t in n) n[t] /= draws.length; return n; };
  const driven = tally(trafficType), parked = tally(parkedType);
  const near = (got, want) => Math.abs((got ?? 0) - want) <= 0.1 * want;
  const wrong = [
    ...Object.entries(MIX).filter(([t, p]) => !near(driven[t], p) || !near(parked[t], p)).map(([t]) => t),
    ...Object.entries(PARKED_ONLY).filter(([t, p]) => !near(parked[t], p)).map(([t]) => `parked ${t}`),
    ...[...Object.keys(PARKED_ONLY), 'bus'].filter((t) => driven[t]).map((t) => `driving ${t}`),
    // (the armoured car is the menu's Debug's alone; the quad the player's alone, on its stands)
    ...['armouredCar', 'quad'].filter((t) => driven[t] || parked[t]).map((t) => `in the traffic ${t}`),
  ];
  const pct = (n) => Object.entries(n).map(([t, p]) => `${t}:${(p * 100).toFixed(2)}`).join(',');
  check('mix', wrong.length === 0, { wrong: wrong.join(',') || 'none', driven: pct(driven), parked: pct(parked) });
}

for (const o of out) console.log(`${o.pass ? 'PASS' : 'FAIL'}  ${o.name.padEnd(18)} ${Object.entries(o.detail).map(([k, v]) => `${k}=${v}`).join(' ')}`);
if (verbose) console.log(JSON.stringify(out, null, 1));
console.log(`${out.filter((o) => o.pass).length}/${out.length} passed`);
process.exit(out.every((o) => o.pass) ? 0 : 1);
