import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { CRAFT_SCALE } from '../../../sim/craft/craft-motion';
import { Kit, superellipsoid } from '../../kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';
// (scaled as its model is)
const S = CRAFT_SCALE.helicopter;

// A light twin (as an H135/H145): 12 m rotor, 10.1 m fuselage with the tail, 3.7 m to the rotor hub, written at a base
// size (10 / 8.4 / 3.1) and drawn CRAFT_SCALE times that, as its collision probes are; the origin over the skids,
// their feet SPAWN_HEIGHT under it. A rounded cabin (a superellipsoid cut into its belly, its body, its glass and its
// roof), the cowling and the engine on it, a tapered boom, a swept fin. Near the camera (within NEAR m) with its doors'
// seams, lamps, seats and see-through glass, further out the same shape coarser, its glass painted on: one mesh.

const NEAR = 70;
const PAINT = 0xb8262a, WHITE = 0xebe7de, DARK = 0x262c31, METAL = 0x5b666d, GLASS = 0x2a4250, INSIDE = 0x34393f;
const RED = 0xff2a1a, GREEN = 0x22e05a, LAMP = 0xfff2d0;

const PANE = new THREE.MeshStandardMaterial({ color: 0x2a4250, roughness: 0.15, transparent: true, opacity: 0.35, depthWrite: false });
const SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 });

class HelicopterLook implements CraftLook<'helicopter'> {
  readonly group = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly tailRotor = new THREE.Group();

  constructor() {
    this.group.scale.setScalar(CRAFT_SCALE.helicopter);
    this.group.visible = false;
    const lod = new THREE.LOD();
    lod.addLevel(near(), 0);
    lod.addLevel(far(), NEAR, 0.1);
    this.rotor.position.y = 2.0;
    this.rotor.add(mesh(rotor(), SOLID));
    this.tailRotor.position.set(0.16, 1.35, -5.9);
    this.tailRotor.add(mesh(tailRotor(), SOLID));
    this.group.add(lod, this.rotor, this.tailRotor);
  }

