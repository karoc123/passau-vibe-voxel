// The looks of what moves in the street, from their meshes alone (no page, no GPU): the traffic's vehicles closed and
// opened (view/meshes.ts), the river's ships (view/boats.ts), the crafts (view/crafts/), the passers-by and the riders,
// the players' figures.
// - No two faces of different colours lie in one plane over each other facing the same way (they flicker: the depth
//   test cannot tell them apart), and no see-through face lies on another face at all (drawn both sides, it is on top
//   of the solid one at the same depth from one of them).
// - Every vehicle type of the traffic shows its glass from each side as much as the one a player sits in (opened):
//   rays from ahead, behind and both sides meet glass first about as often.
// - The passers-by and the riders are as tall as sim/figure.ts says (the players' and the NPCs' figure).
// - Every figure drawn as part of a look is the figure's size: a vehicle's rider (its clothes, sim/vehicles.ts WEAR) no
//   longer and no wider than the passer-by's torso and no taller than its shoulders, a craft's own pilot (a group named
//   'figure') no taller than the figure.
// A look with levels of detail (a craft's THREE.LOD, a vehicle type's finer look near the camera) is checked at each.
// Prints the traffic's triangles and meshes a type and every craft's a level (their draw cost).
// usage (in web/): node tools/looks.mjs [-v]; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp } from './lib.mjs';
console.log('PLAN 238');

const { LifeMeshes } = await imp('src/view/meshes.ts');
const { Avatars } = await imp('src/view/avatars.ts');
const { Boats } = await imp('src/view/boats.ts');
const { craftLook } = await imp('src/view/crafts/index.ts');
const { VEHICLE_IDS, VEHICLES, PALETTE, WEAR } = await imp('src/sim/vehicles.ts');
const { SEATS } = await imp('src/sim/seats.ts');
const CRAFT_TYPES = Object.keys(SEATS.craft);
const { FIGURE_TOP, RIDE_SIT, RIDE_UP, RIDER_TOP } = await imp('src/sim/figure.ts');
const { nearMetres, PANE } = await imp('src/view/near-far.ts');

const verbose = process.argv.includes('-v');
const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(`FAIL ${s}`));
// m: one plane; m²: over each other
const PLANE = 1e-3, AREA = 1e-4;

// the axis-aligned faces of meshes as drawn in one frame: their plane, which way they face, their extent in it, and
// what they look like (the material and the colour: a per-instance colour is a look of its own)
function faces(meshes) {
  const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  meshes.forEach((mesh, mi) => {
    const g = mesh.geometry, P = g.attributes.position, C = g.attributes.color, I = g.index, M = mesh.matrixWorld;
    if (!P) return;
    const count = I ? I.count : P.count, at = (k) => (I ? I.getX(k) : k);
    // (see-through: drawn both sides or only the front)
    const mat = mesh.material, see = !!mat.transparent, two = see && mat.side === THREE.DoubleSide;
    const base = `${mat.uuid}:${mat.color?.getHexString() ?? ''}:${mesh.instanceColor ? `each${mi}` : ''}`;
    for (let t = 0; t < count; t += 3) {
      const i0 = at(t), i1 = at(t + 1), i2 = at(t + 2);
      a.fromBufferAttribute(P, i0).applyMatrix4(M); b.fromBufferAttribute(P, i1).applyMatrix4(M); c.fromBufferAttribute(P, i2).applyMatrix4(M);
      n.subVectors(b, a).cross(c.clone().sub(a));
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      const ax = [0, 1, 2].find((k) => Math.abs(n.getComponent(k)) > 0.9999);
      if (ax === undefined) continue;
      const [u, v] = [0, 1, 2].filter((k) => k !== ax), xs = [a, b, c];
      // (half of a rectangle along the axes, whose box is the rectangle; a part turned in its plane is left out)
      const along = (k) => xs.some((p, i) => { const q = xs[(i + 1) % 3]; return Math.abs(p.getComponent(k) - q.getComponent(k)) < 1e-6; });
      if (!along(u) || !along(v)) continue;
      const key = C ? `${base}:${C.getX(i0).toFixed(3)},${C.getY(i0).toFixed(3)},${C.getZ(i0).toFixed(3)}` : base;
      out.push({ ax, s: Math.sign(n.getComponent(ax)), c: a.getComponent(ax), key, see, two, mesh: mesh.name || `mesh${mi}`,
        u0: Math.min(...xs.map((p) => p.getComponent(u))), u1: Math.max(...xs.map((p) => p.getComponent(u))),
        v0: Math.min(...xs.map((p) => p.getComponent(v))), v1: Math.max(...xs.map((p) => p.getComponent(v))) });
    }
  });
  return out;
}

