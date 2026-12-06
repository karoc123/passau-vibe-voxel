import { solid, W, weaponModel } from '../weapon-model';

// a sledgehammer: a long hickory handle with a black rubber grip at its end, a steel collar under the head, a heavy
// square head with bevelled faces and a worn bright strike face on each end
export const sledgehammerModel = weaponModel('sledgehammer', solid('sledgehammer-body', (p) => {
  const { black, gunmetal, steel, steelLight, bright, woodLight, wood } = W;
  // the handle, its swell at the end, the grip and its ribs
  p.rod(woodLight, [0, 0, -0.2], [0, 0, 0.66], 0.022, 0.019, 8);
  p.rod(wood, [0, 0, -0.24], [0, 0, -0.2], 0.028, 0.026, 8);
  p.rod(black, [0, 0, -0.2], [0, 0, 0.06], 0.027, 0.026, 8);
  for (const z of [-0.16, -0.1, -0.04, 0.02]) p.rod(gunmetal, [0, 0, z], [0, 0, z + 0.01], 0.029, 0.029, 8);
  // the collar guarding the handle under the head, a wedge showing on top
  p.rod(steelLight, [0, 0, 0.6], [0, 0, 0.66], 0.026, 0.026, 8);
  // the head: its body, the bevelled shoulders towards each face, the bright faces, the wedge
  p.box(steel, [0, 0, 0.71], [0.09, 0.2, 0.09]);
  for (const s of [-1, 1]) {
    p.hull(steel, [[-0.045, 0.1 * s, 0.665], [0.045, 0.1 * s, 0.665], [-0.045, 0.1 * s, 0.755], [0.045, 0.1 * s, 0.755],
      [-0.035, 0.125 * s, 0.675], [0.035, 0.125 * s, 0.675], [-0.035, 0.125 * s, 0.745], [0.035, 0.125 * s, 0.745]]);
    p.box(bright, [0, 0.128 * s, 0.71], [0.068, 0.006, 0.068]);
  }
  for (const x of [-1, 1]) p.box(gunmetal, [0.0455 * x, 0, 0.71], [0.002, 0.15, 0.06]);
  p.box(woodLight, [0, 0, 0.756], [0.03, 0.02, 0.003]);
  p.box(black, [0, 0, 0.757], [0.004, 0.024, 0.003]);
}));
