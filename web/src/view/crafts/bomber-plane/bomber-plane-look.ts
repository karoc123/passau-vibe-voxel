import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import { craftOf, type CoreOf } from '../../../sim/crafts';
import { Kit, Lamps, ROLES, SOLID, PANE, arch, disc, hinge, leg, levels, loft, mesh, meshes, once, onShell, panel, patches, propeller,
  superellipsoid, wheel, type Parts, type Role, type Sec, type Station } from '../air-kit';
import { orient, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A twin-engined bomber (as a He 111), ~12.5 m long, 17 m span, nose +z, its wheels GEAR.height under the flight's
// point (the fuselage's middle). Sand with brown patches over a pale blue belly, a fully glazed rounded nose for the
// bomb aimer and the two passengers, the pilot's canopy on top behind it, two engines on a mid wing, twin fins on the
// tailplane's ends, the gear down: told apart from the olive fighter, the white floatplane and the red and white jet
// by its size and outline as much as by its colours. Near the camera (within NEAR m) with its frames, seams and
// see-through glass, further out the same shape coarser, its glass painted on.

const NEAR = 90;
const SAND = 0xc9a86b, BROWN = 0x6e4c2c, BELLY = 0xa3bccb, GLASS = 0x2a4250, DARK = 0x26282b, METAL = 0x4a4d52, RED = 0xa8281f,
  INSIDE = 0x3a3f45, TYRE = 0x1c1c1c;

const LAW = craftOf('bomberPlane').tuning.law, WHEELS = LAW.GEAR!.height;
// the engines' nacelles across, the wing's height and middle along
const ENGINE_X = 3.0, WY = LAW.WING_Y, WZ = LAW.WING_Z;
const PROP = { y: WY - 0.2, z: WZ + 2.9 };

// the fuselage from the nose's glazing back (stations a metre or so apart, so that its patches have room)
const BODY: Station[] = [
  { z: 4.2, y: -0.05, w: 0.85, h: 0.86, p: 2.6 },
  { z: 3.2, y: -0.02, w: 0.87, h: 0.9, p: 2.6 },
  { z: 2.0, y: 0, w: 0.88, h: 0.92, p: 2.6 },
  { z: 0.8, y: 0.02, w: 0.88, h: 0.92, p: 2.6 },
  { z: -0.4, y: 0.04, w: 0.86, h: 0.9, p: 2.6 },
  { z: -1.6, y: 0.08, w: 0.8, h: 0.84, p: 2.6 },
  { z: -2.8, y: 0.15, w: 0.68, h: 0.72, p: 2.5 },
  { z: -4.0, y: 0.23, w: 0.54, h: 0.56, p: 2.4 },
  { z: -5.2, y: 0.32, w: 0.36, h: 0.38, p: 2.4 },
  { z: -6.5, y: 0.4, w: 0.1, h: 0.12, p: 2.4 },
];
// the nose's glazing round the bomb aimer (eyes 5.2 m forward) and the passengers (4.65 m), the pilot's canopy
const NOSE = { c: { x: 0, y: -0.05, z: 4.2 }, r: { x: 0.85, y: 0.86, z: 1.75 }, p: 2.4 };
const CANOPY = { c: { x: 0, y: 0.82, z: 2.75 }, r: { x: 0.5, y: 0.72, z: 1.0 }, p: 2.3 };
const BLISTER = { c: { x: 0, y: 0.85, z: -1.4 }, r: { x: 0.42, y: 0.5, z: 0.75 }, p: 2.2 };
const WING: [Sec, Sec] = [{ x: 0.7, y: WY, z: WZ + 1.4, chord: 2.8, t: 0.42 }, { x: 8.3, y: WY + 0.32, z: WZ + 0.4, chord: 1.3, t: 0.14 }];
const TAIL: [Sec, Sec] = [{ x: 0, y: 0.55, z: -4.75, chord: 1.6, t: 0.16 }, { x: 2.95, y: 0.6, z: -5.25, chord: 1.05, t: 0.1 }];
const NACELLE: Station[] = [
  { z: PROP.z - 0.05, y: PROP.y, w: 0.4, h: 0.4 },
  { z: PROP.z - 0.45, y: PROP.y, w: 0.56, h: 0.56 },
  { z: WZ + 1.8, y: PROP.y, w: 0.56, h: 0.56 },
  { z: WZ - 0.2, y: PROP.y - 0.05, w: 0.5, h: 0.62 },
  { z: WZ - 2.0, y: PROP.y + 0.1, w: 0.18, h: 0.2 },
];
const mirror = (s: Sec): Sec => ({ ...s, x: -s.x });
const at = (a: Sec, b: Sec, f: number): Sec => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f,
  chord: a.chord + (b.chord - a.chord) * f, t: a.t + (b.t - a.t) * f });

