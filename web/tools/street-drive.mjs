// How the streets of a cut-out drive, every class a car may take (residential, service, living streets too, not only
// road-drive.mjs's main roads): the Rapier car (checks/scenarios.ts Sim, pure-pursuit follow, slower in a bend) along
// each traffic road within R m of (X, Z), on its first lane's path as the traffic drives it, from 30 m before its start
// on the road it came from straight on to 30 m past its end into the one that goes straight on (so it crosses the
// junctions), at KMH or the road's speed if higher. Per road and over all: the body's vertical acceleration (|dvy/dt|
// at 60 Hz, p99 and p99.9; a jolt over 4 m/s^2 is felt), the pitch and roll rates' jitter (scenarios.ts wobble), the
// step wedges laid (a riser under a wheel) and the walls hit.
// usage (in web/): node tools/street-drive.mjs X,Z,R [KMH=40] [--json FILE] [--routes DIR] [--road I] [-v]
//   --road I: only road I, every sample over 4 m/s^2 printed   (X, Z: map cells, as traffic.json)
import fs from 'node:fs';
import { readMeta, realMap, trafficRoads } from './real-city.mjs';
import { imp } from './lib.mjs';

const args = process.argv.slice(2);
const [X, Z, R] = args[0].split(',').map(Number), KMH = +(args[1] && !args[1].startsWith('-') ? args[1] : 40);
const jsonAt = args.indexOf('--json'), V = args.includes('-v'), DBG = args.includes('--road') ? +args[args.indexOf('--road') + 1] : -1;
const sc = await imp('checks/scenarios.ts'), { prepPath, at } = await imp('src/sim/path.ts');
// --routes DIR: the roads of another build's traffic.json (the same lines driven on two builds: a build's lanes are
// placed on its own carriageway, and a lane moved a metre nearer a wall scrapes it)
const routesAt = args.indexOf('--routes');
const roads = routesAt >= 0
  ? (await imp('src/sim/traffic-pack.ts')).unpackTraffic(JSON.parse(fs.readFileSync(`${args[routesAt + 1]}/traffic.json`, 'utf8'))).roads
  : await trafficRoads();
