import { meleeView } from '../melee-view';
import { boxModel } from '../weapon-view';

// a hickory haft, the head painted red, a steel edge and a pick
export const axeView = () => meleeView('axe', () => boxModel([
  [0x202226, [0, 0, -0.03], [0.058, 0.064, 0.25]],
  [0x9c6e3e, [0, 0, 0.35], [0.048, 0.058, 0.74]],
  [0xb82828, [0, 0.056, 0.67], [0.062, 0.175, 0.175]],
  [0xcfd6de, [0, 0.136, 0.70], [0.026, 0.072, 0.21]],
  [0xb82828, [0, -0.072, 0.655], [0.038, 0.105, 0.065]],
  [0xaab2bc, [0, -0.136, 0.645], [0.022, 0.056, 0.040]],
]));
