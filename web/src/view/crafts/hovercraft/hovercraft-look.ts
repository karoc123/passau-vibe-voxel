import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { HOVER_HEIGHT, type SpecialLaw } from '../../../sim/craft/craft-motion';
import { Kit, Lamps, ROLES, levels, meshes, once, superellipsoid, type Parts } from '../air-kit';
import { parts, placeYXZ, Spin, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A passenger hovercraft (Griffon 2000 class, about 20 seats), small enough for the Danube, the Inn and the wider
// streets: 12.8 x 5.8 m on its skirt, the cabin 6.6 m long with a window to every row, 4.1 m to the fan ducts' top over
// the skirt's foot. Two ducted fans at the stern with rudder vanes behind them. Near the camera (within NEAR m) with
// the skirt's finger seams, the louvres, life rings and searchlight; further out coarser, the cabin the same in both
// (its window band is what the passengers see out of). Written in metres, nose +z, left +x; the origin HOVER_HEIGHT
// over the surface it rides on, as its probes and its solid shape are.

const NEAR = 90;
const SKIRT = 0x272b2e, SEAM = 0x16191b, HULL = 0xebe8e1, LIVERY = 0x1f4e8c, STRIPE = 0xc8372d, GLASS = 0x22384a;
const ROOF = 0xc6cacc, DECK = 0x6b7175, DUCT = 0x3d464c, METAL = 0x9aa2a6, DARK = 0x15191b, ORANGE = 0xe8742a;
// the ducts: their middles (x, y, z), the opening's half-width, how deep they are
const FANS = [1.4, -1.4], FAN_Y = 1.85, FAN_Z = -5.1, DUCT_R = 1.0, DUCT_D = 0.9;
// the skirt: a bag round the hull from the surface up to over the hull's foot (down to the surface however high the
// craft hovers: a hull over a gap of air read as flying)
const H = HOVER_HEIGHT, BAG = { c: { x: 0, y: -0.5, z: -0.05 }, r: { x: 2.95, y: 1.65, z: 6.45 }, p: 4 };
const bagX = (y: number, z: number) => BAG.r.x * Math.max(0, 1 - ((y - BAG.c.y) / BAG.r.y) ** 4 - ((z - BAG.c.z) / BAG.r.z) ** 4) ** 0.25;

function build(fine: boolean) {
  const k: Parts = new Kit(), bevel = fine ? 0.06 : 0;
  k.hull('solid', superellipsoid(BAG.c, BAG.r, BAG.p, { y: [-H, 0.15] }, fine ? 12 : 6, fine ? 32 : 16), SKIRT);
  // the buoyancy hull with a red rubbing strake, the decks' non-slip grey
  k.box('solid', 5.2, 0.4, 11.6, 0, 0.3, -0.4, HULL, { bevel }).box('solid', 4.0, 0.4, 0.7, 0, 0.3, 5.75, HULL, { bevel });
  k.box('solid', 5.3, 0.14, 11.7, 0, 0.17, -0.4, STRIPE, { bevel: bevel / 2 });
  k.box('solid', 4.6, 0.02, 1.8, 0, 0.51, 4.9, DECK).box('solid', 5.0, 0.02, 3.6, 0, 0.51, -4.4, DECK);
  for (const x of [-2.35, 2.35]) k.box('solid', 0.5, 0.02, 6.6, x, 0.51, 0.7, DECK);
  // the cabin: a blue band under a row of windows down to the seated passengers' elbows (a sill at their shoulders left
  // the inner seats' view mostly cabin), a door aft each side, the roof; the wheelhouse forward on it
  k.box('solid', 4.2, 0.5, 6.6, 0, 0.75, 0.7, HULL).box('solid', 4.22, 0.18, 6.62, 0, 0.95, 0.7, LIVERY)
    .box('solid', 4.2, 0.55, 6.6, 0, 2.325, 0.7, HULL).box('solid', 4.22, 0.08, 6.62, 0, 2.1, 0.7, LIVERY)
    .box('solid', 4.0, 0.12, 6.4, 0, 2.66, 0.7, ROOF);
  // (the window frames' posts in the sides and across both ends: a frame across the cabin was a wall before each row's
  // eyes, who rode along saw nothing)
  for (const z of [-2.53, -1.0, -0.15, 0.7, 1.55, 2.4, 3.25, 3.93]) for (const x of [-2.04, 2.04]) k.box('solid', 0.16, 1.05, 0.14, x, 1.525, z, HULL);
  for (const z of [-2.61, 4.01]) for (const x of [-1.0, 0, 1.0]) k.box('solid', 0.14, 1.05, 0.04, x, 1.525, z, HULL);
  for (const x of [-2.12, 2.12]) {
    k.box('solid', 0.04, 1.8, 0.9, x, 1.45, -1.95, LIVERY).box('solid', 0.05, 0.45, 0.5, x * 1.005, 1.85, -1.95, GLASS)
      .box('solid', 0.05, 0.08, 0.2, x * 1.005, 1.35, -1.62, METAL);
  }
  // (the wheelhouse's glass band a pane of its own, onto its pilot; a ceiling under the cabin's roof hides the pilot's
  // legs, which reach down into it, from who rides along)
  k.box('solid', 2.2, 0.245, 1.4, 0, 2.7225, 3.1, HULL).box('solid', 2.2, 0.105, 1.4, 0, 3.2475, 3.1, HULL)
    .box('solid', 2.3, 0.08, 1.5, 0, 3.34, 3.1, ROOF).box('solid', 0.1, 0.36, 1.44, 0, 3.02, 3.1, HULL)
    .box('solid', 4.16, 0.02, 6.56, 0, 2.03, 0.7, ROOF);
  k.rod('solid', { x: 0, y: 3.38, z: 2.8 }, { x: 0, y: 4.05, z: 2.8 }, 0.05, 0.035, fine ? 8 : 4, METAL);
  // (the window band and the wheelhouse's seen through, onto who rides along and the pilot: sim/seats.ts; its ends a
  // little inside the window frames' faces: on them, the frames flickered through it)
  k.box('glass', 4.2, 1.05, 6.58, 0, 1.525, 0.7, GLASS).box('glass', 2.22, 0.35, 1.42, 0, 3.02, 3.1, GLASS);
  // the foredeck: rails on stanchions, a bow door, bollards
  const sides = fine ? 6 : 4;
  for (const x of [-2.2, 2.2]) {
    k.rod('solid', { x, y: 1.35, z: 4.2 }, { x, y: 1.35, z: 5.6 }, 0.025, 0.025, sides, METAL);
    k.rod('solid', { x: x * 0.75, y: 0.52, z: 4.5 }, { x: x * 0.75, y: 0.78, z: 4.5 }, 0.1, 0.1, fine ? 10 : 6, DARK);
    for (const z of [4.3, 5.0, 5.6]) k.rod('solid', { x, y: 0.5, z }, { x, y: 1.36, z }, 0.025, 0.025, sides, METAL);
  }
  k.rod('solid', { x: -2.2, y: 1.35, z: 5.6 }, { x: 2.2, y: 1.35, z: 5.6 }, 0.025, 0.025, sides, METAL);
  k.box('solid', 2.0, 0.03, 0.8, 0, 0.53, 5.9, DARK);
  for (const x of [-1.1, 0, 1.1]) k.rod('solid', { x, y: 0.5, z: 5.6 }, { x, y: 1.36, z: 5.6 }, 0.025, 0.025, sides, METAL);
  // aft: the engine house with its louvres, exhausts and the lift fan's grille on top
  k.box('solid', 3.6, 0.9, 1.6, 0, 0.95, -3.4, HULL, { bevel: bevel / 2 }).box('solid', 3.62, 0.3, 1.0, 0, 1.0, -3.4, DARK)
    .box('solid', 1.4, 0.04, 1.2, 0, 1.42, -3.4, DARK);
  for (const x of [-1.2, 1.2]) k.rod('solid', { x, y: 1.4, z: -3.2 }, { x, y: 1.9, z: -3.2 }, 0.1, 0.09, fine ? 10 : 6, METAL);
  // the ducts: slabs round each opening on a pylon, a red ring at the back, a guard grille in front of the fan
  const n = fine ? 16 : 8, chord = 2 * (DUCT_R + 0.22) * Math.tan(Math.PI / n) + 0.02;
  for (const cx of FANS) {
    k.box('solid', 0.5, 0.35, 0.8, cx, 0.65, FAN_Z, DUCT);
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n, s = Math.sin(a), c = Math.cos(a);
      k.box('solid', chord, 0.22, DUCT_D, cx + s * (DUCT_R + 0.11), FAN_Y + c * (DUCT_R + 0.11), FAN_Z, DUCT, { rz: -a })
        .box('solid', chord + 0.03, 0.26, 0.16, cx + s * (DUCT_R + 0.12), FAN_Y + c * (DUCT_R + 0.12), FAN_Z - DUCT_D / 2 + 0.06, STRIPE, { rz: -a });
    }
    const front = FAN_Z + DUCT_D / 2 - 0.03;
    k.box('solid', 2 * DUCT_R, 0.05, 0.05, cx, FAN_Y, front, METAL).box('solid', 0.05, 2 * DUCT_R, 0.05, cx, FAN_Y, front, METAL);
    for (const dx of [-0.5, 0.5]) k.box('solid', 0.05, 1.7, 0.05, cx + dx, FAN_Y, front, METAL);
  }
  if (!fine) {
    for (const x of [-2.12, 2.12]) k.box('solid', 0.06, 0.5, 0.5, x * 1.01, 0.95, 3.3, ORANGE);
    return k.build(ROLES);
  }
  // the skirt's finger seams down its sides and round its ends, its top's seam against the hull
  for (let z = -5.6; z < 5; z += 0.8) for (const sx of [-1, 1]) {
    const ys = [0.12, -0.2, -0.5, -0.9, -1.3, -1.7, -H + 0.02], pts = ys.map((y) => ({ x: sx * (bagX(y, z) + 0.005), y, z }));
    for (let i = 1; i < pts.length; i++) k.rod('solid', pts[i - 1], pts[i], 0.022, 0.022, 4, SEAM);
  }
  for (const x of [-1.8, -0.9, 0, 0.9, 1.8]) for (const sz of [-1, 1]) {
    const zAt = (y: number) => BAG.c.z + sz * BAG.r.z * Math.max(0, 1 - ((y - BAG.c.y) / BAG.r.y) ** 4 - (x / BAG.r.x) ** 4) ** 0.25;
    const ys = [0.12, -0.5, -1.3, -H + 0.02], pts = ys.map((y) => ({ x, y, z: zAt(y) + sz * 0.005 }));
    for (let i = 1; i < pts.length; i++) k.rod('solid', pts[i - 1], pts[i], 0.022, 0.022, 4, SEAM);
  }
  // the louvres in the engine house's band, life rings on the cabin's sides, the searchlight on the wheelhouse, the
  // grab rail along the roof's edge, the hull's drain ports
  for (const sx of [-1, 1]) {
    for (const y of [0.9, 0.98, 1.06]) k.box('solid', 0.03, 0.025, 0.9, sx * 1.815, y, -3.4, HULL, { rz: sx * 0.5 });
    k.disc('solid', 0.25, 0.07, sx * 2.13, 0.97, 3.3, 16, ORANGE).disc('solid', 0.15, 0.08, sx * 2.13, 0.97, 3.3, 12, HULL);
    k.rod('solid', { x: sx * 1.9, y: 2.8, z: -2.3 }, { x: sx * 1.9, y: 2.8, z: 2.0 }, 0.02, 0.02, 6, METAL);
    for (const z of [-2.3, -0.15, 2.0]) k.rod('solid', { x: sx * 1.9, y: 2.72, z }, { x: sx * 1.9, y: 2.8, z }, 0.02, 0.02, 4, METAL);
    for (const z of [-4.5, -1.5, 1.5]) k.box('solid', 0.02, 0.06, 0.18, sx * 2.6, 0.32, z, DARK);
  }
  k.rod('solid', { x: 0.6, y: 3.38, z: 3.5 }, { x: 0.6, y: 3.55, z: 3.5 }, 0.04, 0.04, 6, DARK);
  k.rod('solid', { x: 0.6, y: 3.62, z: 3.4 }, { x: 0.6, y: 3.62, z: 3.68 }, 0.1, 0.12, 12, DARK);
  k.rod('solid', { x: 0.6, y: 3.62, z: 3.68 }, { x: 0.6, y: 3.62, z: 3.7 }, 0.1, 0.1, 12, 0xfff2c8);
  return k.build(ROLES);
}