// the faces that flicker against each other where they can be seen: [what, where] once per pair of looks and plane
function fights(meshes) {
  const F = faces(meshes).sort((p, q) => p.ax - q.ax || p.c - q.c), found = new Map();
  const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const occ = meshes.filter((m) => !m.material.transparent).map((m) => {
    const o = new THREE.Mesh(m.geometry, solid);
    o.matrixAutoUpdate = false;
    o.matrix.copy(m.matrixWorld);
    o.matrixWorld.copy(m.matrixWorld);
    return o;
  });
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length && F[j].ax === F[i].ax && F[j].c - F[i].c < PLANE; j++) {
    const p = F[i], q = F[j];
    if (p.see && q.see) continue;
    const u0 = Math.max(p.u0, q.u0), u1 = Math.min(p.u1, q.u1), v0 = Math.max(p.v0, q.v0), v1 = Math.min(p.v1, q.v1);
    if (u1 <= u0 || v1 <= v0 || (u1 - u0) * (v1 - v0) < AREA) continue;
    const bad = p.see || q.see ? p.s === q.s || p.two || q.two : p.s === q.s && p.key !== q.key;
    const where = `${p.mesh}/${q.mesh} ${'xyz'[p.ax]}=${p.c.toFixed(3)}`;
    if (!bad || found.has(where)) continue;
    // (seen from the side the solid one faces)
    if (!exposed(occ, p.ax, p.see ? q.s : p.s, p.c, u0, u1, v0, v1)) continue;
    found.set(where, `${where} (${p.see || q.see ? 'see-through on solid' : 'two colours'})`);
  }
  return [...found.values()];
}

// whether a ray from a point of the rectangle (a hair in front of it along axis ax, way s) gets out past occ: one
// covered by another part is never seen
const caster = new THREE.Raycaster();
function exposed(occ, ax, s, c, u0, u1, v0, v1) {
  const [u, v] = [0, 1, 2].filter((k) => k !== ax), o = new THREE.Vector3(), d = new THREE.Vector3();
  for (const [fu, fv] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
    o.setComponent(ax, c + s * 0.002).setComponent(u, u0 + (u1 - u0) * fu).setComponent(v, v0 + (v1 - v0) * fv);
    for (const [tu, tv] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
      d.set(0, 0, 0).setComponent(ax, s).setComponent(u, tu).setComponent(v, tv).normalize();
      caster.set(o, d);
      if (caster.intersectObjects(occ, false).length === 0) return true;
    }
  }
  return false;
}

const scene = new THREE.Scene(), M = new LifeMeshes(scene, []);
const tris = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position?.count ?? 0) / 3;
scene.updateMatrixWorld(true);
const parts = (V, open) => [V.body, V.dark, V.head, V.tail, ...(open ? [V.pane] : [])];
const named = (list, names) => list.map((m, i) => Object.assign(m, { name: names[i] }));