// sand with brown patches over the pale belly
const camo = (c: THREE.Vector3, n: THREE.Vector3) => ['solid', n.y < -0.35 ? BELLY : patches(c, 1.3) ? BROWN : SAND] as const;

function near() {
  const k: Parts = new Kit();
  // the fuselage, its front the bulkhead behind the nose's seats
  loft(k, BODY, 22, (c, n) => (n.z > 0.999 ? ['solid', INSIDE] : camo(c, n)));
  glass(k, CANOPY, 10, 16, true);
  glass(k, BLISTER, 8, 14, true);
  // the canopy's frame, the blister's, its gun
  for (const z of [2.0, 2.75, 3.4]) arch(k, CANOPY.c, CANOPY.r, CANOPY.p, z, 0, Math.PI, 8, 0.025, DARK);
  for (const sx of [-1, 1]) k.rod('solid', onShell(CANOPY.c, CANOPY.r, CANOPY.p, 1.85, sx > 0 ? 0.05 : Math.PI - 0.05), onShell(CANOPY.c, CANOPY.r, CANOPY.p, 3.6, sx > 0 ? 0.05 : Math.PI - 0.05), 0.025, 0.025, 4, DARK);
  arch(k, BLISTER.c, BLISTER.r, BLISTER.p, -1.4, 0, Math.PI, 8, 0.025, DARK);
  k.rod('solid', { x: 0, y: 1.05, z: -1.6 }, { x: 0, y: 1.05, z: -2.6 }, 0.03, 0.03, 5, METAL);
  // inside: the pilot's seat's back and the panel, the passengers' seats and the bomb aimer's pad in the nose
  k.box('solid', 0.5, 0.6, 0.1, 0, 1.0, 2.35, INSIDE, { rx: -0.15, bevel: 0.03 });
  k.box('solid', 0.8, 0.12, 0.2, 0, 1.05, 3.55, DARK, { bevel: 0.02 });
  for (const sx of [-1, 1]) k.box('solid', 0.36, 0.08, 0.4, sx * 0.38, -0.6, 4.42, INSIDE, { bevel: 0.02 });
  k.box('solid', 0.5, 0.06, 0.9, 0, -0.9, 4.75, INSIDE, { bevel: 0.02 });
  // the doors' and panels' seams, the entry hatch under the belly
  for (const z of [1.4, -2.2]) arch(k, { x: 0, y: BODY[3].y, z: 0 }, { x: 0.885, y: 0.925, z: 1e9 }, 2.6, z, -0.2, Math.PI + 0.2, 10, 0.01, DARK);
  k.box('solid', 0.5, 0.02, 0.8, 0, -0.91, -0.6, DARK);
  rest(k, 12, true);
  return k.build(ROLES);
}

function far() {
  const k: Parts = new Kit();
  loft(k, BODY.filter((_, i) => i % 2 === 0 || i === BODY.length - 1), 10, camo);
  glass(k, CANOPY, 5, 8, false);
  glass(k, BLISTER, 4, 8, false);
  rest(k, 6, false);
  return k.build(ROLES);
}

/** the nose's glazing and its frame, apart, so that the page's own bomb aimer's sight is clear of them (near: glass; far:
 * painted on, one mesh) */
