import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { CraftView } from '../../../client/sim-client';
import { craftOf, type CoreOf } from '../../../sim/crafts';
import { Kit, Lamps, ROLES, SOLID, beamAt, hullLoft, levels, mesh, meshes, once, propeller, strake, superellipsoid, type Frame,
  type Parts } from '../air-kit';
import { Spin, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';
import { Wake } from '../speedboat-hull';

// The Zille: a 10 m flat-bottomed river boat, its tarred planking under a varnished top strake, the bottom sweeping up
// into the long raised bow (the Gransl) decked over at its point; light floorboards between the sides (the sim's deck
// one stands on), four thwarts for two each and the stern thwart beside the outboard's tiller. Near the camera with its
// planks' seams, ribs, oarlocks and the Passau flag at the stern, further out the same shape coarser. Foam off its
// stern at speed. Local frame as the river boats': x across (+x the port side), y up from the waterline, z along, +z
// the bow.

const TAR = 0x2c2622, BOTTOM = 0x1d1a18, LARCH = 0xb5793f, FLOOR = 0xcfae7c, THWART = 0xb98a55, SEAM = 0x5a4430, RIB = 0x8a6038,
  ENGINE = 0x2e3237, COWL = 0xd9dcdf, STEEL = 0xb9c0c6, RED = 0xc8202a, WHITE = 0xf2f0ea;
// (the floorboards where the sim's deck is: what is stood on is what is seen)
const ZILLE = craftOf('zille').solid, SOLE = 'body' in ZILLE ? ZILLE.body.top : 0, WALL = 0.06;
const FRAMES: Frame[] = [
  { z: -4.7, keel: -0.16, chine: [0.75, -0.15], sheer: [0.95, 0.7], flare: 0.02 },
  { z: -3.6, keel: -0.29, chine: [0.85, -0.28], sheer: [1.08, 0.62], flare: 0.03 },
  { z: -1.0, keel: -0.31, chine: [0.88, -0.3], sheer: [1.1, 0.6], flare: 0.03 },
  { z: 1.5, keel: -0.29, chine: [0.82, -0.28], sheer: [1.05, 0.62], flare: 0.03 },
  { z: 3.2, keel: -0.11, chine: [0.6, -0.1], sheer: [0.86, 0.75], flare: 0.02 },
  { z: 4.3, keel: 0.2, chine: [0.32, 0.22], sheer: [0.55, 0.95] },
  { z: 5.0, keel: 0.6, chine: [0.06, 0.62], sheer: [0.14, 1.15] },
];
// open over the floorboards aft of the bow's bulkhead, decked from it to the point
const AFT = FRAMES.slice(0, 5), FORE = FRAMES.slice(4), BULKHEAD = FORE[0].z;
// the top strake's lower edge; the thwarts' tops and places along (the stern's first)
const STRAKE = 0.48, THWART_Y = 0.5, THWARTS = [-3.95, -2.5, -1.1, 0.3, 1.7];
const PROP = { y: -0.38, z: -5.2 };
const side = (y: number) => (y < 0 ? BOTTOM : y > STRAKE ? LARCH : TAR);

/** the sheer's half width and height at z (between the frames) */
function sheerAt(z: number): [number, number] {
  const i = Math.min(FRAMES.length - 2, Math.max(0, FRAMES.findIndex((f) => f.z >= z) - 1)), a = FRAMES[i], b = FRAMES[i + 1];
  const t = (z - a.z) / (b.z - a.z);
  return [a.sheer[0] + (b.sheer[0] - a.sheer[0]) * t, a.sheer[1] + (b.sheer[1] - a.sheer[1]) * t];
}

/** the side's half width at z, height y (between the frames) */
function beamAtZ(z: number, y: number) {
  const i = Math.min(FRAMES.length - 2, Math.max(0, FRAMES.findIndex((f) => f.z >= z) - 1)), a = FRAMES[i], b = FRAMES[i + 1];
  const t = (z - a.z) / (b.z - a.z);
  return beamAt(a, y) + (beamAt(b, y) - beamAt(a, y)) * t;
}

function build(fine: boolean) {
  const k: Parts = new Kit(), bands = [0, STRAKE];
  // the hull: aft cut at the floorboards, forward whole to the sheer, its deck on top and the bulkhead facing aft
  hullLoft(k, AFT, (c, n) => (n.z > 0.999 && c.z > BULKHEAD - 0.01 ? null : n.y > 0.999 && c.y > SOLE - 0.01 ? ['solid', FLOOR] : ['solid', side(c.y)]), bands, SOLE);
  hullLoft(k, FORE, (c, n) => (n.z < -0.999 ? ['solid', THWART] : n.y > 0.6 && c.y > 0.7 ? ['solid', LARCH] : ['solid', side(c.y)]), bands);
  // the sides over the floorboards up to the sheer, in two strakes (tarred, then the varnished top one), bare wood
  // inside, a capping rail on top
  for (let i = 0; i + 1 < AFT.length; i++) for (const sx of [-1, 1]) for (const [lo, top] of [[false, false], [true, true]]) {
    const at = (f: Frame, w: number, up: boolean) => {
      const y = up ? (top ? f.sheer[1] : STRAKE) : lo ? STRAKE : SOLE;
      return new THREE.Vector3(sx * (beamAt(f, y) - w), y, f.z);
    };
    const pts = [AFT[i], AFT[i + 1]].flatMap((f) => [0, WALL].flatMap((w) => [at(f, w, false), at(f, w, true)]));
    k.sorted(new ConvexGeometry(pts), (c, n) => (Math.abs(n.z) > 0.999 && c.z > AFT[0].z + 0.01 ? null
      : n.y > 0.5 ? ['solid', LARCH] : sx * n.x < -0.3 ? ['solid', RIB] : ['solid', top ? LARCH : TAR]));
  }
  // the transom's inside
  k.box('solid', 2 * beamAt(AFT[0], SOLE) + 0.2, AFT[0].sheer[1] - SOLE, WALL, 0, (AFT[0].sheer[1] + SOLE) / 2, AFT[0].z + WALL / 2, RIB);
  // the capping rail along the sheer
  strake(k, FRAMES, (f) => f.sheer[1] - 0.02, 0.03, fine ? 6 : 4, LARCH, 0.01);
  // the thwarts, side to side
  for (const z of THWARTS) {
    const w = 2 * (beamAtZ(z, THWART_Y) - WALL);
    k.box('solid', w, 0.05, 0.3, 0, THWART_Y - 0.025, z, THWART, { bevel: fine ? 0.012 : 0 });
  }
  // the outboard on the transom: the clamp, the cowling, its lower case, the leg and plate, the gearcase; the tiller
  // reaching forward to the pilot's right hand
  const tz = AFT[0].z, ty = AFT[0].sheer[1];
  k.box('solid', 0.26, 0.3, 0.16, 0, ty - 0.05, tz - 0.08, ENGINE);
  k.hull('solid', superellipsoid({ x: 0, y: ty + 0.32, z: tz - 0.36 }, { x: 0.22, y: 0.26, z: 0.3 }, 2.6, { y: [ty + 0.12, ty + 0.62] }, fine ? 8 : 4, fine ? 14 : 8), COWL);
  k.box('solid', 0.36, 0.2, 0.48, 0, ty + 0.06, tz - 0.36, ENGINE, { bevel: fine ? 0.03 : 0 });
  k.box('solid', 0.13, ty - PROP.y, 0.24, 0, (ty + PROP.y) / 2, tz - 0.38, ENGINE);
  k.box('solid', 0.36, 0.025, 0.42, 0, PROP.y + 0.12, tz - 0.4, ENGINE);
  k.rod('solid', { x: 0, y: PROP.y, z: tz - 0.22 }, { x: 0, y: PROP.y, z: PROP.z + 0.06 }, 0.065, 0.05, fine ? 8 : 4, ENGINE);
  k.rod('solid', { x: 0, y: ty + 0.18, z: tz - 0.12 }, { x: -0.26, y: ty + 0.12, z: tz + 0.62 }, 0.028, 0.022, fine ? 6 : 4, ENGINE);
  // the stern light's and flag's staff at the port quarter, the bow's stem post
  const [qx, qy] = sheerAt(-4.45);
  k.rod('solid', { x: qx - 0.05, y: qy, z: -4.45 }, { x: qx - 0.05, y: qy + 1.0, z: -4.45 }, 0.022, 0.018, fine ? 6 : 4, LARCH);
  k.rod('solid', { x: 0, y: 1.05, z: 4.9 }, { x: 0, y: 1.3, z: 5.08 }, 0.05, 0.04, fine ? 6 : 4, LARCH);
  // the Passau flag on the staff, red over white (from the chase camera's distance too)
  k.box('solid', 0.008, 0.11, 0.34, qx - 0.05, qy + 0.89, -4.64, RED);
  k.box('solid', 0.008, 0.11, 0.34, qx - 0.05, qy + 0.78, -4.64, WHITE);
  if (!fine) return k.build(ROLES);
  // the floorboards' seams, the ribs inside the sides, the planks' seams outside
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) k.box('solid', 0.012, 0.004, 7.6, x, SOLE + 0.002, -0.85, SEAM);
  for (let z = -4.2; z < 3.0; z += 0.7) for (const sx of [-1, 1]) {
    const lo = beamAtZ(z, SOLE), [hx, hy] = sheerAt(z);
    k.rod('solid', { x: sx * (lo - WALL - 0.02), y: SOLE, z }, { x: sx * (hx - WALL - 0.02), y: hy - 0.04, z }, 0.025, 0.025, 4, RIB);
  }
  strake(k, FRAMES.slice(0, 6), (f) => f.chine[1] + 0.2, 0.012, 4, SEAM, 0.002);
  strake(k, FRAMES.slice(0, 6), () => STRAKE, 0.014, 4, SEAM, 0.004);
  // the oarlocks at the middle thwart, the outboard's cowling stripe, its fuel can under the stern thwart
  for (const sx of [-1, 1]) {
    const [x, y] = sheerAt(-1.1);
    k.rod('solid', { x: sx * (x - 0.03), y, z: -1.1 }, { x: sx * (x - 0.03), y: y + 0.12, z: -1.1 }, 0.015, 0.015, 4, STEEL);
  }
  k.hull('solid', superellipsoid({ x: 0, y: ty + 0.32, z: tz - 0.36 }, { x: 0.225, y: 0.26, z: 0.305 }, 2.6, { y: [ty + 0.26, ty + 0.3] }, 4, 14), RED);
  k.box('solid', 0.28, 0.24, 0.36, 0.45, SOLE + 0.12, -3.95, RED, { bevel: 0.02 });
  k.box('solid', 0.18, 0.04, 0.03, 0.45, SOLE + 0.26, -3.85, ENGINE);
  k.box('solid', 0.025, 0.18, 0.2, 0, PROP.y - 0.12, PROP.z + 0.1, ENGINE);
  return k.build(ROLES);
}

