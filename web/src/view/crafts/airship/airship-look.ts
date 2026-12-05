import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { AIRSHIP_SIZE } from '../../../sim/craft/craft-motion';
import type { CoreOf } from '../../../sim/crafts';
import { mountOf, SEATS } from '../../../sim/seats';
import { Kit, Lamps, ROLES, SOLID, disc, hinge, levels, mesh, meshes, once, panel, propeller, skin, superellipsoid,
  type Parts, type Sec } from '../air-kit';
import { placeYXZ, Spin, type CraftFrame, type CraftLook, type CraftShow, type GunLook } from '../craft-look';

// A small airship (a blimp), nose +z: a cream and canvas striped envelope with teal ends (AIRSHIP_SIZE: its collision
// shape), four teal fins in a cross at its tail, the gondola hung under it on struts and cables, glazed round the
// pilot ahead and along the sides, open on its right side (-x) for the launcher's gunner, two pusher engines on
// outriggers, the landing rails under it. Near the camera (within NEAR m) with its frames, seats, seams and
// see-through glass, further out the same shape coarser, its glass painted on.

const S = AIRSHIP_SIZE;
const AT = mountOf(SEATS.craft.airship, { role: 'passenger', index: 0 })!.at;
const NEAR = 110;
const TEAL = 0x2a766d, CREAM = 0xf0dec0, CANVAS = 0xe2cca2, DARK = 0x282f33, METAL = 0x87938c, GLASS = 0x5d8f99,
  INSIDE = 0x3a4042, RED = 0xb0352a;
const TINT = new THREE.MeshStandardMaterial({ color: 0x8dbdc7, roughness: 0.15, transparent: true, opacity: 0.32, depthWrite: false });
const CLOTH = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });

// the envelope: an ellipsoid, striped round in 16 gores, its ends past END of its half length teal
const ENV = { c: { x: 0, y: S.envelopeCenter, z: 0 }, r: { x: S.envelopeRadius, y: S.envelopeRadius, z: S.envelopeHalfLength } };
const END = 0.83;
// the gondola: a rounded box, solid under the SILL, glazed up to HEAD, its roof over that; the pilot's glass ahead of
// SCREEN, its back wall behind BACK, the gunner's doorway from DOOR[0] to DOOR[1] on the -x side
const G = { c: { x: 0, y: (S.gondolaBottom + S.gondolaTop) / 2, z: 0 }, r: { x: S.gondolaHalfWidth, y: (S.gondolaTop - S.gondolaBottom) / 2, z: S.gondolaHalfLength }, p: 4 };
const SILL = -0.05, HEAD = 0.86, SCREEN = 1.55, BACK = -2.2, DOOR = [-1.0, 0.6] as const;
const ENGINE = { x: 1.79, y: -0.16, z: -1.4 };

/** the envelope (its gores in vertex colours: one mesh of its own, as cloth) */
function envelope(rings: number, around: number) {
  const k = new Kit<'solid'>(), g = new Kit<'solid'>().hull('solid', superellipsoid(ENV.c, ENV.r, 2, {}, rings, around), 0).build(['solid']).solid;
  // (the gores' and the ends' edges fall on the mesh's own: 16 gores of around / 16 faces, END on a ring)
  k.sorted(g, (c) => {
    const band = Math.floor(((Math.atan2(c.y - ENV.c.y, c.x) + Math.PI) * 8) / Math.PI);
    return ['solid', Math.abs(c.z / ENV.r.z) > END ? TEAL : band % 2 ? CREAM : CANVAS];
  });
  return k.build(['solid']).solid;
}

/** the gondola in slices (fine: its glass see-through, else painted on) */
function gondola(k: Parts, rings: number, around: number, fine: boolean) {
  const cut = (clip: Parameters<typeof superellipsoid>[3]) => new Kit<'solid'>().hull('solid', superellipsoid(G.c, G.r, G.p, clip, rings, around), 0).build(['solid']).solid;
  const role = fine ? 'glass' : 'solid';
  // under the sill teal, its top the cabin's floor seen through the glass; the back wall; the roof cream
  k.sorted(cut({ y: [-3, SILL] }), (c, n) => ['solid', n.y > 0.95 ? INSIDE : c.y < S.gondolaBottom + 0.3 ? DARK : TEAL]);
  k.sorted(cut({ y: [SILL, HEAD], z: [-9, BACK] }), (_c, n) => ['solid', n.z > 0.95 ? INSIDE : TEAL]);
  k.sorted(cut({ y: [HEAD, 3] }), (_c, n) => ['solid', n.y < -0.95 ? INSIDE : CREAM]);
  // the pilot's glass round the front, the side windows, the gunner's doorway open
  k.sorted(cut({ y: [SILL, HEAD], z: [SCREEN, 9] }), (_c, n) => (Math.abs(n.y) > 0.95 || n.z < -0.95 ? null : [role, GLASS]));
  for (const [sx, z0, z1] of [[1, BACK, SCREEN], [-1, BACK, DOOR[0]], [-1, DOOR[1], SCREEN]] as const) {
    k.hull(role, skin(G.c, G.r, G.p, sx, SILL, HEAD, z0, z1, 0.02, -0.01), GLASS);
  }
}

