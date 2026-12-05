import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { mountOf, SEATS } from '../../../sim/seats';
import { Kit, Lamps, ROLES, SOLID, mesh, meshes, levels, once, skin, superellipsoid, type Parts } from '../air-kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow, type GunLook } from '../craft-look';

// A medium twin in olive (UH-60/NH90 class), written in metres, so that it reads as bigger than the light one beside
// it: a long rounded cabin (a superellipsoid cut into its belly, its walls, its glass and its roof), two engines side
// by side on the roof, a long boom, a swept fin with the tail rotor on its left, the skids. Its doors stand slid back;
// each door's MG sits a little ahead of and under the gunner's eyes (sim/seats.ts), so that it does not stand in the
// gunner's view, and turns with their aim. Near the camera (within NEAR m) with its seams, seats, frames and
// see-through glass, further out the same shape coarser, its glass and its doorways painted on.

const NEAR = 80;
const OLIVE = 0x4f5a37, DARK_OLIVE = 0x39422a, DARK = 0x23282a, METAL = 0x4a5257, GLASS = 0x2a3a30, INSIDE = 0x30352c,
  YELLOW = 0xd8c040, SAND = 0x8a8460;
const TINT = new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.15, transparent: true, opacity: 0.35, depthWrite: false });

// the cabin's shell: its belly under the floor, the bench's bulkhead at BULK, the doorways from DOOR to FRAME (no
// walls: the gunners sit in them),
// the cockpit's glass ahead of COCKPIT over SILL, its roof back from SCREEN over HEAD; cut flat at the back (REAR),
// where the boom goes on
const C = { x: 0, y: 0.2, z: 0.55 }, R = { x: 1.15, y: 1.0, z: 3.3 }, P = 3;
const FLOOR = -0.62, SILL = -0.05, HEAD = 0.95, REAR = -2.3, BULK = -1.9, DOOR = -1.25, FRAME = 0.75, COCKPIT = 1.55, SCREEN = 2.35;
// the boom's ends
const BOOM = [{ x: 0, y: 0.55, z: REAR + 0.1 }, { x: 0, y: 0.95, z: -8.1 }] as const;
const hull = (pts: THREE.Vector3Like[]) => new Kit<'solid'>().hull('solid', pts, 0).build(['solid']).solid;

/** the shell in slices: the belly, the bulkhead behind the bench, the wall ahead of the doorways, the chin, the roof and
 * the cockpit's glass (fine: see-through, else painted on), the walls beside the bench as patches on the shell */
function shell(k: Parts, rings: number, around: number, fine: boolean) {
  const cut = (clip: Parameters<typeof superellipsoid>[3]) => hull(superellipsoid(C, R, P, clip, rings, around));
  // (looked into through the doors and the glass: the floor and the bulkheads dark, so the cabin reads as a room)
  const inner = (hex: number, dark: (n: THREE.Vector3) => boolean) => (_c: THREE.Vector3, n: THREE.Vector3) => ['solid', dark(n) ? INSIDE : hex] as const;
  k.sorted(cut({ y: [-2, FLOOR], z: [REAR, 9] }), inner(DARK_OLIVE, (n) => n.y > 0.95));
  k.sorted(cut({ y: [FLOOR, HEAD], z: [REAR, BULK] }), inner(OLIVE, (n) => n.z > 0.95));
  k.sorted(cut({ y: [FLOOR, HEAD], z: [FRAME, COCKPIT] }), inner(OLIVE, (n) => n.z < -0.95 || n.z > 0.95));
  k.sorted(cut({ y: [FLOOR, SILL], z: [COCKPIT, 9] }), inner(OLIVE, (n) => n.y > 0.95));
  k.sorted(cut({ y: [HEAD, 3], z: [REAR, SCREEN] }), inner(OLIVE, (n) => n.y < -0.95));
  // the cockpit's glass: the sides back to its bulkhead, the windscreen round the nose and up over it
  const role = fine ? 'glass' : 'solid';
  k.sorted(cut({ y: [SILL, HEAD], z: [COCKPIT, SCREEN] }), (_c, n) => (Math.abs(n.y) > 0.95 || n.z < -0.95 ? null : [role, GLASS]));
  k.sorted(cut({ y: [SILL, 3], z: [SCREEN, 9] }), (_c, n) => (n.y < -0.95 || n.z < -0.95 ? null : [role, GLASS]));
  for (const sx of [-1, 1]) k.hull('solid', skin(C, R, P, sx, FLOOR, HEAD, BULK, DOOR, 0.06), OLIVE);
}