const geometry = once(() => ({ near: build(true), far: build(false) }));
const screw = once(() => {
  const k: Parts = new Kit();
  propeller(k, { blades: 3, r: 0.15, chord: 0.1, hex: 0x8e959c, spinner: ENGINE, hub: 0.045, nose: 0.09, pitch: 0.6, sides: 8 });
  return k.build(['solid']).solid;
});

class ZilleLook implements CraftLook<'zille'> {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly lamps = new Lamps(this.body, 0.09);
  private readonly prop = new THREE.Group();
  private readonly spin = new Spin();
  private readonly wake = new Wake(0.75, -4.7);
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor() {
    const g = geometry(), near = meshes(g.near);
    // (the propeller turns with the way it makes, near the camera only)
    this.prop.position.set(0, PROP.y, PROP.z);
    const blades = mesh(screw(), SOLID);
    blades.rotation.y = Math.PI;
    this.prop.add(blades);
    near.add(this.prop);
    this.body.add(levels(near, meshes(g.far), 'zille'));
    // red to port (+x), green to starboard, on the bow's sides; white atop the stern staff
    const [bx, by] = sheerAt(3.6), [qx, qy] = sheerAt(-4.45);
    this.lamps.add(0xff2a1a, bx + 0.02, by + 0.04, 3.6).add(0x22ff55, -bx - 0.02, by + 0.04, 3.6).add(0xfff4d8, qx - 0.05, qy + 1.04, -4.45);
    this.group.add(this.body, this.wake.mesh);
    this.group.visible = false;
  }

  hide() {
    this.group.visible = false;
    this.wake.clear();
  }

  get anchor() { return this.body; }

  draw(c: CraftView<CoreOf<'zille'>>, { dt, alpha, night, now }: CraftFrame) {
    const m = c.core.motion, d = c.core.drawn(alpha);
    this.group.visible = true;
    this.body.position.set(d.x, d.y, d.z);
    this.body.quaternion.setFromEuler(this.e.set(-d.pitch, d.h, d.roll));
    this.lamps.update(night, now);
    this.prop.rotation.z = this.spin.step(c.wreck ? 0 : m.speed * 9, 3, dt);
    this.wake.draw(d, m.speed, m.t, night);
  }
}

export const show: CraftShow<'zille'> = {
  look: () => new ZilleLook(),
  name: 'Zille',
  icon: 'boat',
};
