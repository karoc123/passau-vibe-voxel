import * as THREE from 'three';
import { Kit } from '../kit';

// A weapon's model in the hand, the figure's hand and on the ground is one: its parts (boxes with bevelled edges, rods,
// hulls, shapes) merged once into one vertex-coloured geometry, each model of it a mesh of that geometry and the one
// material. A weapon is drawn in one call wherever it is, and taking one up or a figure arming builds nothing.

/** the weapons' colours, each one of the voxels' (scripts/palette.json, its id after it) */
export const W = {
  black: 0x282830, // 582
  gunmetal: 0x303838, // 443
  steel: 0x3c4048, // 38
  steelLight: 0x686c74, // 41
  bright: 0xa8a8a8, // 83
  blade: 0xe0e4e8, // 36
  wood: 0x785c44, // 30
  woodDark: 0x60483c, // 238
  woodLight: 0x9c6c48, // 299
  olive: 0x485838, // 662
  oliveDark: 0x384830, // 612
  oliveLight: 0x607050, // 380
  tan: 0x908454, // 193
  brass: 0xc8a048, // 432
  red: 0xa83c30, // 969
  signal: 0xec2824, // 1137
  orange: 0xe46830, // 1071
  amber: 0xe8b03c, // 37
  glass: 0x407888, // 657
  cord: 0xccccc4, // 81
  wrap: 0x783024, // 761
} as const;

type V3 = readonly [number, number, number];
const ROLE = 'w';
// edges bevelled on a part at least this thick (m), by this share of its thinnest side, at most MAX_BEVEL
const BEVEL_FROM = 0.03, BEVEL_SHARE = 0.12, MAX_BEVEL = 0.008;

/** what a weapon's builder lays its parts with (the hand's frame: the grip near the origin, the barrel along +z, up
 * +y; m) */
export class Parts {
  /** how many parts were laid */
  count = 0;
  constructor(readonly kit: Kit<typeof ROLE>) {}

  /** a box of size centred at c, turned rx, ry, rz (rad) about its centre; bevel: its edges' (default by its size) */
  box(hex: number, c: V3, size: V3, o: { rx?: number; ry?: number; rz?: number; bevel?: number } = {}) {
    const thin = Math.min(...size), bevel = o.bevel ?? (thin >= BEVEL_FROM ? Math.min(MAX_BEVEL, thin * BEVEL_SHARE) : 0);
    this.kit.box(ROLE, size[0], size[1], size[2], c[0], c[1], c[2], hex, { ...o, bevel });
    this.count++;
    return this;
  }

  /** a rod from p to q, radius r0 at p and r1 at q, of sides sides */
  rod(hex: number, p: V3, q: V3, r0: number, r1 = r0, sides = 8) {
    this.kit.rod(ROLE, { x: p[0], y: p[1], z: p[2] }, { x: q[0], y: q[1], z: q[2] }, r0, r1, sides, hex);
    this.count++;
    return this;
  }

  /** the convex hull of points */
  hull(hex: number, points: readonly V3[]) {
    this.kit.hull(ROLE, points.map(([x, y, z]) => ({ x, y, z })), hex);
    this.count++;
    return this;
  }

  /** any geometry (in place) as one part */
  shape(hex: number, g: THREE.BufferGeometry) {
    this.kit.add(ROLE, g, hex);
    this.count++;
    return this;
  }
}

const MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });

/** a part of a weapon's model as build lays it, merged once (the first time it is drawn); each call a mesh of it named
 * name. Its geometry's userData.parts: how many parts it was built of */
export function solid(name: string, build: (p: Parts) => void): () => THREE.Mesh {
  let geometry: THREE.BufferGeometry | null = null;
  return () => {
    if (!geometry) {
      const p = new Parts(new Kit<typeof ROLE>());
      build(p);
      geometry = p.kit.build([ROLE])[ROLE];
      geometry.userData.parts = p.count;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
    const m = new THREE.Mesh(geometry, MATERIAL);
    m.name = name;
    return m;
  };
}

/** a weapon's model: its solids under one group (a part that moves on its own, a pump's foregrip, a solid of its own) */
export function weaponModel(name: string, ...solids: (() => THREE.Object3D)[]) {
  return () => {
    const g = new THREE.Group();
    g.name = name;
    for (const s of solids) g.add(s());
    return g;
  };
}