const geometry = once(() => ({ near: build(true), far: build(false) }));

class HovercraftLook implements CraftLook<'hovercraft'> {
  readonly group = new THREE.Group();
  private readonly fans: THREE.Group[] = [];
  private readonly rudders: THREE.Group[] = [];
  private readonly radar = new THREE.Group();
  private readonly blur: THREE.MeshBasicMaterial;
  private readonly lamps = new Lamps(this.group, 0.14);
  private readonly fan = new Spin();
  private readonly scan = new Spin();

  constructor() {
    const g = geometry();
    this.group.add(levels(meshes(g.near), meshes(g.far), NEAR));
    const part = parts();
    // the fans: a hub and five pitched blades each, and a faint disc so that they read as turning at any frame rate
    this.blur = new THREE.MeshBasicMaterial({ color: 0x202426, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    for (const cx of FANS) {
      const fan = new THREE.Group();
      fan.position.set(cx, FAN_Y, FAN_Z - 0.1);
      part(fan, METAL, [0.34, 0.34, 0.5], 0, 0, 0);
      for (let k = 0; k < 5; k++) {
        const arm = new THREE.Group();
        arm.rotation.z = k * 2 * Math.PI / 5;
        part(arm, DARK, [0.26, 0.8, 0.05], 0, 0.55, 0).rotation.y = 0.45;
        fan.add(arm);
      }
      fan.add(new THREE.Mesh(new THREE.CircleGeometry(0.96, 24), this.blur));
      this.fans.push(fan);
      this.group.add(fan);
      // two rudder vanes behind each duct, hinged at their leading edge
      for (const dx of [-0.45, 0.45]) {
        const vane = new THREE.Group();
        vane.position.set(cx + dx, FAN_Y, FAN_Z - DUCT_D / 2 - 0.08);
        part(vane, HULL, [0.06, 1.8, 0.6], 0, 0, -0.3);
        // (the stripe standing out of the vane's top and edges, not on them)
        part(vane, STRIPE, [0.07, 0.32, 0.62], 0, 0.76, -0.3);
        this.rudders.push(vane);
        this.group.add(vane);
      }
    }
    this.radar.position.set(0, 4.08, 2.8);
    part(this.radar, DARK, [1.0, 0.07, 0.16], 0, 0, 0);
    part(this.radar, METAL, [0.1, 0.08, 0.1], 0, -0.05, 0);
    this.group.add(this.radar);
    // red to port (+x), green to starboard, white on the mast, and the yellow flashing light a hovercraft shows
    this.lamps.add(0xff1a10, 2.16, 2.45, 3.7).add(0x10ff40, -2.16, 2.45, 3.7).add(0xfff4d8, 0, 3.9, 2.8).add(0xffc21a, 0, 3.5, 1.5, 'strobe');
    this.group.visible = false;
  }

  draw(c: CraftView<CoreOf<'hovercraft'>>, { dt, alpha, night, now }: CraftFrame) {
    const m = c.core.motion;
    placeYXZ(this.group, c.core.drawn(alpha));
    this.group.visible = true;
    // the engine runs while someone is in it (not in a wreck): the fans idle and wind up with the throttle, and run down once left
    const on = c.pilot !== null && !c.wreck, a = this.fan.step(on ? 9 + 55 * m.throttle : 0, 1.2, dt);
    this.fans[0].rotation.z = a;
    this.fans[1].rotation.z = -a;
    this.blur.opacity = Math.min(0.3, this.fan.rate / 120);
    // the vanes swing the jet to the side the craft turns to
    const rudder = 0.45 * Math.max(-1, Math.min(1, m.yaw / (m.cfg as SpecialLaw<'hovercraft'>).yaw));
    for (const v of this.rudders) v.rotation.y = rudder;
    this.radar.rotation.y = this.scan.step(on ? 3 : 0, 2, dt);
    this.lamps.update(night, now, on);
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'hovercraft'> = {
  look: () => new HovercraftLook(),
  name: 'Hovercraft',
  icon: 'boat',
  chase: { back: 22, up: 7.5, look: 1.8, drop: 0 },
  help: ['W/S thrust and reverse · A/D steer (it drifts) · E get out', 'Left stick: thrust, reverse and steer.'],
};
