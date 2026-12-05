// The distant ground where the city stands over it (farground.ts): its finest level built from a synthetic chunk on a
// map not a whole number of tiles wide, some tiles marked covered; a piece draws the quads of every tile not covered
// (no hole in the hills past the city) and none of a covered one, also after a change in only one half of its mask;
// uncovered it draws all again, and a piece covered over all of the map's tiles in it is not drawn.
// usage (in web/): node tools/farground.mjs; prints PASS lines, or FAIL and exit 1
import { imp } from './lib.mjs';
console.log('PLAN 6');

const THREE = await imp('node_modules/three/build/three.module.js');
const { FarGround } = await imp('src/farground.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));

// 1500 x 1100 m: 12 x 9 tiles of 128 m; heights every 16 m, so pieces of 64 quads (8 tiles) and edge pieces narrower
const W = 1500, D = 1100, TILE = 128, nx = Math.ceil(W / TILE), ny = Math.ceil(D / TILE);
const hw = Math.ceil(W / 16) + 1, hh = Math.ceil(D / 16) + 1;
const far = new FarGround({ W, D }, nx, ny);
const c = { k: 0, cx: 0, cy: 0, key: '0/0_0', ready: false, gone: false, pieces: [], bytes: 0 };
far.chunks.set(c.key, c);
far.build(c, { hw, hh, cw: 4, ch: 4, h: new Uint16Array(hw * hh).fill(20), rgb: new Uint8Array(48) });
far.on = true;
const at = new THREE.Vector3(W / 2, 0, D / 2);

// each drawn quad's tile on the map, from its corners' place (not from how the index is laid out)
const pieces = c.pieces.filter(Boolean);
const quads = (p) => {
  const g = p.mesh.geometry, idx = g.index.array, pos = g.attributes.position.array, n = Math.min(g.drawRange.count, idx.length), out = [];
  for (let i = 0; i < n; i += 6) {
    let x = 0, z = 0;
    for (const j of [0, 1, 2, 5]) { x += pos[idx[i + j] * 3] / 4; z += pos[idx[i + j] * 3 + 2] / 4; }
    out.push(Math.floor(z / TILE) * nx + Math.floor(x / TILE));
  }
  return out;
};
const all = pieces.map(quads), count = (tiles) => tiles.reduce((m, t) => m.set(t, (m.get(t) ?? 0) + 1), new Map());

// covered: a scatter over the inner piece, the edge pieces and the map's last column and row; then one more in the
// inner piece's south half alone (its mask's other word: a piece's mask changed in either word is drawn anew)
const covered = new Set([0, 9, 18, 7, 8, 8 * nx + 3, 8 * nx + 11, 5 * nx + 11, 3 * nx + 9]);
const drawnAsCovered = (what) => {
  for (const t of covered) far.mark(t, true);
  far.flush(at);
  const holes = [], kept = [];
  pieces.forEach((p, i) => {
    const want = count(all[i].filter((t) => !covered.has(t))), got = count(p.mesh.visible ? quads(p) : []);
    for (const [t, n] of want) if (got.get(t) !== n) holes.push(`tile ${t}: ${got.get(t) ?? 0} of ${n} quads`);
    for (const t of got.keys()) if (covered.has(t)) kept.push(t);
  });
  check(!holes.length, `${what}: every quad of a tile not covered drawn, ${pieces.length} pieces${holes.length ? `: ${holes.slice(0, 4).join(', ')}` : ''}`);
  check(!kept.length, `${what}: no quad of the ${covered.size} covered tiles drawn${kept.length ? `: ${[...new Set(kept)].join(', ')}` : ''}`);
};
drawnAsCovered('a scatter covered');
covered.add(6 * nx + 4);
drawnAsCovered('one more in a piece\'s south half');

for (const t of covered) far.mark(t, false);
far.flush(at);
const back = pieces.map(quads);
check(back.every((q, i) => q.length === all[i].length), `uncovered again, every piece draws all its quads (${back.map((q) => q.length).join(', ')})`);

// the narrow piece at the map's east edge: tiles 8..11 of rows 0..7 are the map's, the rest of its 8 x 8 beyond it
for (let ty = 0; ty < 8; ty++) for (let tx = 8; tx < nx; tx++) far.mark(ty * nx + tx, true);
far.flush(at);
const east = pieces.find((p) => p.origin.x > 0 && p.origin.y === 0);
check(east && !east.mesh.visible, 'a piece covered over all the map\'s tiles in it not drawn');

if (fail.length) { console.log(`FAIL ${fail.length}`); process.exit(1); }
process.exit(0);
