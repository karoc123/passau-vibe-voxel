import { solid, W, weaponModel } from '../weapon-model';

/** where its pellets leave (the hand's frame) */
export const PUMPGUN_MUZZLE = [0, 0.085, 1.175] as const;
/** where the foregrip rests along the barrel (m), and how far back a pump draws it */
export const FOREGRIP = 0.58, TRAVEL = 0.24;

// a pump shotgun: a dark receiver, a long barrel with a bead over its magazine tube, a wooden stock with a rubber pad,
// and the ribbed wooden foregrip (a solid of its own: the pump draws it back)
const body = solid('pumpgun-body', (p) => {
  const { black, gunmetal, steel, steelLight, wood, woodDark, brass } = W;
  // receiver, ejection port, loading port, safety
  p.box(steel, [0, 0.05, 0.1], [0.08, 0.12, 0.4]);
  p.box(black, [0.041, 0.07, 0.14], [0.004, 0.04, 0.12]);
  p.box(black, [0, -0.011, 0.16], [0.05, 0.004, 0.14]);
  p.box(gunmetal, [0, 0.112, 0.1], [0.05, 0.008, 0.36]);
  p.rod(steelLight, [-0.03, 0.115, -0.06], [0.03, 0.115, -0.06], 0.008, 0.008, 6);
  // the barrel, its bead, the magazine tube under it and its cap, the band between them
  p.rod(black, [0, 0.085, 0.3], [0, 0.085, 1.175], 0.026, 0.026, 10);
  p.box(brass, [0, 0.118, 1.15], [0.012, 0.012, 0.012]);
  p.rod(gunmetal, [0, 0.01, 0.3], [0, 0.01, 1.04], 0.024, 0.024, 10);
  p.rod(steel, [0, 0.01, 1.04], [0, 0.01, 1.08], 0.028, 0.028, 10);
  p.box(steel, [0, 0.048, 1.0], [0.03, 0.06, 0.03]);
  // trigger guard and trigger
  p.box(gunmetal, [0, -0.04, 0.0], [0.024, 0.014, 0.14]);
  p.box(gunmetal, [0, -0.015, 0.07], [0.024, 0.05, 0.014]);
  p.box(steelLight, [0, -0.01, -0.01], [0.01, 0.05, 0.012], { rx: 0.3 });
  // the stock: a wrist dropping into the pistol grip, the butt, its pad and sling swivel
  p.hull(wood, [
    [-0.036, 0.09, -0.1], [0.036, 0.09, -0.1], [-0.036, -0.02, -0.1], [0.036, -0.02, -0.1],
    [-0.045, 0.07, -0.43], [0.045, 0.07, -0.43], [-0.045, -0.16, -0.43], [0.045, -0.16, -0.43],
    [-0.032, -0.03, -0.2], [0.032, -0.03, -0.2],
  ]);
  p.box(woodDark, [0, -0.09, -0.12], [0.07, 0.15, 0.08], { rx: 0.35 });
  p.box(black, [0, -0.045, -0.44], [0.095, 0.24, 0.025]);
  p.box(steelLight, [0, -0.16, -0.36], [0.012, 0.02, 0.03]);
  p.box(woodDark, [0.046, 0.0, -0.33], [0.004, 0.06, 0.12]);
  p.box(woodDark, [-0.046, 0.0, -0.33], [0.004, 0.06, 0.12]);
});

const foregrip = solid('pumpgun-foregrip', (p) => {
  const { wood, woodDark, black } = W;
  p.box(wood, [0, 0.0, 0], [0.1, 0.085, 0.28]);
  for (const z of [-0.1, -0.06, -0.02, 0.02, 0.06, 0.1]) p.box(woodDark, [0, 0.0, z], [0.106, 0.075, 0.014]);
  p.box(black, [0, 0.045, 0], [0.07, 0.01, 0.26]);
});

export const pumpgunModel = weaponModel('pumpgun', body, () => {
  const g = foregrip();
  g.position.z = FOREGRIP;
  return g;
});