// the vehicles, the ships, the crafts, the figures and the bike: nothing flickers
const looks = [];
// (every level a type is drawn at: its boxes, and its finer look near the camera where it has one, view/near-cars.ts)
const levels = (id) => [['', M.vehicles[id], M.open[id]], ...(M.near[id] ? [[' near', M.near[id].closed, M.near[id].open]] : [])];
for (const id of VEHICLE_IDS) for (const [level, closed, open] of levels(id)) {
  looks.push([`${id}${level} (traffic)`, named(parts(closed), ['paint', 'fixed', 'head', 'tail'])]);
  looks.push([`${id}${level} (opened)`, named(parts(open, true), ['paint', 'fixed', 'head', 'tail', 'pane'])]);
}
looks.push(['passer-by', named([M.legs, M.torso], ['legs', 'torso'])], ['bike', [M.bike]]);
// a player's figure standing, each outfit (with a cap and without; the crowd's enemies are drawn of the same parts)
const avatars = new Avatars();
for (let n = 1; n <= 8; n++) {
  const f = avatars.figureOf(`p${n}`), meshes = [];
  f.group.updateMatrixWorld(true);
  f.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
  looks.push([`player p${n}'s figure`, meshes]);
}
// a ship's meshes in their order: hull, accent, lit windows, dark windows (boats.ts kind()), four a level, each ship's
// far then near; a window is drawn lit or dark, never both
const ships = new Boats().group.children;
for (const [s, name] of [[0, 'cruise ship'], [4, 'cruise ship near'], [8, 'excursion boat'], [12, 'excursion boat near']]) {
  looks.push([`${name} (windows lit)`, named([ships[s], ships[s + 1], ships[s + 2]], ['hull', 'accent', 'windows'])]);
  looks.push([`${name} (windows dark)`, named([ships[s], ships[s + 1], ships[s + 3]], ['hull', 'accent', 'windows'])]);
}
// (a look with levels of detail (THREE.LOD) checked level by level: each drawn alone, with what is outside the levels)
function lodLevels(g) {
  const lods = [];
  g.traverse((o) => { if (o.isLOD) lods.push(o); });
  const n = Math.max(1, ...lods.map((l) => l.levels.length));
  return Array.from({ length: n }, (_, i) => {
    const meshes = [], left = new Set(lods.flatMap((l) => l.levels.filter((_, j) => j !== Math.min(i, l.levels.length - 1)).map((v) => v.object)));
    const walk = (o) => { if (left.has(o)) return; if (o.isMesh) meshes.push(o); o.children.forEach(walk); };
    walk(g);
    return [n > 1 ? ` (level ${i})` : '', meshes];
  });
}
const craftCost = [];
for (const type of CRAFT_TYPES) {
  const look = craftLook(type), g = look.group;
  g.visible = true;
  g.updateMatrixWorld(true);
  for (const [level, meshes] of lodLevels(g)) {
    looks.push([`${type}${level}`, meshes]);
    craftCost.push(`${type}${level}: ${meshes.reduce((s, m) => s + tris(m), 0)} triangles in ${meshes.length} meshes (${meshes.filter((m) => m.castShadow).length} casting a shadow)`);
  }
}
for (const [name, meshes] of looks) {
  const f = fights(meshes);
  check(f.length === 0, `${name}: no faces flicker against each other${f.length ? `: ${(verbose ? f : f.slice(0, 6)).join('; ')}${!verbose && f.length > 6 ? ` and ${f.length - 6} more` : ''}` : ''}`);
}

// the glass seen from ahead, behind and either side, closed (the traffic's) and opened (a player in it)
const glass = new THREE.Color(PALETTE.glass), ray = new THREE.Raycaster(), hex = glass.getHexString();
function glassSeen(meshes, dir) {
  const plain = meshes.map((m) => Object.assign(new THREE.Mesh(m.geometry, m.material), { userData: { from: m } }));
  const box = new THREE.Box3();
  for (const m of plain) { m.geometry.computeBoundingBox(); if (m.geometry.boundingBox) box.union(m.geometry.boundingBox); }
  const across = dir.x ? 'z' : 'x', D = 0.04;
  let n = 0;
  for (let y = box.min.y; y <= box.max.y; y += D) for (let w = box.min[across]; w <= box.max[across]; w += D) {
    const o = new THREE.Vector3().copy(dir).multiplyScalar(-50);
    o.y = y; o[across] = w;
    ray.set(o, dir);
    const hit = ray.intersectObjects(plain, false)[0];
    if (!hit) continue;
    const from = hit.object.userData.from, C = hit.object.geometry.attributes.color;
    if (from.material.transparent) n++;
    else if (C && new THREE.Color(C.getX(hit.face.a), C.getY(hit.face.a), C.getZ(hit.face.a)).getHexString() === hex) n++;
  }
  return n;
}
const DIRS = { ahead: new THREE.Vector3(0, 0, -1), behind: new THREE.Vector3(0, 0, 1), left: new THREE.Vector3(-1, 0, 0), right: new THREE.Vector3(1, 0, 0) };
for (const id of VEHICLE_IDS) for (const [level, closedV, openV] of levels(id)) {
  const seen = Object.entries(DIRS).map(([side, d]) => [side, glassSeen(parts(closedV), d), glassSeen(parts(openV, true), d)]);
  const short = seen.filter(([, closed, open]) => closed < 0.8 * open);
  check(short.length === 0, `a ${id}${level} of the traffic shows its glass from each side as one a player sits in (rays meeting glass first, closed/opened: ${seen.map(([s, c, o]) => `${s} ${c}/${o}`).join(', ')})`);
}

