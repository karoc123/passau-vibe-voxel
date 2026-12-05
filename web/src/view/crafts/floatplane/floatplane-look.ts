import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import type { CoreOf } from '../../../sim/crafts';
import { PLANE } from '../../../sim/craft/plane-flight';
import { Kit, Lamps, ROLES, SOLID, disc, hinge, levels, loft, mesh, meshes, once, panel, propeller, ring, type Parts, type Sec, type Station } from '../air-kit';
import { orient, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A high-wing four-seater on floats (as a Cessna 172 on floats), 7 m long, 9 m span, nose +z, the floats' bottoms
// FLOAT_H under the flight's point. White with a blue cheat line, its cabin a box with rounded corners glazed all
// round between the sill and the roof, the wing on the roof on two struts a side. Near the camera (within NEAR m) with
// its door seams, frames, seats and see-through windows, further out the same shape coarser, its glass painted on;
// the propeller turning with a faint disc.

const NEAR = 70;
const WHITE = 0xf2f2ee, BLUE = 0x1f4f9a, GLASS = 0x2a4250, DARK = 0x2a2c30, FLOAT = 0xd8d8d2, RED = 0xb02a22, METAL = 0x6a6f76,
  INSIDE = 0x3a3f45;
const FLOAT_H = PLANE.FLOAT_H;
const PROP = { x: 0, y: 0.55, z: 3.0 };

// the fuselage from the cowling back; the cabin from the firewall (FRONT) to the seats' backs (BACK), glazed between
// SILL and ROOF round the pilot's eyes (0.95 up)
const SILL = 0.62, ROOF = 1.15, FRONT = 2.05, SCREEN = 1.5, BACK = -0.35;
const CABIN = { y: 0.58, w: 0.58, h: 0.63, p: 4 };
const NOSE: Station[] = [
  { z: 2.95, y: 0.52, w: 0.36, h: 0.33, p: 3 },
  { z: 2.6, y: 0.46, w: 0.52, h: 0.44, p: 3.4 },
  { z: FRONT, y: 0.5, w: 0.57, h: 0.5, p: 4 },
];
const ROOM: Station[] = [{ z: FRONT, ...CABIN }, { z: SCREEN, ...CABIN }, { z: BACK, ...CABIN }];
const REAR: Station[] = [
  { z: BACK, ...CABIN },
  { z: -1.2, y: 0.66, w: 0.45, h: 0.48, p: 3.4 },
  { z: -2.6, y: 0.8, w: 0.22, h: 0.27, p: 3 },
  { z: -3.5, y: 0.86, w: 0.07, h: 0.11, p: 3 },
];
// a float from its upturned bow back, its bottom FLOAT_H under the point
const PONTOON: Station[] = [
  { z: 3.75, y: -1.12, w: 0.05, h: 0.05 },
  { z: 3.2, y: -1.25, w: 0.2, h: 0.18 },
  { z: 2.4, y: -FLOAT_H + 0.21, w: 0.24, h: 0.21, p: 2.8 },
  { z: 0.2, y: -FLOAT_H + 0.21, w: 0.24, h: 0.21, p: 2.8 },
  { z: -1.6, y: -FLOAT_H + 0.24, w: 0.2, h: 0.18 },
  { z: -2.4, y: -1.3, w: 0.08, h: 0.1 },
];
const WING: [Sec, Sec] = [{ x: 0, y: 1.3, z: 1.62, chord: 1.45, t: 0.16 }, { x: 4.45, y: 1.45, z: 1.55, chord: 1.25, t: 0.1 }];
const TAIL: [Sec, Sec] = [{ x: 0.1, y: 0.84, z: -2.55, chord: 0.9, t: 0.08 }, { x: 1.5, y: 0.87, z: -2.95, chord: 0.6, t: 0.05 }];
const FIN: [Sec, Sec] = [{ x: 0, y: 0.95, z: -2.2, chord: 1.3, t: 0.1 }, { x: 0, y: 2.15, z: -3.2, chord: 0.66, t: 0.06 }];
const mirror = (s: Sec): Sec => ({ ...s, x: -s.x });
const at = (a: Sec, b: Sec, f: number): Sec => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f,
  chord: a.chord + (b.chord - a.chord) * f, t: a.t + (b.t - a.t) * f });

// white, the blue cheat line along the sides, the cowling's underside grey
const paint = (c: THREE.Vector3, n: THREE.Vector3) => ['solid', Math.abs(n.x) > 0.4 && c.y > 0.18 && c.y < 0.34 ? BLUE : WHITE] as const;

