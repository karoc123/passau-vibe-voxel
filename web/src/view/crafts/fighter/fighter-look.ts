import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import type { CoreOf } from '../../../sim/crafts';
import { craftOf } from '../../../sim/crafts';
import { mountOf, SEATS } from '../../../sim/seats';
import { Kit, Lamps, ROLES, SOLID, disc, mesh, hinge, levels, loft, meshes, once, panel, propeller, superellipsoid, type Parts, type Sec, type Station } from '../air-kit';
import { orient, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A single-seat fighter on one main float and two under its wing tips (as an A6M2-N), ~9 m long, 9.2 m span, nose +z,
// the main float's bottom FLOAT_H under the flight's point. Olive over grey, a round dark cowling with a yellow lip
// and the two MG barrels over it, a low wing, a bubble canopy and the turtle deck behind it: told apart from the white
// high-wing floatplane at a glance. Near the camera (within NEAR m) with its seams, frame and see-through canopy,
// further out the same shape coarser and its glass painted on; the propeller turning with a faint disc.

const NEAR = 70;
const OLIVE = 0x56603f, GREY = 0xa3a8a6, GLASS = 0x2a4250, DARK = 0x26282b, YELLOW = 0xd8a92a, WHITE = 0xe8e8e2, METAL = 0x4a4d52,
  INSIDE = 0x34393f;
const FLOAT_H = craftOf('fighter').tuning.law.FLOAT_H;
const MUZZLE = mountOf(SEATS.craft.fighter, { role: 'pilot', index: 0 })!.at;
const BARRELS = [-0.18, 0.18], BURST_SECONDS = 0.088;
const PROP = { x: 0, y: 0.5, z: 3.3 };

// the fuselage from the cowling's lip back (its top under the pilot's eyes, 1.05 up: they look out over the cowling)
const BODY: Station[] = [
  { z: 3.25, y: 0.5, w: 0.4, h: 0.4 },
  { z: 3.1, y: 0.5, w: 0.5, h: 0.47 },
  { z: 2.0, y: 0.5, w: 0.5, h: 0.47 },
  { z: 1.0, y: 0.48, w: 0.5, h: 0.45 },
  { z: -0.3, y: 0.48, w: 0.47, h: 0.45 },
  { z: -1.2, y: 0.52, w: 0.4, h: 0.4 },
  { z: -1.5, y: 0.55, w: 0.37, h: 0.37 },
  { z: -3.0, y: 0.68, w: 0.2, h: 0.24 },
  { z: -3.85, y: 0.76, w: 0.05, h: 0.09 },
];
const CANOPY = { c: { x: 0, y: 0.88, z: 0.25 }, r: { x: 0.33, y: 0.5, z: 0.95 }, p: 2.2 };
// the main float from its upturned bow back, its bottom FLOAT_H under the point
const FLOAT: Station[] = [
  { z: 3.95, y: -1.12, w: 0.04, h: 0.04 },
  { z: 3.45, y: -1.24, w: 0.22, h: 0.2 },
  { z: 2.6, y: -FLOAT_H + 0.27, w: 0.31, h: 0.27 },
  { z: 0, y: -FLOAT_H + 0.27, w: 0.31, h: 0.27 },
  { z: -1.5, y: -FLOAT_H + 0.3, w: 0.26, h: 0.24 },
  { z: -2.4, y: -1.2, w: 0.1, h: 0.12 },
];
const WY = 0.1; // the low wing (the flight's WING_Y)
const WING: [Sec, Sec] = [{ x: 0.42, y: WY, z: 1.35, chord: 2.0, t: 0.22 }, { x: 4.55, y: WY + 0.28, z: 0.78, chord: 0.85, t: 0.08 }];
const TAIL: [Sec, Sec] = [{ x: 0.12, y: 0.74, z: -2.75, chord: 0.95, t: 0.08 }, { x: 1.5, y: 0.78, z: -3.2, chord: 0.5, t: 0.04 }];
const FIN: [Sec, Sec] = [{ x: 0, y: 0.9, z: -2.5, chord: 1.3, t: 0.1 }, { x: 0, y: 2.0, z: -3.35, chord: 0.62, t: 0.05 }];
const mirror = (s: Sec): Sec => ({ ...s, x: -s.x });
const at = (a: Sec, b: Sec, f: number): Sec => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f,
  chord: a.chord + (b.chord - a.chord) * f, t: a.t + (b.t - a.t) * f });

// olive above, grey under; the cowling dark with its yellow lip, a white band round the rear
const body = (c: THREE.Vector3, n: THREE.Vector3) => ['solid', c.z > 3.1 ? YELLOW : c.z > 2.0 ? DARK
  : n.y < -0.45 ? GREY : c.z < -1.2 && c.z > -1.5 ? WHITE : OLIVE] as const;
const twoTone = (_c: THREE.Vector3, n: THREE.Vector3) => ['solid', n.y < -0.2 ? GREY : OLIVE] as const;