const into = new Map(), from = new Map();
for (const [i, r] of roads.entries()) {
  if (!into.has(r.a)) into.set(r.a, []);
  into.get(r.a).push(i);
  if (!from.has(r.b)) from.set(r.b, []);
  from.get(r.b).push(i);
}
const heading = (p, k0, k1) => Math.atan2(p[k1][1] - p[k0][1], p[k1][0] - p[k0][0]);
function neighbour(r, ahead) {
  const p = r.p, h0 = ahead ? heading(p, p.length - 2, p.length - 1) : heading(p, 0, 1);
  let best = null, bt = 40 * Math.PI / 180;
  for (const j of (ahead ? into.get(r.b) : from.get(r.a)) ?? []) {
    const o = roads[j];
    if (o.b === r.a && o.a === r.b) continue;
    const h = ahead ? heading(o.p, 0, 1) : heading(o.p, o.p.length - 2, o.p.length - 1);
    const t = Math.abs(Math.atan2(Math.sin(h - h0), Math.cos(h - h0)));
    if (t < bt) { bt = t; best = o; }
  }
  return best;
}
// a road's first lane every metre (x, z), from `from` to `to` m along it
function lane(r, d0, d1) {
  const e = prepPath({ p: r.p.map((q) => [q[0], q[1], q[2]]) }), P = { x: 0, y: 0, z: 0 }, out = [];
  const a = Math.max(0, d0 < 0 ? e.L + d0 : d0), b = Math.min(e.L, d1 < 0 ? e.L + d1 : d1);
  for (let d = a; d <= b; d += 1) { at(e, d, r.o0, P); out.push([P.x, P.y, P.z]); }
  return { pts: out, L: e.L };
}
const EXT = 30;
const all = [], clean = [], per = [];
let steps = 0, impacts = 0, metres = 0;
const pick = roads.map((r, i) => [r, i]).filter(([r]) => r.v > 3 && r.p.some((q) => Math.hypot(q[0] - X, q[1] - Z) < R));
for (const [r, i] of pick) {
  if (DBG >= 0 && i !== DBG) continue;
  const pre = neighbour(r, false), post = neighbour(r, true);
  const own = lane(r, 0, Infinity);
  if (own.L < 15) continue;
  const head = pre ? lane(pre, -EXT, Infinity).pts.slice(0, -1) : [], tail = post ? lane(post, 1, EXT).pts : [];
  const way = sc.densify([...head, ...own.pts, ...tail]);
  const map = await realMap(way, 48);
  const st = sc.safeStart(map, way, way.map((q) => q[2]));
  if (!st) { if (V) console.log(`road ${i} way ${r.w}: no clear start`); continue; }
  const pts = way.slice(st.i).map((q) => [q[0], q[1]]);
  let L = 0;
  for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  const kmh = Math.max(KMH, r.v * 3.6);
  const s = new sc.Sim(map, st.at, st.heading, kmh / 3.6);
  s.run(L / (kmh / 3.6) * 1.8 + 3, sc.follow(pts, kmh, 3));
  const end = pts[pts.length - 1];
  const log = s.log.filter((l) => Math.hypot(l.x - end[0], l.z - end[1]) > 6);
  const acc = [];
  let wk = 1;
  for (let k = 1; k < log.length; k++) {
    acc.push(Math.abs(log[k].vy - log[k - 1].vy) * 60);
    if (acc[k - 1] > acc[wk - 1]) wk = k;
    if (DBG === i && acc[k - 1] > 4) { const l = log[k]; console.log(`  ${l.t.toFixed(2)} s at ${(l.x).toFixed(1)},${l.z.toFixed(1)} y ${l.y.toFixed(2)} road ${l.road.toFixed(2)} ${l.kmh.toFixed(0)} km/h acc ${acc[k - 1].toFixed(1)} wheels ${l.wheels} up ${l.up.toFixed(2)}`); }
  }
  const [ox, oz] = readMeta().origin ?? [0, 0], worstAt = log.length > 1 ? `${(log[wk].x + ox).toFixed(0)},${(log[wk].z + oz).toFixed(0)}` : '';
  all.push(...acc);
  if (!s.events.some((e) => e.kind === 'impact' && e.speed > 2)) clean.push(...acc);
  const w = sc.wobble(log), st_ = s.events.filter((e) => e.kind === 'step').length, im = s.events.filter((e) => e.kind === 'impact' && e.speed > 2).length;
  steps += st_; impacts += im; metres += L;
  acc.sort((a, b) => a - b);
  const p = (q) => acc[Math.min(acc.length - 1, Math.floor(q * acc.length))] ?? 0;
  per.push({ road: i, way: r.w, L: Math.round(L), kmh: Math.round(kmh), p99: +p(0.99).toFixed(2), max: +p(1).toFixed(1), pitchJit: w.pitchJit, rollJit: w.rollJit, steps: st_, impacts: im, status: s.car.status, worstAt });
  if (V) console.log(JSON.stringify(per[per.length - 1]));
  s.dispose();
}
all.sort((a, b) => a - b);
const pc = (q) => all[Math.min(all.length - 1, Math.floor(q * all.length))]?.toFixed(2);
clean.sort((a, b) => a - b);
const pcc = (q) => clean[Math.min(clean.length - 1, Math.floor(q * clean.length))]?.toFixed(2);
const mean = (k) => (per.reduce((a, o) => a + o[k], 0) / Math.max(1, per.length)).toFixed(3);
console.log(`${per.length} roads, ${(metres / 1000).toFixed(2)} km at >= ${KMH} km/h within ${R} m of ${X}, ${Z}`);
console.log(`vertical acceleration (m/s^2): p50 ${pc(0.5)}, p99 ${pc(0.99)}, p99.9 ${pc(0.999)}; samples over 4: ${all.filter((a) => a > 4).length} of ${all.length}`);
console.log(`  the roads without a wall hit (the follower's scrapes left out): p99 ${pcc(0.99)}, p99.9 ${pcc(0.999)}; over 4: ${clean.filter((a) => a > 4).length} of ${clean.length}`);
console.log(`pitchJit ${mean('pitchJit')}  rollJit ${mean('rollJit')}  step wedges ${steps}  wall hits ${impacts}`);
const worst = [...per].sort((a, b) => b.p99 - a.p99).slice(0, 6);
for (const o of worst) console.log(`  road ${o.road} way ${o.way} ${o.L} m ${o.kmh} km/h: p99 ${o.p99} max ${o.max} pitchJit ${o.pitchJit} rollJit ${o.rollJit} steps ${o.steps} hits ${o.impacts}, worst at ${o.worstAt} (project grid)`);
if (jsonAt >= 0) fs.writeFileSync(args[jsonAt + 1], JSON.stringify(per));
process.exit(0);
