import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import { craftOf, type CoreOf } from '../../../sim/crafts';
import { Lamps, Kit, superellipsoid, ROLES, hinge, leg, levels, loft, meshes, once, panel, wheel, type Parts, type Sec, type Station } from '../air-kit';
import { orient, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A small two-seat jet trainer in red and white (as an L-39 or a Hawk), ~9 m long, 7.2 m span with its tip tanks,
// nose +z; its wheels' bottoms at -GEAR.height (the flight's point is the fuselage's middle). A fuselage lofted
// through rounded sections, a bubble canopy over two seats in tandem, intakes beside the cockpit, a low swept wing.
// Near the camera (within NEAR m) with its seams, frames, seats and see-through canopy, further out the same shape
// coarser and its glass painted on. The exhaust a glow (basic materials, additive: no new shader) that grows into an
// afterburner's flame over the last 15 % of the throttle.

const NEAR = 70;
const WHITE = 0xf0efe8, RED = 0xc4202a, GLASS = 0x2a4250, DARK = 0x24282c, METAL = 0x6a6f76, INSIDE = 0x34393f, TYRE = 0x1c1c1c;
const WHEELS = craftOf('jet').tuning.law.GEAR!.height;
const AB_FROM = 0.85; // the throttle where the afterburner's flame starts (drawn only: the thrust is the lever's)

// the fuselage's sections from the nose back (under the canopy its top at 0.42, the pilot's eyes 0.6 up)
const BODY: Station[] = [
  { z: 4.75, y: -0.07, w: 0.03, h: 0.03 },
  { z: 4.4, y: -0.06, w: 0.17, h: 0.17 },
  { z: 3.7, y: -0.03, w: 0.32, h: 0.33 },
  { z: 2.9, y: -0.01, w: 0.42, h: 0.43 },
  { z: 1.7, y: -0.02, w: 0.48, h: 0.44 },
  { z: 0.2, y: 0, w: 0.55, h: 0.5 },
  { z: -1.4, y: 0.02, w: 0.5, h: 0.48 },
  { z: -2.9, y: 0.04, w: 0.38, h: 0.38 },
  { z: -3.5, y: 0.04, w: 0.33, h: 0.33 },
  { z: -4.1, y: 0.04, w: 0.27, h: 0.28 },
];
const CANOPY = { c: { x: 0, y: 0.38, z: 1.55 }, r: { x: 0.36, y: 0.47, z: 1.45 }, p: 2.2 };
const WING: [Sec, Sec] = [{ x: 0.45, y: -0.36, z: 0.75, chord: 2.3, t: 0.17 }, { x: 3.25, y: -0.22, z: -0.75, chord: 1.05, t: 0.08 }];
const TAIL: [Sec, Sec] = [{ x: 0.2, y: 0.1, z: -2.95, chord: 1.05, t: 0.08 }, { x: 1.45, y: 0.13, z: -3.55, chord: 0.5, t: 0.04 }];
const FIN: [Sec, Sec] = [{ x: 0, y: 0.3, z: -2.55, chord: 1.55, t: 0.11 }, { x: 0, y: 1.72, z: -3.55, chord: 0.68, t: 0.06 }];
const mirror = (s: Sec): Sec => ({ ...s, x: -s.x });

// the paint: the nose and the tail cone red, a red flash along the belly and up the sides behind the intakes
const paint = (c: THREE.Vector3, n: THREE.Vector3) => ['solid', c.z > 2.9 || c.z < -3.5 || (c.y < -0.28 && n.y < -0.6) ? RED : WHITE] as const;

function near() {
  const k: Parts = new Kit();
  loft(k, BODY, 20, paint);
  canopy(k, 10, 18, true);
  // the canopy's frame: its sills, the bow between the two seats, the windscreen's arch
  for (const sx of [-1, 1]) k.rod('solid', { x: sx * 0.35, y: 0.4, z: 0.35 }, { x: sx * 0.33, y: 0.4, z: 2.75 }, 0.025, 0.025, 4, DARK);
  arch(k, 1.25); arch(k, 2.55);
  // inside: the two seats' backs and headrests, the panels' coamings
  for (const z of [1.65, 0.65]) {
    k.box('solid', 0.46, 0.5, 0.1, 0, 0.52, z, INSIDE, { rx: -0.18, bevel: 0.02 });
    k.box('solid', 0.22, 0.16, 0.12, 0, 0.82, z - 0.06, DARK, { bevel: 0.02 });
  }
  k.box('solid', 0.5, 0.1, 0.22, 0, 0.45, 2.55, DARK, { bevel: 0.02 });
  k.box('solid', 0.46, 0.1, 0.2, 0, 0.47, 1.45, DARK, { bevel: 0.02 });
  rest(k, 12, true);
  return k.build(ROLES);
}

function far() {
  const k: Parts = new Kit();
  loft(k, BODY.filter((_, i) => i !== 1 && i !== 6), 10, paint);
  canopy(k, 5, 8, false);
  rest(k, 6, false);
  return k.build(ROLES);
}

/** the bubble over the seats (near: glass, open under; far: painted on) */
function canopy(k: Parts, rings: number, around: number, glass: boolean) {
  const g = new Kit<'solid'>().hull('solid', superellipsoid(CANOPY.c, CANOPY.r, CANOPY.p, { y: [CANOPY.c.y, 2] }, rings, around), 0).build(['solid']).solid;
  k.sorted(g, (_c, n) => (n.y < -0.95 ? null : [glass ? 'glass' : 'solid', GLASS]));
}

/** a frame across the canopy at z, just outside it */
function arch(k: Parts, z: number) {
  const { c, r, p } = CANOPY, s = Math.max(0, 1 - Math.abs((z - c.z) / r.z) ** p) ** (1 / p), pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI, e = 2 / p, pw = (v: number) => Math.sign(v) * Math.abs(v) ** e;
    pts.push(new THREE.Vector3(r.x * s * pw(Math.cos(a)) * 1.04, c.y + r.y * s * pw(Math.sin(a)) * 1.03, z));
  }
  for (let i = 0; i < 8; i++) k.rod('solid', pts[i], pts[i + 1], 0.022, 0.022, 4, DARK);
}

