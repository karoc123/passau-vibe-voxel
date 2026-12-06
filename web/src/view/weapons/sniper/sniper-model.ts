import { solid, W, weaponModel } from '../weapon-model';

/** where its bullet leaves (the hand's frame) */
export const SNIPER_MUZZLE = [0, 0.035, 0.875] as const;

// a bolt-action sniper rifle: a long wooden stock with a cheek rest and a pistol grip, a steel receiver with its bolt
// handle, a long barrel ending in a muzzle brake, a big scope on two rings with its turrets, a folded bipod
export const sniperModel = weaponModel('sniper-rifle', solid('sniper-body', (p) => {
  const { black, gunmetal, steel, steelLight, wood, woodDark, glass } = W;
  // stock: butt, cheek rest, pistol grip, pad
  p.hull(wood, [
    [-0.035, 0.04, -0.08], [0.035, 0.04, -0.08], [-0.035, -0.04, -0.08], [0.035, -0.04, -0.08],
    [-0.04, 0.05, -0.38], [0.04, 0.05, -0.38], [-0.04, -0.11, -0.38], [0.04, -0.11, -0.38],
    [-0.03, -0.06, -0.2], [0.03, -0.06, -0.2],
  ]);
  p.box(woodDark, [0, 0.07, -0.26], [0.05, 0.035, 0.18]);
  p.box(wood, [0, -0.1, -0.06], [0.048, 0.14, 0.06], { rx: 0.35 });
  p.box(black, [0, -0.03, -0.39], [0.085, 0.17, 0.02]);
  // the forend under the barrel, its sling swivel
  p.box(wood, [0, -0.01, 0.3], [0.07, 0.07, 0.4]);
  p.box(woodDark, [0, -0.046, 0.3], [0.05, 0.004, 0.32]);
  p.box(steelLight, [0, -0.055, 0.46], [0.01, 0.02, 0.02]);
  // receiver, bolt and its handle, magazine, trigger guard, trigger
  p.box(steel, [0, 0.035, 0.03], [0.06, 0.07, 0.26]);
  p.rod(gunmetal, [0, 0.06, -0.12], [0, 0.06, -0.08], 0.018, 0.018, 8);
  p.rod(steelLight, [0.02, 0.05, -0.04], [0.08, 0.02, -0.06], 0.007, 0.007, 6);
  p.rod(black, [0.08, 0.02, -0.06], [0.092, 0.014, -0.064], 0.014, 0.014, 8);
  p.box(black, [0, -0.04, 0.06], [0.045, 0.06, 0.09]);
  p.box(gunmetal, [0, -0.06, -0.02], [0.02, 0.012, 0.09]);
  p.box(gunmetal, [0, -0.045, 0.02], [0.02, 0.04, 0.012]);
  p.box(steelLight, [0, -0.035, -0.02], [0.01, 0.04, 0.01], { rx: 0.3 });
  // the barrel (fluted lighter steel), the muzzle brake and its ports
  p.rod(steel, [0, 0.035, 0.16], [0, 0.035, 0.82], 0.02, 0.016, 10);
  p.box(black, [0, 0.035, 0.85], [0.05, 0.04, 0.05]);
  for (const x of [-1, 1]) for (const z of [0.838, 0.862]) p.box(gunmetal, [0.026 * x, 0.035, z], [0.004, 0.028, 0.012]);
  // the scope: eyepiece, tube, objective bell and lens at each end, the turrets, its rings
  p.rod(black, [0, 0.12, -0.06], [0, 0.12, 0.02], 0.03, 0.025, 12);
  p.rod(gunmetal, [0, 0.12, 0.02], [0, 0.12, 0.25], 0.024, 0.024, 12);
  p.rod(black, [0, 0.12, 0.25], [0, 0.12, 0.34], 0.024, 0.038, 12);
  p.rod(glass, [0, 0.12, 0.34], [0, 0.12, 0.345], 0.033, 0.033, 12);
  p.rod(glass, [0, 0.12, -0.065], [0, 0.12, -0.06], 0.024, 0.024, 12);
  p.rod(black, [0, 0.14, 0.13], [0, 0.17, 0.13], 0.017, 0.017, 8);
  p.rod(black, [0.02, 0.12, 0.13], [0.05, 0.12, 0.13], 0.017, 0.017, 8);
  for (const z of [0.0, 0.2]) p.box(black, [0, 0.085, z], [0.04, 0.06, 0.025]);
  // the bipod folded under the forend
  for (const x of [-1, 1]) p.rod(gunmetal, [0.022 * x, -0.055, 0.49], [0.022 * x, -0.055, 0.7], 0.007, 0.007, 6);
  p.box(black, [0, -0.05, 0.49], [0.06, 0.02, 0.03]);
}));
