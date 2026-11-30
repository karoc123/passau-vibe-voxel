// Where the facade's windows would be cut, as the mesher tells the shader (src/mesher.worker.ts, roofs.ts
// wallTopCode / wallFootCode; voxelMaterial.ts draws the windows by place, storey by storey): on a synthetic tile of
// houses -- a house over a lower one with a roof, a setback of a metre and of five, a tooth a cell wide, a facade's
// jog, a pillar -- every cell of every wall's face carries
//   - the wall's end at the ground (WALL_TOP: no window) where the wall goes on in its plane on neither side, else
//     the wall's own top -- its own top too where only the street, a metre higher along a part of it, hides the faces
//     beside it;
//   - where it stands on a roof or a lower wall, in its first FOOT_REACH metres, the code of that foot, from which the
//     shader's reading (roofs.ts wallFoot, the line the shader runs) gets the foot back all over the cell; none
//     anywhere else;
// and the slanted faces of a tower standing askew on a hall (chamfer.ts) carry the hall's roof as their foot through
// the same metres, none above.
// usage (in web/): node tools/window-cuts.mjs; exit code 1 on a failure
import { imp } from './lib.mjs';

globalThis.self ??= globalThis; // (the worker module sets self.onmessage when loaded)
const M = await imp('src/mesher.worker.ts'), R = await imp('src/roofs.ts'), C = await imp('src/chamfer.ts');

const N = 32, S = N + 2, GROUND = 3, WALL = 1, ROOF = 2, SOIL = 3;
const roofPal = Uint8Array.of(0, C.PAL_WALL, C.PAL_ROOF, 0);
// the houses: [x0, x1, y0, y1, storeys of wall over the ground, roof voxels on top]
const HOUSES = [
  [4, 12, 4, 10, 12, 0], [4, 12, 10, 14, 4, 1], // a house and its lower neighbour under a roof
  [12, 13, 6, 7, 12, 0], // a tooth on the house's side
  [16, 22, 4, 8, 3, 0], [16, 22, 8, 12, 4, 0], [16, 22, 12, 16, 9, 0], // setbacks of 1 m and of 5 m
  [4, 10, 18, 21, 9, 0], [10, 16, 19, 22, 9, 0], // a facade's jog
  [20, 21, 20, 21, 7, 0], // a pillar
  [24, 28, 22, 28, 20, 0], [24, 28, 18, 22, 13, 2], // a tower over a hall: a foot of a residue of its own
  [2, 17, 23, 31, 4, 1], // a hall, and on it a tower at 45 degrees to the grid (below)
];
const ASKEW = { foot: 5, h: 12, has: (x, y) => x >= 4 && x <= 14 && y >= 24 && y <= 29 && Math.abs(x - y + 18) <= 2 };
const wallTop = new Int32Array(S * S).fill(GROUND), top = new Int32Array(S * S).fill(GROUND), built = new Uint8Array(S * S);
const counts = new Uint16Array(S * S).fill(1), ground = new Uint8Array(S * S).fill(GROUND), runs = [];
// the street a metre higher along the first house's side, but for one cell of it
const RAISED = (x, y) => x === 3 && y >= 4 && y < 10 && y !== 7;
for (const [x0, x1, y0, y1, h, r] of HOUSES) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
  const c = (y + 1) * S + x + 1;
  wallTop[c] = GROUND + h; top[c] = GROUND + h + r; built[c] = 1;
}
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (ASKEW.has(x, y)) wallTop[(y + 1) * S + x + 1] = top[(y + 1) * S + x + 1] = GROUND + ASKEW.h;
for (let c = 0; c < S * S; c++) {
  if (RAISED((c % S) - 1, Math.floor(c / S) - 1)) ground[c] = GROUND + 1;
  runs.push(0, ground[c], SOIL);
  if (built[c]) { runs.push(GROUND, wallTop[c] - GROUND, WALL); counts[c]++; }
  if (top[c] > wallTop[c]) { runs.push(wallTop[c], top[c] - wallTop[c], ROOF); counts[c]++; }
}
const out = M.meshTile(N, 1, 0, 0, { counts, ground, runs: Uint16Array.from(runs) }, Uint16Array.from(top, (t) => (t > GROUND ? 1 : 0)), null, roofPal, null);