function near() {
  const k: Parts = new Kit();
  shell(k, 14, 22, true);
  // the windscreen's posts and frame, the doors' frames, the doors slid back over the rear walls
  for (const sx of [-1, 1]) {
    k.hull('solid', skin(C, R, P, sx, SILL, HEAD, SCREEN - 0.05, SCREEN + 0.05, 0.06, 0.01), DARK_OLIVE);
    k.hull('solid', skin(C, R, P, sx, FLOOR, HEAD, FRAME, FRAME + 0.08, 0.06, 0.01), DARK_OLIVE);
    k.hull('solid', skin(C, R, P, sx, FLOOR + 0.05, HEAD - 0.05, DOOR - 0.95, DOOR + 0.05, 0.02, 0.03), OLIVE);
    k.hull('glass', skin(C, R, P, sx, 0.35, 0.75, DOOR - 0.6, DOOR - 0.15, 0.01, 0.05), GLASS);
    // the rails the doors run on, a seam on the nose, the step
    k.rod('solid', { x: sx * 1.1, y: HEAD + 0.02, z: DOOR - 1.0 }, { x: sx * 1.1, y: HEAD + 0.02, z: FRAME }, 0.025, 0.025, 4, METAL);
    k.hull('solid', skin(C, R, P, sx, FLOOR + 0.05, SILL - 0.05, 3.0, 3.03, 0.02, 0.005), DARK);
    k.box('solid', 0.3, 0.03, 0.5, sx * 1.08, -0.92, 1.7, METAL, { bevel: 0.01 });
  }
  k.rod('solid', { x: 0, y: SILL, z: SCREEN + 0.05 }, { x: 0, y: 1.0, z: SCREEN - 0.25 }, 0.03, 0.03, 4, DARK_OLIVE);
  // inside: the panel under the windscreen, the pilots' seats, the gunners' seats inside the doors, the bench at the back
  k.box('solid', 1.6, 0.25, 0.3, 0, 0.12, 3.15, DARK, { rx: -0.4, bevel: 0.03 });
  for (const x of [-0.5, 0.5]) k.box('solid', 0.5, 0.7, 0.1, x, 0.3, 2.05, INSIDE, { rx: -0.12, bevel: 0.03 });
  for (const x of [-0.95, 0.95]) k.box('solid', 0.5, 0.45, 0.5, x, -0.39, -0.46, DARK, { bevel: 0.03 });
  k.box('solid', 1.8, 0.4, 0.45, 0, -0.42, -1.62, DARK, { bevel: 0.03 });
  k.box('solid', 1.8, 0.6, 0.08, 0, 0.3, BULK + 0.06, DARK, { bevel: 0.02 });
  // each door gun's arm out of the doorway's front frame (the gun on it turns: DOOR_GUNS)
  for (const g of DOOR_GUNS) {
    const sx = Math.sign(g.pivot.x);
    k.rod('solid', { x: sx * 1.05, y: g.pivot.y - 0.3, z: FRAME }, { x: g.pivot.x, y: g.pivot.y - 0.3, z: g.pivot.z }, 0.035, 0.035, 5, METAL);
    k.rod('solid', { x: g.pivot.x, y: g.pivot.y - 0.3, z: g.pivot.z }, { x: g.pivot.x, y: g.pivot.y - 0.06, z: g.pivot.z }, 0.04, 0.04, 5, METAL);
  }
  top(k, 12, true);
  tail(k, 12, true);
  skids(k, 8);
  return k.build(ROLES);
}

/** the same shape coarser, its glass painted on */
function far() {
  const k: Parts = new Kit();
  shell(k, 7, 12, false);
  top(k, 6, false);
  tail(k, 6, false);
  skids(k, 4);
  return k.build(ROLES);
}

