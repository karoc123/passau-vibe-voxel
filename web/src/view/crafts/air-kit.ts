import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { Kit } from '../kit';
import type { CraftType } from '../../sim/contract/ids';
import { NearFar, gapOf } from '../near-far';

export { Kit, superellipsoid } from '../kit';

// The parts the crafts' looks share, in the helicopter's style (view/kit.ts): a fuselage lofted through rounded
// sections, a boat's hull through vee sections, wings, fins and blades as hulls of airfoil sections, propellers, wheels
// and the navigation lamps. Each look
// builds two levels once (near the camera with its seams, frames and see-through glass; further out the same shape
// coarser, one solid mesh) and shares their geometry between every craft of its type.

export type Role = 'solid' | 'glass';
export const ROLES: readonly Role[] = ['solid', 'glass'];
export type Parts = Kit<Role>;
type V3 = THREE.Vector3Like;

export const SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 });
export const PANE = new THREE.MeshStandardMaterial({ color: 0x2a4250, roughness: 0.15, transparent: true, opacity: 0.35, depthWrite: false });
const DISC = new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide });

/** f's value, made on the first call (a type's geometry: built while the page loads, shared by its every look) */
export const once = <T>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };

export function mesh(g: THREE.BufferGeometry, m: THREE.Material) {
  const o = new THREE.Mesh(g, m);
  o.castShadow = o.receiveShadow = !m.transparent;
  return o;
}

/** a level's meshes: its solid parts and its glass (none: no mesh) */
export function meshes(g: Record<Role, THREE.BufferGeometry>, pane: THREE.Material = PANE) {
  const out = new THREE.Group();
  out.add(mesh(g.solid, SOLID));
  if (g.glass.attributes.position) out.add(mesh(g.glass, pane));
  return out;
}

/** a craft of type kind's two levels, turning where view/near-far.ts says for its gap */
export const levels = (near: THREE.Object3D, far: THREE.Object3D, kind: CraftType) => new NearFar(near, far, gapOf(kind));

/** a section across the fuselage: at z, its middle at height y (and x, if off the middle), half w wide and half h
 * high, p its roundness (2: an ellipse, higher: boxier) */
export interface Station { z: number; y: number; w: number; h: number; p?: number; x?: number }

/** a station's outline, around points round it (clip: its points kept within these heights, a slice of it) */
export const ring = (s: Station, around: number, clip?: readonly [number, number]): THREE.Vector3[] => {
  const e = 2 / (s.p ?? 2.4), pw = (v: number) => Math.sign(v) * Math.abs(v) ** e;
  const pts = Array.from({ length: around }, (_, i) => {
    const a = ((i + 0.5) / around) * 2 * Math.PI;
    return new THREE.Vector3((s.x ?? 0) + s.w * pw(Math.cos(a)), s.y + s.h * pw(Math.sin(a)), s.z);
  });
  if (!clip) return pts;
  // (a point over the slice brought down onto it lies within the outline there: it is convex and as wide at the cut)
  const out: THREE.Vector3[] = [];
  for (const q of pts) {
    q.y = Math.min(clip[1], Math.max(clip[0], q.y));
    if (!out.some((o) => o.distanceToSquared(q) < 1e-8)) out.push(q);
  }
  return out;
};

/** a fuselage through stations (from the nose back): the hull of each two next to each other, its triangles coloured
 * by sort (from their middle and their normal; null: left out); the faces between two hulls left out. clip: only the
 * slice between these heights (its cut faces sorted too: a cabin's floor, its ceiling) */
export function loft(k: Parts, stations: readonly Station[], around: number, sort: Sort, clip?: readonly [number, number]) {
  lofted(k, stations.map((s) => ring(s, around, clip)), sort);
}

