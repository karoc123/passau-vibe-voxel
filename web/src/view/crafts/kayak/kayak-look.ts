import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import * as THREE from 'three';
import { Kit, ROLES, hullLoft, levels, meshes, once, strake, superellipsoid, type Frame, type Parts } from '../air-kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// The kayak: a long, narrow sea-kayak hull in a bright red over a pale bottom, the deck domed over it with its lines
// and the oval cockpit a little aft of the middle (sim seat: hips at the waterline, 0.2 m aft). With nobody in it the
// double-bladed paddle lies across the deck in front of the cockpit; sat in, the paddler's figure holds it (avatars).

const HULL = 0xd8341e, BOTTOM = 0xe9e4d6, DECK = 0xd8341e, COCKPIT = 0x16191c, COAMING = 0x2a2e33, LINE = 0x22262a,
  SHAFT = 0x30363c, BLADE = 0xf2c230;
const SHEER = 0.14;
const FRAMES: Frame[] = [
  { z: -1.9, keel: 0.06, chine: [0.02, 0.1], sheer: [0.04, SHEER + 0.02] },
  { z: -1.5, keel: -0.08, chine: [0.17, 0.0], sheer: [0.22, SHEER] },
  { z: -0.6, keel: -0.15, chine: [0.32, -0.06], sheer: [0.37, SHEER] },
  { z: 0.3, keel: -0.15, chine: [0.33, -0.06], sheer: [0.37, SHEER] },
  { z: 1.3, keel: -0.1, chine: [0.2, 0.0], sheer: [0.25, SHEER + 0.01] },
  { z: 1.9, keel: 0.08, chine: [0.02, 0.12], sheer: [0.04, SHEER + 0.04] },
];

// the paddle resting across the deck ahead of the cockpit (with a paddler it is in the figure's hands)
// (its own few triangles at every distance, beside the hull's one pair of levels: shown or not as a whole)
function paddle() {
  const k: Parts = new Kit(), y = 0.3, z = 0.55;
  k.rod('solid', { x: -1.0, y, z }, { x: 1.0, y, z }, 0.016, 0.016, 6, SHAFT);
  for (const sx of [-1, 1]) k.box('solid', 0.42, 0.012, 0.15, sx * 1.12, y, z, BLADE);
  return k.build(ROLES);
}

function build(fine: boolean) {
  const k: Parts = new Kit(), ring = fine ? 16 : 8, rings = fine ? 8 : 5;
  hullLoft(k, FRAMES, (c) => ['solid', c.y < 0.0 ? BOTTOM : HULL], fine ? [0.0] : []);
  // the deck domed over the sheer, higher at the cockpit; the cockpit's opening and its coaming
  k.hull('solid', superellipsoid({ x: 0, y: SHEER - 0.01, z: 0 }, { x: 0.36, y: 0.13, z: 1.88 }, 2.2, { y: [SHEER - 0.01, 1] }, rings, ring), DECK);
  k.hull('solid', superellipsoid({ x: 0, y: SHEER, z: -0.2 }, { x: 0.3, y: 0.2, z: 0.5 }, 2.4, { y: [SHEER, 1] }, rings, ring), DECK);
  k.hull('solid', superellipsoid({ x: 0, y: 0.31, z: -0.2 }, { x: 0.25, y: 0.04, z: 0.42 }, 2.2, {}, 4, ring), COCKPIT);
  strake(k, FRAMES.slice(1, 5), () => SHEER, 0.012, 4, LINE, 0.005);
  if (!fine) return k.build(ROLES);
  // the coaming's lip round the opening, the deck lines fore and aft, the skeg at the stern
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI, b = ((i + 1) / n) * 2 * Math.PI, p = (t: number) => ({ x: 0.26 * Math.cos(t), y: 0.34, z: -0.2 + 0.44 * Math.sin(t) });
    k.rod('solid', p(a), p(b), 0.014, 0.014, 4, COAMING);
  }
  for (const [z0, z1] of [[0.4, 1.5], [-0.8, -1.5]]) for (const sx of [-1, 1]) {
    k.rod('solid', { x: sx * 0.16, y: 0.26, z: z0 }, { x: sx * 0.06, y: 0.2, z: z1 }, 0.006, 0.006, 4, LINE);
  }
  k.rod('solid', { x: -0.16, y: 0.26, z: 0.9 }, { x: 0.16, y: 0.26, z: 0.9 }, 0.006, 0.006, 4, LINE);
  k.box('solid', 0.02, 0.12, 0.3, 0, -0.1, -1.55, LINE);
  return k.build(ROLES);
}

const geometry = once(() => ({ near: build(true), far: build(false), paddle: paddle() }));

class KayakLook implements CraftLook<'kayak'> {
  readonly group = new THREE.Group();
  private readonly resting: THREE.Object3D;

  constructor() {
    const g = geometry();
    this.resting = meshes(g.paddle);
    this.group.add(levels(meshes(g.near), meshes(g.far), 'kayak'), this.resting);
    this.hide();
  }

  draw(c: CraftView<CoreOf<'kayak'>>, { alpha }: CraftFrame) {
    const d = c.core.drawn(alpha);
    placeYXZ(this.group, { ...d, bank: d.roll });
    this.resting.visible = c.pilot === null;
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'kayak'> = {
  look: () => new KayakLook(),
  name: 'Kayak',
  icon: 'boat',
};