// the figures' size
const top = (m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.max.y; };
const crowd = Math.max(top(M.legs), top(M.torso));
check(Math.abs(crowd - FIGURE_TOP) < 0.03, `a passer-by drawn ${crowd.toFixed(3)} m tall (the figure's ${FIGURE_TOP.toFixed(3)})`);
const rider = RIDE_UP + crowd * RIDE_SIT;
check(Math.abs(rider - RIDER_TOP) < 0.03, `a rider's head ${rider.toFixed(3)} m up (a shot meets it to ${RIDER_TOP.toFixed(3)})`);
// a figure in a model: a grown-up's (the motorbike's rider before 2026-11-27) was a third bigger than these allow
const torso = (M.torso.geometry.computeBoundingBox(), M.torso.geometry.boundingBox), torsoW = torso.max.x - torso.min.x, torsoH = torso.max.y - torso.min.y;
const SLACK = 1.03;
for (const id of VEHICLE_IDS) {
  const worn = VEHICLES[id].model.filter((p) => WEAR.includes(p[6]));
  if (!worn.length) continue;
  const big = worn.filter(([w, h]) => w > torsoW * SLACK || h > torsoH * SLACK);
  const span = Math.max(...worn.map((p) => p[4] + p[1])) - Math.min(...worn.map((p) => p[4]));
  check(!big.length && span < torso.max.y * SLACK, `a ${id}'s rider at the figure's size: its clothes ${span.toFixed(3)} m from the soles up (a passer-by's shoulders ${torso.max.y.toFixed(3)}), none wider or longer than its torso (${torsoW.toFixed(3)} x ${torsoH.toFixed(3)} m)${big.length ? `: ${big.map((p) => `${p[0]} x ${p[1]}`).join(', ')}` : ''}`);
}
for (const type of CRAFT_TYPES) {
  const figures = [];
  craftLook(type).group.traverse((o) => { if (o.name === 'figure') figures.push(o); });
  for (const f of figures) {
    f.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(f), tall = b.max.y - b.min.y;
    check(tall < FIGURE_TOP * SLACK, `a ${type}'s own pilot ${tall.toFixed(3)} m from the soles up (the figure ${FIGURE_TOP.toFixed(3)})`);
  }
}