function near() {
  const k: Parts = new Kit();
  // the cowling, its back the panel seen through the windscreen; the cabin's sides under the sill, the floor and the
  // ceiling seen from inside; the rear, its front the wall behind the seats
  loft(k, NOSE, 20, (c, n) => (n.z < -0.999 ? ['solid', DARK] : paint(c, n)));
  loft(k, ROOM, 20, (c, n) => (Math.abs(n.z) > 0.999 ? null : n.y > 0.999 ? ['solid', INSIDE] : paint(c, n)), [-1, SILL]);
  loft(k, ROOM.slice(1), 20, (c, n) => (n.y < -0.999 ? ['solid', INSIDE] : n.z > 0.999 ? ['solid', WHITE] : paint(c, n)), [ROOF, 3]);
  loft(k, REAR, 20, (c, n) => (n.z > 0.999 ? ['solid', INSIDE] : paint(c, n)));
  // the glass: the windscreen sloping from the cowling up to the roof, the side windows back to the seats
  k.sorted(new Kit<'glass'>().hull('glass', [...ring(ROOM[0], 20, [SILL, 0.98]), ...ring(ROOM[1], 20, [SILL, ROOF]), ...ring(ROOM[2], 20, [SILL, ROOF])], 0)
    .build(['glass']).glass, (_c, n) => (Math.abs(n.y) > 0.999 || n.z < -0.999 ? null : ['glass', GLASS]));
  // the frame: the windscreen's posts, the doors' posts, the doors' seams and handles below the windows
  for (const sx of [-1, 1]) {
    k.rod('solid', { x: sx * 0.57, y: SILL, z: FRONT - 0.02 }, { x: sx * 0.58, y: ROOF, z: SCREEN }, 0.03, 0.03, 4, WHITE);
    k.box('solid', 0.03, ROOF - SILL, 0.1, sx * 0.575, (SILL + ROOF) / 2, 0.75, WHITE);
    for (const z of [1.9, 0.72, BACK + 0.05]) k.box('solid', 0.012, 0.5, 0.015, sx * 0.585, 0.33, z, DARK);
    k.box('solid', 0.012, 0.03, 0.14, sx * 0.59, 0.5, 0.95, METAL);
    k.box('solid', 0.25, 0.04, 0.12, sx * 0.72, -0.08, 1.2, METAL);
  }
  // inside: the panel's coaming, the front seats' backs, the yokes
  k.box('solid', 1.0, 0.08, 0.26, 0, 0.88, 1.92, DARK, { bevel: 0.02 });
  for (const x of [-0.25, 0.25]) {
    k.box('solid', 0.4, 0.55, 0.08, x, 0.85, 0.95, INSIDE, { rx: -0.18, bevel: 0.03 });
    k.rod('solid', { x, y: 0.74, z: 1.9 }, { x, y: 0.72, z: 1.65 }, 0.02, 0.02, 4, DARK);
  }
  rest(k, 12, true);
  return k.build(ROLES);
}

function far() {
  const k: Parts = new Kit();
  // the cabin in three slices, so that the windows' edges run along the sill and the roof (a face across one would
  // be split along its diagonal, half glass and half white)
  const cut = (n: THREE.Vector3) => Math.abs(n.y) > 0.999;
  loft(k, NOSE, 10, paint);
  loft(k, [ROOM[0], ROOM[2]], 10, (c, n) => (cut(n) ? null : paint(c, n)), [-1, SILL]);
  loft(k, [ROOM[0], ROOM[2]], 10, (_c, n) => (cut(n) ? null : ['solid', GLASS]), [SILL, ROOF]);
  loft(k, [ROOM[0], ROOM[2]], 10, (c, n) => (cut(n) ? null : paint(c, n)), [ROOF, 3]);
  loft(k, REAR.filter((_, i) => i !== 1), 10, paint);
  rest(k, 6, false);
  return k.build(ROLES);
}

