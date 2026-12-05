// The street lamps as lamps (src/lamp-posts.ts): no head without a post under it. On worlds of a few walls: a lamp in
// an alley stands by the nearer wall, clear of it; in the open at the kerb; on a bridge short of its edge; one in a
// wall is not drawn at all; every lamp drawn has its post from the ground to its housing, its arm reaching over the
// way. On the real data (public/data): the placed lamps
// sited against the voxels, nearly all standing, none in a wall; the lamps round the cathedral drawn in three draw
// calls, their triangles counted.
// usage (in web/): node tools/lamp-posts.mjs; prints PASS lines, or FAIL and exit 1
import fs from 'node:fs';
import * as THREE from 'three';
import { imp } from './lib.mjs';
import { hasData, nodeWorld, readMeta, DATA } from './real-city.mjs';
console.log('PLAN 7');

const { siteLamp, LampPosts, POST_RANGE, LAMP_TOP } = await imp('src/lamp-posts.ts');
const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));

// a world of the ground at height G and boxes [x0, x1, r0, r1, z0, z1] (z up), drop: off the ground below r < dropR
const G = 10;
const boxWorld = (boxes, drop = null) => {
  const ground = (x, r) => (drop && (r < drop[0] || r > drop[1]) ? G - 8 : G);
  const inBox = (x, r, z) => boxes.some(([x0, x1, r0, r1, z0, z1]) => x >= x0 && x < x1 && r >= r0 && r < r1 && z >= z0 && z < z1);
  return {
    hasColumn: () => true,
    blocked: (x, r, z0, z1) => { for (let z = Math.floor(z0); z < z1; z++) if (z < ground(x, r) || inBox(x, r, z)) return true; return false; },
    support: (x, r, top) => { let s = ground(x, r); for (let z = Math.floor(top); z >= s; z--) if (inBox(x, r, z)) return Math.max(s, z + 1); return s; },
    ground,
  };
};
// a street along x at r = 0 (its lamp at (0, 0))
const lamp = (w) => siteLamp(w, 0, 0, G, 1, 0);
const clear = (w, s) => !w.blocked(s.x, s.r, Math.ceil(s.y), s.top) && Math.abs(s.y - w.ground(s.x, s.r)) < 1e-6;

const alley = boxWorld([[-50, 50, 2.5, 8, 0, 30], [-50, 50, -8, -4, 0, 30]]), a = lamp(alley);
check(a && a.r > 1.5 && a.r < 2.5 - 0.3 && clear(alley, a) && a.ar < -0.99 && a.top === G + LAMP_TOP,
  `in an alley it stands by the nearer wall, clear of it, its arm over the way (post at ${a?.r.toFixed(2)} m, wall at 2.5 m)`);
const open = boxWorld([]), o = lamp(open);
check(o && Math.abs(Math.abs(o.r) - 3.6) < 1e-6 && clear(open, o), `in the open at the kerb (${o?.r.toFixed(2)} m off the way)`);
const bridge = boxWorld([], [-2.2, 2.2]), b = lamp(bridge);
check(b && Math.abs(b.r) < 2.2 && clear(bridge, b), `on a bridge 4.4 m wide short of its edge (${b?.r.toFixed(2)} m)`);
check(lamp(boxWorld([[-1, 1, -1, 1, 0, 30]])) === null, 'one placed in a wall is not drawn');

// drawn: every lamp within POST_RANGE has its post up to its housing; the far dots end there
const placed = [[0, 0, G], [26, 0, G], [52, 0, G], [POST_RANGE + 100, 0, G]];
const scene = new THREE.Scene(), posts = new LampPosts(scene, placed), cam = new THREE.PerspectiveCamera();
cam.position.set(0, G + 2, 0);
posts.update(cam, alley, 1, 0);
const P = scene.getObjectByName('lamp-posts'), H = scene.getObjectByName('lamp-heads'), L = scene.getObjectByName('lamp-lenses');
const m = new THREE.Matrix4(), foot = new THREE.Vector3(), topAt = new THREE.Vector3(), head = new THREE.Vector3();
let joined = P.count === 3 && H.count === 3 && L.count === 3;
for (let i = 0; i < P.count; i++) {
  P.getMatrixAt(i, m); foot.set(0, 0, 0).applyMatrix4(m); topAt.set(0, 1, 0).applyMatrix4(m);
  H.getMatrixAt(i, m); head.set(0, 0, 0).applyMatrix4(m);
  joined &&= topAt.distanceTo(head) < 1e-4 && Math.abs(foot.y - G) < 1e-4 && Math.abs(head.y - G - LAMP_TOP) < 1e-4;
}
check(joined, `the ${P.count} lamps within ${POST_RANGE} m drawn whole (post from the ground to the housing, arm and glass on its top), the one beyond not`);

if (hasData()) {
  const { W } = await nodeWorld(), meta = readMeta();
  const lamps = JSON.parse(fs.readFileSync(`${DATA}streetlamps.json`, 'utf8')).lamps;
  const { lampWay } = await imp('src/lamp-posts.ts');
  let stand = 0, none = 0, inWall = 0;
  lamps.forEach(([x, y, g], i) => {
    if (!W.hasColumn(x, y)) return;
    const [dx, dr] = lampWay(lamps, i), s = siteLamp(W, x, y, g, dx, dr);
    if (!s) { none++; return; }
    stand++;
    if (W.blocked(s.x, s.r, Math.ceil(s.y), s.top)) inWall++;
  });
  check(stand / (stand + none) > 0.95 && inWall === 0, `the real lamps: ${stand} stand, ${none} not drawn (in a wall or over nothing), ${inWall} posts in a wall`);
  // round the cathedral (the old town's densest): how many drawn, at what cost
  const dom = meta.labels.find((l) => l.name === 'Dom St. Stephan');
  const s2 = new THREE.Scene(), lp = new LampPosts(s2, lamps, meta.origin), c2 = new THREE.PerspectiveCamera();
  c2.position.set(dom.x, 320, dom.y);
  lp.update(c2, W, 1, 0);
  const tris = ['lamp-posts', 'lamp-heads', 'lamp-lenses'].reduce((t, n) => { const o = s2.getObjectByName(n); return t + o.count * o.geometry.index.count / 3; }, 0);
  check(lp.drawn > 50 && tris < 120000, `by the cathedral ${lp.drawn} lamps drawn: ${tris} triangles in 3 draw calls`);
}
if (fail.length) process.exit(1);