/** the two engines side by side on the roof, the fairing between them, their intakes and exhausts, the mast */
function top(k: Parts, sides: number, fine: boolean) {
  const rings = fine ? 10 : 4, around = fine ? 16 : 8;
  k.hull('solid', superellipsoid({ x: 0, y: 1.05, z: -0.3 }, { x: 0.62, y: 0.32, z: 1.9 }, 2.6, { y: [HEAD + 0.1, 3] }, rings, around), OLIVE);
  for (const sx of [-1, 1]) {
    k.hull('solid', superellipsoid({ x: sx * 0.5, y: 1.3, z: -0.4 }, { x: 0.34, y: 0.3, z: 1.3 }, 2.4, {}, rings, around), OLIVE);
    if (!fine) continue;
    k.rod('solid', { x: sx * 0.5, y: 1.3, z: 0.86 }, { x: sx * 0.5, y: 1.3, z: 0.92 }, 0.2, 0.2, sides, DARK);
    k.rod('solid', { x: sx * 0.58, y: 1.35, z: -1.55 }, { x: sx * 0.8, y: 1.4, z: -1.95 }, 0.12, 0.14, sides, DARK);
    k.hull('solid', skin({ x: sx * 0.5, y: 1.3, z: -0.4 }, { x: 0.34, y: 0.3, z: 1.3 }, 2.4, sx, 1.22, 1.42, -0.6, -0.1, 0.02, 0.006), DARK);
  }
  k.rod('solid', { x: 0, y: 1.3, z: 0 }, { x: 0, y: 2.3, z: 0 }, 0.13, 0.11, sides, DARK);
}

/** the boom, thinning aft and rising, the stabiliser, the fin swept up with the tail rotor's gearbox */
function tail(k: Parts, sides: number, fine: boolean) {
  k.rod('solid', BOOM[0], BOOM[1], 0.62, 0.2, sides, OLIVE);
  k.box('solid', 2.8, 0.07, 0.65, 0, 0.92, -7.6, OLIVE, { bevel: 0.02 });
  const fin = (y0: number, y1: number, front: (y: number) => number, back: (y: number) => number, t0: number, t1: number) =>
    k.hull('solid', [y0, y1].flatMap((y, i) => [front(y), back(y)].flatMap((z) => [-1, 1].map((sx) => ({ x: sx * (i ? t1 : t0), y, z })))), OLIVE);
  fin(0.8, 2.5, (y) => -7.75 - (y - 0.8) * 0.45, (y) => -8.5 - (y - 0.8) * 0.2, 0.1, 0.06);
  fin(0.4, 0.8, () => -8.0, () => -8.45, 0.05, 0.08);
  if (fine) {
    // the boom's seams, a stripe on the fin, the tail rotor's gearbox
    for (const f of [0.2, 0.5]) {
      const z = BOOM[0].z + (BOOM[1].z - BOOM[0].z) * f, y = BOOM[0].y + (BOOM[1].y - BOOM[0].y) * f, r = 0.62 + (0.2 - 0.62) * f + 0.01;
      k.rod('solid', { x: 0, y, z: z + 0.012 }, { x: 0, y, z: z - 0.012 }, r, r, sides, DARK);
    }
    k.box('solid', 0.13, 0.25, 0.45, 0, 2.1, -8.55, SAND);
    k.rod('solid', { x: 0.05, y: 1.9, z: -8.6 }, { x: 0.15, y: 1.9, z: -8.6 }, 0.1, 0.1, 8, DARK);
  }
}

/** the skids, their toes turned up, on two struts each leaning in to the belly */
function skids(k: Parts, sides: number) {
  for (const sx of [-1, 1]) {
    k.rod('solid', { x: sx * 1.2, y: -1.24, z: -1.75 }, { x: sx * 1.2, y: -1.24, z: 2.4 }, 0.06, 0.06, sides, METAL);
    k.rod('solid', { x: sx * 1.2, y: -1.24, z: 2.36 }, { x: sx * 1.2, y: -0.98, z: 2.75 }, 0.06, 0.055, sides, METAL);
    for (const z of [-1.2, 1.5]) k.rod('solid', { x: sx * 1.19, y: -1.24, z }, { x: sx * 0.75, y: -0.7, z }, 0.06, 0.06, sides, METAL);
  }
}

/** the main rotor: the hub, four blades with yellow tips (15 m across) */
const rotor = once(() => {
  const k = new Kit<'solid'>();
  k.rod('solid', { x: 0, y: -0.12, z: 0 }, { x: 0, y: 0.14, z: 0 }, 0.32, 0.26, 10, DARK);
  for (let i = 0; i < 4; i++) {
    const ry = (i * Math.PI) / 2 + Math.PI / 4, along = (r: number) => ({ x: Math.sin(ry) * r, z: Math.cos(ry) * r });
    const blade = (r0: number, r1: number, w: number, hex: number) => {
      const m = along((r0 + r1) / 2);
      k.box('solid', w, 0.06, r1 - r0, m.x, 0.02, m.z, hex, { ry });
    };
    blade(0.25, 7.1, 0.5, DARK);
    blade(7.1, 7.5, 0.46, YELLOW);
  }
  return k.build(['solid']).solid;
});

