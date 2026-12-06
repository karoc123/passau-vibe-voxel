import { solid, W, weaponModel } from '../weapon-model';

// a fighting knife: a black ribbed grip with a steel pommel and a cross guard, a clip-point blade with its spine, a
// fuller along it and a bright edge
export const knifeModel = weaponModel('knife', solid('knife-body', (p) => {
  const { black, gunmetal, steel, steelLight, bright, blade } = W;
  // the pommel, the grip and its rings, the guard
  p.box(steel, [0, 0, -0.075], [0.028, 0.034, 0.02]);
  p.box(black, [0, 0, -0.02], [0.024, 0.03, 0.1]);
  for (const z of [-0.05, -0.03, -0.01, 0.01]) p.box(gunmetal, [0, 0, z], [0.027, 0.033, 0.006]);
  p.box(steel, [0, 0, 0.034], [0.022, 0.08, 0.01]);
  // the blade: its flat, the bright edge below, the spine above, the clip to the point, the fuller
  p.hull(blade, [[-0.003, 0.018, 0.04], [0.003, 0.018, 0.04], [-0.003, -0.016, 0.04], [0.003, -0.016, 0.04],
    [-0.003, 0.016, 0.15], [0.003, 0.016, 0.15], [-0.002, -0.014, 0.17], [0.002, -0.014, 0.17]]);
  p.hull(bright, [[-0.001, -0.016, 0.04], [0.001, -0.016, 0.04], [-0.001, -0.014, 0.17], [0.001, -0.014, 0.17], [0, -0.02, 0.05], [0, -0.019, 0.16]]);
  p.hull(blade, [[-0.002, 0.016, 0.15], [0.002, 0.016, 0.15], [-0.002, -0.014, 0.17], [0.002, -0.014, 0.17], [0, 0.0, 0.215]]);
  p.box(steelLight, [0, 0.019, 0.095], [0.007, 0.004, 0.11]);
  for (const x of [-1, 1]) p.box(steel, [0.0032 * x, 0.004, 0.09], [0.001, 0.006, 0.08]);
}));