function nose(fine: boolean) {
  const k: Parts = new Kit(), { c, r, p } = NOSE;
  const g = new Kit<'solid'>().hull('solid', superellipsoid(c, r, p, { z: [c.z, 9] }, fine ? 10 : 5, fine ? 20 : 10), 0).build(['solid']).solid;
  k.sorted(g, (_c, n) => (n.z < -0.999 ? null : [fine ? 'glass' : 'solid', GLASS]));
  if (fine) {
    for (const z of [4.25, 4.9, 5.45]) arch(k, c, r, p, z, 0, 2 * Math.PI, 16, 0.022, DARK);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * Math.PI, pts = [4.25, 4.6, 4.9, 5.2, 5.45, 5.7, 5.86].map((z) => onShell(c, r, p, z, a));
      for (let j = 0; j + 1 < pts.length; j++) k.rod('solid', pts[j], pts[j + 1], 0.02, 0.02, 4, DARK);
    }
  }
  return k.build(ROLES);
}

/** a glazed dome on the fuselage's top (near: glass, open under; far: painted on) */
function glass(k: Parts, s: { c: THREE.Vector3Like; r: THREE.Vector3Like; p: number }, rings: number, around: number, see: boolean) {
  const g = new Kit<'solid'>().hull('solid', superellipsoid(s.c, s.r, s.p, { y: [s.c.y, 9] }, rings, around), 0).build(['solid']).solid;
  k.sorted(g, (_c, n) => (n.y < -0.95 ? null : [see ? 'glass' : 'solid', GLASS]));
}

/** the wing and its engines, the tail, the gear (near: the seams, the finer parts) */
function rest(k: Parts, sides: number, fine: boolean) {
  const under = (top: number) => (_c: THREE.Vector3, n: THREE.Vector3) => ['solid', n.y < -0.2 ? BELLY : top] as [Role, number];
  for (const sx of [-1, 1]) {
    const w = sx > 0 ? WING : WING.map(mirror) as [Sec, Sec], t = sx > 0 ? TAIL : TAIL.map(mirror) as [Sec, Sec];
    // the wing in panels: sand, brown, sand, the red tip
    const cuts = [0, 0.3, 0.62, 0.95, 1].map((f) => at(w[0], w[1], f));
    [SAND, BROWN, SAND, RED].forEach((hex, i) => panel(k, cuts[i], cuts[i + 1], under(hex)));
    panel(k, t[0], at(t[0], t[1], 0.55), under(SAND));
    panel(k, at(t[0], t[1], 0.55), t[1], under(BROWN));
    // the fin on the tailplane's end, its top red
    const fx = sx * 2.9;
    panel(k, { x: fx, y: 0.3, z: -4.75, chord: 1.6, t: 0.14 }, { x: fx, y: 2.0, z: -5.4, chord: 1.1, t: 0.1 }, under(SAND), true);
    panel(k, { x: fx, y: 2.0, z: -5.4, chord: 1.1, t: 0.1 }, { x: fx, y: 2.4, z: -5.6, chord: 0.85, t: 0.08 }, RED, true);
    // the engine: its nacelle, the cowling dark, its exhausts and the oil cooler under it
    const ex = sx * ENGINE_X;
    loft(k, (fine ? NACELLE : NACELLE.filter((_, i) => i !== 1)).map((s) => ({ ...s, x: ex })), sides + 4,
      (c, n) => ['solid', c.z > WZ + 1.8 ? DARK : n.y < -0.35 ? BELLY : SAND]);
    // the gear: a leg out of the nacelle to the wheel, its bottom GEAR.height under the point
    const wr = 0.45, wz = WZ + 0.6;
    leg(k, { x: ex, y: PROP.y - 0.4, z: wz + 0.2 }, { x: ex, y: -WHEELS + wr, z: wz }, 0.08, METAL, 0xb8bcc2);
    wheel(k, ex, -WHEELS + wr, wz, wr, 0.3, TYRE, METAL, sides + 4);
    if (fine) {
      hinge(k, w[0], w[1], 0.74, 0.55, 0.95, DARK);
      hinge(k, w[0], w[1], 0.72, 0.12, 0.5, DARK);
      hinge(k, t[0], t[1], 0.62, 0.05, 0.95, DARK);
      for (const z of [WZ + 1.6, WZ + 1.2]) k.rod('solid', { x: ex + sx * 0.5, y: PROP.y + 0.1, z }, { x: ex + sx * 0.6, y: PROP.y + 0.08, z: z - 0.35 }, 0.05, 0.05, 5, METAL);
      k.box('solid', 0.4, 0.2, 0.6, ex, PROP.y - 0.6, WZ + 2.2, DARK, { bevel: 0.05 });
      // the brace from the leg back up into the nacelle
      k.rod('solid', { x: ex, y: -WHEELS + wr + 0.1, z: wz - 0.05 }, { x: ex, y: PROP.y - 0.4, z: wz - 0.9 }, 0.04, 0.04, 5, METAL);
    }
  }
  // the tail wheel under the tail
  leg(k, { x: 0, y: 0.05, z: -5.4 }, { x: 0, y: -0.25, z: -5.55 }, 0.04, METAL, 0xb8bcc2);
  wheel(k, 0, -0.25, -5.55, 0.16, 0.1, TYRE, METAL, sides);
  // the aerial mast on the back, its wire to the fin
  k.rod('solid', { x: 0, y: 0.85, z: 0.2 }, { x: 0, y: 1.35, z: 0.05 }, 0.02, 0.015, 4, DARK);
  if (fine) k.rod('solid', { x: 0, y: 1.35, z: 0.05 }, { x: 2.9, y: 2.3, z: -5.0 }, 0.006, 0.006, 3, DARK);
}

