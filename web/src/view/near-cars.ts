import * as THREE from 'three';

import type { VehicleId } from '../sim/contract/ids';
import { PALETTE } from '../sim/vehicles';
import { Kit } from './kit';

// The traffic's finer looks, drawn instead of a type's boxes (sim/vehicles.ts model) near the camera: within NEAR_R m,
// at most NEAR_CARS of a type at once (the rest keep the boxes). The same size as the boxes (its roof as high: a
// walker stands on the boxes' top), its wheels where the physics has them. Opened (a player in it): the panes see-through
// and the cabin's inside drawn.

/** m from the camera within which a type with a finer look is drawn with it (on every device: a car's triangles grow
 * with the cars near, not with the traffic) */
export const NEAR_R = 45;
export const NEAR_CARS = 40;

type Role = 'body' | 'dark' | 'head' | 'tail' | 'pane';
const ROLES: readonly Role[] = ['body', 'dark', 'head', 'tail', 'pane'];

const TYRE = 0x1b1b1d, TRIM = 0x202124, GLASS = new THREE.Color(PALETTE.glass).getHex(), SILVER = 0xb9bec4, RIM = 0x34373c;
const PLATE = 0xe9e7df, AMBER = 0xd9822b, INSIDE = 0x2b2d31, MIRROR = 0x55606a;

