import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import { craftOf, type CoreOf } from '../../../sim/crafts';
import { Kit, ROLES, SOLID, levels, loft, mesh, meshes, once, panel, wheel, type Parts, type Sec, type Station } from '../air-kit';
import { orient, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A single-seat sailplane (as an ASW 28), nose +z, its wheel GEAR.height under the flight's point: a slim white pod
// under a long canopy, the shoulder wing out to WING_X with a little dihedral and red tips, the boom thinning back to
// a T-tail, one wheel under the wing and a skid under the nose. Near the camera with its seat, panel and see-through
// canopy, further out the same shape coarser, its canopy painted on.

const LAW = craftOf('glider').tuning.law, WHEELS = LAW.GEAR!.height;
const WHITE = 0xf4f4f0, RED = 0xd23a2c, DARK = 0x30363c, METAL = 0xa2acb0, INSIDE = 0x3a3f45, GLASS = 0x2a4250, TYRE = 0x1c1c1c;
const WHEEL = { z: 0.05, r: 0.19 };

// the pod from the nose back to the boom's end; its top round the canopy cut away (the canopy's own hull)
const POD: Station[] = [
  { z: 2.55, y: -0.1, w: 0.05, h: 0.05 },
  { z: 2.35, y: -0.1, w: 0.2, h: 0.2, p: 2.2 },
  { z: 1.8, y: -0.08, w: 0.3, h: 0.33, p: 2.3 },
  { z: 0.9, y: -0.04, w: 0.32, h: 0.38, p: 2.4 },
  { z: 0.1, y: 0, w: 0.28, h: 0.36, p: 2.4 },
  { z: -0.8, y: 0.06, w: 0.18, h: 0.24, p: 2.2 },
  { z: -2.4, y: 0.12, w: 0.1, h: 0.13 },
  { z: -4.1, y: 0.16, w: 0.07, h: 0.1 },
];
const COCKPIT = 0.22; // (the pod's top cut under the canopy)
// the wing: its root over the pod, a kink at 60 % of the span, the tip; the leading edge at WING_Z + half the root chord
const LE = LAW.WING_Z + 0.4, DIHEDRAL = 0.045;
const wingAt = (x: number, chord: number, t: number): Sec => ({ x, y: LAW.WING_Y + x * DIHEDRAL, z: LE - (0.8 - chord) * 0.25, chord, t });
const ROOT = wingAt(0, 0.8, 0.12), KINK = wingAt(LAW.WING_X * 0.6, 0.62, 0.09), TIP = wingAt(LAW.WING_X - 0.4, 0.4, 0.05), END = wingAt(LAW.WING_X, 0.3, 0.04);
const FIN: [Sec, Sec] = [{ x: 0, y: 0.15, z: -3.35, chord: 0.85, t: 0.08 }, { x: 0, y: 1.25, z: -3.85, chord: 0.5, t: 0.05 }];
const STAB: [Sec, Sec] = [{ x: 0, y: 1.27, z: -3.8, chord: 0.5, t: 0.05 }, { x: 1.4, y: 1.27, z: -3.95, chord: 0.3, t: 0.03 }];

const mirror = (s: Sec): Sec => ({ ...s, x: -s.x });

function build(fine: boolean) {
  const k: Parts = new Kit(), around = fine ? 18 : 8;
  // the pod, its cockpit open under the canopy (z 0.4 .. 2), dark inside
  loft(k, POD, around, (c, n) => (n.y > 0.999 && c.z > 0.3 && c.z < 2.1 ? ['solid', INSIDE] : ['solid', WHITE]), undefined);
  // the canopy: a long bubble over the cockpit
  k.hull(fine ? 'glass' : 'solid', [-1, 1].flatMap((sx) => [
    { x: sx * 0.24, y: COCKPIT, z: 2.05 }, { x: sx * 0.29, y: COCKPIT, z: 1.2 }, { x: sx * 0.25, y: COCKPIT, z: 0.35 },
    { x: sx * 0.12, y: 0.52, z: 1.6 }, { x: sx * 0.16, y: 0.58, z: 0.95 }, { x: sx * 0.1, y: 0.44, z: 0.4 }]), GLASS);
  // the wings: white panels to the kink and on, the last of each tip red
  for (const f of [(s: Sec) => s, mirror]) {
    panel(k, f(ROOT), f(KINK), WHITE);
    panel(k, f(KINK), f(TIP), WHITE);
    panel(k, f(TIP), f(END), RED);
  }
  // the T-tail: the fin, its red rudder's top, the stabiliser on it
  const band = { x: 0, y: 1.0, z: -3.74, chord: 0.58, t: 0.055 };
  panel(k, FIN[0], band, WHITE, true);
  panel(k, band, FIN[1], RED, true);
  panel(k, STAB[0], STAB[1], WHITE);
  panel(k, mirror(STAB[0]), mirror(STAB[1]), WHITE);
  // the wheel's fairing and the nose's skid
  k.box('solid', 0.16, 0.18, 0.7, 0, -0.38, WHEEL.z, WHITE, { bevel: fine ? 0.05 : 0 });
  k.box('solid', 0.08, 0.06, 0.6, 0, -0.44, 1.75, DARK, { rx: -0.08 });
  if (fine) {
    // inside: the reclined seat, the panel's hood, the stick
    k.box('solid', 0.4, 0.08, 0.7, 0, -0.26, 1.15, DARK, { bevel: 0.02 });
    k.box('solid', 0.4, 0.55, 0.08, 0, -0.02, 0.62, DARK, { rx: -0.6, bevel: 0.02 });
    k.box('solid', 0.46, 0.14, 0.22, 0, 0.16, 1.9, DARK, { rx: -0.3, bevel: 0.02 });
    k.rod('solid', { x: 0, y: -0.3, z: 1.55 }, { x: 0, y: -0.02, z: 1.5 }, 0.015, 0.015, 4, METAL);
    // the registration's stripe along the boom, the tow hook's nose, the wing's spoilers' seams
    for (const sx of [-1, 1]) k.box('solid', 0.012, 0.05, 1.6, sx * 0.13, 0.13, -2.2, RED);
    k.box('solid', 0.05, 0.05, 0.05, 0, -0.18, 2.5, METAL);
    for (const sx of [-1, 1]) k.box('solid', 1.4, 0.01, 0.03, sx * 1.6, LAW.WING_Y + 1.6 * DIHEDRAL + 0.065, LE - 0.38, METAL);
  }
  return k.build(ROLES);
}

const geometry = once(() => ({ near: build(true), far: build(false) }));
const tyre = once(() => {
  const t: Parts = new Kit();
  wheel(t, 0, 0, 0, WHEEL.r, 0.1, TYRE, METAL, 12);
  return t.build(['solid']).solid;
});

class GliderLook implements CraftLook<'glider'> {
  readonly group = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const g = geometry();
    this.group.add(levels(meshes(g.near), meshes(g.far), 'glider'));
    this.wheel.position.set(0, WHEEL.r - WHEELS, WHEEL.z);
    this.wheel.add(mesh(tyre(), SOLID));
    this.group.add(this.wheel);
    this.hide();
  }

  draw(c: CraftView<CoreOf<'glider'>>, { dt, alpha }: CraftFrame) {
    const f = c.core.flight, d = c.core.drawn(alpha);
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    if (f.state === 'ground') this.wheel.rotation.x += (f.v * dt) / WHEEL.r;
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'glider'> = {
  look: () => new GliderLook(),
  name: 'Glider',
  icon: 'plane',
  chase: { back: 13, up: 3.2, look: 16, lag: 3, rollLag: 2.5, fov: (v) => clamp(55 + (v - 20) * 0.3, 55, 64) },
  help: ['Space winch up (at the stand) · A/D bank · W/S nose down/up · circle where the air rises (fields, villages) · E out · T last safe point · Shift lets go of the winch',
    'Raise the right slider at the stand to be winched up. Left thumb: sideways to bank, up/down for the nose. Circle tightly where the climb shows: over fields and villages the air rises, over woods and water it sinks.'],
};