/** the wing on its struts, the tail, the floats on theirs (near: the seams, the cowling's details) */
function rest(k: Parts, sides: number, fine: boolean) {
  for (const sx of [-1, 1]) {
    const w = sx > 0 ? WING : WING.map(mirror) as [Sec, Sec], t = sx > 0 ? TAIL : TAIL.map(mirror) as [Sec, Sec], cut = at(w[0], w[1], 0.95);
    panel(k, w[0], cut, WHITE);
    panel(k, cut, w[1], RED);
    panel(k, t[0], t[1], WHITE);
    // the struts from the cabin's floor out to the wing, the pontoon's struts
    for (const [z0, z1] of [[1.35, 1.35], [0.45, 0.6]]) k.rod('solid', { x: sx * 0.57, y: 0.12, z: z0 }, { x: sx * 2.6, y: 1.25, z: z1 }, 0.035, 0.035, 4, METAL);
    for (const z of [1.5, -0.6]) k.rod('solid', { x: sx * 1.15, y: -1.2, z }, { x: sx * 0.45, y: 0.0, z: z + 0.1 }, 0.035, 0.035, 4, DARK);
    loft(k, PONTOON.filter((_, i) => fine || i !== 4).map((s) => ({ ...s, x: sx * 1.15 })), sides + 2, (c, n) => ['solid', n.y < -0.3 && c.z < 3.1 ? DARK : FLOAT] as const);
    if (fine) {
      hinge(k, w[0], w[1], 0.74, 0.55, 0.92, DARK);
      hinge(k, w[0], w[1], 0.74, 0.1, 0.5, DARK);
      hinge(k, t[0], t[1], 0.6, 0.05, 0.95, DARK);
      // the cowling's air intakes beside the spinner, a cleat on the float
      k.box('solid', 0.18, 0.12, 0.03, sx * 0.2, 0.35, 2.94, DARK);
      k.box('solid', 0.06, 0.05, 0.12, sx * 1.15, -1.17, 2.8, METAL);
    }
  }
  // the spreader between the floats' struts
  k.rod('solid', { x: -1.0, y: -1.0, z: 1.5 }, { x: 1.0, y: -1.0, z: 1.5 }, 0.025, 0.025, 4, DARK);
  panel(k, FIN[0], FIN[1], (c) => ['solid', c.y > 1.85 ? BLUE : WHITE] as const, true);
  if (fine) {
    hinge(k, FIN[0], FIN[1], 0.6, 0.05, 0.9, DARK, false);
    // the exhaust under the cowling, the antenna on the roof
    k.rod('solid', { x: 0.2, y: 0.08, z: 2.3 }, { x: 0.22, y: 0.0, z: 2.0 }, 0.035, 0.035, 5, METAL);
    k.rod('solid', { x: 0, y: 1.2, z: -0.6 }, { x: 0, y: 1.55, z: -0.85 }, 0.01, 0.01, 3, DARK);
  }
}

const geometry = once(() => ({ near: near(), far: far() }));
const blades = once(() => {
  const k: Parts = new Kit();
  propeller(k, { blades: 2, r: 0.95, chord: 0.17, hex: DARK, tip: RED, tipLen: 0.08, spinner: WHITE, hub: 0.13, nose: 0.32 });
  return k.build(['solid']).solid;
});

class FloatplaneLook implements CraftLook<'floatplane'> {
  readonly group = new THREE.Group();
  private readonly prop = new THREE.Group();
  private readonly lamps = new Lamps(this.group, 0.12);
  private spin = 0;
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const g = geometry();
    this.group.add(levels(meshes(g.near), meshes(g.far), NEAR));
    this.prop.add(mesh(blades(), SOLID), disc(0.95));
    this.prop.position.set(PROP.x, PROP.y, PROP.z);
    this.group.add(this.prop);
    // red at the left tip (+x: the nose is +z), green at the right, white at the tail, a strobe on the fin
    this.lamps.add(0xff2a1a, 4.48, 1.45, 0.9).add(0x22ff55, -4.48, 1.45, 0.9).add(0xffffff, 0, 0.86, -3.58)
      .add(0xffffff, 0, 2.22, -3.55, 'strobe');
    this.group.visible = false;
  }

  draw(c: CraftView<CoreOf<'floatplane'>>, { dt, alpha, night, now }: CraftFrame) {
    const f = c.core.flight, d = c.core.drawn(alpha);
    this.group.visible = true;
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    // the propeller by the engine (0..1; a wreck's stands), the lamps by the night
    if (!c.wreck) this.spin += (14 + 40 * f.engine) * dt;
    this.prop.rotation.z = this.spin;
    this.lamps.update(night, now);
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'floatplane'> = {
  look: () => new FloatplaneLook(),
  name: 'Plane',
  icon: 'plane',
  chase: { back: 14, up: 4, look: 30, lag: 4, rollLag: 3, fov: (v) => clamp(56 + (v - 25) * 0.33, 56, 74) },
  help: ['A/D turn · W/S nose down/up · Space/Shift throttle up and down · E out (high up: under a paraglider) · T last safe point',
    'Left thumb: sideways to turn, up/down for the nose. Right slider: throttle.'],
};
