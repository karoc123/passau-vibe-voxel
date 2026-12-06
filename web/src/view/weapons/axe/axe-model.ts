import { solid, W, weaponModel } from '../weapon-model';

// a fire axe: a hickory haft swelling to its knob with a black grip wrapped round, a red head with a wide steel edge and
// a pick behind
export const axeModel = weaponModel('axe', solid('axe-body', (p) => {
  const { black, gunmetal, woodLight, wood, red, bright, steelLight } = W;
  // the haft, its knob, the grip and its wraps
  p.rod(woodLight, [0, 0, -0.16], [0, 0, 0.72], 0.024, 0.02, 8);
  p.rod(wood, [0, 0, -0.19], [0, 0, -0.15], 0.03, 0.03, 8);
  p.rod(black, [0, 0, -0.14], [0, 0, 0.1], 0.028, 0.028, 8);
  for (const z of [-0.1, -0.04, 0.02, 0.08]) p.rod(gunmetal, [0, 0, z], [0, 0, z + 0.012], 0.03, 0.03, 8);
  // the head: its eye round the haft, the blade tapering to a wide edge (up, +y), the pick (down)
  p.box(red, [0, 0.0, 0.67], [0.05, 0.08, 0.1]);
  p.hull(red, [
    [-0.025, 0.04, 0.63], [0.025, 0.04, 0.63], [-0.025, 0.04, 0.71], [0.025, 0.04, 0.71],
    [-0.01, 0.15, 0.6], [0.01, 0.15, 0.6], [-0.01, 0.15, 0.76], [0.01, 0.15, 0.76],
  ]);
  p.hull(bright, [
    [-0.01, 0.15, 0.6], [0.01, 0.15, 0.6], [-0.01, 0.15, 0.76], [0.01, 0.15, 0.76],
    [0, 0.19, 0.58], [0, 0.19, 0.78],
  ]);
  p.hull(red, [
    [-0.022, -0.04, 0.64], [0.022, -0.04, 0.64], [-0.022, -0.04, 0.7], [0.022, -0.04, 0.7],
    [0, -0.15, 0.665], [0, -0.15, 0.675],
  ]);
  p.box(steelLight, [0, -0.15, 0.67], [0.012, 0.02, 0.02]);
  p.rod(black, [0, 0, 0.72], [0, 0, 0.73], 0.016, 0.016, 6);
}));
