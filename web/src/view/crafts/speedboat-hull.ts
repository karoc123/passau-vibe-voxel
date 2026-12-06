import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { CraftView } from '../../client/sim-client';
import type { CoreOf } from '../../sim/crafts';
import { Kit, Lamps, ROLES, SOLID, beamAt, hullLoft, levels, mesh, meshes, once, propeller, strake, superellipsoid, type Frame,
  type Parts } from './air-kit';
import { Spin, type CraftFrame, type CraftLook } from './craft-look';

// The speedboat: a 6.4 m dual-console runabout with an outboard, in a livery (the speedboat's white over a navy bottom
// with a red boot stripe and a blue cove stripe; the fire boat's), its hull lofted through vee frames (a deep vee aft, the chines rising into a raked bow); a teak
// cockpit sole between bulwarks, a foredeck with its bow rail, the two consoles under a wraparound windscreen, the pilot
// at the starboard wheel and the gunner's pedestal to port (the gun on it is the craft's own look's). Near the camera with its strakes,
// rails, cleats, gauges and see-through screen, further out the same shape coarser. A trail of foam behind it at
// speed. Local frame as the river boats': x across (+x the port side, left), y up from the waterline, z along, +z the bow.

/** its colours: the topsides', the bottom's, the boot stripe's, the cove stripe's; its blue lights (none: none), each a
 * point of the boat's frame, flashing while it is crewed */
export interface Livery {
  readonly topside: number; readonly bottom: number; readonly boot: number; readonly cove: number;
  readonly beacons?: readonly (readonly [number, number, number])[];
}
export const SPEEDBOAT: Livery = { topside: 0xf4f3ef, bottom: 0x1b2a3c, boot: 0xc0392b, cove: 0x1f4a7a };
const RED = 0xc0392b, BLUE = 0x1f4a7a, TEAK = 0xa0703f, SEAM = 0x3a2c22, LINER = 0xe4e0d6,
  CAP = 0xd2cec4, FOREDECK = 0xe9e7e0, SEAT = 0xeee8d8, DARK = 0x23262b, RUBBER = 0x2b2f34, STEEL = 0xc5ccd2, ENGINE = 0x2a2e33,
  ENGINE2 = 0x8e959c, GLASS = 0x2a4250;
// the cockpit's sole; the bulwarks' thickness
const SOLE = 0.6, WALL = 0.08;
const FRAMES: Frame[] = [
  { z: -3.15, keel: -0.36, chine: [1.02, -0.17], sheer: [1.1, 0.8], flare: 0.02 },
  { z: -1.2, keel: -0.42, chine: [1.04, -0.16], sheer: [1.14, 0.81], flare: 0.025 },
  { z: 0.6, keel: -0.44, chine: [1.0, -0.13], sheer: [1.14, 0.83], flare: 0.03 },
  { z: 1.6, keel: -0.42, chine: [0.88, -0.08], sheer: [1.07, 0.86], flare: 0.03 },
  { z: 2.4, keel: -0.3, chine: [0.6, 0.02], sheer: [0.86, 0.9], flare: 0.03 },
  { z: 2.95, keel: -0.02, chine: [0.28, 0.22], sheer: [0.48, 0.94], flare: 0.02 },
  { z: 3.2, keel: 0.42, chine: [0.05, 0.55], sheer: [0.1, 0.97] },
];
// the open cockpit over the sole aft of the foredeck's bulkhead, the foredeck from it to the bow
const AFT = FRAMES.slice(0, 4), FORE = FRAMES.slice(3), BULKHEAD = FORE[0].z;
const PROP = { y: -0.45, z: -3.86 };
// the colours by height: the bottom, the boot stripe, the topsides with the cove stripe
const BANDS = [0, 0.07, 0.4, 0.5];
const side = (L: Livery, y: number, fine: boolean) => (y < 0 ? L.bottom : !fine ? L.topside : y < 0.07 ? L.boot : y < 0.4 ? L.topside : y < 0.5 ? L.cove : L.topside);

/** the sheer's half width and height at z (between the frames) */
function sheerAt(z: number): [number, number] {
  const i = Math.max(0, FRAMES.findIndex((f) => f.z >= z) - 1), a = FRAMES[i], b = FRAMES[i + 1], t = (z - a.z) / (b.z - a.z);
  return [a.sheer[0] + (b.sheer[0] - a.sheer[0]) * t, a.sheer[1] + (b.sheer[1] - a.sheer[1]) * t];
}