type Sort = (c: THREE.Vector3, n: THREE.Vector3) => readonly [Role, number] | null;
// the hull of each two sections next to each other (each at one z), the faces between two hulls left out
function lofted(k: Parts, sections: readonly THREE.Vector3[][], sort: Sort) {
  const inner = sections.slice(1, -1).map((s) => s[0].z);
  for (let i = 0; i + 1 < sections.length; i++) {
    const g = new ConvexGeometry([...sections[i], ...sections[i + 1]]);
    k.sorted(g, (c, n) => (Math.abs(n.z) > 0.999 && inner.some((z) => Math.abs(c.z - z) < 1e-4) ? null : sort(c, n)));
  }
}

/** a section across a boat's hull at z: the keel's height, the chine (half width, height) where the bottom turns up
 * into the side, the sheer (half width, height) at the gunwale; flare: m the side bows out between them */
export interface Frame { z: number; keel: number; chine: readonly [number, number]; sheer: readonly [number, number]; flare?: number }

/** a frame's side's half width at height y (between its chine and its sheer) */
export function beamAt(f: Frame, y: number) {
  const t = Math.min(1, Math.max(0, (y - f.chine[1]) / (f.sheer[1] - f.chine[1])));
  return f.chine[0] + (f.sheer[0] - f.chine[0]) * t + (f.flare ?? 0) * Math.sin(Math.PI * t);
}

/** a frame's outline: the keel, the chines, the sides up to the sheer (or to top, cut there) through points at the
 * heights bands (those between: the colours sorted by height meet along them) */
function section(f: Frame, bands: readonly number[], top: number) {
  const hi = Math.min(top, f.sheer[1]), ys = [f.chine[1], ...bands.filter((y) => y > f.chine[1] + 0.01 && y < hi - 0.01), hi];
  const pts = [new THREE.Vector3(0, f.keel, f.z)];
  for (const y of ys) { const x = beamAt(f, y); pts.push(new THREE.Vector3(x, y, f.z), new THREE.Vector3(-x, y, f.z)); }
  return pts;
}

/** a boat's hull through frames (from the stern forward), its triangles sorted as loft's; top: cut level there (a
 * cockpit's sole, the cut face sorted too) */
export function hullLoft(k: Parts, frames: readonly Frame[], sort: Sort, bands: readonly number[] = [], top = Infinity) {
  lofted(k, frames.map((f) => section(f, bands, top)), sort);
}

/** a strip along the frames' sides at height y (each side; out m off the side): a rubbing strake, a spray rail */
export function strake(k: Parts, frames: readonly Frame[], y: (f: Frame) => number, r: number, sides: number, hex: number, out = 0) {
  for (let i = 0; i + 1 < frames.length; i++) for (const sx of [-1, 1]) {
    const at = (f: Frame) => { const h = y(f); return { x: sx * (beamAt(f, h) + out), y: h, z: f.z }; };
    k.rod('solid', at(frames[i]), at(frames[i + 1]), r, r, sides, hex);
  }
}

/** a point on the superellipsoid round c of half extents r and roundness p (kit.ts superellipsoid) at height z along
 * it and angle a round it (0: its left side, pi/2: its top), out times as far from its axis */
export function onShell(c: V3, r: V3, p: number, z: number, a: number, out = 1.03): THREE.Vector3 {
  const e = 2 / p, pw = (v: number) => Math.sign(v) * Math.abs(v) ** e, s = Math.max(0, 1 - Math.abs((z - c.z) / r.z) ** p) ** (1 / p);
  return new THREE.Vector3(c.x + r.x * s * pw(Math.cos(a)) * out, c.y + r.y * s * pw(Math.sin(a)) * out, z);
}

/** a patch on a superellipsoid's side sx over y0..y1 and z0..z1, depth m thick inwards and out m off its skin: a
 * window, a door, a seam that follows the shell's curve */
export function skin(c: V3, r: V3, p: number, sx: number, y0: number, y1: number, z0: number, z1: number, depth: number, out = 0) {
  const half = (y: number, z: number) => r.x * Math.max(0, 1 - Math.abs((y - c.y) / r.y) ** p - Math.abs((z - c.z) / r.z) ** p) ** (1 / p);
  const pts: THREE.Vector3Like[] = [];
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) {
    const y = y0 + ((y1 - y0) * i) / 3, z = z0 + ((z1 - z0) * j) / 2, x = half(y, z) + out;
    pts.push({ x: c.x + sx * x, y, z }, { x: c.x + sx * (x - depth), y, z });
  }
  return pts;
}

