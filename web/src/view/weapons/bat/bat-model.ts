import { solid, W, weaponModel } from '../weapon-model';

// a wooden baseball bat: a knob, a taped handle, the shaft swelling to the barrel, a cupped end, its brand mark
export const batModel = weaponModel('bat', solid('bat-body', (p) => {
  const { black, gunmetal, woodLight, wood, woodDark, tan } = W;
  p.rod(woodDark, [0, 0, -0.2], [0, 0, -0.17], 0.034, 0.03, 10);
  p.rod(black, [0, 0, -0.17], [0, 0, 0.1], 0.022, 0.023, 10);
  for (const z of [-0.13, -0.07, -0.01, 0.05]) p.rod(gunmetal, [0, 0, z], [0, 0, z + 0.014], 0.025, 0.025, 10);
  p.rod(woodLight, [0, 0, 0.1], [0, 0, 0.42], 0.021, 0.036, 10);
  p.rod(woodLight, [0, 0, 0.42], [0, 0, 0.78], 0.036, 0.042, 10);
  p.rod(wood, [0, 0, 0.78], [0, 0, 0.81], 0.042, 0.036, 10);
  p.box(tan, [0, 0.038, 0.5], [0.03, 0.006, 0.08]);
}));