function near() {
  const k: Parts = new Kit();
  gondola(k, 12, 24, true);
  // the frames: the posts between the windows, the doorway's, round the windscreen
  for (const sx of [-1, 1]) for (const z of [BACK, -1.0, 0.6, SCREEN]) k.hull('solid', skin(G.c, G.r, G.p, sx, SILL, HEAD, z - 0.05, z + 0.05, 0.06, 0.005), TEAL);
  k.rod('solid', { x: 0, y: SILL, z: 2.6 }, { x: 0, y: HEAD, z: 2.55 }, 0.035, 0.035, 4, TEAL);
  // the doorway's rail across it, the stripe along the gondola
  k.rod('solid', { x: -1.24, y: SILL + 0.45, z: DOOR[0] }, { x: -1.24, y: SILL + 0.45, z: DOOR[1] }, 0.022, 0.022, 4, METAL);
  for (const sx of [-1, 1]) k.hull('solid', skin(G.c, G.r, G.p, sx, -0.35, -0.25, -2.4, 2.4, 0.02, 0.006), RED);
  // inside: the pilot's panel and seat, the passenger's seat
  k.box('solid', 1.3, 0.3, 0.3, 0, 0.12, 2.42, DARK, { rx: -0.4, bevel: 0.03 });
  k.box('solid', 0.5, 0.6, 0.1, 0, 0.3, 1.55, DARK, { rx: -0.12, bevel: 0.03 });
  k.box('solid', 0.5, 0.6, 0.1, 0.52, 0.3, -1.95, DARK, { rx: -0.12, bevel: 0.03 });
  // the launcher's ammunition box and its post (the launcher on it turns: LAUNCHER)
  k.box('solid', 0.43, 0.42, 0.53, AT.x + 0.5, SILL + 0.21, AT.z - 0.25, DARK, { bevel: 0.03 });
  k.rod('solid', { x: LAUNCHER.pivot.x, y: SILL, z: AT.z }, { x: LAUNCHER.pivot.x, y: LAUNCHER.pivot.y, z: AT.z }, 0.05, 0.05, 6, METAL);
  rest(k, 12, true);
  return k.build(ROLES);
}

function far() {
  const k: Parts = new Kit();
  gondola(k, 6, 12, false);
  rest(k, 6, false);
  return k.build(ROLES);
}

/** the fins, the struts and cables, the engines on their outriggers, the rails (fine: the fins' hinges, more cables) */
function rest(k: Parts, sides: number, fine: boolean) {
  const cy = S.envelopeCenter;
  // the fins: their roots in the envelope, their tips out past it, the rudders and elevators' hinge lines
  const fins: [Sec, Sec, boolean][] = [];
  for (const s of [-1, 1]) {
    fins.push([{ x: 0, y: cy + s * 1.6, z: -4.9, chord: 2.4, t: 0.18 }, { x: 0, y: cy + s * 3.5, z: -6.2, chord: 1.4, t: 0.1 }, true]);
    fins.push([{ x: s * 1.6, y: cy, z: -4.9, chord: 2.4, t: 0.18 }, { x: s * 3.5, y: cy, z: -6.2, chord: 1.4, t: 0.1 }, false]);
  }
  for (const [root, tip, vertical] of fins) {
    panel(k, root, tip, TEAL, vertical);
    if (fine) hinge(k, root, tip, 0.7, 0.45, 1, CREAM);
  }
  for (const sx of [-1, 1]) {
    // the struts from the gondola's roof up into the envelope, the cables out to its sides
    for (const z of [-1.95, 1.95]) k.rod('solid', { x: sx * 0.75, y: S.gondolaTop - 0.1, z }, { x: sx * 0.95, y: cy - ENV.r.y + 0.25, z }, 0.06, 0.05, fine ? 6 : 4, TEAL);
    for (const z of fine ? [-2.6, -0.8, 0.8, 2.6] : [-2.6, 2.6]) {
      k.rod('solid', { x: sx * 1.05, y: S.gondolaTop - 0.1, z: z * 0.9 }, { x: sx * 2.0, y: cy - 2.3, z: z * 1.6 }, 0.012, 0.012, 3, DARK);
    }
    // the engine on its outrigger: the arm, the nacelle (its propeller turns aft of it: AirshipLook)
    k.rod('solid', { x: sx * 1.15, y: ENGINE.y, z: ENGINE.z }, { x: sx * ENGINE.x, y: ENGINE.y, z: ENGINE.z }, 0.08, 0.08, fine ? 6 : 4, METAL);
    k.hull('solid', superellipsoid({ x: sx * ENGINE.x, y: ENGINE.y, z: ENGINE.z }, { x: 0.27, y: 0.25, z: 0.42 }, 2.4, {}, fine ? 8 : 4, fine ? 12 : 6), TEAL);
    if (fine) k.rod('solid', { x: sx * ENGINE.x, y: ENGINE.y, z: ENGINE.z + 0.4 }, { x: sx * ENGINE.x, y: ENGINE.y, z: ENGINE.z + 0.46 }, 0.16, 0.16, 8, DARK);
    // the landing rail under the gondola, on two legs
    k.rod('solid', { x: sx * 0.89, y: S.gondolaBottom + 0.065, z: -1.95 }, { x: sx * 0.89, y: S.gondolaBottom + 0.065, z: 1.95 }, 0.065, 0.065, sides, METAL);
    for (const z of [-1.5, 1.5]) k.rod('solid', { x: sx * 0.89, y: S.gondolaBottom + 0.065, z }, { x: sx * 0.8, y: S.gondolaBottom + 0.3, z }, 0.04, 0.04, 4, METAL);
  }
  // the mooring cone on the nose
  k.rod('solid', { x: 0, y: cy, z: ENV.r.z - 0.08 }, { x: 0, y: cy, z: ENV.r.z + 0.25 }, 0.35, 0.05, sides, DARK);
}

