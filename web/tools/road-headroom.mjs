// Every metre of every road's lanes, on the built data (traffic.json, the tiles), carried as the ways view (sim/ways.ts)
// takes the base to be: the walk's rule (wayAt) finds a surface within a metre under it with room over it. A road that
// passes under another one (a bridge's deck, a junction on a deck, the street over a passage: another road OVER m or
// more higher within NEAR m) never blocked; and but a few metres in all over a gap or blocked (data spots: the view asks a metre again
// only inside an edit, so these never stop a car unedited). And the street OSM maps under the junction Am Schanzl (UNDER: Obere Donaulände;
// the service road joining it under the deck is no road of the traffic, the build's own check has it: scripts/check.py
// verify, tunnels) is a road of the traffic, under something, with HEAD m free all along. And the trains on their
// rails (below).
// usage (in web/): node tools/road-headroom.mjs [-v]; prints PASS lines, or FAIL and exit 1
import fs from 'node:fs';
import * as THREE from 'three';
import { DATA, nodeWorld, readMeta, realTile, trafficRoads, load } from './real-city.mjs';
console.log('PLAN 17');

const verbose = process.argv.includes('-v');
const OVER = 3, NEAR = 2;
// OSM ways (traffic.json roads' w) under the junction Am Schanzl, and the junction in the project grid (a map that
// does not hold it has none of them)
const SCHANZL = [1240, 660];
const UNDER = { 'Obere Donaulände under Am Schanzl': [1274563186, 1274563187] };

