import { solid, W, weaponModel } from '../weapon-model';

/** where its bolt leaves (the hand's frame) */
export const CROSSBOW_MUZZLE = [0, 0.075, 0.64] as const;

// a crossbow: a wooden stock and pistol grip, a steel rail with a brass groove and a bolt laid in it, a riser with its
// foot stirrup, swept limbs with wheels at their tips, the string drawn back to the latch, a small sight
export const crossbowModel = weaponModel('crossbow-stock-and-limbs', solid('crossbow-body', (p) => {
  const { black, gunmetal, steel, steelLight, wood, woodDark, brass, olive, oliveDark, cord, red, glass } = W;
  // stock: the butt rising to the rail, a cheek rest, the pistol grip, a pad
  p.hull(wood, [
    [-0.035, 0.05, 0.02], [0.035, 0.05, 0.02], [-0.035, -0.04, 0.02], [0.035, -0.04, 0.02],
    [-0.045, 0.06, -0.38], [0.045, 0.06, -0.38], [-0.045, -0.12, -0.38], [0.045, -0.12, -0.38],
  ]);
  p.box(woodDark, [0, 0.07, -0.25], [0.05, 0.03, 0.16]);
  p.box(wood, [0, -0.1, -0.03], [0.05, 0.16, 0.07], { rx: 0.3 });
  p.box(black, [0, -0.03, -0.39], [0.095, 0.19, 0.02]);
  // trigger guard and trigger
  p.box(steel, [0, -0.07, 0.07], [0.02, 0.012, 0.12]);
  p.box(steel, [0, -0.045, 0.125], [0.02, 0.05, 0.012]);
  p.box(steelLight, [0, -0.04, 0.05], [0.01, 0.045, 0.01], { rx: 0.3 });
  // the rail, its groove, the latch the string is held in
  p.box(gunmetal, [0, 0.035, 0.32], [0.07, 0.055, 0.62]);
  p.box(brass, [0, 0.064, 0.34], [0.02, 0.006, 0.56]);
  p.box(black, [0, 0.075, 0.1], [0.06, 0.04, 0.06]);
  // a bolt laid in: its shaft, broadhead and vanes
  p.rod(cord, [0, 0.076, 0.11], [0, 0.076, 0.58], 0.008, 0.008, 6);
  p.hull(steelLight, [[0, 0.076, 0.66], [-0.015, 0.076, 0.58], [0.015, 0.076, 0.58], [0, 0.09, 0.58], [0, 0.062, 0.58]]);
  p.box(red, [0, 0.086, 0.15], [0.004, 0.02, 0.06]);
  p.box(red, [0.01, 0.076, 0.15], [0.02, 0.004, 0.06]);
  // the riser across the rail's front, the stirrup under it
  p.box(steel, [0, 0.04, 0.6], [0.14, 0.08, 0.06]);
  p.box(steel, [-0.05, -0.02, 0.64], [0.012, 0.09, 0.012]);
  p.box(steel, [0.05, -0.02, 0.64], [0.012, 0.09, 0.012]);
  p.box(steel, [0, -0.065, 0.64], [0.112, 0.012, 0.012]);
  // limbs (two pieces each side, swept back), their wheels, the string to the latch
  const lay = (ax: number, az: number, bx: number, bz: number, hex: number, w: number, h: number, y: number) =>
    p.box(hex, [(ax + bx) / 2, y, (az + bz) / 2], [w, h, Math.hypot(ax - bx, az - bz)], { ry: Math.atan2(bx - ax, bz - az) });
  for (const s of [-1, 1]) {
    lay(0.06 * s, 0.6, 0.29 * s, 0.53, olive, 0.03, 0.05, 0.05);
    lay(0.29 * s, 0.53, 0.47 * s, 0.4, oliveDark, 0.026, 0.04, 0.05);
    p.rod(gunmetal, [0.47 * s, 0.02, 0.4], [0.47 * s, 0.08, 0.4], 0.026, 0.026, 8);
    lay(0.47 * s, 0.4, 0.03 * s, 0.1, cord, 0.008, 0.008, 0.075);
  }
  // a small sight on the rail
  p.box(black, [0, 0.09, 0.25], [0.03, 0.02, 0.06]);
  p.rod(black, [0, 0.12, 0.22], [0, 0.12, 0.3], 0.02, 0.02, 8);
  p.rod(glass, [0, 0.12, 0.3], [0, 0.12, 0.304], 0.016, 0.016, 8);
}));