function near() {
  const k: Parts = new Kit();
  loft(k, BODY, 20, body);
  canopy(k, 10, 18, true);
  // the canopy's frame: its sills and two bows; inside, the seat's back, the gunsight on the panel's coaming
  for (const sx of [-1, 1]) k.rod('solid', { x: sx * 0.33, y: 0.9, z: -0.6 }, { x: sx * 0.32, y: 0.9, z: 1.1 }, 0.022, 0.022, 4, DARK);
  arch(k, 0.85); arch(k, -0.25);
  k.box('solid', 0.42, 0.5, 0.08, 0, 0.82, -0.08, INSIDE, { rx: -0.15, bevel: 0.02 });
  k.box('solid', 0.5, 0.08, 0.18, 0, 0.9, 1.0, DARK, { bevel: 0.02 });
  k.box('solid', 0.05, 0.1, 0.05, 0, 0.99, 0.95, METAL);
  // the cowling's cooling gills and exhaust stubs, the oil cooler under it
  for (const sx of [-1, 1]) {
    for (const y of [0.3, 0.5, 0.7]) k.rod('solid', { x: sx * 0.45, y, z: 2.15 }, { x: sx * 0.52, y: y - 0.04, z: 1.9 }, 0.035, 0.03, 5, METAL);
  }
  k.box('solid', 0.24, 0.12, 0.6, 0, 0.0, 2.5, DARK, { bevel: 0.03 });
  rest(k, 12, true);
  return k.build(ROLES);
}

function far() {
  const k: Parts = new Kit();
  loft(k, BODY.filter((_, i) => i !== 3 && i !== 7), 10, body);
  canopy(k, 5, 8, false);
  rest(k, 6, false);
  return k.build(ROLES);
}

/** the bubble over the cockpit (near: glass, open under; far: painted on) and the turtle deck behind it */
function canopy(k: Parts, rings: number, around: number, glass: boolean) {
  const g = new Kit<'solid'>().hull('solid', superellipsoid(CANOPY.c, CANOPY.r, CANOPY.p, { y: [CANOPY.c.y, 2] }, rings, around), 0).build(['solid']).solid;
  k.sorted(g, (_c, n) => (n.y < -0.95 ? null : [glass ? 'glass' : 'solid', GLASS]));
  k.hull('solid', superellipsoid({ x: 0, y: 0.82, z: -1.0 }, { x: 0.27, y: 0.42, z: 1.45 }, 2.4, { y: [0.82, 2], z: [-2.4, -0.5] }, rings, around), OLIVE);
}

/** a frame across the canopy at z, just outside it */
function arch(k: Parts, z: number) {
  const { c, r, p } = CANOPY, s = Math.max(0, 1 - Math.abs((z - c.z) / r.z) ** p) ** (1 / p), e = 2 / p, pts: THREE.Vector3[] = [];
  const pw = (v: number) => Math.sign(v) * Math.abs(v) ** e;
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    pts.push(new THREE.Vector3(r.x * s * pw(Math.cos(a)) * 1.04, c.y + r.y * s * pw(Math.sin(a)) * 1.03, z));
  }
  for (let i = 0; i < 8; i++) k.rod('solid', pts[i], pts[i + 1], 0.02, 0.02, 4, DARK);
}

/** the barrels, the wing and its floats, the tail, the main float on its struts (near: the seams and finer parts) */
function rest(k: Parts, sides: number, fine: boolean) {
  // the barrels over the cowling, their ends at the gun's muzzle (where its bursts are drawn)
  for (const x of BARRELS) {
    k.rod('solid', { x: MUZZLE.x + x, y: MUZZLE.y, z: 2.2 }, { x: MUZZLE.x + x, y: MUZZLE.y, z: MUZZLE.z }, 0.04, 0.035, fine ? 6 : 4, METAL);
    k.box('solid', 0.12, 0.14, 0.5, MUZZLE.x + x, MUZZLE.y - 0.08, 2.35, DARK, { bevel: 0.02 });
  }
  for (const sx of [-1, 1]) {
    const w = sx > 0 ? WING : WING.map(mirror) as [Sec, Sec], t = sx > 0 ? TAIL : TAIL.map(mirror) as [Sec, Sec], cut = at(w[0], w[1], 0.92);
    panel(k, w[0], cut, twoTone);
    panel(k, cut, w[1], YELLOW);
    panel(k, t[0], t[1], twoTone);
    // the float under the tip on two struts
    const fx = sx * 3.9;
    k.hull('solid', superellipsoid({ x: fx, y: -0.72, z: 0.45 }, { x: 0.15, y: 0.16, z: 0.75 }, 2.3, {}, fine ? 8 : 4, fine ? 10 : 6), GREY);
    for (const z of [0.75, 0.1]) k.rod('solid', { x: fx, y: -0.6, z }, { x: fx * 0.97, y: 0.32, z: z + 0.05 }, 0.03, 0.03, 4, DARK);
    if (fine) {
      hinge(k, w[0], w[1], 0.74, 0.55, 0.9, DARK);
      hinge(k, w[0], w[1], 0.74, 0.08, 0.5, DARK);
      hinge(k, t[0], t[1], 0.62, 0.05, 0.95, DARK);
    }
  }
  panel(k, FIN[0], FIN[1], (c) => ['solid', c.y > 1.75 ? WHITE : OLIVE] as const, true);
  if (fine) hinge(k, FIN[0], FIN[1], 0.6, 0.05, 0.9, DARK, false);
  // the main float and its V struts, its wheels (their bottoms its: on a runway GEAR.height = FLOAT_H)
  loft(k, fine ? FLOAT : FLOAT.filter((_, i) => i !== 4), fine ? 14 : 8, (c, n) => ['solid', n.y < -0.3 && c.z < 3.3 ? DARK : GREY] as const);
  for (const z of [1.9, -0.6]) for (const sx of [-1, 1]) k.rod('solid', { x: 0, y: -1.08, z }, { x: sx * 0.32, y: 0.12, z: z - 0.15 }, 0.04, 0.035, 4, DARK);
  for (const z of [1.6, -0.8]) for (const sx of [-1, 1]) k.disc('solid', 0.24, 0.08, sx * 0.33, -FLOAT_H + 0.24, z, sides, DARK);
}