/** the tail rotor (2.6 m), four blades in the plane x = 0, yellow tipped */
const tailRotor = once(() => {
  const k = new Kit<'solid'>();
  k.rod('solid', { x: -0.08, y: 0, z: 0 }, { x: 0.08, y: 0, z: 0 }, 0.12, 0.12, 8, DARK);
  for (const [sy, sz] of [[1, 0], [0, 1]] as const) {
    k.box('solid', 0.04, sy ? 2.2 : 0.2, sz ? 2.2 : 0.2, 0.04, 0, 0, DARK);
    for (const s of [-1, 1]) k.box('solid', 0.04, sy ? 0.2 : 0.2, 0.2, 0.04, s * sy * 1.2, s * sz * 1.2, YELLOW);
  }
  return k.build(['solid']).solid;
});

const geometry = once(() => ({ near: near(), far: far() }));

class GunshipLook implements CraftLook<'gunship'> {
  readonly group = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly tailRotor = new THREE.Group();
  private readonly lamps = new Lamps(this.group, 0.12);

  constructor() {
    this.group.visible = false;
    const g = geometry();
    this.rotor.position.y = 2.4;
    this.rotor.add(mesh(rotor(), SOLID));
    this.tailRotor.position.set(0.18, 1.9, -8.6);
    this.tailRotor.add(mesh(tailRotor(), SOLID));
    this.group.add(levels(meshes(g.near, TINT), meshes(g.far), NEAR), this.rotor, this.tailRotor);
    // red on the left (+x: the nose is +z), green on the right, the beacons on the roof and under the belly, white aft
    this.lamps.add(0xff2a1a, 1.42, 0.95, -7.6).add(0x22ff55, -1.42, 0.95, -7.6).add(0xffffff, 0, 1.0, -8.75)
      .add(0xff2a1a, 0, 1.62, -1.4, 'strobe').add(0xff2a1a, 0, -0.84, -0.5, 'strobe');
  }

  draw(c: CraftView<CoreOf<'gunship'>>, { dt, alpha, night, now }: CraftFrame) {
    const core = c.core;
    placeYXZ(this.group, core.drawn(alpha));
    this.group.visible = true;
    // still on the skids of one left and on a wreck; idling under a pilot on them
    const spin = c.wreck ? 0 : core.motion.grounded ? (c.pilot === null ? 0 : 7) : 20;
    this.rotor.rotation.y = (this.rotor.rotation.y + spin * dt) % (2 * Math.PI);
    this.tailRotor.rotation.x = (this.tailRotor.rotation.x + 4 * spin * dt) % (2 * Math.PI);
    this.lamps.update(night, now);
  }

  hide() { this.group.visible = false; }
}

// a door gun on its arm, pointing out of its door (its mount's middle) before it is turned
const doorGun = (index: number): GunLook => {
  const m = mountOf(SEATS.craft.gunship, { role: 'passenger', index })!.at, side = Math.sign(m.x);
  return {
    seat: index, pivot: { x: m.x - side * 0.05, y: m.y - 0.2, z: m.z + 0.35 }, trunnion: { x: 0, y: 0, z: 0 }, muzzle: { x: 0, y: 0, z: 0.95 },
    build(part, _turn, lift) {
      part(lift, 0x1c1f20, [0.1, 0.1, 1.0], 0, 0, 0.45);
      part(lift, 0x1c1f20, [0.25, 0.15, 0.2], 0, 0, 0);
    },
  };
};
const DOOR_GUNS = [doorGun(0), doorGun(1)];

export const show: CraftShow<'gunship'> = {
  look: () => new GunshipLook(),
  guns: DOOR_GUNS,
  name: 'Military helicopter',
  icon: 'helicopter',
  chase: { back: 22, up: 7.5, look: 1.5, drop: 0 },
  // (no hover hold: its pilot flies for its door gunners, who ride along)
  help: ['W/S nose down and up · A/D turn · {KeyZ}/{KeyV} sideways · Space climb · Shift descend · let go: it hovers · E get out',
    'Left stick: forward, back and turn. Right stick: climb, descend, slide.'],
};
