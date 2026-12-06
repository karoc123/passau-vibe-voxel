import { solid, W, weaponModel } from '../weapon-model';

/** where its pellets leave (the hand's frame): between the two muzzles */
export const DOUBLEBARREL_MUZZLE = [0, 0.08, 0.98] as const;

// a side-by-side double-barrelled shotgun: two blued barrels joined by a rib with a brass bead, a case-hardened action
// with its top lever and two hammers, double triggers in their guard, a splinter forend and a straight English stock
// of light walnut with a dark pad
export const doublebarrelModel = weaponModel('doublebarrel', solid('doublebarrel-body', (p) => {
  const { black, gunmetal, steel, steelLight, bright, woodLight, woodDark, wood, brass } = W;
  // the barrels, their muzzles and bores, the rib between them, the bead
  for (const x of [-1, 1]) {
    p.rod(gunmetal, [0.019 * x, 0.08, 0.12], [0.019 * x, 0.08, 0.98], 0.021, 0.018, 12);
    p.rod(black, [0.019 * x, 0.08, 0.975], [0.019 * x, 0.08, 0.982], 0.013, 0.013, 8);
  }
  p.box(steel, [0, 0.1, 0.55], [0.014, 0.008, 0.85]);
  p.box(steel, [0, 0.062, 0.55], [0.02, 0.012, 0.85]);
  p.box(brass, [0, 0.11, 0.96], [0.008, 0.008, 0.008]);
  // the action: its body, the engraved panels, the top lever and safety, the two hammers
  p.box(steelLight, [0, 0.05, 0.05], [0.07, 0.09, 0.16]);
  for (const x of [-1, 1]) p.box(bright, [0.0355 * x, 0.045, 0.05], [0.002, 0.06, 0.11]);
  p.box(steel, [0, 0.1, -0.02], [0.018, 0.01, 0.07], { ry: 0.3 });
  p.box(steelLight, [0, 0.1, -0.06], [0.01, 0.006, 0.02]);
  for (const x of [-1, 1]) {
    p.box(steel, [0.026 * x, 0.1, -0.005], [0.012, 0.04, 0.016], { rx: -0.35 });
    p.box(steel, [0.026 * x, 0.122, -0.022], [0.014, 0.008, 0.02], { rx: -0.2 });
  }
  // the splinter forend under the barrels, its latch
  p.box(woodLight, [0, 0.045, 0.27], [0.06, 0.04, 0.26]);
  p.box(woodDark, [0, 0.026, 0.27], [0.05, 0.004, 0.22]);
  p.box(steelLight, [0, 0.026, 0.36], [0.02, 0.006, 0.03]);
  // the trigger guard, the two triggers
  p.box(steel, [0, -0.025, 0.02], [0.018, 0.008, 0.12]);
  p.box(steel, [0, -0.005, 0.078], [0.018, 0.04, 0.008]);
  for (const z of [0.035, 0.0]) p.box(bright, [0, 0.0, z], [0.007, 0.03, 0.008], { rx: 0.25 });
  // the straight stock: the wrist, the butt, its checkering, the pad and a sling swivel
  p.hull(woodLight, [
    [-0.03, 0.08, -0.03], [0.03, 0.08, -0.03], [-0.03, 0.0, -0.03], [0.03, 0.0, -0.03],
    [-0.026, 0.075, -0.15], [0.026, 0.075, -0.15], [-0.026, -0.01, -0.15], [0.026, -0.01, -0.15],
  ]);
  p.hull(woodLight, [
    [-0.026, 0.075, -0.15], [0.026, 0.075, -0.15], [-0.026, -0.01, -0.15], [0.026, -0.01, -0.15],
    [-0.038, 0.07, -0.44], [0.038, 0.07, -0.44], [-0.038, -0.11, -0.44], [0.038, -0.11, -0.44],
  ]);
  for (const x of [-1, 1]) p.box(wood, [0.028 * x, 0.035, -0.09], [0.004, 0.05, 0.08]);
  p.box(woodDark, [0, 0.06, -0.3], [0.06, 0.012, 0.16]);
  p.box(black, [0, -0.02, -0.45], [0.08, 0.19, 0.02]);
  p.box(steelLight, [0, -0.1, -0.37], [0.01, 0.02, 0.03]);
}));
