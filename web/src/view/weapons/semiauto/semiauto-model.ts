import { solid, W, weaponModel } from '../weapon-model';

/** where its bullet leaves (the hand's frame) */
export const SEMIAUTO_MUZZLE = [0, 0.04, 0.82] as const;

// a semi-automatic rifle: a tan synthetic stock with a thumbhole grip and an adjustable cheek piece, a black receiver
// with its rail and a short box magazine, a free-floated tan handguard with slots, a short low scope on a single
// mount, a threaded barrel ending in a compact brake
export const semiautoModel = weaponModel('semiauto', solid('semiauto-body', (p) => {
  const { black, gunmetal, steel, steelLight, tan, oliveLight, glass } = W;
  // the receiver, its ejection port, charging handle, bolt release
  p.box(black, [0, 0.035, 0.05], [0.058, 0.08, 0.32]);
  p.box(gunmetal, [0.03, 0.045, 0.08], [0.004, 0.026, 0.08]);
  p.box(steelLight, [0.035, 0.055, -0.02], [0.016, 0.014, 0.02]);
  p.box(gunmetal, [-0.031, 0.03, 0.02], [0.004, 0.02, 0.03]);
  // the top rail and its notches
  p.box(gunmetal, [0, 0.083, 0.15], [0.03, 0.016, 0.56]);
  for (let z = -0.08; z <= 0.4; z += 0.05) p.box(black, [0, 0.092, z], [0.034, 0.005, 0.012]);
  // the handguard with its slots, a sling stud
  p.box(tan, [0, 0.03, 0.37], [0.066, 0.075, 0.3]);
  for (const x of [-1, 1]) for (const z of [0.27, 0.33, 0.39, 0.45]) p.box(black, [0.034 * x, 0.03, z], [0.004, 0.024, 0.035]);
  p.box(steelLight, [0, -0.012, 0.48], [0.01, 0.014, 0.02]);
  // the barrel, its threads and brake with ports
  p.rod(steel, [0, 0.04, 0.52], [0, 0.04, 0.77], 0.014, 0.013, 10);
  p.rod(black, [0, 0.04, 0.77], [0, 0.04, 0.82], 0.02, 0.02, 8);
  for (const x of [-1, 1]) p.box(gunmetal, [0.02 * x, 0.04, 0.795], [0.004, 0.02, 0.012]);
  // the short box magazine and its well, the trigger guard and trigger
  p.box(black, [0, -0.025, 0.1], [0.05, 0.04, 0.08]);
  p.box(gunmetal, [0, -0.08, 0.105], [0.044, 0.08, 0.07], { rx: -0.08 });
  p.box(black, [0, -0.124, 0.108], [0.048, 0.012, 0.074], { rx: -0.08 });
  p.box(black, [0, -0.04, 0.0], [0.018, 0.01, 0.09]);
  p.box(steelLight, [0, -0.02, 0.01], [0.008, 0.035, 0.01], { rx: 0.25 });
  // the stock: a thumbhole grip joined to the butt, an adjustable cheek piece on its posts, a rubber pad
  p.box(tan, [0, -0.08, -0.07], [0.046, 0.13, 0.05], { rx: 0.3 });
  p.hull(tan, [
    [-0.03, 0.05, -0.11], [0.03, 0.05, -0.11], [-0.03, 0.0, -0.11], [0.03, 0.0, -0.11],
    [-0.036, 0.04, -0.42], [0.036, 0.04, -0.42], [-0.036, -0.12, -0.42], [0.036, -0.12, -0.42],
  ]);
  p.hull(tan, [[-0.03, -0.14, -0.1], [0.03, -0.14, -0.1], [-0.03, -0.12, -0.32], [0.03, -0.12, -0.32], [-0.03, -0.1, -0.1], [0.03, -0.1, -0.1]]);
  p.box(oliveLight, [0, 0.08, -0.27], [0.044, 0.02, 0.13]);
  for (const z of [-0.23, -0.31]) p.rod(steelLight, [0, 0.045, z], [0, 0.07, z], 0.005, 0.005, 6);
  p.box(black, [0, -0.04, -0.428], [0.078, 0.18, 0.016]);
  // the scope: a low mount, short tube, its turrets, the eyepiece and the objective with lenses
  p.box(black, [0, 0.1, 0.1], [0.026, 0.024, 0.12]);
  p.rod(black, [0, 0.135, -0.05], [0, 0.135, 0.01], 0.026, 0.022, 12);
  p.rod(gunmetal, [0, 0.135, 0.01], [0, 0.135, 0.2], 0.02, 0.02, 12);
  p.rod(black, [0, 0.135, 0.2], [0, 0.135, 0.26], 0.02, 0.03, 12);
  p.rod(glass, [0, 0.135, 0.26], [0, 0.135, 0.264], 0.026, 0.026, 12);
  p.rod(glass, [0, 0.135, -0.054], [0, 0.135, -0.05], 0.02, 0.02, 12);
  p.rod(black, [0, 0.155, 0.1], [0, 0.175, 0.1], 0.013, 0.013, 8);
  p.rod(black, [0.018, 0.135, 0.1], [0.04, 0.135, 0.1], 0.013, 0.013, 8);
}));