/** a pane through four corners (the bottom two, then the top two) thick t off its face */
function pane(k: Parts, pts: readonly THREE.Vector3Like[], t: number, glass: boolean) {
  const [a, b, c] = pts.map((p) => new THREE.Vector3(p.x, p.y, p.z)), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize().multiplyScalar(t);
  k.hull(glass ? 'glass' : 'solid', pts.flatMap((p) => [p, { x: p.x + n.x, y: p.y + n.y, z: p.z + n.z }]), GLASS);
}

function build(L: Livery, fine: boolean) {
  const k: Parts = new Kit(), bands = fine ? BANDS : [0];
  // the hull: aft cut at the sole (teak on top), forward whole to the sheer (the foredeck on top, the bulkhead before
  // the cockpit)
  hullLoft(k, AFT, (c, n) => (n.z > 0.999 && c.z > BULKHEAD - 0.01 ? null : n.y > 0.999 && c.y > SOLE - 0.01 ? ['solid', TEAK] : ['solid', side(L, c.y, fine)]), bands, SOLE);
  hullLoft(k, FORE, (c, n) => (n.z < -0.999 ? ['solid', LINER] : n.y > 0.7 && c.y > 0.8 ? ['solid', FOREDECK] : ['solid', side(L, c.y, fine)]), bands);
  // the bulwarks round the cockpit, from the sole's edge up to the sheer: capped, the liner inside
  for (let i = 0; i + 1 < AFT.length; i++) for (const sx of [-1, 1]) {
    const pts = [AFT[i], AFT[i + 1]].flatMap((f) => [0, WALL].flatMap((w) => [new THREE.Vector3(sx * (beamAt(f, SOLE) - w), SOLE, f.z),
      new THREE.Vector3(sx * (f.sheer[0] - w), f.sheer[1], f.z)]));
    k.sorted(new ConvexGeometry(pts), (c, n) => (Math.abs(n.z) > 0.999 && c.z > AFT[0].z + 0.01 ? null
      : n.y > 0.5 ? ['solid', CAP] : sx * n.x < -0.3 ? ['solid', LINER] : ['solid', side(L, c.y, fine)]));
  }
  k.box('solid', 2.04, 0.2, WALL, 0, SOLE + 0.1, AFT[0].z + 0.05, LINER);
  // the rubbing strake along the sheer
  strake(k, FRAMES, (f) => f.sheer[1] - 0.04, 0.035, fine ? 8 : 4, RUBBER, 0.01);
  // the consoles either side of the walk-through, the windscreen wrapped round them
  for (const sx of [-1, 1]) k.box('solid', 0.62, 0.45, 0.5, sx * 0.52, SOLE + 0.225, 0.7, LINER, { bevel: fine ? 0.04 : 0 });
  const screen = (pts: THREE.Vector3Like[]) => pane(k, pts, 0.015, fine);
  for (const sx of [-1, 1]) {
    screen([{ x: sx * 0.21, y: 1.05, z: 0.95 }, { x: sx * 0.84, y: 1.05, z: 0.93 }, { x: sx * 0.21, y: 1.38, z: 0.8 }, { x: sx * 0.84, y: 1.36, z: 0.76 }]);
    screen([{ x: sx * 0.86, y: 1.05, z: 0.92 }, { x: sx * 1.0, y: sheerAt(0.5)[1], z: 0.45 }, { x: sx * 0.86, y: 1.36, z: 0.75 }, { x: sx * 0.97, y: 1.28, z: 0.42 }]);
  }
  screen([{ x: -0.19, y: 1.06, z: 0.95 }, { x: 0.19, y: 1.06, z: 0.95 }, { x: -0.19, y: 1.38, z: 0.81 }, { x: 0.19, y: 1.38, z: 0.81 }]);
  // the seats on their pedestals, the bench across the stern
  for (const sx of [-1, 1]) {
    k.box('solid', 0.52, 0.14, 0.5, sx * 0.45, 0.98, -0.2, SEAT, { bevel: fine ? 0.04 : 0 });
    k.box('solid', 0.52, 0.55, 0.12, sx * 0.45, 1.3, -0.5, SEAT, { rx: 0.12, bevel: fine ? 0.04 : 0 });
  }
  k.box('solid', 1.84, 0.3, 0.6, 0, SOLE + 0.15, -2.75, LINER);
  k.box('solid', 1.8, 0.12, 0.58, 0, 0.96, -2.73, SEAT, { bevel: fine ? 0.04 : 0 });
  k.box('solid', 1.8, 0.42, 0.12, 0, 1.2, -3.02, SEAT, { rx: 0.2, bevel: fine ? 0.04 : 0 });
  // the gun's pedestal to port (the gun itself turns: the craft's GunLook)
  k.rod('solid', { x: 0.45, y: SOLE, z: 0.3 }, { x: 0.45, y: 1.3, z: 0.3 }, 0.07, 0.045, fine ? 8 : 4, STEEL);
  // the outboard on the transom: its bracket, cowling, leg, plate and gearcase
  k.box('solid', 0.3, 0.36, 0.14, 0, 0.64, -3.22, DARK);
  k.hull('solid', superellipsoid({ x: 0, y: 1.0, z: -3.52 }, { x: 0.25, y: 0.32, z: 0.34 }, 2.6, { y: [0.76, 1.4] }, fine ? 8 : 4, fine ? 14 : 8), ENGINE);
  k.box('solid', 0.44, 0.24, 0.6, 0, 0.64, -3.5, ENGINE2, { bevel: fine ? 0.04 : 0 });
  k.box('solid', 0.16, 0.95, 0.3, 0, 0.05, -3.5, ENGINE);
  k.box('solid', 0.44, 0.03, 0.52, 0, -0.32, -3.52, ENGINE);
  k.rod('solid', { x: 0, y: PROP.y, z: -3.28 }, { x: 0, y: PROP.y, z: -3.78 }, 0.075, 0.06, fine ? 8 : 4, ENGINE);
  // the stern light's pole at the port quarter
  k.rod('solid', { x: 0.82, y: sheerAt(-3)[1], z: -3.0 }, { x: 0.82, y: 1.52, z: -3.0 }, 0.025, 0.02, fine ? 6 : 4, STEEL);
  if (!fine) return k.build(ROLES);
  // the teak's seams, the spray rails along the chines, the cove stripe's end at the transom
  for (const x of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]) k.box('solid', 0.012, 0.004, 4.4, x, SOLE + 0.002, -0.92, SEAM);
  strake(k, FRAMES.slice(0, 6), (f) => f.chine[1] + 0.07, 0.02, 4, L.bottom, 0.005);
  // the dash with its gauges, the wheel on its column, the throttle; a grab rail on the port console
  k.box('solid', 0.54, 0.05, 0.3, -0.52, 1.07, 0.62, DARK, { rx: -0.35 });
  for (const x of [-0.65, -0.42]) {
    k.rod('solid', { x, y: 1.1, z: 0.6 }, { x, y: 1.115, z: 0.56 }, 0.05, 0.05, 10, STEEL);
    k.rod('solid', { x, y: 1.112, z: 0.566 }, { x, y: 1.118, z: 0.55 }, 0.04, 0.04, 10, 0x101214);
  }
  k.rod('solid', { x: -0.45, y: 1.04, z: 0.52 }, { x: -0.45, y: 1.2, z: 0.38 }, 0.025, 0.025, 6, DARK);
  k.rod('solid', { x: -0.45, y: 1.2, z: 0.38 }, { x: -0.45, y: 1.225, z: 0.355 }, 0.17, 0.17, 14, DARK);
  k.rod('solid', { x: -0.45, y: 1.225, z: 0.355 }, { x: -0.45, y: 1.235, z: 0.345 }, 0.05, 0.05, 8, STEEL);
  k.rod('solid', { x: -0.8, y: 1.05, z: 0.55 }, { x: -0.8, y: 1.22, z: 0.5 }, 0.015, 0.015, 4, STEEL);
  k.box('solid', 0.05, 0.06, 0.08, -0.8, 1.24, 0.5, DARK);
  k.rod('solid', { x: 0.3, y: 1.12, z: 0.55 }, { x: 0.74, y: 1.12, z: 0.55 }, 0.018, 0.018, 6, STEEL);
  for (const x of [0.32, 0.72]) k.rod('solid', { x, y: SOLE + 0.45, z: 0.55 }, { x, y: 1.12, z: 0.55 }, 0.015, 0.015, 4, STEEL);
  // the screen's frame along its top, the seats' piping
  for (const sx of [-1, 1]) {
    k.rod('solid', { x: sx * 0.21, y: 1.385, z: 0.8 }, { x: sx * 0.86, y: 1.365, z: 0.755 }, 0.015, 0.015, 4, DARK);
    k.rod('solid', { x: sx * 0.86, y: 1.365, z: 0.755 }, { x: sx * 0.975, y: 1.285, z: 0.42 }, 0.015, 0.015, 4, DARK);
    k.rod('solid', { x: sx * 0.21, y: 1.05, z: 0.955 }, { x: sx * 0.21, y: 1.385, z: 0.805 }, 0.016, 0.016, 4, DARK);
    k.box('solid', 0.53, 0.04, 0.51, sx * 0.45, 0.92, -0.2, BLUE);
    k.rod('solid', { x: sx * 0.45, y: SOLE, z: -0.2 }, { x: sx * 0.45, y: 0.9, z: -0.2 }, 0.05, 0.04, 8, STEEL);
  }
  k.box('solid', 1.81, 0.04, 0.59, 0, 0.9, -2.73, BLUE);
  // the bow rail on its stanchions round the foredeck, the cleats (at the bow, amidships and the stern quarters)
  const rail = [1.9, 2.4, 2.8, 3.02];
  for (const sx of [-1, 1]) {
    const top = rail.map((z) => { const [x, y] = sheerAt(z); return { x: sx * (x - 0.07), y: y + 0.32, z }; });
    for (const [i, t] of top.entries()) {
      k.rod('solid', { x: t.x, y: t.y - 0.32, z: t.z }, t, 0.014, 0.014, 6, STEEL);
      if (i) k.rod('solid', top[i - 1], t, 0.016, 0.016, 6, STEEL);
    }
    k.rod('solid', top[top.length - 1], { x: 0, y: sheerAt(3.14)[1] + 0.3, z: 3.14 }, 0.016, 0.016, 6, STEEL);
    for (const z of [-2.9, 0.1]) {
      const [x, y] = sheerAt(z), cx = sx * (x - WALL / 2);
      k.box('solid', 0.05, 0.03, 0.08, cx, y + 0.015, z, STEEL);
      k.box('solid', 0.045, 0.025, 0.24, cx, y + 0.042, z, STEEL, { bevel: 0.008 });
    }
  }
  k.rod('solid', { x: 0, y: sheerAt(3.14)[1], z: 3.14 }, { x: 0, y: sheerAt(3.14)[1] + 0.3, z: 3.14 }, 0.014, 0.014, 6, STEEL);
  k.box('solid', 0.08, 0.03, 0.06, 0, sheerAt(2.75)[1] + 0.015, 2.75, STEEL);
  k.box('solid', 0.24, 0.025, 0.045, 0, sheerAt(2.75)[1] + 0.042, 2.75, STEEL, { bevel: 0.008 });
  // the outboard's skeg, its cowling's vents and stripe, the tilt bracket's arms
  k.box('solid', 0.03, 0.2, 0.2, 0, PROP.y - 0.12, -3.6, ENGINE);
  k.box('solid', 0.452, 0.04, 0.61, 0, 0.74, -3.5, RED);
  for (const sx of [-1, 1]) {
    k.box('solid', 0.02, 0.06, 0.18, sx * 0.23, 1.12, -3.62, DARK);
    k.box('solid', 0.03, 0.3, 0.08, sx * 0.12, 0.64, -3.32, STEEL);
  }
  return k.build(ROLES);
}