/** a frame round a superellipsoid's glass at z from angle a0 to a1, in n rods of radius w */
export function arch(k: Parts, c: V3, r: V3, p: number, z: number, a0: number, a1: number, n: number, w: number, hex: number) {
  for (let i = 0; i < n; i++) k.rod('solid', onShell(c, r, p, z, a0 + ((a1 - a0) * i) / n), onShell(c, r, p, z, a0 + ((a1 - a0) * (i + 1)) / n), w, w, 4, hex);
}

/** a section of a wing or a fin: its leading edge's point, its chord back along -z, its thickness */
export interface Sec { x: number; y: number; z: number; chord: number; t: number }

// an airfoil's outline: along the chord, its half thickness (of t)
const FOIL = [[0, 0], [0.06, 0.32], [0.25, 0.5], [0.55, 0.38], [1, 0.04]] as const;
function foil(s: Sec, vertical: boolean): THREE.Vector3[] {
  return FOIL.flatMap(([f, h]) => [-1, 1].map((sg) => {
    const off = sg * h * s.t;
    return new THREE.Vector3(s.x + (vertical ? off : 0), s.y + (vertical ? 0 : off), s.z - f * s.chord);
  }));
}

/** a wing's or a tailplane's panel from root to tip (horizontal: thick in y), a fin's (vertical: thick in x) */
export function panel(k: Parts, root: Sec, tip: Sec, hex: number | ((c: THREE.Vector3, n: THREE.Vector3) => readonly [Role, number] | null), vertical = false) {
  const g = new ConvexGeometry([...foil(root, vertical), ...foil(tip, vertical)]);
  return typeof hex === 'number' ? k.add('solid', g, hex) : k.sorted(g, hex);
}

/** a point on a panel's upper face (lower: s -1) at the fraction f of its span and f of its chord, lifted by out */
function onPanel(root: Sec, tip: Sec, span: number, chord: number, s = 1, out = 0.004): THREE.Vector3 {
  const L = (a: number, b: number) => a + (b - a) * span, c = L(root.chord, tip.chord), t = L(root.t, tip.t);
  let h = 0;
  for (let i = 0; i + 1 < FOIL.length; i++) {
    const [f0, h0] = FOIL[i], [f1, h1] = FOIL[i + 1];
    if (chord >= f0 && chord <= f1) h = h0 + ((h1 - h0) * (chord - f0)) / (f1 - f0);
  }
  return new THREE.Vector3(L(root.x, tip.x), L(root.y, tip.y) + s * (h * t + out), L(root.z, tip.z) - chord * c);
}

/** a seam along a panel's upper face (and its lower) at the fraction f of its chord, from span a to b: a hinge line */
export function hinge(k: Parts, root: Sec, tip: Sec, f: number, a: number, b: number, hex: number, both = true) {
  for (const s of both ? [1, -1] : [1]) k.rod('solid', onPanel(root, tip, a, f, s), onPanel(root, tip, b, f, s), 0.01, 0.01, 3, hex);
}

/** a propeller turning round z, in its plane at the origin: blades of radius r and chord c (its tips tip-coloured
 * over their last tipLen m), pitched; the spinner ahead of them */