const N = readMeta().tiles.N, roads = await trafficRoads(), { prepPath, at } = await load('sim/path.ts');
const { surfaceAt } = await load('core/surface.ts');
// roads known low under another: the B 12 (way 1110709995) under its link's bridge at map cell 3525, 4003 stands on
// no surface for 4 m
const KNOWN = new Set([1110709995]);
const city = await nodeWorld(), { W } = city, { wayAt, CARRIED, BLOCKED, HEAD } = await load('sim/ways.ts');
// the metres not carried elsewhere: at most NOT_CARRIED in all (74 m on 30 roads when written, each a short stretch
// under something low or over a step of a little more than a metre), at most ONE_ROAD on one road
const NOT_CARRIED = 100, ONE_ROAD = 20;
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
const pts = [], paths = [], grid = new Map(), P = { x: 0, y: 0, z: 0 }, cell = (x, z) => Math.floor(x / NEAR) * 65536 + Math.floor(z / NEAR);
for (const [i, r] of roads.entries()) {
  const e = prepPath({ p: r.p.map((q) => [q[0], q[1], q[2]]) });
  paths.push(e);
  for (let lane = 0; lane < r.lanes; lane++) for (let d = 0; d <= e.L; d += 1) {
    at(e, d, r.o0 + lane * 3, P);
    const k = cell(P.x, P.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(pts.length);
    pts.push({ i, d, o: r.o0 + lane * 3, x: P.x, z: P.y, y: P.z });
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
let under = 0, elsewhere = 0;
// road -> its metres under another road not carried; the roads over it; road -> its other metres not carried
const low = new Map(), crossed = new Map(), off = new Map();
const VERDICT = ['carried', 'over a gap', 'blocked'];
for (const p of pts) {
  const v = wayAt(W, p.x, p.z, p.y), up = above(p), at_ = `${p.x.toFixed(0)},${p.z.toFixed(0)}: ${VERDICT[v]}`;
  if (up.size) {
    under++;
    if (!crossed.has(p.i)) crossed.set(p.i, new Set());
    for (const j of up) crossed.get(p.i).add(j);
    if (v === BLOCKED && !KNOWN.has(roads[p.i].w)) { (low.get(p.i) ?? low.set(p.i, []).get(p.i)).push(at_); continue; }
  }
  if (v !== CARRIED) { elsewhere++; (off.get(p.i) ?? off.set(p.i, []).get(p.i)).push(at_); }
}
const list = (m) => [...m].map(([i, a]) => `road ${i} (way ${roads[i].w}) ${a.length} m, at ${a[0]}`).slice(0, 6).join('; ');
if (verbose) for (const [i, at_] of [...low, ...off]) console.log(`  road ${i} (way ${roads[i].w}): ${at_.length} m not carried, ${at_.slice(0, 4).join('; ')}`);
check(under > 0 && low.size === 0, `roads under other roads: ${under} m on ${crossed.size} roads, none blocked by the ways' rule (${HEAD} m free over its surface)`
  + (low.size ? ` -- ${list(low)}` : ''));
const longest = Math.max(0, ...[...off.values()].map((a) => a.length));
check(elsewhere <= NOT_CARRIED && longest <= ONE_ROAD, `every road's lanes, ${pts.length} m, carried by the ways' rule but ${elsewhere} m on ${off.size} roads (at most ${NOT_CARRIED}, ${ONE_ROAD} on one: ${longest})`
  + (elsewhere > NOT_CARRIED || longest > ONE_ROAD ? ` -- ${list([...off].sort((a, b) => b[1].length - a[1].length))}` : ''));

// every metre of every lane at most FLOAT m over the surface under it: the road's profile, which the traffic drives, on
// the voxels as drawn (scripts/traffic.py fit). The cars had driven 2-3 m in the air over the B 12's ramp at Eggendobl
// (7292-7309, 2530), 40 m of road bridges in all, the profile kept at a deck height the volume does not hold. Under the
// car, not under its centre: a car CAR m from a step's edge rests on the step (a voxel stair under a ramp, a kerb), and
// fit takes the level off the lane's width too (HALF m either side). The footprint in the lane's frame, along and
// across it, as fit reads it: a cross along x and z reached 0.7 m along a diagonal road, so a grade's step 1 m ahead
// that fit rises before was in the footprint on a road heading east and out of it on one heading north-east (way
// 135200396 at 7899, 3695: 1.01 m over the step 0.7 m off, its level the step's 1.3 m ahead and aside)
const FLOAT = 1, CAR = 1, HALF = 0.8;
const air = new Map(), F = { x: 0, y: 0, z: 0 };
for (const p of pts) {
  let gap = Infinity;
  for (const a of [0, CAR, -CAR]) for (const o of [0, HALF, -HALF]) {
    at(paths[p.i], p.d + a, p.o + o, F);
    const r = await room(F.x, F.y, p.y);
    // (a footprint point solid from the ground to over the car's level: the car is in the ground there, not over it --
    // a lane buried beside a passage, 1 m on from its floor 5 m under it, counted 5 m in the air)
    if (r && r.s === null) gap = -Infinity;
    if (r && r.s !== null) gap = Math.min(gap, p.y - r.s);
  }
  if (gap > FLOAT && gap < Infinity) (air.get(p.i) ?? air.set(p.i, []).get(p.i)).push(`${p.x.toFixed(0)},${p.z.toFixed(0)} (${gap.toFixed(1)} m)`);
}
// spots of other causes, each a metre or two: Lueg's bridge (way 305848746) over a stream with no deck drawn; the
// Steffelmühlweg ramp (1169724321), where fit's rise ahead of a step (the highest level over 1 m along and across the
// lane) stands over the ramp's caps. Together at most AIR_KNOWN m; any other road, none
const KNOWN_AIR = new Set([305848746, 1169724321]), AIR_KNOWN = 20;
if (verbose) for (const [i, a] of air) console.log(`  road ${i} (way ${roads[i].w}): ${a.length} m in the air, ${a.slice(0, 4).join('; ')}`);
const airKnown = [...air].filter(([i]) => KNOWN_AIR.has(roads[i].w)).reduce((t, [, a]) => t + a.length, 0);
const airNew = [...air].filter(([i]) => !KNOWN_AIR.has(roads[i].w));
check(airNew.length === 0 && airKnown <= AIR_KNOWN, `every road's lanes, ${pts.length} m, at most ${FLOAT} m over the surface under a car on them, `
  + `but ${airKnown} m on ${KNOWN_AIR.size} known ways (at most ${AIR_KNOWN})`
  + (airNew.length ? ` -- ${airNew.reduce((t, [, a]) => t + a.length, 0)} m not: ${airNew.map(([i, a]) => `road ${i} (way ${roads[i].w}) ${a.length} m, at ${a[0]}`).slice(0, 6).join('; ')}` : ''));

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
// The trains (traffic.json's tracks, sim/coaches.ts): every metre of every track stands on drawn rail -- a rail as
// streets.ts lays lines.json's tracks (every node they pass laid), or a rail voxel in a tunnel (scripts/tunnels.py),
// within RAIL_NEAR m, at the track's level (a track on a bridge: on its deck, not on the ground under it) -- on the
// built map, with COACH_UP m free over it; and every coach the timetable draws over three headways, every half second,
// has its middle on a track (within ON_TRACK m). (Trains ran through the town along the straight beyond a track's end,
// at a station on the map and at the portals of the Passauer Tunnel; the tunnel's north portal stood shut under the
// house OSM maps over it.) The lines as drawn: the rails' tops RAIL_H over the ground or the deck under them, a pitch's
// line flat on its ground in a plain entry (the ground's snow, not a road's slush), and the station's node, its tracks
// and streets, in one draw call of at most STATION_TRIS triangles.
{
  const RAIL_NEAR = 3, COACH_UP = 4, LEVEL_OFF = 0.15, LEVEL_SHARE = 0.9, ON_TRACK = 1.5, STEP = 0.5, STATION_TRIS = 10000;
  const { unpackTraffic } = await load('sim/traffic-pack.ts'), { Timetable } = await load('sim/coaches.ts');
  const { W, src } = city, meta = readMeta();
  const { Streets, RAIL_H, PITCH_LIFT, BARRIER, WALL_DROP } = await load('streets.ts'), { makeUniforms } = await load('voxelMaterial.ts');
  const { LINE_KIND } = await load('core/lines-data.ts');
  const { MAT, roadFace } = await load('core/materials.ts');
  const read = (f) => JSON.parse(fs.readFileSync(`${DATA}${f}`, 'utf8'));
  const S = new Streets(new THREE.Scene(), read('streets.json'), { meta, N, world: W, nodes: new Map(), columns: (k) => src.columns(k) },
    { logged: () => false }, makeUniforms(meta), read('lines.json'));
  for (const k of S.linesIn.keys()) { const [tx, ty] = k.split('_').map(Number); if (src.columns(`1/${k}`)) S.lay(k, tx, ty, S.deps(tx, ty), null); }
  // the rails' tops as segments [ax, ar, atop, bx, br, btop] in 4 m cells; the pitches' lines' faces [x, r, z] (their middles)
  const railId = S.pal.rail, plineId = S.pal.pline, bars = [], railGrid = new Map(), lineMids = [];
  const rc = (x, r) => Math.floor(x / 4) * 65536 + Math.floor(r / 4);
  let stationTris = -1, stationDraws = 0;
  const [stx, sty] = (({ x, y }) => [x, y])(meta.labels.find((l) => l.name === 'Passau Hauptbahnhof') ?? { x: NaN, y: NaN });
  for (const [k, c] of S.chunks) {
    if (!c.mesh) continue;
    const g = c.mesh.geometry, p = g.attributes.position.array, a = g.attributes.vattr.array, pl = g.attributes.vpal.array;
    if (k === `${Math.floor(stx / N)}_${Math.floor(sty / N)}`) { stationTris = p.length / 9; stationDraws++; }
    for (let v = 0; v < pl.length; v += 6) {
      if (a[v * 4] !== 5) continue;
      const P = (j) => [p[(v + j) * 3], p[(v + j) * 3 + 2], p[(v + j) * 3 + 1]], q = [P(0), P(1), P(2), P(5)];
      if (pl[v] === railId) {
        const b = [(q[0][0] + q[3][0]) / 2, (q[0][1] + q[3][1]) / 2, (q[0][2] + q[3][2]) / 2, (q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2, (q[1][2] + q[2][2]) / 2];
        for (let x = Math.floor(Math.min(b[0], b[3]) / 4); x <= Math.floor(Math.max(b[0], b[3]) / 4); x++)
          for (let r = Math.floor(Math.min(b[1], b[4]) / 4); r <= Math.floor(Math.max(b[1], b[4]) / 4); r++) {
            const key = x * 65536 + r;
            (railGrid.get(key) ?? railGrid.set(key, []).get(key)).push(bars.length);
          }
        bars.push(b);
      } else if (pl[v] === plineId) {
        lineMids.push([0, 1, 2].map((i) => q.reduce((t, e) => t + e[i], 0) / 4));
      }
    }
  }
  // the ground under the drawn rail nearest (x, r) within d m: [its distance, the rail's ground there], null none;
  // ok(ground): only a rail whose ground passes
  const railAt = (x, r, d, ok = () => true) => {
    let best = null;
    for (let dx = -1; dx <= 1; dx++) for (let dr = -1; dr <= 1; dr++) for (const i of railGrid.get(rc(x, r) + dx * 65536 + dr) ?? []) {
      const b = bars[i], ux = b[3] - b[0], ur = b[4] - b[1], L2 = ux * ux + ur * ur || 1;
      const t = Math.max(0, Math.min(1, ((x - b[0]) * ux + (r - b[1]) * ur) / L2)), e = Math.hypot(x - b[0] - t * ux, r - b[1] - t * ur);
      const g = b[2] + (b[5] - b[2]) * t - RAIL_H;
      if (e <= d && (!best || e < best[0]) && ok(g)) best = [e, g];
    }
    return best;
  };
  // every rail's middle: its top RAIL_H over the ground, or over the deck there (5 cm: its pieces are straight)
  let off_ = 0;
  for (const b of bars) {
    const x = (b[0] + b[3]) / 2, r = (b[1] + b[4]) / 2, h = (b[2] + b[5]) / 2 - RAIL_H, d = W.deckTop(x, r);
    if (Math.abs(h - W.groundAt(x, r)) > 0.05 && (d === null || Math.abs(h - d) > 0.05)) off_++;
  }
  check(bars.length > 1000 && off_ === 0, `the tracks' rails: ${bars.length} pieces, each with its top ${RAIL_H} m over the ground or the deck under it${off_ ? ` -- ${off_} not` : ''}`);
  // the tracks on a bridge (lines.json deck) and on past its ends within ABUT_M m (the deck runs on over the
  // abutments, past the bridge way), every metre on the built map, however low the deck over its ground: a rail within
  // 1 m, laid on top -- no surface within RAIL_ROOM m over its foot (not inside the deck's top voxel, not under the
  // slab) -- and, where a train's track passes (within ON_TRACK m), at the track's level (within BRIDGE_OFF m: the
  // coaches stand on the rails). The rails had lain under the slab of a deck 1 m over its embankment at Hacklstein
  // (4158, 2803 on the map), and a metre under the ballast on every rail deck, 750 m in all (a deck's ballast a run of
  // its own on the slab, which World.deckTop took for the deck's top), and the train half a metre over the rails where
  // its voxel level stepped up a metre early. BRIDGE_OFF, not LEVEL_OFF: where a deck's level meets a bed made 0.3-0.4
  // m lower, the caps the rails lie on smooth the step over metres (scripts/caps.py N_SMOOTH), the train takes it in
  // one (up to 0.45 m apart where the cap also dips under its voxel's top, Ilztalbahn 5227, 125; the coaches follow
  // the path, not the caps). STEP_AHEAD: where the bed itself steps a whole metre (a deck's level against a bed graded
  // a metre higher, Ilztalbahn 5224, 109), the train rises up to a metre before the step (traffic.py fit, so its body
  // does not cut into it): the rail at its level that close counts. BURIED: the cap's slope across, from the rail to
  // the line 1 m off it
  const ABUT_M = 15, RAIL_ROOM = 1.2, BURIED = 0.3, BRIDGE_OFF = 0.45, STEP_AHEAD = 1.5;
  const tracks = unpackTraffic(JSON.parse(fs.readFileSync(`${DATA}traffic.json`, 'utf8'))).trains ?? [];
  const trainAt = new Map(), T = { x: 0, y: 0, z: 0 };
  for (const t of tracks) {
    const e = prepPath({ p: t.p.map((q) => [q[0], q[1], q[2]]) });
    for (let d = 0; d <= e.L; d += 0.5) {
      at(e, d, 0, T);
      const k = rc(T.x, T.y);
      (trainAt.get(k) ?? trainAt.set(k, []).get(k)).push([T.x, T.y, T.z]);
    }
  }
  // the train's level nearest (x, r) within ON_TRACK m, null none
  const trainLevel = (x, r) => {
    let best = null, bd = ON_TRACK;
    for (let dx = -1; dx <= 1; dx++) for (let dr = -1; dr <= 1; dr++) for (const p of trainAt.get(rc(x, r) + dx * 65536 + dr) ?? []) {
      const e = Math.hypot(p[0] - x, p[1] - r);
      if (e <= bd) { bd = e; best = p[2]; }
    }
    return best;
  };
  // a line's metres [x, r]
  const metresOf = (q) => {
    const out = [];
    let x = q[1] / 100, r = q[2] / 100;
    for (let j = 3; j + 1 < q.length; j += 2) {
      const dx = q[j] / 100, dr = q[j + 1] / 100, L = Math.hypot(dx, dr);
      for (let s = 0; s < L; s += 1) out.push([x + dx * s / L, r + dr * s / L]);
      x += dx; r += dr;
    }
    return out;
  };
  const bridgeCells = new Set(), allLines = read('lines.json').lines;
  for (const q of allLines) if (q[0] === 2) for (const [x, r] of metresOf(q)) bridgeCells.add(rc(x, r));
  const nearBridge = (x, r) => {
    const n = Math.ceil(ABUT_M / 4);
    for (let dx = -n; dx <= n; dx++) for (let dr = -n; dr <= n; dr++) if (bridgeCells.has(rc(x, r) + dx * 65536 + dr)) return true;
    return false;
  };
  let onDeck = 0, leveled = 0;
  const bad = { 'no rail': [], buried: [], 'off the train': [] };
  for (const q of allLines) {
    if (q[0] !== 2 && q[0] !== 0) continue;
    for (const [px, pr] of metresOf(q)) {
      if (!W.hasColumn(px, pr) || (q[0] === 0 && !nearBridge(px, pr))) continue;
      onDeck++;
      const near = railAt(px, pr, 1), at_ = `${px.toFixed(0)},${pr.toFixed(0)}`;
      if (!near) { bad['no rail'].push(at_); continue; }
      const g = near[1], s = W.support(px, pr, g + RAIL_ROOM);
      if (s > g + BURIED) { bad.buried.push(`${at_} (${(s - g).toFixed(1)} m)`); continue; }
      const y = trainLevel(px, pr);
      if (y === null) continue;
      leveled++;
      if (Math.abs(g - y) > BRIDGE_OFF && !railAt(px, pr, STEP_AHEAD, (h) => Math.abs(h - y) <= BRIDGE_OFF)) bad['off the train'].push(`${at_} (${(g - y).toFixed(2)} m)`);
    }
  }
  const nBad = Object.values(bad).reduce((t, a) => t + a.length, 0);
  if (verbose) for (const [k, a] of Object.entries(bad)) for (const o of a) console.log(`  bridge's track, ${k}: ${o}`);
  check(onDeck > 500 && leveled > 300 && !nBad, `tracks on bridges: ${onDeck} m (and ${ABUT_M} m on past their ends), every metre's rail on top of the deck or ground `
    + `(nothing within ${RAIL_ROOM} m over its foot), ${leveled} m of them under a train, at its level (within ${BRIDGE_OFF} m)`
    + (nBad ? ` -- ${Object.entries(bad).filter(([, a]) => a.length).map(([k, a]) => `${a.length} m ${k}, at ${a.slice(0, 4).join('; ')}`).join('; ')}` : ''));
  // every metre of a track on a bridge, not the 5 m samples above: on a deck the viewer sees (World.deckTop), or on its
  // ground with no slab DECK_OVER m or more over the rails laid there -- a deck too low over the ground for the viewer to
  // see it, the train running on it over its rails (scripts/voxelize.py DECK_ROOM makes such a deck ground)
  const DECK_OVER = 2, runsAt = (x, r) => {
    const n = src.columns(`1/${Math.floor(x / N)}_${Math.floor(r / N)}`);
    if (!n) return null;
    const i = Math.floor(x - n.x0) + 1 + n.S * (Math.floor(r - n.y0) + 1);
    return { n, i, g: n.ground[i] };
  };
  // the top of the lowest stack of solids over the ground (starting within 6 m of it), null none
  const slab = ({ n, i, g }) => {
    let z0 = null, top = 0;
    for (let k = n.off[i]; k < n.off[i + 1]; k++) {
      const a = n.runs[k * 3], b = a + n.runs[k * 3 + 1];
      if (b <= g) continue;
      if (z0 === null) { if (a - g > 6) break; z0 = a; top = b; } else if (a === top) top = b; else break;
    }
    return z0 === null ? null : top;
  };
  let bridgeM = 0;
  const buried = [];
  for (const q of read('lines.json').lines) {
    if (q[0] !== 2) continue;
    let x = q[1] / 100, r = q[2] / 100;
    for (let j = 3; j + 1 < q.length; j += 2) {
      const dx = q[j] / 100, dr = q[j + 1] / 100, L = Math.hypot(dx, dr);
      for (let s = 0.5; s < L; s += 1) {
        const px = x + dx * s / L, pr = r + dr * s / L, c = W.hasColumn(px, pr) ? runsAt(px, pr) : null;
        if (!c) continue;
        bridgeM++;
        const top = W.deckTop(px, pr) === null ? slab(c) : null;
        if (top !== null && top - c.g >= DECK_OVER) buried.push(`${px.toFixed(0)},${pr.toFixed(0)} (${top - c.g} m)`);
      }
      x += dx; r += dr;
    }
  }
  check(bridgeM > 500 && !buried.length, `tracks on bridges: ${bridgeM} m, every metre on a deck the viewer sees or on the ground with no slab ${DECK_OVER} m or more over its rails`
    + (buried.length ? ` -- ${buried.length} m under one, at ${buried.slice(0, 8).join('; ')}` : ''));
  const notFlat = lineMids.filter(([x, r, z]) => Math.abs(z - PITCH_LIFT - W.groundAt(x, r)) > 0.04).length;
  const plain = meta.palette[plineId][3] === MAT.SOLID && !roadFace(meta.palette[plineId]) && railId > 0 && meta.palette[railId][3] === MAT.METAL;
  check(lineMids.length > 500 && !notFlat && plain, `the pitches' lines: ${lineMids.length} pieces, each flat ${PITCH_LIFT} m over its ground (4 cm)${notFlat ? ` -- ${notFlat} not` : ''}, in a plain entry, no road's (the rails' metal)${plain ? '' : ' -- not'}`);
  // the barriers (lines.json fence, guard_rail, handrail, wall), each kind as drawn: every face of it stands on its
  // ground (its middle's, 6 cm: a piece is straight within 2) and reaches no higher than the kind's h -- a wall's side
  // down into the ground beside it, or WALL_DROP m under its top's (a quay's edge) --, none on a deck
  // (the bridge's railing is the volume's); its top along at least BAR_SHARE of its mapped metres on the map, a post
  // every b.post m of that; all of them within BAR_TRIS triangles
  {
    const BAR_SHARE = 0.6, BAR_TRIS = 200000, km = {}, faces = {}, drawn = {}, posts = {}, bad = {}, onDeck_ = {};
    let barTris = 0;
    const kindOf = new Map(Object.entries(BARRIER).map(([k, b]) => [S.pal[b.hex], k]));
    for (const q of read('lines.json').lines) {
      const k = Object.keys(BARRIER).find((n) => LINE_KIND[n] === q[0]);
      if (!k) continue;
      let x = q[1] / 100, r = q[2] / 100;
      for (let j = 3; j + 1 < q.length; j += 2) {
        const dx = q[j] / 100, dr = q[j + 1] / 100;
        if (src.columns(`1/${Math.floor((x + dx / 2) / N)}_${Math.floor((r + dr / 2) / N)}`)) km[k] = (km[k] ?? 0) + Math.hypot(dx, dr);
        x += dx; r += dr;
      }
    }
    for (const c of S.chunks.values()) {
      if (!c.mesh) continue;
      const g = c.mesh.geometry, p = g.attributes.position.array, a = g.attributes.vattr.array, pl = g.attributes.vpal.array;
      for (let v = 0; v < pl.length; v += 6) {
        const k = kindOf.get(pl[v]), top_ = a[v * 4] === 5;
        // (a wall's top faces up, as the ground's bands: one of the wall's palette entry there is the ground's own)
        if (!k || (top_ && k !== 'wall')) continue;
        const b = BARRIER[k], P = (j) => [p[(v + j) * 3], p[(v + j) * 3 + 2], p[(v + j) * 3 + 1]], q = [P(0), P(1), P(2), P(5)];
        // its bottom and top at its middle over the ground there (of the cells a middle on a cell's border may take, the
        // nearest: a post on a stair's step)
        const mx = q.reduce((t, e) => t + e[0], 0) / 4, mr = q.reduce((t, e) => t + e[1], 0) / 4;
        const bot = (q[0][2] + q[1][2]) / 2, gr = [[0, 0], [0.01, 0], [-0.01, 0], [0, 0.01], [0, -0.01]].map(([ex, er]) => W.groundAt(mx + ex, mr + er))
          .reduce((s, h) => (Math.abs(h - bot) < Math.abs(s - bot) ? h : s));
        const lo = bot - gr, hi = (q[2][2] + q[3][2]) / 2 - gr, along = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
        if (top_ && Math.abs(lo - b.h) > 0.06) continue;
        barTris += 2; faces[k] = (faces[k] ?? 0) + 1;
        // (a wall's side and end stand off its line: its top's middle on it)
        if ((!b.thick || top_) && W.deckTop(mx, mr) !== null) onDeck_[k] = (onDeck_[k] ?? 0) + 1;
        if (b.thick && !top_ ? lo > 0.06 && hi - lo < b.h + WALL_DROP - 0.06 : lo < -0.06 || hi > b.h + 0.06) bad[k] = (bad[k] ?? 0) + 1;
        if (along <= b.postW + 0.01 && Math.abs(lo) <= 0.06 && Math.abs(hi - b.h) <= 0.06) posts[k] = (posts[k] ?? 0) + 0.5;
        else if (Math.abs(hi - b.h) <= 0.06 && (top_ || (lo > 0.1 && !b.thick))) drawn[k] = (drawn[k] ?? 0) + along;
      }
    }
    for (const [k, b] of Object.entries(BARRIER)) {
      const m = km[k] ?? 0, d = drawn[k] ?? 0, n = posts[k] ?? 0, ok = m > 100 && d >= BAR_SHARE * m && (bad[k] ?? 0) <= faces[k] / 1000 && !onDeck_[k] && (!b.post || n >= 0.8 * d / b.post);
      check(ok, `the barriers drawn, ${k}: ${(m / 1000).toFixed(1)} km mapped on the map, its top ${b.h} m over its ground along ${(d / 1000).toFixed(1)} km of it`
        + `${b.post ? `, ${n} posts` : ''}, ${faces[k]} faces, each on its ground and no higher (all but one in 1000${bad[k] ? `: ${bad[k]} not` : ''})${onDeck_[k] ? ` -- ${onDeck_[k]} on a deck` : ''}`);
    }
    check(barTris > 0 && barTris <= BAR_TRIS, `the barriers: ${barTris} triangles over the whole map (at most ${BAR_TRIS})`);
  }
  check(stationDraws === 1 && stationTris > 0 && stationTris <= STATION_TRIS, `the station's node (${Math.floor(stx / N)}_${Math.floor(sty / N)}): its tracks and streets ${stationTris} triangles in ${stationDraws} draw call`);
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
    if (railAt(x, r, RAIL_NEAR, (g) => g > y - 2.5 && g < y + 0.5)) return true;
    for (let z = Math.floor(y) - 2; z <= Math.ceil(y) - 1; z++) for (let dx = -RAIL_NEAR; dx <= RAIL_NEAR; dx++) for (let dr = -RAIL_NEAR; dr <= RAIL_NEAR; dr++) {
      if (dx * dx + dr * dr <= RAIL_NEAR * RAIL_NEAR && rail.has(idAt(x + dx, r + dr, z))) return true;
    }
    return false;
  };
  // a bridge's track where the volume has no deck the viewer sees: the rail laid on the ground, the train at the
  // track's level over it -- failed, as a train off its rail (scripts/voxelize.py DECK_ROOM makes such a deck ground)
  const unbuilt = (x, r, y) => bridgeCells.has(rc(x, r)) && W.deckTop(x, r) === null && railAt(x, r, RAIL_NEAR, (g) => g < y);
  let gaps = 0;
  const off = [], grid = new Map(), cell = (x, z) => Math.floor(x / 2) * 65536 + Math.floor(z / 2), P = { x: 0, y: 0, z: 0 };
  let metres = 0, level = 0;
  for (const [i, t] of tracks.entries()) {
    const e = prepPath({ p: t.p.map((q) => [q[0], q[1], q[2]]) });
    for (let d = 0; d <= e.L; d += 1) {
      at(e, d, 0, P);
      metres++;
      const k = cell(P.x, P.y);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([P.x, P.y]);
      const rail_ = W.inside(P.x, P.y) && onRail(P.x, P.y, P.z), gap = !rail_ && W.inside(P.x, P.y) && unbuilt(P.x, P.y, P.z);
      gaps += gap ? 1 : 0;
      const why = !W.inside(P.x, P.y) ? 'off the built map' : gap ? 'over a bridge with no deck seen, its rail on the ground under it' : !rail_ ? 'no rail'
        : W.blocked(P.x, P.y, Math.ceil(P.z), P.z + COACH_UP) ? 'no room' : null;
      if (why) off.push(`track ${i} at ${d} m, ${P.x.toFixed(0)},${P.y.toFixed(0)},${P.z.toFixed(0)}: ${why}`);
      // (the coaches stand at the track's level: a rail half a metre off it put them into the rails or over them, the
      // graded bed's cap drawn at its made level while the tracks took the voxel level under it)
      if (W.inside(P.x, P.y) && railAt(P.x, P.y, ON_TRACK, (g) => Math.abs(g - P.z) <= LEVEL_OFF)) level++;
    }
  }
  if (verbose) for (const o of off) console.log(`  ${o}`);
  check(tracks.length > 0 && !off.length, `trains: ${tracks.length} tracks, ${metres} m, every metre on a drawn rail (within ${RAIL_NEAR} m) on the built map with ${COACH_UP} m free over it${gaps ? ` (${gaps} m over a bridge with no deck seen)` : ''}`
    + (off.length ? ` -- ${off.length} m not: ${off.slice(0, 6).join('; ')}` : ''));
  check(level >= LEVEL_SHARE * metres, `trains: ${level} m of ${metres} m at the level of a drawn rail beside them (within ${LEVEL_OFF} m; at least ${LEVEL_SHARE * 100} %)`);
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
