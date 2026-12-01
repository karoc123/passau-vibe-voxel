import { meleeView } from '../melee-view';
import { boxModel } from '../weapon-view';

export const batView = () => meleeView('bat', () => boxModel([
  [0x222226, [0, 0, -0.18], [0.062, 0.062, 0.04]],
  [0x2a2c32, [0, 0, -0.01], [0.048, 0.048, 0.32]],
  [0xb6864c, [0, 0, 0.27], [0.058, 0.058, 0.29]],
  [0xc99658, [0, 0, 0.58], [0.080, 0.080, 0.36]],
  [0xb8864a, [0, 0, 0.785], [0.072, 0.072, 0.08]],
]));
