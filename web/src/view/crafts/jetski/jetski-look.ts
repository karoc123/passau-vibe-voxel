import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import * as THREE from 'three';
import { Kit, ROLES, hullLoft, levels, meshes, once, strake, superellipsoid, type Frame, type Parts } from '../air-kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// The jet ski: a sit-down runabout, a white vee hull over a graphite bottom, the orange hood swelling over the bow, the
// saddle on its pedestal with the footwells either side, the steering pod with its bar ahead of the rider (sim seat:
// hips at 0.88 m, 0.48 m aft). Near the camera with its grips, mirrors, visor and pump, further out coarser.

const NEAR = 40;
const HULL = 0xf2f1ec, BOTTOM = 0x2a2f36, DECK = 0xf26a1b, DARK = 0x1e2328, SADDLE = 0x2c3036, PIPING = 0x6b7178, RUBBER = 0x15181b,
  STEEL = 0xb9c0c6, GLASS = 0x2a4250, FLOOR = 0xd6d3cb;
// the hull's flat top (the footwells' floor) and the frames under it
const TOP = 0.24;
const FRAMES: Frame[] = [
  { z: -1.55, keel: -0.2, chine: [0.5, -0.08], sheer: [0.58, 0.22] },
  { z: -0.6, keel: -0.24, chine: [0.54, -0.1], sheer: [0.62, 0.24], flare: 0.02 },
  { z: 0.5, keel: -0.24, chine: [0.5, -0.06], sheer: [0.6, 0.27], flare: 0.02 },
  { z: 1.15, keel: -0.12, chine: [0.34, 0.04], sheer: [0.48, 0.3] },
  { z: 1.6, keel: 0.12, chine: [0.06, 0.2], sheer: [0.12, 0.34] },
];