export function propeller(k: Parts, o: { blades: number; r: number; chord: number; hex: number; tip?: number; tipLen?: number; spinner: number;
  hub: number; nose: number; pitch?: number; sides?: number }) {
  const pitch = o.pitch ?? 0.35, tipLen = o.tip === undefined ? 0 : o.tipLen ?? 0.12;
  for (let i = 0; i < o.blades; i++) {
    const a = (i / o.blades) * 2 * Math.PI, blade = (r0: number, r1: number, c0: number, c1: number, hex: number) => {
      const sec = (r: number, c: number, t: number) => [[-c / 2, -t], [c / 2, t], [-c / 2, t * 0.6], [c / 2, -t * 0.6]]
        .map(([u, v]) => new THREE.Vector3(u * Math.cos(pitch) - v * Math.sin(pitch), r, u * Math.sin(pitch) + v * Math.cos(pitch)));
      const g = new ConvexGeometry([...sec(r0, c0, 0.035 * c0 / 0.2), ...sec(r1, c1, 0.02 * c1 / 0.2)]);
      k.add('solid', g.rotateZ(a), hex);
    };
    blade(o.hub * 0.6, o.r - tipLen, o.chord, o.chord * 0.75, o.hex);
    if (tipLen) blade(o.r - tipLen, o.r, o.chord * 0.75, o.chord * 0.6, o.tip!);
  }
  k.rod('solid', { x: 0, y: 0, z: -o.hub * 0.6 }, { x: 0, y: 0, z: o.nose * 0.3 }, o.hub, o.hub, o.sides ?? 10, o.spinner);
  k.rod('solid', { x: 0, y: 0, z: o.nose * 0.3 }, { x: 0, y: 0, z: o.nose }, o.hub, 0.015, o.sides ?? 10, o.spinner);
}

/** the faint disc a turning propeller of radius r shows, so that it reads as turning at any frame rate */
export function disc(r: number) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), DISC);
  m.castShadow = false;
  return m;
}

/** a wheel round the x axis at (x, y, z): its tyre r and w wide, its hub */
export function wheel(k: Parts, x: number, y: number, z: number, r: number, w: number, tyre: number, hub: number, sides = 12) {
  k.disc('solid', r, w, x, y, z, sides, tyre);
  k.disc('solid', r * 0.5, w + 0.02, x, y, z, Math.max(6, sides / 2), hub);
}

/** a leg from p down to a wheel's axle at q (its oleo shining in the lower third) */
export function leg(k: Parts, p: V3, q: V3, r: number, hex: number, shine: number) {
  const m = { x: p.x + (q.x - p.x) * 0.6, y: p.y + (q.y - p.y) * 0.6, z: p.z + (q.z - p.z) * 0.6 };
  k.rod('solid', p, m, r, r, 6, hex);
  k.rod('solid', m, q, r * 0.7, r * 0.7, 6, shine);
}

type Lamp = { mesh: THREE.Mesh; base: THREE.Color; kind?: 'strobe' | 'night' };
/** the navigation lamps: red on the left (+x), green on the right, white aft, strobes; brighter by night */
export class Lamps {
  private readonly list: Lamp[] = [];
  constructor(private readonly group: THREE.Object3D, private readonly size = 0.14) {}

  add(hex: number, x: number, y: number, z: number, kind?: 'strobe' | 'night') {
    const m = new THREE.Mesh(new THREE.BoxGeometry(this.size, this.size * 0.7, this.size), new THREE.MeshBasicMaterial({ color: hex }));
    m.position.set(x, y, z);
    this.group.add(m);
    this.list.push({ mesh: m, base: new THREE.Color(hex), kind });
    return this;
  }

  /** night: 0 day .. 1 night; now ms; live: switched on (a craft with no one in it: all dim) */
  update(night: number, now: number, live = true) {
    const k = 1 + 3 * night;
    for (const l of this.list) {
      const on = live && (l.kind === 'strobe' ? now % 1000 < 80 : l.kind === 'night' ? night > 0.3 : true);
      (l.mesh.material as THREE.MeshBasicMaterial).color.copy(l.base).multiplyScalar(on ? k : 0.15);
    }
  }
}

/** a camouflage's pattern over x and z: true where its second colour lies (scale: the patches' size, m) */
export const patches = (c: V3, scale: number, seed = 0) =>
  Math.sin(c.x / scale * 1.3 + c.z / scale * 0.7 + seed) + Math.sin(c.z / scale * 0.9 - c.x / scale * 0.5 + 2 * seed) * 0.8 > 0.55;
