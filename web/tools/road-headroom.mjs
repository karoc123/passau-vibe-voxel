// A road that passes under another one (a bridge's deck, a junction on a deck, the street over a passage) is open: on
// the built data (traffic.json, the tiles) every metre of a road's lanes that another road crosses over, OVER m or
// more higher within NEAR m, stands on a surface with HEAD m free over it (the Rapier terrain's solids, as the cars
// meet them: tools/real-city.mjs). And the street OSM maps under the junction Am Schanzl (UNDER: Obere Donaulände;
// the service road joining it under the deck is no road of the traffic, the build's own check has it: scripts/check.py
// verify, tunnels) is a road of the traffic, under something, with HEAD m free all along. And the trains on their
// rails (below).
// usage (in web/): node tools/road-headroom.mjs [-v]; prints PASS lines, or FAIL and exit 1
import fs from 'node:fs';
import { DATA, nodeWorld, readMeta, realTile, trafficRoads, load } from './real-city.mjs';

const verbose = process.argv.includes('-v');
const HEAD = 2.5, OVER = 3, NEAR = 2;
// OSM ways (traffic.json roads' w) under the junction Am Schanzl, and the junction in the project grid (a map that
// does not hold it has none of them)
const SCHANZL = [1240, 660];
const UNDER = { 'Obere Donaulände under Am Schanzl': [1274563186, 1274563187] };

const N = readMeta().tiles.N, roads = await trafficRoads(), { prepPath, at } = await load('sim/path.ts');
const { surfaceAt } = await load('core/surface.ts');
// roads known low under another: the B 12 (way 1110709995) under its link's bridge at map cell 3525, 4003 stands on
// no surface for 4 m
const KNOWN = new Set([1110709995]);
const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : fail.push(`FAIL ${s}`));

// the surface a car on a path at height y stands on at (x, z) and the room over it (m; none: no surface, a wall)
async function room(x, z, y) {
  const tx = Math.floor(x / N), tz = Math.floor(z / N), t = await realTile(tx, tz);
  if (!t) return null;
  const c = (Math.floor(x) - tx * N) + 1 + t.S * ((Math.floor(z) - tz * N) + 1), fx = x - Math.floor(x), fz = z - Math.floor(z);
  let s = null, over = Infinity;
  for (let m = t.off[c]; m < t.off[c + 1]; m += 2) {
    const top = surfaceAt(t.caps, c, t.iv[m + 1], fx, fz);
    if (top <= y + 1.2) { s = top; over = Infinity; } else if (over === Infinity) over = t.iv[m];
  }
  return { s, head: s === null ? 0 : over - s };
}

// every road's lanes as the traffic drives them (o0 + lane * 3 m right of the road's line, which itself may lie in a
// wall: scripts/traffic.py place_lanes), a point a metre, in a grid of NEAR m cells
const pts = [], grid = new Map(), P = { x: 0, y: 0, z: 0 }, cell = (x, z) => Math.floor(x / NEAR) * 65536 + Math.floor(z / NEAR);
for (const [i, r] of roads.entries()) {
  const e = prepPath({ p: r.p.map((q) => [q[0], q[1], q[2]]) });
  for (let lane = 0; lane < r.lanes; lane++) for (let d = 0; d <= e.L; d += 1) {
    at(e, d, r.o0 + lane * 3, P);
    const k = cell(P.x, P.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(pts.length);
    pts.push({ i, d, x: P.x, z: P.y, y: P.z });
  }
}
// the roads over a point: OVER m or more higher within NEAR m
const above = (p) => {
  const out = new Set();
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const k of grid.get(cell(p.x + dx * NEAR, p.z + dz * NEAR)) ?? []) {
    const q = pts[k];
    if (q.i !== p.i && q.y >= p.y + OVER && Math.hypot(q.x - p.x, q.z - p.z) <= NEAR) out.add(q.i);
  }
  return out;
};
let under = 0;
const low = new Map(), crossed = new Map(); // road -> its metres under another road with less than HEAD m; the roads over it
for (const p of pts) {
  const up = above(p);
  if (!up.size) continue;
  under++;
  if (!crossed.has(p.i)) crossed.set(p.i, new Set());
  for (const j of up) crossed.get(p.i).add(j);
  const r = await room(p.x, p.z, p.y);
  if (r && r.head < HEAD && !KNOWN.has(roads[p.i].w)) { if (!low.has(p.i)) low.set(p.i, []); low.get(p.i).push(`${p.x.toFixed(0)},${p.z.toFixed(0)}: ${r.s === null ? 'no surface' : `${r.head.toFixed(1)} m`}`); }
}
if (verbose) for (const [i, at_] of low) console.log(`  road ${i} (way ${roads[i].w}): ${at_.length} m low, ${at_.slice(0, 4).join('; ')}`);
check(under > 0 && low.size === 0, `roads under other roads: ${under} m on ${crossed.size} roads, each with ${HEAD} m free over its surface`
  + (low.size ? ` -- ${[...low].map(([i, a]) => `road ${i} (way ${roads[i].w}) ${a.length} m, at ${a[0]}`).slice(0, 6).join('; ')}` : ''));

