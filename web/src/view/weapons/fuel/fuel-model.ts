import { solid, W, weaponModel } from '../weapon-model';

// a red jerrycan: its body with the pressed X on each side and a seam round it, three handles on top (the hand in the
// middle one), the spout with its cap on a clamp
export const fuelModel = weaponModel('fuel', solid('fuel-body', (p) => {
  const { red, wrap, gunmetal, black, steelLight } = W;
  p.box(red, [0, -0.09, 0.08], [0.12, 0.3, 0.23]);
  p.box(wrap, [0, -0.09, 0.08], [0.124, 0.3, 0.01]);
  p.box(wrap, [0, 0.062, 0.08], [0.1, 0.006, 0.21]);
  for (const x of [-1, 1]) for (const s of [-1, 1]) {
    p.box(wrap, [0.062 * x, -0.09, 0.08], [0.006, 0.3, 0.02], { rx: 0.62 * s });
  }
  // handles: three bars on posts, the middle one in the hand
  for (const z of [-0.02, 0.06, 0.14]) {
    p.box(red, [0, 0.07, z - 0.02], [0.03, 0.03, 0.012]);
    p.box(red, [0, 0.07, z + 0.02], [0.03, 0.03, 0.012]);
  }
  p.box(red, [0, 0.09, 0.06], [0.03, 0.016, 0.24]);
  // the spout at the front corner, its cap and clamp
  p.rod(gunmetal, [0, 0.06, 0.18], [0, 0.11, 0.22], 0.02, 0.02, 8);
  p.rod(black, [0, 0.11, 0.22], [0, 0.125, 0.232], 0.024, 0.024, 8);
  p.box(steelLight, [0, 0.09, 0.17], [0.01, 0.02, 0.05]);
}));