// Where each look turns fine (view/near-far.ts): every look with two levels takes its distance from its gap, and its
// gap is the one its levels have. The gap: how far one level's surface lies from the other's, the 90th percentile of
// points spread over each by area (a fixed seed), both ways; at least PANE where only the finer level has
// see-through glass. A gap set lower turns the look fine too late (the switch seen walking up: the traffic at 45 m
// before 2026-12-05, 2 to 6 px); more than a quarter higher draws it fine further out than the eye needs.
function surface(meshes) {
  const out = [], I4 = new THREE.Matrix4();
  for (const m of meshes) {
    const g = m.geometry, P = g.attributes.position, I = g.index;
    if (!P || m.material.transparent) continue;
    const W = m.isInstancedMesh ? I4 : m.matrixWorld, n = I ? I.count : P.count, at = (k) => (I ? I.getX(k) : k);
    for (let t = 0; t < n; t += 3) {
      const tr = new THREE.Triangle(...[0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(P, at(t + j)).applyMatrix4(W)));
      if (tr.getArea() > 1e-9) out.push(tr);
    }
  }
  return out;
}
function spread(T, N) {
  const cum = [];
  let tot = 0, seed = 1;
  for (const t of T) cum.push(tot += t.getArea());
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: N }, () => {
    const x = rnd() * tot;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < x) lo = mid + 1; else hi = mid; }
    let u = rnd(), v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const t = T[lo];
    return t.a.clone().multiplyScalar(1 - u - v).addScaledVector(t.b, u).addScaledVector(t.c, v);
  });
}
function farthest90(pts, T) {
  const q = new THREE.Vector3(), boxes = T.map((t) => new THREE.Box3().setFromPoints([t.a, t.b, t.c]));
  const d = pts.map((p) => {
    let best = Infinity;
    for (let i = 0; i < T.length; i++) if (boxes[i].distanceToPoint(p) < best) best = Math.min(best, T[i].closestPointToPoint(p, q).distanceTo(p));
    return best;
  }).sort((a, b) => a - b);
  return d[Math.floor(d.length * 0.9)];
}
const SAMPLES = 1500;
// (glass with faces in it, under o)
const glassy = (o) => { let y = false; o.traverse((m) => { if (m.isMesh && m.material.transparent && m.geometry.attributes.position?.count) y = true; }); return y; };
function gapCheck(name, gap, fine, coarse, pane = false) {
  const F = surface(fine), C = surface(coarse);
  const measured = Math.max(farthest90(spread(F, SAMPLES), C), farthest90(spread(C, SAMPLES), F));
  const want = Math.max(measured, pane ? PANE : 0);
  check(gap !== undefined && gap >= want - 1e-9 && gap <= want * 1.25 + 0.01,
    `${name}: drawn fine within ${gap === undefined ? '(no gap)' : `${nearMetres(gap).toFixed(0)} m on foot, its gap ${gap} m`}, as its levels' ${want.toFixed(3)} m (surfaces ${measured.toFixed(3)}${pane ? `, glass seen through near: at least ${PANE}` : ''})`);
}
// Each level of a look coloured as the other where it is seen: rays at it from around and above (a grid over its
// bounds, see-through glass passed), the colour each meets first on one level as on the other where both meet it; at
// least ALIKE of them alike (a colour given per instance, the paint, alike only to itself). The far pickup, boxes of
// its own, was painted where its finer look is dark and dark where it is painted (until 2026-12-06).
const ALIKE = 0.85, CLOSE = 0.12, GRID = 48;
const LOOK_AT = [...Array.from({ length: 8 }, (_, i) => [(i * Math.PI) / 4, 0.35]), [0, Math.PI / 2 - 0.01]];
function seen(meshes) {
  const plain = meshes.map((m, mi) => [m, mi]).filter(([m]) => m.geometry.attributes.position && !m.material.transparent).map(([m, mi]) => {
    const o = Object.assign(new THREE.Mesh(m.geometry, m.material), { userData: { from: m, mi } });
    // (an instanced part as its geometry stands, as the gap takes it)
    if (!m.isInstancedMesh) { o.matrixAutoUpdate = false; o.matrix.copy(m.matrixWorld); o.matrixWorld.copy(m.matrixWorld); }
    return o;
  });
  return (o, d) => {
    ray.set(o, d);
    const hit = ray.intersectObjects(plain, false)[0];
    if (!hit) return undefined;
    const m = hit.object.userData.from, C = m.geometry.attributes.color;
    if (m.instanceColor) return `each ${hit.object.userData.mi}`;
    const col = (m.material.color ?? new THREE.Color(1, 1, 1)).clone();
    return C ? col.multiply(new THREE.Color(C.getX(hit.face.a), C.getY(hit.face.a), C.getZ(hit.face.a))) : col;
  };
}
const alike = (p, q) => (typeof p === 'string' || typeof q === 'string' ? p === q
  : Math.max(Math.abs(p.r - q.r), Math.abs(p.g - q.g), Math.abs(p.b - q.b)) < CLOSE);