const [ox, oz] = readMeta().origin ?? [0, 0], here = await realTile(Math.floor((SCHANZL[0] - ox) / N), Math.floor((SCHANZL[1] - oz) / N));
for (const [name, ways] of Object.entries(UNDER)) {
  if (!here) { console.log(`skip ${name}: the map does not hold the junction`); continue; }
  const mine = new Set(roads.map((r, i) => (ways.includes(r.w) ? i : -1)).filter((i) => i >= 0));
  // every metre of them: the room over it; under: the metres with something over them at all
  let n = 0, under_ = 0;
  const lowAt = [];
  for (const p of pts) {
    if (!mine.has(p.i)) continue;
    const r = await room(p.x, p.z, p.y);
    n++;
    if (r && Number.isFinite(r.head)) under_++;
    if (!r || r.head < HEAD) lowAt.push(`${p.x.toFixed(0)},${p.z.toFixed(0)}`);
  }
  check(mine.size > 0 && under_ > 0 && lowAt.length === 0, `${name}: ${mine.size} roads of the traffic (ways ${ways.join(', ')}), ${n} m, ${under_} m of it under something, `
    + `${HEAD} m free all along${lowAt.length ? ` -- low at ${lowAt.slice(0, 6).join('; ')}` : ''}`);
}
// The trains (traffic.json's tracks, sim/coaches.ts): every metre of every track stands on drawn rail -- a rail voxel
// within RAIL_NEAR m, at the track's level -- on the built map, with COACH_UP m free over it; and every coach the
// timetable draws over three headways, every half second, has its middle on a track (within ON_TRACK m). (Trains ran
// through the town along the straight beyond a track's end, at a station on the map and at the portals of the
// Passauer Tunnel; the tunnel's north portal stood shut under the house OSM maps over it.)
{
  const RAIL_NEAR = 3, COACH_UP = 4, ON_TRACK = 1.5, STEP = 0.5;
  const { unpackTraffic } = await load('sim/traffic-pack.ts'), { Timetable } = await load('sim/coaches.ts');
  const { W, src } = await nodeWorld();
  const tracks = unpackTraffic(JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8'))).trains ?? [];
  // the rail's palette ids (scripts/voxelize.py C["rail"]: #55575d, metal, on the palette's 4-step colours)
  const rail = new Set(readMeta().palette.flatMap((e, i) => (e[3] === 6 && Math.abs(e[0] - 0x55) <= 4 && Math.abs(e[1] - 0x57) <= 4 && Math.abs(e[2] - 0x5d) <= 4 ? [i] : [])));
  const idAt = (x, r, z) => {
    const n = src.columns(`1/${Math.floor(x / N)}_${Math.floor(r / N)}`);
    if (!n) return 0;
    const i = Math.floor(x - n.x0) + 1 + n.S * (Math.floor(r - n.y0) + 1), R = n.runs;
    for (let k = n.off[i]; k < n.off[i + 1]; k++) if (z >= R[k * 3] && z < R[k * 3] + R[k * 3 + 1]) return R[k * 3 + 2];
    return 0;
  };
  // (the rail is the voxel under the track's level; between two of its points on a grade the level is in between)
  const onRail = (x, r, y) => {
    for (let z = Math.floor(y) - 2; z <= Math.ceil(y) - 1; z++) for (let dx = -RAIL_NEAR; dx <= RAIL_NEAR; dx++) for (let dr = -RAIL_NEAR; dr <= RAIL_NEAR; dr++) {
      if (dx * dx + dr * dr <= RAIL_NEAR * RAIL_NEAR && rail.has(idAt(x + dx, r + dr, z))) return true;
    }
    return false;
  };
  const off = [], grid = new Map(), cell = (x, z) => Math.floor(x / 2) * 65536 + Math.floor(z / 2), P = { x: 0, y: 0, z: 0 };
  let metres = 0;
  for (const [i, t] of tracks.entries()) {
    const e = prepPath({ p: t.p.map((q) => [q[0], q[1], q[2]]) });
    for (let d = 0; d <= e.L; d += 1) {
      at(e, d, 0, P);
      metres++;
      const k = cell(P.x, P.y);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([P.x, P.y]);
      const why = !W.inside(P.x, P.y) ? 'off the built map' : !onRail(P.x, P.y, P.z) ? 'no rail'
        : W.blocked(P.x, P.y, Math.ceil(P.z), P.z + COACH_UP) ? 'no room' : null;
      if (why) off.push(`track ${i} at ${d} m, ${P.x.toFixed(0)},${P.y.toFixed(0)},${P.z.toFixed(0)}: ${why}`);
    }
  }
  if (verbose) for (const o of off) console.log(`  ${o}`);
  check(tracks.length > 0 && !off.length, `trains: ${tracks.length} tracks, ${metres} m, every metre on a drawn rail (within ${RAIL_NEAR} m) on the built map with ${COACH_UP} m free over it`
    + (off.length ? ` -- ${off.length} m not: ${off.slice(0, 6).join('; ')}` : ''));
  const table = new Timetable(tracks), away = [];
  let coaches = 0;
  for (let t = 0; t < 3 * 1800; t += STEP) for (const c of table.coaches(t, 12)) {
    coaches++;
    let near = false;
    for (let dx = -1; dx <= 1 && !near; dx++) for (let dz = -1; dz <= 1 && !near; dz++) {
      near = (grid.get(cell(c.x + dx * 2, c.z + dz * 2)) ?? []).some(([x, z]) => Math.hypot(x - c.x, z - c.z) <= ON_TRACK);
    }
    if (!near) away.push(`${c.x.toFixed(0)},${c.z.toFixed(0)},${c.y.toFixed(0)}`);
  }
  if (verbose) for (const o of away.slice(0, 40)) console.log(`  coach off the tracks at ${o}`);
  check(coaches > 0 && !away.length, `trains: ${coaches} coaches drawn over three headways, every half second, each on a track (within ${ON_TRACK} m)`
    + (away.length ? ` -- ${away.length} not, at ${away.slice(0, 6).join('; ')}` : ''));
}
if (fail.length) { console.log(fail.join('\n')); process.exit(1); }