const bad = [], seen = { lone: 0, foot: new Set(), plain: 0, above: 0, askew: 0, askewAbove: 0, street: 0 };
const fail = (what) => { if (bad.length < 20) console.log(`  FAIL ${what}`); bad.push(what); };
const col = (x, y) => (y + 1) * S + x + 1;
// a wall's voxel at (x, y, z), and its face towards (ax, ay) open
const wall = (x, y, z) => z >= GROUND && z < wallTop[col(x, y)], solid = (x, y, z) => z < Math.max(top[col(x, y)], ground[col(x, y)]);
const open = (x, y, z, ax, ay) => wall(x, y, z) && !solid(x + ax, y + ay, z);
const house = (x, y, z) => z >= GROUND && z < top[col(x, y)], goesOn = (x, y, z, ax, ay) => house(x, y, z) && !house(x + ax, y + ay, z);
for (let q = 0; q < out.quads; q++) {
  const v = q * 4, f = out.attr[v * 4] % 8, w = out.attr[v * 4 + 3], pal = out.pal[v];
  if (f > 3 || pal % R.PAL_FOOT !== WALL) continue;
  for (let k = 1; k < 4; k++) if (out.pal[v + k] !== pal || out.attr[(v + k) * 4 + 3] !== w) fail(`quad ${q}: its corners differ`);
  if (w >= C.SLANT) {
    const z = Math.min(...[0, 1, 2, 3].map((k) => out.pos[(v + k) * 3 + 1])) - GROUND, code = Math.floor(pal / R.PAL_FOOT);
    const want = z < ASKEW.foot + R.FOOT_REACH ? R.wallFootCode(ASKEW.foot) : 0;
    if (z < ASKEW.foot || code !== want) fail(`a slanted face from ${z} m over the ground: foot code ${code}, want ${want} (the hall's roof at ${ASKEW.foot} m)`);
    else if (code && R.wallFoot(code, z) !== ASKEW.foot) fail(`a slanted face from ${z} m: the foot read is ${R.wallFoot(code, z)}, not ${ASKEW.foot}`);
    if (code) seen.askew++; else seen.askewAbove++;
    continue;
  }
  const P = [0, 1, 2].map((a) => [0, 1, 2, 3].map((k) => out.pos[(v + k) * 3 + a])), lo = P.map((p) => Math.min(...p)), hi = P.map((p) => Math.max(...p));
  const d = f >> 1, dir = f & 1 ? 1 : -1, ax = d === 0 ? dir : 0, ay = d === 1 ? dir : 0;
  for (let z = lo[1]; z < hi[1]; z++) for (let t = lo[d === 0 ? 2 : 0]; t < hi[d === 0 ? 2 : 0]; t++) {
    const x = d === 0 ? lo[0] - (dir > 0 ? 1 : 0) : t, y = d === 1 ? lo[2] - (dir > 0 ? 1 : 0) : t, at = `${x},${y},${z} facing ${ax},${ay}`;
    if (!open(x, y, z, ax, ay)) { fail(`a wall's face at ${at}, where the houses have none`); continue; }
    const lone = !goesOn(x + ay, y + ax, z, ax, ay) && !goesOn(x - ay, y - ax, z, ax, ay);
    const wantTop = lone ? R.WALL_TOP : R.wallTopCode(wallTop[col(x, y)] - GROUND);
    if (w !== wantTop) fail(`${at}: wall top code ${w}, want ${wantTop} (${lone ? 'no face beside it' : 'the wall\'s top'})`);
    const nt = top[col(x + ax, y + ay)], foot = nt - GROUND, code = Math.floor(pal / R.PAL_FOOT);
    const want = built[col(x + ax, y + ay)] && z < nt + R.FOOT_REACH ? R.wallFootCode(foot) : 0;
    if (code !== want) fail(`${at}: foot code ${code}, want ${want} (the roof before it ${foot} m over the ground)`);
    else if (code) {
      for (const lv of [z - GROUND, z - GROUND + 0.5, z - GROUND + 1]) if (R.wallFoot(code, lv) !== foot) fail(`${at}: the foot read at ${lv} m is ${R.wallFoot(code, lv)}, not ${foot}`);
      seen.foot.add(foot);
    } else if (built[col(x + ax, y + ay)]) seen.above++;
    if (lone) seen.lone++; else seen.plain++;
    if (!lone && !open(x + ay, y + ax, z, ax, ay) && !open(x - ay, y - ax, z, ax, ay)) seen.street++;
  }
}
// (each kind met: the houses above have them)
if (!seen.lone || !seen.plain || !seen.above || !seen.askew || !seen.askewAbove || !seen.street) fail(`cells met: ${JSON.stringify(seen)}`);
const feet = [...seen.foot].sort((a, b) => a - b).join();
if (feet !== '3,4,5,15') fail(`feet met: ${feet}, want 3,4,5,15`);
console.log(`window-cuts: ${seen.plain + seen.lone} wall face cells, ${seen.lone} of walls a cell wide (${seen.street} more only the street leaves alone), feet ${feet} m, ${seen.above} over a roof past its reach, slanted faces on a roof ${seen.askew} with its foot and ${seen.askewAbove} above`);
if (bad.length) { console.log(`window-cuts: ${bad.length} failures`); process.exit(1); }
console.log('window-cuts: ok');