/** the intakes, the wing with its tip tanks, the tail, the nozzle, the gear (near: the seams and the finer parts) */
function rest(k: Parts, sides: number, fine: boolean) {
  for (const sx of [-1, 1]) {
    // the intake: a half pod on the fuselage's side, its mouth dark, its splitter plate
    k.hull('solid', superellipsoid({ x: sx * 0.46, y: -0.02, z: 0.2 }, { x: 0.22, y: 0.3, z: 1.6 }, 2.6, { z: [-1.2, 1.35] }, fine ? 8 : 4, fine ? 12 : 6), WHITE);
    k.box('solid', 0.3, 0.42, 0.04, sx * 0.5, -0.02, 1.36, DARK);
    const w = sx > 0 ? WING : WING.map(mirror) as [Sec, Sec], t = sx > 0 ? TAIL : TAIL.map(mirror) as [Sec, Sec];
    panel(k, w[0], w[1], WHITE);
    panel(k, t[0], t[1], WHITE);
    k.hull('solid', superellipsoid({ x: sx * 3.38, y: -0.22, z: -1.25 }, { x: 0.16, y: 0.16, z: 0.98 }, 2.2, {}, fine ? 8 : 4, fine ? 10 : 6), RED);
    if (fine) {
      // the ailerons and the flaps, the elevators, a walkway's edge by the root
      hinge(k, w[0], w[1], 0.74, 0.55, 0.95, DARK);
      hinge(k, w[0], w[1], 0.72, 0.05, 0.52, DARK);
      hinge(k, t[0], t[1], 0.62, 0.05, 0.95, DARK);
      k.rod('solid', { x: sx * 0.62, y: -0.235, z: 0.6 }, { x: sx * 0.62, y: -0.245, z: -1.0 }, 0.012, 0.012, 3, DARK);
    }
  }
  panel(k, FIN[0], FIN[1], RED, true);
  if (fine) hinge(k, FIN[0], FIN[1], 0.7, 0.05, 0.9, DARK, false);
  // the nozzle, dark inside
  k.rod('solid', { x: 0, y: 0.04, z: -4.05 }, { x: 0, y: 0.04, z: -4.4 }, 0.26, 0.23, sides, METAL);
  k.disc('solid', 0.19, 0.02, 0, 0.04, -4.4, sides, DARK);
  // the gear: a nose leg and two main legs under the wing roots, their wheels' bottoms GEAR.height under the point
  const nose = 0.19, main = 0.28;
  leg(k, { x: 0, y: -0.32, z: 3.1 }, { x: 0, y: -WHEELS + nose, z: 3.15 }, 0.05, METAL, 0xb8bcc2);
  wheel(k, 0, -WHEELS + nose, 3.15, nose, 0.12, TYRE, METAL, sides);
  for (const sx of [-1, 1]) {
    leg(k, { x: sx * 1.0, y: -0.4, z: -0.55 }, { x: sx * 1.05, y: -WHEELS + main, z: -0.6 }, 0.06, METAL, 0xb8bcc2);
    wheel(k, sx * 1.12, -WHEELS + main, -0.6, main, 0.14, TYRE, METAL, sides);
    if (fine) k.box('solid', 0.03, 0.4, 0.55, sx * 0.94, -0.62, -0.55, WHITE, { rz: sx * 0.25 });
  }
}