const geometry = once(() => ({ near: near(), far: far(), envelope: envelope(24, 32), farEnvelope: envelope(12, 16) }));
const blades = once(() => {
  const k: Parts = new Kit();
  propeller(k, { blades: 2, r: 0.58, chord: 0.12, hex: DARK, spinner: METAL, hub: 0.1, nose: 0.2 });
  return k.build(['solid']).solid;
});

class AirshipLook implements CraftLook<'airship'> {
  readonly group = new THREE.Group();
  private readonly propellers: THREE.Group[] = [];
  private readonly spin = new Spin();
  private readonly lamps = new Lamps(this.group, 0.2);

  constructor() {
    const g = geometry(), near = meshes(g.near, TINT), far = meshes(g.far);
    near.add(mesh(g.envelope, CLOTH));
    far.add(mesh(g.farEnvelope, CLOTH));
    this.group.add(levels(near, far, NEAR));
    for (const sx of [-1, 1]) {
      // (pushers: their spinners aft)
      const fan = new THREE.Group(), b = mesh(blades(), SOLID);
      fan.position.set(sx * ENGINE.x, ENGINE.y, ENGINE.z - 0.5);
      b.rotation.y = Math.PI;
      fan.add(b, disc(0.58));
      this.group.add(fan);
      this.propellers.push(fan);
    }
    // red on the left (+x: the nose is +z), green on the right, on the side fins' tips; white aft, a strobe on top
    this.lamps.add(0xff2a1a, 3.5, S.envelopeCenter, -6.6).add(0x22ff55, -3.5, S.envelopeCenter, -6.6)
      .add(0xffffff, 0, S.envelopeCenter, -ENV.r.z - 0.05).add(0xffffff, 0, S.envelopeCenter + 3.5, -6.6, 'strobe');
    this.hide();
  }

  draw(c: CraftView<CoreOf<'airship'>>, { dt, alpha, night, now }: CraftFrame) {
    const d = c.core.drawn(alpha), motion = c.core.motion;
    placeYXZ(this.group, d);
    const a = this.spin.step(c.wreck || c.pilot === null ? 0 : 11 + 3.5 * (motion.speed + Math.abs(motion.velocity.y)), 2, dt);
    this.propellers[0].rotation.z = a;
    this.propellers[1].rotation.z = -a;
    this.lamps.update(night, now);
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

/** the launcher on its post, pointing out of the gondola's side (its mount's middle) before it is turned */
const LAUNCHER: GunLook = {
  seat: 0, pivot: { x: AT.x + 0.18, y: 0.24, z: AT.z }, trunnion: { x: 0, y: AT.y - 0.49, z: 0 }, muzzle: { x: 0, y: 0.02, z: 0.95 },
  build(part, _turn, lift) {
    part(lift, DARK, [0.23, 0.2, 0.54], 0, -0.02, 0.22);
    part(lift, DARK, [0.11, 0.11, 0.54], 0, 0.02, 0.68);
  },
};

export const show: CraftShow<'airship'> = {
  look: () => new AirshipLook(),
  guns: [LAUNCHER],
  name: 'Airship',
  icon: 'plane',
  chase: { back: 24, up: 6.5, look: 3.1, drop: 0 },
  help: ['W/S forward and back · A/D turn · {KeyZ}/{KeyV} sideways · Space climb · Shift descend · let go: it hovers · E get out',
    'Left stick: forward, back and turn. Right stick: climb, descend and slide.'],
};
