import { solid, W, weaponModel } from '../weapon-model';

/** where its bullets leave (the hand's frame) */
export const ASSAULT_MUZZLE = [0, 0.045, 0.75] as const;

// an assault rifle told apart from the MG's black and olive at a glance: a stamped steel receiver with its dust cover
// and selector lever, wooden handguard, grip and fixed stock, a gas tube over the barrel, a long curved steel
// magazine, a hooded front sight and a slant muzzle brake
export const assaultModel = weaponModel('assault', solid('assault-body', (p) => {
  const { black, gunmetal, steel, steelLight, wood, woodDark, woodLight } = W;
  // the receiver, its dust cover with ribs, the selector lever, the charging handle, the rear sight block
  p.box(steel, [0, 0.03, 0.06], [0.06, 0.09, 0.36]);
  p.box(steelLight, [0, 0.08, 0.04], [0.054, 0.016, 0.3]);
  for (const z of [-0.04, 0.0, 0.04]) p.box(steel, [0, 0.089, z], [0.056, 0.004, 0.012]);
  p.box(gunmetal, [0.032, 0.035, 0.02], [0.004, 0.02, 0.16]);
  p.box(gunmetal, [0.034, 0.055, 0.16], [0.02, 0.012, 0.025]);
  p.box(black, [0, 0.1, 0.2], [0.04, 0.025, 0.05]);
  p.box(black, [0, 0.118, 0.19], [0.03, 0.012, 0.02]);
  // the wooden handguard below, the gas tube's wooden cover above, its steel bands
  p.box(wood, [0, 0.02, 0.34], [0.068, 0.07, 0.2]);
  p.box(woodLight, [0, 0.084, 0.33], [0.04, 0.03, 0.18]);
  for (const z of [0.235, 0.445]) p.box(steelLight, [0, 0.04, z], [0.072, 0.1, 0.012]);
  for (const x of [-1, 1]) p.box(woodDark, [0.035 * x, 0.02, 0.34], [0.004, 0.03, 0.15]);
  // the barrel, the gas tube to its block, the hooded front sight, the slant muzzle brake
  p.rod(black, [0, 0.045, 0.44], [0, 0.045, 0.7], 0.014, 0.014, 8);
  p.rod(steel, [0, 0.085, 0.44], [0, 0.085, 0.52], 0.013, 0.013, 8);
  p.box(gunmetal, [0, 0.065, 0.53], [0.03, 0.06, 0.03]);
  p.box(gunmetal, [0, 0.07, 0.63], [0.026, 0.04, 0.025]);
  for (const x of [-1, 1]) p.box(black, [0.012 * x, 0.1, 0.63], [0.004, 0.035, 0.02]);
  p.box(black, [0, 0.105, 0.63], [0.003, 0.025, 0.004]);
  p.rod(gunmetal, [0, 0.045, 0.7], [0, 0.045, 0.75], 0.019, 0.019, 8);
  p.box(steel, [0, 0.062, 0.725], [0.026, 0.01, 0.04], { rx: -0.25 });
  // the long curved magazine in four sections, each more forward, its ribs and floorplate; the mag catch
  p.box(steel, [0, -0.06, 0.15], [0.042, 0.05, 0.07], { rx: -0.08 });
  p.box(steel, [0, -0.12, 0.165], [0.042, 0.08, 0.068], { rx: -0.2 });
  p.box(steel, [0, -0.19, 0.195], [0.042, 0.08, 0.066], { rx: -0.36 });
  p.box(steel, [0, -0.255, 0.235], [0.042, 0.07, 0.064], { rx: -0.52 });
  for (const x of [-1, 1]) p.box(gunmetal, [0.022 * x, -0.15, 0.18], [0.003, 0.12, 0.02], { rx: -0.28 });
  p.box(gunmetal, [0, -0.29, 0.26], [0.046, 0.014, 0.07], { rx: -0.6 });
  p.box(gunmetal, [0, -0.02, 0.105], [0.03, 0.02, 0.012]);
  // trigger guard, trigger, the wooden pistol grip and its cap
  p.box(gunmetal, [0, -0.045, 0.05], [0.018, 0.01, 0.1]);
  p.box(steelLight, [0, -0.02, 0.06], [0.008, 0.035, 0.01], { rx: 0.25 });
  p.box(wood, [0, -0.09, -0.04], [0.044, 0.13, 0.05], { rx: 0.35 });
  p.box(black, [0, -0.152, -0.062], [0.046, 0.012, 0.054], { rx: 0.35 });
  // the fixed wooden stock dropping to its butt, its steel buttplate and sling loop
  p.hull(wood, [
    [-0.028, 0.06, -0.11], [0.028, 0.06, -0.11], [-0.028, -0.01, -0.11], [0.028, -0.01, -0.11],
    [-0.035, 0.03, -0.44], [0.035, 0.03, -0.44], [-0.035, -0.12, -0.44], [0.035, -0.12, -0.44],
  ]);
  p.box(steel, [0, -0.045, -0.447], [0.074, 0.16, 0.012]);
  p.box(woodDark, [0, 0.0, -0.3], [0.072, 0.012, 0.1]);
  p.box(steelLight, [0, -0.1, -0.36], [0.01, 0.02, 0.03]);
}));