function colourCheck(name, fine, coarse) {
  const box = new THREE.Box3();
  for (const m of [...fine, ...coarse]) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.isInstancedMesh ? new THREE.Matrix4() : m.matrixWorld)); }
  const sphere = box.getBoundingSphere(new THREE.Sphere()), F = seen(fine), C = seen(coarse);
  let both = 0, same = 0;
  for (const [az, el] of LOOK_AT) {
    const d = new THREE.Vector3(Math.cos(el) * Math.sin(az), -Math.sin(el), Math.cos(el) * Math.cos(az));
    const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(d, u);
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
      const o = sphere.center.clone().addScaledVector(d, -2 * sphere.radius)
        .addScaledVector(u, ((i + 0.5) / GRID - 0.5) * 2 * sphere.radius).addScaledVector(v, ((j + 0.5) / GRID - 0.5) * 2 * sphere.radius);
      const f = F(o, d), c = C(o, d);
      if (f === undefined || c === undefined) continue;
      both++;
      if (alike(f, c)) same++;
    }
  }
  const share = same / Math.max(1, both);
  check(share >= ALIKE, `${name}: its levels coloured alike where seen, ${(share * 100).toFixed(0)}% of the rays meeting both the same colour (at least ${ALIKE * 100}%)`);
}
for (const id of VEHICLE_IDS) if (M.near[id]) {
  gapCheck(`a ${id} of the traffic`, M.near[id].gap, parts(M.near[id].closed), parts(M.vehicles[id]));
  colourCheck(`a ${id} of the traffic`, parts(M.near[id].closed), parts(M.vehicles[id]));
}
const B = new Boats(), fleet = B.group.children;
gapCheck('a cruise ship', B.cruise.gap, [fleet[4], fleet[5], fleet[6]], [fleet[0], fleet[1], fleet[2]]);
gapCheck('an excursion boat', B.boat.gap, [fleet[12], fleet[13], fleet[14]], [fleet[8], fleet[9], fleet[10]]);
colourCheck('a cruise ship', [fleet[4], fleet[5], fleet[6]], [fleet[0], fleet[1], fleet[2]]);
colourCheck('an excursion boat', [fleet[12], fleet[13], fleet[14]], [fleet[8], fleet[9], fleet[10]]);
// a ship drawn just within and just beyond its distance, seen from the side at the walk's field of view and the map's
for (const [kind, pair] of [['ship', B.cruise], ['boat', B.boat]]) for (const fov of [74, 28]) {
  const at = (f) => {
    const pose = { id: 0, kind, x: nearMetres(pair.gap, fov) * f, y: 0, z: 0, heading: 0, len: 1, lit: false, underway: false };
    B.render({ poses: [pose], previous: [], elapsed: 0, day: 0 }, 0, 0, { x: 0, y: 0, z: 0 }, fov);
    return pair.near.body.count === 1 ? 'near' : pair.far.body.count === 1 ? 'far' : 'none';
  };
  const inside = at(0.97), outside = at(1.03);
  check(inside === 'near' && outside === 'far', `a ${kind} ${nearMetres(pair.gap, fov).toFixed(0)} m off at ${fov} degrees turns fine there (just within: ${inside}, just beyond: ${outside})`);
}
// every craft with levels: a NearFar of its gap, which turns where its gap says at either field of view
for (const type of CRAFT_TYPES) {
  const g = craftLook(type).group, lods = [];
  g.visible = true;
  g.updateMatrixWorld(true);
  g.traverse((o) => { if (o.isLOD) lods.push(o); });
  if (!lods.length) continue;
  const lod = lods[0];
  const nearFar = lod.constructor.name === 'NearFar'; // (each imp its own modules: not instanceof)
  check(lods.length === 1 && nearFar, `a ${type}'s levels are one NearFar (its distance from its gap), ${lods.length} found`);
  if (!nearFar) continue;
  const [level0, level1] = lod.levels.map((l) => { const out = []; l.object.traverse((m) => { if (m.isMesh) out.push(m); }); return out; });
  gapCheck(`a ${type}`, lod.gap, level0, level1, glassy(lod.levels[0].object) && !glassy(lod.levels[1].object));
  const where = lod.getWorldPosition(new THREE.Vector3());
  for (const fov of [74, 28]) {
    const cam = new THREE.PerspectiveCamera(fov), shown = (f) => {
      cam.position.copy(where).add(new THREE.Vector3(nearMetres(lod.gap, fov) * f, 0, 0));
      cam.updateMatrixWorld(true);
      lod.update(cam);
      lod.update(cam); // (the hysteresis settles)
      return lod.levels[0].object.visible ? 'near' : 'far';
    };
    const inside = shown(0.8), outside = shown(1.2);
    check(inside === 'near' && outside === 'far', `a ${type} ${nearMetres(lod.gap, fov).toFixed(0)} m off at ${fov} degrees turns fine there (within: ${inside}, beyond: ${outside})`);
  }
}

// the draw cost: the traffic's triangles and meshes a type, closed (as most of it is drawn) and opened
for (const id of VEHICLE_IDS) for (const [level, closedV, openV] of levels(id)) {
  const closed = parts(closedV), open = parts(openV, true), model = VEHICLES[id].model.length * 12;
  const line = `${id}${level}: traffic ${closed.reduce((s, m) => s + tris(m), 0)} triangles in ${closed.length} meshes (the model's boxes: ${model}), opened ${open.reduce((s, m) => s + tris(m), 0)} in ${open.length}`;
  if (verbose) console.log(line);
  else console.log(`  ${line}`);
}

for (const line of craftCost) console.log(verbose ? line : `  ${line}`);

if (fail.length) { for (const f of fail) console.log(f); process.exit(1); }
console.log('PASS looks');
