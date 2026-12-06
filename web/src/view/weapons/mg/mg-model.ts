import { solid, W, weaponModel } from '../weapon-model';

/** where its bullets leave (the hand's frame) */
export const MG_MUZZLE = [0, 0.02, 0.69] as const;

// an assault rifle: a dark receiver with a rail and sights, an olive vented handguard, a curved magazine, a pistol
// grip and a skeleton stock
export const mgModel = weaponModel('mg', solid('mg-body', (p) => {
  const { black, gunmetal, steel, olive, oliveDark } = W;
  // receiver, its ejection port and charging handle
  p.box(steel, [0, 0.02, 0.07], [0.07, 0.1, 0.4]);
  p.box(black, [0.036, 0.03, 0.1], [0.006, 0.032, 0.08]);
  p.box(gunmetal, [0.045, 0.045, -0.04], [0.025, 0.018, 0.035]);
  p.box(gunmetal, [0, -0.04, 0.1], [0.06, 0.03, 0.2]);
  // the top rail with its notches, the rear sight and the front sight post
  p.box(gunmetal, [0, 0.082, 0.14], [0.036, 0.024, 0.5]);
  for (let z = -0.06; z <= 0.36; z += 0.06) p.box(black, [0, 0.096, z], [0.04, 0.006, 0.014]);
  p.box(black, [0, 0.115, -0.07], [0.034, 0.045, 0.035]);
  p.box(black, [0, 0.12, 0.42], [0.014, 0.05, 0.02]);
  p.box(black, [0, 0.1, 0.42], [0.034, 0.012, 0.03]);
  // the handguard, its vents on both sides and below
  p.box(olive, [0, 0.015, 0.36], [0.085, 0.1, 0.22]);
  for (const x of [-1, 1]) for (const z of [0.3, 0.36, 0.42]) p.box(oliveDark, [0.043 * x, 0.02, z], [0.004, 0.05, 0.03]);
  p.box(oliveDark, [0, -0.04, 0.36], [0.06, 0.012, 0.2]);
  // the barrel past it, its gas block and flash hider with slots
  p.rod(black, [0, 0.02, 0.47], [0, 0.02, 0.63], 0.016, 0.016, 8);
  p.box(gunmetal, [0, 0.035, 0.5], [0.03, 0.05, 0.03]);
  p.rod(gunmetal, [0, 0.02, 0.63], [0, 0.02, 0.69], 0.024, 0.024, 8);
  for (const x of [-1, 1]) p.box(black, [0.024 * x, 0.02, 0.665], [0.004, 0.012, 0.035]);
  // a curved magazine (three sections, each a little more forward) and its well
  p.box(gunmetal, [0, -0.07, 0.15], [0.05, 0.04, 0.08]);
  p.box(black, [0, -0.13, 0.155], [0.045, 0.1, 0.075], { rx: -0.12 });
  p.box(black, [0, -0.22, 0.175], [0.045, 0.1, 0.072], { rx: -0.3 });
  p.box(gunmetal, [0, -0.275, 0.2], [0.048, 0.02, 0.078], { rx: -0.4 });
  // the pistol grip (slanting back), trigger guard and trigger
  p.box(black, [0, -0.1, -0.01], [0.045, 0.14, 0.055], { rx: 0.3 });
  p.box(gunmetal, [0, -0.165, -0.03], [0.05, 0.015, 0.06], { rx: 0.3 });
  p.box(black, [0, -0.075, 0.06], [0.02, 0.01, 0.1]);
  p.box(black, [0, -0.055, 0.105], [0.02, 0.04, 0.01]);
  p.box(steel, [0, -0.045, 0.06], [0.008, 0.035, 0.01], { rx: 0.25 });
  // the stock: its tube, frame and butt with a rubber pad
  p.rod(gunmetal, [0, 0.03, -0.13], [0, 0.03, -0.3], 0.02, 0.02, 8);
  p.box(black, [0, -0.04, -0.24], [0.02, 0.012, 0.16], { rx: -0.35 });
  p.box(olive, [0, 0.0, -0.33], [0.055, 0.15, 0.08]);
  p.box(black, [0, 0.0, -0.375], [0.06, 0.16, 0.014]);
  p.box(oliveDark, [0, 0.06, -0.3], [0.05, 0.03, 0.06]);
}));
