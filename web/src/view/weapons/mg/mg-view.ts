import { bulletView } from '../bullet-view';
import { boxModel } from '../weapon-view';

export const mgView = () => bulletView('mg', () => boxModel([
  [0x2a2c30, [0, 0, 0.05], [0.07, 0.09, 0.42]],
  [0x1a1b1e, [0, 0.01, 0.46], [0.03, 0.03, 0.42]],
  [0x3a3326, [0, -0.1, 0.12], [0.05, 0.14, 0.07]],
  [0x1a1b1e, [0, -0.08, -0.06], [0.04, 0.11, 0.05]],
  [0x3a3326, [0, -0.02, -0.3], [0.06, 0.1, 0.24]],
]), [0, 0.01, 0.67]);