function build(fine: boolean) {
  const k: Parts = new Kit(), ring = fine ? 16 : 8, rings = fine ? 8 : 5;
  hullLoft(k, FRAMES, (c, n) => (n.y > 0.999 && c.y > TOP - 0.01 ? ['solid', FLOOR] : ['solid', c.y < 0.02 ? BOTTOM : HULL]), fine ? [0.02] : [], TOP);
  strake(k, FRAMES.slice(0, 4), () => TOP - 0.03, 0.03, fine ? 6 : 4, DARK, 0.01);
  // the hood over the bow, the pedestal under the saddle, the saddle, the steering pod
  k.hull('solid', superellipsoid({ x: 0, y: 0.26, z: 0.72 }, { x: 0.5, y: 0.26, z: 0.92 }, 2.6, { y: [0.2, 0.6], z: [-0.05, 1.62] }, rings, ring), DECK);
  k.hull('solid', superellipsoid({ x: 0, y: 0.4, z: -0.6 }, { x: 0.24, y: 0.3, z: 0.62 }, 4, { y: [0.15, 0.6] }, rings, ring), DECK);
  k.hull('solid', superellipsoid({ x: 0, y: 0.6, z: -0.58 }, { x: 0.22, y: 0.24, z: 0.66 }, 3.2, { y: [0.5, 0.84] }, rings, ring), SADDLE);
  k.hull('solid', superellipsoid({ x: 0, y: 0.58, z: 0.42 }, { x: 0.2, y: 0.3, z: 0.3 }, 2.8, { y: [0.4, 0.86] }, rings, ring), DECK);
  // the bar across the pod, its grips; the platform and the pump's nozzle at the stern; the grab handle behind the saddle
  k.rod('solid', { x: 0, y: 0.84, z: 0.38 }, { x: 0, y: 0.97, z: 0.3 }, 0.04, 0.035, fine ? 8 : 4, DARK);
  k.rod('solid', { x: -0.3, y: 0.97, z: 0.28 }, { x: 0.3, y: 0.97, z: 0.28 }, 0.018, 0.018, fine ? 8 : 4, STEEL);
  for (const sx of [-1, 1]) k.rod('solid', { x: sx * 0.24, y: 0.97, z: 0.28 }, { x: sx * 0.38, y: 0.97, z: 0.28 }, 0.026, 0.026, fine ? 8 : 4, RUBBER);
  k.box('solid', 0.96, 0.05, 0.3, 0, 0.0, -1.68, BOTTOM);
  k.rod('solid', { x: 0, y: -0.08, z: -1.45 }, { x: 0, y: -0.08, z: -1.78 }, 0.09, 0.07, fine ? 10 : 6, DARK);
  if (!fine) return k.build(ROLES);
  // the footwells' mats, the saddle's piping and its strap, the hood's vents and its stripe, the visor, mirrors and
  // the gauge on the pod, the grab handle, the spray rails
  for (const sx of [-1, 1]) {
    k.box('solid', 0.28, 0.03, 1.1, sx * 0.4, TOP + 0.015, -0.55, RUBBER);
    k.box('solid', 0.06, 0.012, 0.16, sx * 0.3, 0.5, 1.12, DARK, { rx: -0.25, ry: sx * 0.3 });
    k.rod('solid', { x: sx * 0.2, y: 0.97, z: 0.36 }, { x: sx * 0.27, y: 1.04, z: 0.4 }, 0.008, 0.008, 4, DARK);
    k.box('solid', 0.09, 0.05, 0.015, sx * 0.29, 1.06, 0.41, DARK, { ry: sx * 0.3 });
  }
  k.hull('solid', superellipsoid({ x: 0, y: 0.6, z: -0.58 }, { x: 0.225, y: 0.24, z: 0.665 }, 3.2, { y: [0.48, 0.52] }, 4, ring), PIPING);
  k.box('solid', 0.46, 0.02, 0.05, 0, 0.845, -0.62, PIPING);
  k.box('solid', 0.1, 0.06, 0.012, 0, 0.84, 0.66, PIPING, { rx: 0.3 });
  k.hull('glass', [{ x: -0.16, y: 0.8, z: 0.58 }, { x: 0.16, y: 0.8, z: 0.58 }, { x: -0.14, y: 0.94, z: 0.5 }, { x: 0.14, y: 0.94, z: 0.5 },
    { x: -0.16, y: 0.8, z: 0.565 }, { x: 0.16, y: 0.8, z: 0.565 }, { x: -0.14, y: 0.94, z: 0.487 }, { x: 0.14, y: 0.94, z: 0.487 }], GLASS);
  k.rod('solid', { x: 0, y: 0.82, z: -1.2 }, { x: 0, y: 0.82, z: -1.32 }, 0.018, 0.018, 4, DARK);
  for (const sx of [-1, 1]) k.rod('solid', { x: sx * 0.15, y: 0.62, z: -1.2 }, { x: sx * 0.15, y: 0.82, z: -1.2 }, 0.018, 0.018, 4, DARK);
  k.rod('solid', { x: -0.15, y: 0.82, z: -1.2 }, { x: 0.15, y: 0.82, z: -1.2 }, 0.018, 0.018, 4, DARK);
  strake(k, FRAMES.slice(0, 4), (f) => f.chine[1] + 0.06, 0.015, 4, BOTTOM, 0.004);
  return k.build(ROLES);
}

const geometry = once(() => ({ near: build(true), far: build(false) }));

class JetskiLook implements CraftLook<'jetski'> {
  readonly group = new THREE.Group();

  constructor() {
    const g = geometry();
    this.group.add(levels(meshes(g.near), meshes(g.far), NEAR));
    this.hide();
  }

  draw(c: CraftView<CoreOf<'jetski'>>, { alpha }: CraftFrame) {
    const d = c.core.drawn(alpha);
    placeYXZ(this.group, { ...d, bank: d.roll });
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'jetski'> = {
  look: () => new JetskiLook(),
  name: 'Jet ski',
  icon: 'boat',
};