const geometry = once(() => ({ near: near(), far: far(), nose: nose(true), farNose: nose(false) }));
const blades = once(() => {
  const k: Parts = new Kit();
  propeller(k, { blades: 3, r: 1.3, chord: 0.24, hex: DARK, tip: 0xd8c040, tipLen: 0.1, spinner: RED, hub: 0.2, nose: 0.5 });
  return k.build(['solid']).solid;
});

class BomberPlaneLook implements CraftLook<'bomberPlane'> {
  readonly group = new THREE.Group();
  private readonly props: THREE.Group[] = [];
  private readonly lamps = new Lamps(this.group, 0.14);
  // the nose's glazing in both levels: left out for the page's bomb aimer, its faces a hand's breadth from the eye
  // would cross the sight's view
  private readonly noses: THREE.Object3D[];
  private spin = 0;
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const g = geometry(), near = meshes(g.near), far = meshes(g.far);
    this.noses = [meshes(g.nose, PANE), meshes(g.farNose)];
    near.add(this.noses[0]);
    far.add(this.noses[1]);
    this.group.add(levels(near, far, NEAR));
    for (const x of [ENGINE_X, -ENGINE_X]) {
      const prop = new THREE.Group();
      prop.add(mesh(blades(), SOLID), disc(1.3));
      prop.position.set(x, PROP.y, PROP.z);
      if (x < 0) prop.scale.x = -1;
      this.props.push(prop);
      this.group.add(prop);
    }
    // red at the left tip (+x: the nose is +z), green at the right, white at the tail, a strobe on a fin
    this.lamps.add(0xff2a1a, 8.38, WY + 0.32, WZ - 0.1).add(0x22ff55, -8.38, WY + 0.32, WZ - 0.1).add(0xffffff, 0, 0.4, -6.56)
      .add(0xffffff, 2.9, 2.52, -5.95, 'strobe');
    this.group.visible = false;
  }

  draw(c: CraftView<CoreOf<'bomberPlane'>>, { dt, alpha, night, now, mount }: CraftFrame) {
    const f = c.core.flight, d = c.core.drawn(alpha);
    this.group.visible = true;
    for (const n of this.noses) n.visible = !mount;
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    // the propellers by the engines (0..1; a wreck's stand), turning opposite ways; the lamps by the night
    if (!c.wreck) this.spin += (12 + 36 * f.engine) * dt;
    this.props[0].rotation.z = this.spin;
    this.props[1].rotation.z = -this.spin;
    this.lamps.update(night, now);
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'bomberPlane'> = {
  look: () => new BomberPlaneLook(),
  name: 'Bomber plane',
  icon: 'plane',
  chase: { back: 22, up: 6, look: 40, lag: 3, rollLag: 2.5, fov: (v) => clamp(58 + (v - 30) * 0.3, 58, 72) },
  help: ['A/D turn · W/S nose down/up · Space/Shift throttle up and down · C to the bomb sight (another player can take it) · E out (high up: under a paraglider) · T last safe point',
    'Left thumb: sideways to turn, up/down for the nose. Right slider: throttle. The bomb sight is the second seat.'],
};