// (built once a livery, shared by every boat in it)
const built = new Map<Livery, { near: ReturnType<typeof build>; far: ReturnType<typeof build> }>();
const geometry = (L: Livery) => built.get(L) ?? built.set(L, { near: build(L, true), far: build(L, false) }).get(L)!;
const screw = once(() => {
  const k: Parts = new Kit();
  propeller(k, { blades: 3, r: 0.17, chord: 0.11, hex: 0x8e959c, spinner: ENGINE, hub: 0.05, nose: 0.1, pitch: 0.6, sides: 8 });
  return k.build(['solid']).solid;
});

const FOAM_N = 320, FOAM_LIFE = 2.4, FOAM_EVERY = 0.6; // foam patches kept, s each lives, m of way between two pairs

/** the foam a hull leaves at speed off its stern's corners (a across, b along its frame: the speedboat's, the Zille's) */
export class Wake {
  readonly mesh: THREE.InstancedMesh;
  private readonly foamAt: { x: number; y: number; z: number; h: number; t: number; side: number; w: number }[] = [];
  private foamFrom: { x: number; z: number; h: number; t: number } | null = null; // where the last pair was laid
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly c = new THREE.Color();

  constructor(private readonly a: number, private readonly b: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), FOAM_N);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FOAM_N * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 2;
  }

  clear() {
    this.foamAt.length = 0;
    this.mesh.count = 0;
  }

  /** the hull drawn at d going speed m/s at its clock t */
  draw(d: { x: number; y: number; z: number; h: number }, speed: number, t: number, night: number) {
    // the foam: a pair of patches off the stern's corners every FOAM_EVERY m at speed (laid along the way since the
    // last frame, so a slow frame leaves no gap), spreading and fading
    const v = Math.abs(speed), F = this.foamFrom;
    if (v <= 2.5) this.foamFrom = null;
    else if (!F || Math.hypot(d.x - F.x, d.z - F.z) > 40) this.foamFrom = { x: d.x, z: d.z, h: d.h, t };
    else {
      const L = Math.hypot(d.x - F.x, d.z - F.z), k = Math.floor(L / FOAM_EVERY), w = Math.min(1, v / 14);
      let dh = d.h - F.h;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      for (let i = 1; i <= k; i++) {
        const f = i * FOAM_EVERY / L, x = F.x + (d.x - F.x) * f, z = F.z + (d.z - F.z) * f, h = F.h + dh * f, tt = F.t + (t - F.t) * f;
        const sh = Math.sin(h), ch = Math.cos(h);
        for (const side of [1, -1]) {
          const a = side * this.a, b = this.b;
          this.foamAt.push({ x: x + a * ch + b * sh, y: d.y + 0.04, z: z - a * sh + b * ch, h, t: tt, side, w });
        }
      }
      if (k) {
        const f = k * FOAM_EVERY / L;
        this.foamFrom = { x: F.x + (d.x - F.x) * f, z: F.z + (d.z - F.z) * f, h: F.h + dh * f, t: F.t + (t - F.t) * f };
      }
      while (this.foamAt.length > FOAM_N) this.foamAt.shift();
    }
    let n = 0;
    const one = new THREE.Vector3(), pos = new THREE.Vector3();
    for (const f of this.foamAt) {
      const age = (t - f.t) / FOAM_LIFE;
      if (age >= 1) continue;
      // drifting out sideways as the wake's V opens
      const out = f.side * age * 2.2 * f.w, ch = Math.cos(f.h), sh = Math.sin(f.h);
      pos.set(f.x + out * ch, f.y, f.z - out * sh);
      one.set(0.45 + 1.8 * age, 1, 1.8 + 0.6 * age);
      this.m.compose(pos, this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, f.h), one);
      this.mesh.setMatrixAt(n, this.m);
      const k = (1 - age) * (1 - age) * 0.13 * f.w * (1 - 0.75 * night);
      this.mesh.setColorAt(n, this.c.setRGB(k, k, k));
      n++;
    }
    this.mesh.count = n;
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
  }
}

