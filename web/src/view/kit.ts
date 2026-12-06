import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The parts a detailed model is built of, in the models' style: boxes (their edges bevelled), rods and convex hulls
// (a slanted windscreen, a rounded cabin), each of one colour, flat shaded, merged into one geometry per role (the
// meshes a model is drawn with: its paint, its fixed colours, its glass, its lamps). All non-indexed, vertex-coloured.

type V3 = THREE.Vector3Like;
/** a part's colour by a triangle: its role and colour, or null to leave the triangle out */
type Sort<R extends string> = (centre: THREE.Vector3, normal: THREE.Vector3) => readonly [R, number] | null;

const c = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();

function flat(g: THREE.BufferGeometry) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (k !== 'position') out.deleteAttribute(k);
  return out;
}
function paint(g: THREE.BufferGeometry, hex: number) {
  c.setHex(hex);
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** a box w x h x l centred at the origin, its edges bevelled by bevel m (0: a plain box) */
function bevelled(w: number, h: number, l: number, bevel: number): THREE.BufferGeometry {
  if (bevel <= 0) return new THREE.BoxGeometry(w, h, l);
  const x = w / 2, y = h / 2, z = l / 2, e = Math.min(bevel, x * 0.9, y * 0.9, z * 0.9), pts: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    pts.push(new THREE.Vector3(sx * (x - e), sy * y, sz * (z - e)), new THREE.Vector3(sx * x, sy * (y - e), sz * (z - e)),
      new THREE.Vector3(sx * (x - e), sy * (y - e), sz * z));
  }
  return new ConvexGeometry(pts);
}

/** g's triangles facing along dir alone */
function facing(g: THREE.BufferGeometry, dir: THREE.Vector3) {
  const f = flat(g), P = f.attributes.position, keep: number[] = [];
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); d.fromBufferAttribute(P, i + 2);
    if (n.subVectors(b, a).cross(m.subVectors(d, a)).normalize().dot(dir) > 0.9) for (let j = 0; j < 3; j++) keep.push(P.getX(i + j), P.getY(i + j), P.getZ(i + j));
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
}

/** points of a superellipsoid round centre with half extents r and exponent p (2: an ellipsoid, higher: boxier), kept
 * within the clip box (its sections on the clip planes added, so the hull of them is the body cut there) */
export function superellipsoid(centre: V3, r: V3, p: number, clip: { x?: [number, number]; y?: [number, number]; z?: [number, number] } = {},
  rings = 10, around = 16): THREE.Vector3[] {
  const e = 2 / p, pw = (v: number) => Math.sign(v) * Math.abs(v) ** e, pts: THREE.Vector3[] = [];
  const lo = { x: clip.x?.[0] ?? -Infinity, y: clip.y?.[0] ?? -Infinity, z: clip.z?.[0] ?? -Infinity };
  const hi = { x: clip.x?.[1] ?? Infinity, y: clip.y?.[1] ?? Infinity, z: clip.z?.[1] ?? Infinity };
  const inside = (q: THREE.Vector3) => q.x >= lo.x - 1e-6 && q.x <= hi.x + 1e-6 && q.y >= lo.y - 1e-6 && q.y <= hi.y + 1e-6
    && q.z >= lo.z - 1e-6 && q.z <= hi.z + 1e-6;
  const R = [r.x, r.y, r.z], C = [centre.x, centre.y, centre.z];
  // the ring across axis k at its coordinate v (in its own units: -1..1 of r), the other two axes round
  const ring = (k: number, t: number) => {
    const s = Math.max(0, 1 - Math.abs(t) ** p) ** (1 / p), [u, w] = [0, 1, 2].filter((j) => j !== k);
    for (let i = 0; i < around; i++) {
      const ang = (i / around) * 2 * Math.PI, q = [0, 0, 0];
      q[k] = C[k] + t * R[k];
      q[u] = C[u] + R[u] * s * pw(Math.cos(ang));
      q[w] = C[w] + R[w] * s * pw(Math.sin(ang));
      const v = new THREE.Vector3(q[0], q[1], q[2]);
      if (s > 0 || i === 0) pts.push(v);
    }
  };
  for (let i = 0; i <= rings; i++) ring(2, pw(-1 + (2 * i) / rings) ** 1);
  // (the clip planes' sections, and where two meet: the hull's edges along them)
  const ax = ['x', 'y', 'z'] as const;
  ax.forEach((k, j) => {
    for (const v of [lo[k], hi[k]]) {
      const t = (v - C[j]) / R[j];
      if (Math.abs(t) < 1) ring(j, t);
    }
  });
  for (let j = 0; j < 3; j++) for (let k = j + 1; k < 3; k++) {
    const o = 3 - j - k;
    for (const vj of [lo[ax[j]], hi[ax[j]]]) for (const vk of [lo[ax[k]], hi[ax[k]]]) {
      const tj = (vj - C[j]) / R[j], tk = (vk - C[k]) / R[k], rest = 1 - Math.abs(tj) ** p - Math.abs(tk) ** p;
      if (!Number.isFinite(tj) || !Number.isFinite(tk) || rest <= 0) continue;
      for (const s of [-1, 1]) {
        const q = [0, 0, 0];
        q[j] = vj; q[k] = vk; q[o] = C[o] + s * R[o] * rest ** (1 / p);
        pts.push(new THREE.Vector3(q[0], q[1], q[2]));
      }
    }
  }
  return pts.filter(inside).map((q) => q.set(Math.min(hi.x, Math.max(lo.x, q.x)), Math.min(hi.y, Math.max(lo.y, q.y)), Math.min(hi.z, Math.max(lo.z, q.z))));
}