const geometry = once(() => ({ near: near(), far: far() }));

class JetLook implements CraftLook<'jet'> {
  readonly group = new THREE.Group();
  private readonly flame = new THREE.Group();
  private readonly outer: THREE.Mesh;
  private readonly core: THREE.Mesh;
  private readonly glow: THREE.Mesh;
  private readonly lamps = new Lamps(this.group);
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const g = geometry();
    this.group.add(levels(meshes(g.near), meshes(g.far), NEAR));
    // the exhaust: a faint glow in the nozzle, and the flame (an outer and a core cone, their tips back along -z, scaled
    // by length)
    const add = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    const cone = (r: number) => new THREE.ConeGeometry(r, 1, 12, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16).rotateY(Math.PI), add(0xff7a2a, 0.9));
    this.glow.position.set(0, 0.04, -4.42);
    this.outer = new THREE.Mesh(cone(0.24), add(0xff6a20, 0.55));
    this.core = new THREE.Mesh(cone(0.14), add(0x9fc8ff, 0.8));
    this.flame.add(this.outer, this.core);
    this.flame.position.set(0, 0.04, -4.42);
    this.flame.visible = false;
    this.group.add(this.glow, this.flame);
    // red at the left tip tank (+x), green at the right, white at the tail, a strobe on the fin, a landing light under
    // the nose (by night only)
    this.lamps.add(0xff2a1a, 3.56, -0.22, -1.0).add(0x22ff55, -3.56, -0.22, -1.0).add(0xffffff, 0, 0.12, -4.12)
      .add(0xffffff, 0, 1.76, -3.95, 'strobe').add(0xfff4dd, 0, -0.42, 3.3, 'night');
    this.group.visible = false;
  }

  draw(c: CraftView<CoreOf<'jet'>>, { alpha, night, now }: CraftFrame) {
    const d = c.core.drawn(alpha);
    this.group.visible = true;
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    // (a wreck's engine dead: no exhaust)
    this.animate(c.wreck ? 0 : c.core.flight.engine, night, now);
  }

  hide() { this.group.visible = false; }

  /** the exhaust by the engine (0..1; the afterburner over AB_FROM), the lamps by the night (0 day .. 1 night) */
  private animate(engine: number, night: number, now: number) {
    const ab = Math.max(0, (engine - AB_FROM) / (1 - AB_FROM)), flicker = 0.9 + 0.1 * Math.sin(now * 0.07) * Math.sin(now * 0.031);
    // the nozzle glows a little with the engine, more by night; the flame is a short heat shimmer, long with reheat
    (this.glow.material as THREE.MeshBasicMaterial).opacity = Math.min(1, engine * (0.15 + 0.7 * night) + 0.6 * ab);
    const len = (0.4 * engine + 3.2 * ab) * flicker;
    this.flame.visible = len > 0.05;
    this.flame.scale.set(0.8 + 0.4 * ab, 0.8 + 0.4 * ab, Math.max(0.01, len));
    (this.outer.material as THREE.MeshBasicMaterial).opacity = (0.15 + 0.5 * ab + 0.2 * night) * flicker;
    (this.core.material as THREE.MeshBasicMaterial).opacity = (0.1 + 0.75 * ab) * flicker;
    this.lamps.update(night, now);
  }
}

export const show: CraftShow<'jet'> = {
  look: () => new JetLook(),
  name: 'Jet',
  icon: 'plane',
  chase: { back: 17, up: 3.5, look: 40, lag: 5, rollLag: 4, fov: (v) => clamp(60 + (v - 50) * 0.2, 60, 78) },
  help: ['A/D roll · W/S nose down/up (hold S for a loop) · let go: it holds its path · Space/Shift throttle up and down (top 15 %: afterburner) · E out (high up: under a paraglider)',
    'Left thumb: sideways to roll, up/down for the nose; let go and it holds its path. Right slider: throttle.'],
};