/** the speedboat's hull and what moves on it, in a livery: the speedboat's and the fire boat's */
export class SpeedboatLook<K extends 'boat' | 'fireBoat'> implements CraftLook<K> {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly lamps = new Lamps(this.body, 0.09);
  private readonly prop = new THREE.Group();
  private readonly spin = new Spin();
  private readonly wake = new Wake(0.85, -3.3);
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly beacons: boolean;

  constructor(kind: K, L: Livery) {
    const g = geometry(L), near = meshes(g.near);
    // (the propeller turns with the way it makes, near the camera only)
    this.prop.position.set(0, PROP.y, PROP.z);
    const blades = mesh(screw(), SOLID);
    blades.rotation.y = Math.PI;
    this.prop.add(blades);
    near.add(this.prop);
    this.body.add(levels(near, meshes(g.far), kind));
    // red to port (+x), green to starboard, on the bow's sides; white on the stern pole
    const [bx, by] = sheerAt(2.2);
    this.lamps.add(0xff2a1a, bx - 0.04, by + 0.06, 2.2).add(0x22ff55, -bx + 0.04, by + 0.06, 2.2).add(0xfff4d8, 0.82, 1.57, -3.0);
    for (const [x, y, z] of L.beacons ?? []) this.lamps.add(0x2a6cff, x, y, z, 'strobe');
    this.beacons = !!L.beacons;
    this.group.add(this.body, this.wake.mesh);
    this.group.visible = false;
  }

  hide() {
    this.group.visible = false;
    this.wake.clear();
  }

  get anchor() { return this.body; }

  draw(c: CraftView<CoreOf<K>>, { dt, alpha, night, now }: CraftFrame) {
    const m = c.core.motion, d = c.core.drawn(alpha), speed = m.speed, t = m.t;
    this.group.visible = true;
    this.body.position.set(d.x, d.y, d.z);
    // (YXZ: the heading, then the pitch, nose up about the beam, then the roll about the length)
    this.body.quaternion.setFromEuler(this.e.set(-d.pitch, d.h, d.roll));
    // (blue lights flash under a pilot alone; one with none left with them is dark)
    this.lamps.update(night, now, !this.beacons || (c.pilot !== null && !c.wreck));
    this.prop.rotation.z = this.spin.step(c.wreck ? 0 : speed * 9, 3, dt);
    this.wake.draw(d, speed, t, night);
  }
}