interface Place { rx?: number; ry?: number; rz?: number; bevel?: number }

// A kit built coarse (the far level of a look built by the same code as its fine one): no bevels, rods and discs of
// fewer sides, a part thinner than small m across its two larger extents left out (it spans under a pixel where the
// look is drawn coarse), a plate under PLATE m thick and a rod shorter than it is thick drawn as its outer face alone
// (seen from inside the model never), unless the model is seen into (into: through its glass, as a car one sits in).
// Each part of a role in keep stays, whatever its size: the lamps.
const PLATE = 0.03, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), box3 = new THREE.Box3(), size = new THREE.Vector3();

/** a model's parts gathered by role and merged once (build); fine false: its coarse level (above) */
export class Kit<R extends string> {
  private readonly parts = new Map<R, THREE.BufferGeometry[]>();

  constructor(readonly fine = true, private readonly keep: readonly R[] = [], private readonly small = 0.15, readonly into = false) {}

  /** g (in place, any geometry) as one part of colour hex */
  add(role: R, g: THREE.BufferGeometry, hex: number) {
    if (!this.fine && !this.keep.includes(role)) {
      box3.setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute).getSize(size);
      if ([size.x, size.y, size.z].sort((p, q) => p - q)[1] < this.small) return this;
    }
    const f = paint(flat(g), hex);    let list = this.parts.get(role);
    if (!list) this.parts.set(role, list = []);
    list.push(f);
    return this;
  }

  /** g with each triangle sorted by sort (its role and colour, or left out) */
  sorted(g: THREE.BufferGeometry, sort: Sort<R>) {
    const f = flat(g), P = f.attributes.position, by = new Map<string, { role: R; hex: number; p: number[] }>();
    for (let i = 0; i < P.count; i += 3) {
      a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); d.fromBufferAttribute(P, i + 2);
      n.subVectors(b, a).cross(m.subVectors(d, a)).normalize();
      const got = sort(m.copy(a).add(b).add(d).divideScalar(3), n);
      if (!got) continue;
      const k = `${got[0]}:${got[1]}`;
      let e = by.get(k);
      if (!e) by.set(k, e = { role: got[0], hex: got[1], p: [] });
      e.p.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    }
    for (const e of by.values()) {
      const t = new THREE.BufferGeometry();
      t.setAttribute('position', new THREE.Float32BufferAttribute(e.p, 3));
      this.add(e.role, t, e.hex);
    }
    return this;
  }

  /** a box w x h x l centred at (x, y, z), turned (rx, then ry, then rz about its centre), its edges bevelled */
  box(role: R, w: number, h: number, l: number, x: number, y: number, z: number, hex: number, o: Place = {}) {
    // (its own extents: a small part turned is no bigger)
    if (!this.fine && !this.keep.includes(role) && [w, h, l].sort((p, q) => p - q)[1] < this.small) return this;
    let g = bevelled(w, h, l, this.fine ? o.bevel ?? 0 : 0);
    const thin = this.fine ? -1 : [w, h, l].indexOf(Math.min(w, h, l)), axis = new THREE.Vector3().setComponent(Math.max(0, thin), 1);
    const turn = new THREE.Matrix4();
    for (const [t, about] of [[o.rx, X], [o.ry, Y], [o.rz, Z]] as const) {
      if (!t) continue;
      g.applyMatrix4(turn.makeRotationAxis(about, t));
      axis.applyAxisAngle(about, t);
    }
    if (thin >= 0 && !this.into && [w, h, l][thin] < PLATE) {
      // (outwards: up for a plate lying flat, else away from the model's middle line)
      const out = Math.abs(axis.y) > 0.7 ? Math.sign(axis.y) : Math.sign(axis.x * x + axis.z * z);
      if (out !== 0) g = facing(g, axis.multiplyScalar(out));
    }
    return this.add(role, g.translate(x, y, z), hex);
  }

  /** the convex hull of points */
  hull(role: R, points: readonly V3[], hex: number) {
    return this.add(role, new ConvexGeometry(points.map((p) => new THREE.Vector3(p.x, p.y, p.z))), hex);
  }

  /** a rod from p to q, its radius r0 at p and r1 at q, of sides sides (turned so that a flat faces up) */
  rod(role: R, p: V3, q: V3, r0: number, r1: number, sides: number, hex: number) {
    sides = this.sides(sides);
    const from = new THREE.Vector3(p.x, p.y, p.z), to = new THREE.Vector3(q.x, q.y, q.z), len = from.distanceTo(to);
    const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1).rotateY(Math.PI / sides).translate(0, len / 2, 0);
    const along = to.clone().sub(from).normalize();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along));
    // (coarse, a rod shorter than it is thick, a lamp or a hub: its outer end alone)
    const out = Math.sign(along.x * (from.x + to.x) + along.z * (from.z + to.z));
    if (!this.fine && !this.into && len < Math.max(r0, r1) && out !== 0) return this.add(role, facing(g, along.multiplyScalar(out)).translate(from.x, from.y, from.z), hex);
    return this.add(role, g.translate(from.x, from.y, from.z), hex);
  }

  /** a wheel-like disc of radius r and width w round the x axis at (x, y, z), of sides sides */
  disc(role: R, r: number, w: number, x: number, y: number, z: number, sides: number, hex: number) {
    sides = this.sides(sides);
    return this.add(role, new THREE.CylinderGeometry(r, r, w, sides, 1).rotateY(Math.PI / sides).rotateZ(Math.PI / 2).translate(x, y, z), hex);
  }

  /** a round part's sides at this kit's level */
  sides(fine: number) { return this.fine ? fine : Math.max(3, Math.min(6, Math.ceil(fine / 2))); }

  /** every role's parts merged (an empty geometry for a role with none); warp: moved point by point first */
  build(roles: readonly R[], warp?: (p: THREE.Vector3) => void): Record<R, THREE.BufferGeometry> {
    const out = {} as Record<R, THREE.BufferGeometry>;
    for (const role of roles) {
      const list = this.parts.get(role);
      const g = list?.length ? mergeGeometries(list) : new THREE.BufferGeometry();
      if (warp && list?.length) {
        const P = g.attributes.position;
        for (let i = 0; i < P.count; i++) { warp(a.fromBufferAttribute(P, i)); P.setXYZ(i, a.x, a.y, a.z); }
      }
      if (list?.length) g.computeVertexNormals();
      out[role] = g;
    }
    return out;
  }
}