  draw(c: CraftView<CoreOf<'helicopter'>>, { dt, alpha }: CraftFrame) {
    const core = c.core;
    placeYXZ(this.group, core.drawn(alpha));
    this.group.visible = true;
    // still on the skids of one left and on a wreck; idling under a pilot on them
    const spin = c.wreck ? 0 : core.motion.grounded ? (c.pilot === null ? 0 : 9) : 24;
    this.rotor.rotation.y = (this.rotor.rotation.y + spin * dt) % (2 * Math.PI);
    this.tailRotor.rotation.x = (this.tailRotor.rotation.x + 4 * spin * dt) % (2 * Math.PI);
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'helicopter'> = {
  look: () => new HelicopterLook(),
  name: 'Helicopter',
  icon: 'helicopter',
  // (its framing scales with its model, so it fills the view as at 1x)
  chase: { back: 17 * S, up: 6 * S, look: 1.2 * S, drop: 0 },
  help: ['W/S nose down and up (forward, back) · A/D turn · {KeyZ}/{KeyV} sideways · Space climb · Shift descend · let go: it hovers · E get out (high up: under a paraglider)',
    'Left stick: forward, back and turn. Right stick: up/down to climb and descend, sideways to slide.'],
};

function mesh(g: THREE.BufferGeometry, m: THREE.Material) {
  const o = new THREE.Mesh(g, m);
  o.castShadow = o.receiveShadow = !m.transparent;
  return o;
}

type Role = 'solid' | 'glass';
// the cabin's shell: |x/a|^p + |(y-cy)/b|^p + |(z-cz)/c|^p = 1
const C = { x: 0, y: 0.2, z: 0.25 }, R = { x: 0.76, y: 0.68, z: 1.95 }, P = 2.6;
/** the shell's half width at (y, z) */
const shell = (y: number, z: number) => R.x * Math.max(0, 1 - Math.abs((y - C.y) / R.y) ** P - Math.abs((z - C.z) / R.z) ** P) ** (1 / P);
const cut = (clip: Parameters<typeof superellipsoid>[3], rings = 12, around = 20) => superellipsoid(C, R, P, clip, rings, around);
// the belly white, the body over it, the glass of the nose and the doors, the roof
const BELLY = -0.1, SILL = 0.2, HEAD = 0.72, NOSE = 1.1, FRAME = 1.02, BACK = -1.0, PILLAR = [0, 0.12] as const;

/** the shell's skin over y0..y1 and z0..z1 on side sx, depth m deep (out: lifted off the shell by out m) */
function skin(sx: number, y0: number, y1: number, z0: number, z1: number, depth: number, out = 0) {
  const pts: THREE.Vector3Like[] = [];
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) {
    const y = y0 + (y1 - y0) * i / 3, z = z0 + (z1 - z0) * j / 2, x = shell(y, z) + out;
    pts.push({ x: sx * x, y, z }, { x: sx * (x - depth), y, z });
  }
  return pts;
}

function near() {
  const k = new Kit<Role>();
  // (looked into through the glass: the floors and the bulkheads dark, so the cabin reads as a room)
  const inner = (hex: number, dark: (n: THREE.Vector3, c: THREE.Vector3) => boolean) => (c: THREE.Vector3, n: THREE.Vector3) =>
    [ 'solid', dark(n, c) ? INSIDE : hex ] as const;
  k.sorted(hull(cut({ y: [-1, BELLY] })), inner(WHITE, (n) => n.y > 0.95));
  k.sorted(hull(cut({ y: [BELLY, SILL], z: [-3, FRAME] })), inner(PAINT, (n) => n.y > 0.95 || n.z > 0.95));
  k.sorted(hull(cut({ y: [SILL, HEAD], z: [-3, BACK] })), inner(PAINT, (n) => n.z > 0.95));
  k.sorted(hull(cut({ y: [HEAD, 2], z: [-3, NOSE] })), inner(PAINT, (n) => n.y < -0.95));
  // the nose's bubble (open behind and under: the cabin and the floor), the frame round it, the doors' windows
  k.sorted(hull(cut({ y: [BELLY, 2], z: [NOSE, 3] })), (_c, n) => (n.z < -0.95 || n.y < -0.95 ? null : ['glass', GLASS]));
  for (const sx of [-1, 1]) {
    k.hull('solid', skin(sx, BELLY, HEAD, FRAME, NOSE, 0.07), PAINT);
    k.hull('solid', skin(sx, SILL, HEAD, PILLAR[0], PILLAR[1], 0.07), PAINT);
    for (const [z0, z1] of [[BACK, -0.5], [-0.5, PILLAR[0]], [PILLAR[1], 0.57], [0.57, FRAME]]) k.hull('glass', skin(sx, SILL, HEAD, z0, z1, 0.01, -0.01), GLASS);
    // the doors' seams and handles, the step on the skid's strut
    for (const z of [FRAME - 0.01, PILLAR[0] + 0.06, BACK + 0.01]) k.hull('solid', skin(sx, BELLY + 0.02, SILL, z - 0.008, z + 0.008, 0.02, 0.006), DARK);
    for (const z of [0.3, -0.75]) k.hull('solid', skin(sx, 0.08, 0.11, z - 0.07, z + 0.07, 0.02, 0.012), DARK);
    k.box('solid', 0.28, 0.03, 0.42, sx * 0.86, -0.66, 0.85, METAL, { bevel: 0.01 });
  }
  // inside: the panel under the bubble, the seats' backs
  k.box('solid', 0.9, 0.22, 0.14, 0, 0.12, 1.86, DARK, { rx: -0.5, bevel: 0.02 });
  for (const [x, z] of [[-0.4, 1.17], [0.45, 0.05]]) k.box('solid', 0.42, 0.62, 0.09, x, 0.32, z, INSIDE, { rx: -0.15, bevel: 0.03 });
  // the cowling and the engine on the roof, their intakes and exhausts, the mast
  k.hull('solid', superellipsoid({ x: 0, y: 0.7, z: -0.35 }, { x: 0.58, y: 0.42, z: 1.35 }, 3, { y: [HEAD, 2] }, 10, 16), PAINT);
  k.hull('solid', superellipsoid({ x: 0, y: 1.05, z: -0.65 }, { x: 0.46, y: 0.32, z: 1.05 }, 3, {}, 10, 16), PAINT);
  for (const sx of [-1, 1]) {
    k.box('solid', 0.03, 0.15, 0.5, sx * 0.445, 1.08, -0.55, DARK);
    k.rod('solid', { x: sx * 0.18, y: 1.08, z: -1.5 }, { x: sx * 0.26, y: 1.14, z: -1.88 }, 0.08, 0.08, 6, DARK);
  }
  k.rod('solid', { x: 0, y: 1.25, z: 0 }, { x: 0, y: 1.95, z: 0 }, 0.1, 0.09, 8, DARK);
  tail(k, 12);
  // the skids, the landing lamp under the nose, the antenna under the belly, the beacon on the fin
  skids(k, 6);
  k.box('solid', 0.18, 0.04, 0.18, 0, -0.43, 1.25, LAMP, { rx: -0.3 });
  k.rod('solid', { x: 0, y: -0.45, z: -0.6 }, { x: 0, y: -0.68, z: -0.9 }, 0.012, 0.012, 4, DARK);
  k.box('solid', 0.06, 0.06, 0.1, 0, 2.23, -6.25, RED);
  for (const sx of [-1, 1]) k.box('solid', 0.02, 0.08, 0.08, sx * 0.955, 0.86, -5.0, sx > 0 ? RED : GREEN);
  const g = k.build(['solid', 'glass']), group = new THREE.Group();
  group.add(mesh(g.solid, SOLID), mesh(g.glass, PANE));
  return group;
}

/** the same shape coarser, its glass painted on, one mesh */
function far() {
  const k = new Kit<Role>();
  const glass = (c: THREE.Vector3) => c.y > BELLY && (c.z > NOSE || (c.y > SILL && c.y < HEAD && c.z > BACK && c.z < FRAME && (c.z < PILLAR[0] || c.z > PILLAR[1])));
  k.sorted(hull(superellipsoid(C, R, P, {}, 6, 10)), (c) => ['solid', c.y < BELLY ? WHITE : glass(c) ? GLASS : PAINT]);
  k.hull('solid', superellipsoid({ x: 0, y: 0.7, z: -0.35 }, { x: 0.58, y: 0.42, z: 1.35 }, 3, { y: [HEAD, 2] }, 4, 8), PAINT);
  k.hull('solid', superellipsoid({ x: 0, y: 1.05, z: -0.65 }, { x: 0.46, y: 0.32, z: 1.05 }, 3, {}, 4, 8), PAINT);
  k.rod('solid', { x: 0, y: 1.25, z: 0 }, { x: 0, y: 1.95, z: 0 }, 0.1, 0.09, 4, DARK);
  tail(k, 6);
  skids(k, 4);
  return mesh(k.build(['solid']).solid, SOLID);
}

const hull = (pts: THREE.Vector3Like[]) => new Kit<Role>().hull('solid', pts, 0).build(['solid']).solid;

/** the boom, thinning aft and rising, the stabiliser with its end plates, the fin swept above it and a short one under */
function tail(k: Kit<Role>, sides: number) {
  k.rod('solid', { x: 0, y: 0.52, z: -1.0 }, { x: 0, y: 0.84, z: -5.9 }, 0.34, 0.15, sides, PAINT);
  k.box('solid', 1.84, 0.05, 0.5, 0, 0.68, -5.0, WHITE, { bevel: 0.02 });
  for (const sx of [-1, 1]) k.box('solid', 0.04, 0.42, 0.6, sx * 0.93, 0.72, -5.0, PAINT, { bevel: 0.015 });
  const fin = (y0: number, y1: number, front: (y: number) => number, back: (y: number) => number, t0: number, t1: number) =>
    k.hull('solid', [y0, y1].flatMap((y, i) => [front(y), back(y)].flatMap((z) => [-1, 1].map((sx) => ({ x: sx * (i ? t1 : t0), y, z })))), PAINT);
  fin(0.8, 2.2, (y) => -5.3 - (y - 0.8) * 0.4, (y) => -6.15 - (y - 0.8) * 0.12, 0.06, 0.035);
  fin(0.2, 0.8, () => -5.55, () => -6.0, 0.04, 0.05);
}

/** the skids, their toes turned up, on two struts each leaning in to the belly */
function skids(k: Kit<Role>, sides: number) {
  for (const sx of [-1, 1]) {
    k.rod('solid', { x: sx * 1.1, y: -1.05, z: -1.25 }, { x: sx * 1.1, y: -1.05, z: 1.7 }, 0.055, 0.055, sides, METAL);
    k.rod('solid', { x: sx * 1.1, y: -1.05, z: 1.66 }, { x: sx * 1.1, y: -0.86, z: 2.0 }, 0.055, 0.05, sides, METAL);
    for (const z of [-0.5, 1.0]) k.rod('solid', { x: sx * 1.09, y: -1.06, z }, { x: sx * 0.62, y: -0.3, z }, 0.05, 0.05, sides, METAL);
  }
}

/** the main rotor: the hub, four blades with white tips (10 m across) */
function rotor() {
  const k = new Kit<'solid'>();
  k.rod('solid', { x: 0, y: -0.1, z: 0 }, { x: 0, y: 0.12, z: 0 }, 0.24, 0.2, 8, DARK);
  for (let i = 0; i < 4; i++) {
    const ry = (i * Math.PI) / 2, along = (r: number) => ({ x: Math.sin(ry) * r, z: Math.cos(ry) * r });
    const blade = (r0: number, r1: number, w: number, hex: number) => {
      const m = along((r0 + r1) / 2);
      k.box('solid', w, 0.045, r1 - r0, m.x, 0.02, m.z, hex, { ry });
    };
    blade(0.2, 4.55, 0.28, DARK);
    blade(4.55, 5.0, 0.24, WHITE);
  }
  return k.build(['solid']).solid;
}

/** the tail rotor (1.4 m), two blades in the plane x = 0, white tipped */
function tailRotor() {
  const k = new Kit<'solid'>();
  k.rod('solid', { x: -0.06, y: 0, z: 0 }, { x: 0.06, y: 0, z: 0 }, 0.08, 0.08, 6, DARK);
  for (const [sy, sz] of [[1, 0], [0, 1]] as const) {
    k.box('solid', 0.04, sy ? 1.08 : 0.16, sz ? 1.08 : 0.16, 0.04, 0, 0, DARK);
    for (const s of [-1, 1]) k.box('solid', 0.04, 0.16, 0.16, 0.04, s * sy * 0.62, s * sz * 0.62, WHITE);
  }
  return k.build(['solid']).solid;
}