const geometry = once(() => ({ near: near(), far: far() }));
const blades = once(() => {
  const k: Parts = new Kit();
  propeller(k, { blades: 3, r: 1.0, chord: 0.2, hex: DARK, tip: YELLOW, tipLen: 0.1, spinner: YELLOW, hub: 0.14, nose: 0.38 });
  return k.build(['solid']).solid;
});

class FighterLook implements CraftLook<'fighter'> {
  readonly group = new THREE.Group();
  private readonly prop = new THREE.Group();
  private readonly bursts: THREE.Mesh[] = [];
  private burstTime = 0;
  private readonly lamps = new Lamps(this.group, 0.12);
  private spin = 0;
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const g = geometry();
    this.group.add(levels(meshes(g.near), meshes(g.far), NEAR));
    // The pilot views the barrels end-on. Broad vertical fins leave a visible silhouette above the cowling.
    const addBurst = (radius: number, length: number, color: number, order: number) => {
      // Keep the flame’s base clear of the solid barrel cap. The mesh remains rooted at the muzzle.
      const shape = new THREE.ConeGeometry(radius, length, 4)
        .rotateX(Math.PI / 2).translate(0, 0, length / 2 + 0.008).scale(0.85, 1.22, 1);
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false,
        opacity: 0.95, side: THREE.DoubleSide, forceSinglePass: true });
      for (const x of BARRELS) {
        const mesh = new THREE.Mesh(shape, material);
        mesh.name = order === 1 ? 'mg-muzzle-flash' : 'fighter-muzzle-core';
        mesh.renderOrder = order;
        mesh.position.set(MUZZLE.x + x, MUZZLE.y, MUZZLE.z);
        mesh.visible = false;
        this.group.add(mesh);
        this.bursts.push(mesh);
      }
    };
    addBurst(0.36, 1.28, 0xff6818, 1);
    addBurst(0.14, 0.87, 0xffe6a3, 2);
    this.prop.add(mesh(blades(), SOLID), disc(1.0));
    this.prop.position.set(PROP.x, PROP.y, PROP.z);
    this.group.add(this.prop);
    // red at the left tip (+x: the nose is +z), green at the right, white at the tail, a strobe on the fin
    this.lamps.add(0xff2a1a, 4.62, WY + 0.3, 0.4).add(0x22ff55, -4.62, WY + 0.3, 0.4).add(0xffffff, 0, 0.78, -3.9)
      .add(0xffffff, 0, 2.08, -3.62, 'strobe');
    this.group.visible = false;
  }

  readonly fired = () => {
    this.burstTime = BURST_SECONDS;
    for (const mesh of this.bursts) {
      mesh.visible = true;
      mesh.scale.z = 1;
    }
  };

  draw(c: CraftView<CoreOf<'fighter'>>, { dt, alpha, night, now }: CraftFrame) {
    const f = c.core.flight, d = c.core.drawn(alpha);
    this.group.visible = true;
    this.burstTime = c.wreck ? 0 : Math.max(0, this.burstTime - dt);
    for (const mesh of this.bursts) {
      mesh.visible = this.burstTime > 0;
      mesh.scale.z = 0.7 + 0.3 * this.burstTime / BURST_SECONDS;
    }
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    // the propeller by the engine (0..1; a wreck's stands), the lamps by the night
    if (!c.wreck) this.spin += (14 + 40 * f.engine) * dt;
    this.prop.rotation.z = this.spin;
    this.lamps.update(night, now);
  }

  hide() { this.group.visible = false; this.burstTime = 0; }
}

export const show: CraftShow<'fighter'> = {
  look: () => new FighterLook(),
  name: 'Combat plane',
  icon: 'plane',
  chase: { back: 14, up: 3.5, look: 40, lag: 5, rollLag: 3.5, fov: (v) => clamp(56 + (v - 25) * 0.3, 56, 74) },
  help: ['A/D turn · W/S nose down/up · left mouse button: fire (aim with the nose: the dot) · Space/Shift throttle up and down · E out (high up: under a paraglider) · T last safe point',
    'Left thumb: sideways to turn, up/down for the nose. Fire button: the gun, aimed with the nose (the dot). Right slider: throttle.'],
};