/** the traffic's car (4.4 x 1.8 x 1.67 m): a compact hatchback */
function car(open: boolean): Record<Role, THREE.BufferGeometry> {
  const k = new Kit<Role>(), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.35, -1.3], WR = 0.31, ARCH = 0.42, SILL = 0.24, BELT = 1.0;
  // ---- the body under the belt: its side's outline (z, y) with the wheel arches, across the car, its edges bevelled
  const s = new THREE.Shape(), arch = (zc: number) => {
    for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 - i / 8); s.lineTo(zc + ARCH * Math.cos(a), WR + ARCH * Math.sin(a)); }
    s.lineTo(zc + ARCH, SILL);
  };
  s.moveTo(-2.12, 0.3);
  s.lineTo(WHEELS[1] - ARCH, SILL);
  arch(WHEELS[1]);
  s.lineTo(WHEELS[0] - ARCH, SILL);
  arch(WHEELS[0]);
  s.lineTo(2.12, 0.3); s.lineTo(2.2, 0.42); s.lineTo(2.2, 0.72); s.lineTo(2.12, 0.84);
  s.lineTo(0.95, BELT); s.lineTo(-2.0, BELT); s.lineTo(-2.18, 0.96); s.lineTo(-2.2, 0.5);
  const B = 0.06, body = new THREE.ExtrudeGeometry(s, { depth: 1.8 - 2 * B, bevelEnabled: true, bevelThickness: B, bevelSize: B, bevelOffset: -B, bevelSegments: 1, curveSegments: 1 });
  body.rotateY(-Math.PI / 2).translate((1.8 - 2 * B) / 2, 0, 0);
  // (the arches' insides and the floor dark)
  k.sorted(body, (c, n) => (n.y < -0.9 || WHEELS.some((w) => Math.hypot(c.z - w, c.y - WR) < ARCH + 0.02 && Math.abs(n.x) < 0.5) ? ['dark', TRIM] : ['body', 0xffffff]));

  // ---- the cabin over the belt: its sides lean in, its pillars round the panes, the roof
  const side = (y: number) => 0.84 - (y - BELT) * 0.2;
  const aEdge = (y: number) => 0.95 - (y - BELT) / 0.6 * 0.83, cEdge = (y: number) => -1.98 + (y - BELT) / 0.6 * 0.48;
  const cFront = (y: number) => -1.45 + (y - BELT) / 0.6 * 0.1;
  const TOP = 1.6, Y0 = 1.0, Y1 = TOP;
  for (const sx of [-1, 1]) {
    const P = (x: number, y: number, z: number) => ({ x: sx * x, y, z });
    // (a pillar: its z span at the foot and the head, from the side's face 7 cm in)
    const pillar = (role: Role, hex: number, z: (y: number) => [number, number]) =>
      k.hull(role, [Y0, Y1].flatMap((y) => z(y).flatMap((zz) => [P(side(y), y, zz), P(side(y) - 0.07, y, zz)])), hex);
    pillar('body', 0xffffff, (y) => [aEdge(y) - 0.09, aEdge(y)]);
    pillar('dark', TRIM, () => [-0.42, -0.32]);
    pillar('body', 0xffffff, (y) => [cEdge(y), cFront(y)]);
    // the side panes, a hair inside the pillars' faces
    const pane = (z: (y: number) => [number, number]) =>
      k.hull(glass, [Y0 + 0.02, Y1 - 0.025].flatMap((y) => z(y).flatMap((zz) => [P(side(y) - 0.015, y, zz), P(side(y) - 0.025, y, zz)])), GLASS);
    pane((y) => [-0.32, aEdge(y) - 0.09]);
    pane((y) => [cFront(y), -0.42]);
    // the window line's trim, the mirror on its arm and its glass, the door handles, the sill
    k.box('dark', 0.012, 0.03, 2.9, sx * (side(BELT) + 0.006), BELT + 0.015, -0.5, TRIM);
    k.hull('body', [P(0.84, 1.02, 0.72), P(0.84, 1.13, 0.74), P(0.84, 1.02, 0.86), P(0.84, 1.13, 0.86),
      P(1.04, 1.04, 0.74), P(1.04, 1.16, 0.75), P(1.03, 1.04, 0.84), P(1.03, 1.16, 0.84)], 0xffffff);
    k.box('dark', 0.11, 0.1, 0.008, sx * 0.96, 1.1, 0.712, MIRROR);
    for (const z of [0.35, -0.72]) k.box('dark', 0.02, 0.03, 0.14, sx * 0.905, 0.9, z, TRIM);
    k.box('dark', 0.012, 0.08, 1.8, sx * 0.905, 0.28, 0.025, TRIM);
    // the doors' seams
    for (const [z, y0] of [[0.93, 0.3], [-0.37, 0.3], [-1.25, 0.75]]) k.box('dark', 0.008, BELT - y0, 0.012, sx * 0.903, (BELT + y0) / 2, z, TRIM);
    // the lamps: the head lamps, the indicators under them, the tail lamps round the corner
    k.box('head', 0.36, 0.12, 0.016, sx * 0.6, 0.665, 2.205, 0xffffff);
    k.box('dark', 0.12, 0.05, 0.016, sx * 0.72, 0.47, 2.205, AMBER);
    k.box('tail', 0.34, 0.15, 0.016, sx * 0.67, 0.86, -2.205, 0xffffff);
    k.box('tail', 0.016, 0.15, 0.12, sx * 0.905, 0.86, -2.1, 0xffffff);
    // the wheels: the tyre, the rim's ring, its dark face, five spokes and the hub
    for (const z of WHEELS) {
      k.disc('dark', WR, 0.22, sx * 0.8, WR, z, 14, TYRE);
      const face = (r: number, x: number, sides: number, hex: number) =>
        k.add('dark', new THREE.CircleGeometry(r, sides).rotateY(sx * Math.PI / 2).translate(sx * x, WR, z), hex);
      face(0.21, 0.914, 12, SILVER);
      face(0.17, 0.918, 12, RIM);
      for (let i = 0; i < 5; i++) {
        k.add('dark', new THREE.PlaneGeometry(0.045, 0.17).translate(0, 0.085, 0).rotateZ((i / 5) * 2 * Math.PI)
          .rotateY(sx * Math.PI / 2).translate(sx * 0.922, WR, z), SILVER);
      }
      face(0.055, 0.926, 8, SILVER);
    }
  }
  // the roof, the windscreen and the rear window between the pillars
  const roof = [];
  for (const [y, inX] of [[TOP - 0.02, 0], [TOP + 0.06, 0.05]] as const) {
    for (const sx of [-1, 1]) for (const z of [aEdge(TOP) - 0.02 - inX, cEdge(TOP) + inX]) roof.push({ x: sx * (side(TOP) - inX), y, z });
  }
  k.hull('body', roof, 0xffffff);
  const screen = (edge: (y: number) => number, inset: number, x0: number) => k.hull(glass, [Y0 + 0.01, Y1 - 0.01].flatMap((y) =>
    [-1, 1].flatMap((sx) => [{ x: sx * (side(y) - x0), y, z: edge(y) - inset }, { x: sx * (side(y) - x0), y, z: edge(y) - inset * 2 }])), GLASS);
  screen(aEdge, 0.012, 0.04);
  screen(cEdge, -0.012, 0.05);
  k.box('tail', 0.4, 0.03, 0.04, 0, TOP - 0.03, cEdge(TOP) - 0.01, 0xffffff);
  // ---- the front and the back: the grille, the intake, the plates, the diffuser
  k.box('dark', 0.72, 0.15, 0.016, 0, 0.63, 2.205, TRIM);
  k.box('dark', 1.1, 0.12, 0.016, 0, 0.355, 2.168, TRIM, { rx: 0.59 });
  k.box('dark', 0.52, 0.11, 0.02, 0, 0.49, 2.21, PLATE);
  k.box('dark', 0.52, 0.11, 0.02, 0, 0.6, -2.21, PLATE);
  k.box('dark', 1.5, 0.2, 0.016, 0, 0.397, -2.167, TRIM, { rx: -0.38 });
  // ---- inside (seen only through the opened panes): the floor at the belt, the dashboard, the wheel, the seats' backs
  if (open) {
    k.box('dark', 1.6, 0.006, 2.85, 0, BELT + 0.003, -0.5, INSIDE);
    k.hull('dark', [-1, 1].flatMap((sx) => [{ x: sx * 0.78, y: BELT, z: 0.92 }, { x: sx * 0.78, y: BELT, z: 0.5 }, { x: sx * 0.78, y: 1.14, z: 0.7 },
      { x: sx * 0.78, y: 1.12, z: 0.55 }]), INSIDE);
    k.box('dark', 0.34, 0.34, 0.03, 0.4, 1.18, 0.5, TRIM, { rx: -0.45 });
    for (const x of [-0.4, 0.4]) k.box('dark', 0.46, 0.42, 0.1, x, BELT + 0.21, -0.2, INSIDE, { rx: -0.15, bevel: 0.03 });
    k.box('dark', 1.4, 0.32, 0.1, 0, BELT + 0.16, -1.25, INSIDE, { rx: -0.15, bevel: 0.03 });
  }
  // (the ends narrowed in plan: rounded corners)
  return k.build(ROLES, (p) => { const e = Math.max(0, Math.abs(p.z) - 1.75) / 0.45; p.x *= 1 - 0.07 * e * e; });
}

export const NEAR_LOOKS: Partial<Record<VehicleId, (open: boolean) => Record<Role, THREE.BufferGeometry>>> = { car };
