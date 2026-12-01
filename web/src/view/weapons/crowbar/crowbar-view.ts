import { meleeView, type SwingLook } from '../melee-view';
import { boxModel } from '../weapon-view';

// a short hooked bar: chopped down across from over the shoulder
const SWING: SwingLook = {
  idle: { pos: [0.02, -0.02, 0.03], rot: [-0.38, 0.20, 0.28], swayPos: [0.005, 0.006, 0], swayRot: [0.015, 0.012, 0.014], swaySpeed: 2.1 },
  windup: { pos: [-0.10, 0.14, -0.08], rot: [-0.72, -0.52, 0.65] },
  slash: { duration: 0.095, pos: [0.30, -0.14, 0.14], rot: [0.85, 1.15, -0.95], arcPos: [0.06, 0.02, 0.22], arcRot: [0.15, 0.25, -0.45] },
  hold: 0.045, recover: 0.21,
  impact: { hitStop: 0.038, pos: [-0.03, 0.02, -0.09], rot: [-0.24, -0.18, 0.20] },
  trail: { radius: 0.56, width: 0.13, angle: Math.PI * 0.72, tiltX: 0.42, tiltZ: 0.68, from: -0.5, span: 1.15, seconds: 0.13 },
  sparks: 0xffd27a, punch: 0.09,
};

export const crowbarView = () => meleeView('crowbar', SWING, () => boxModel([
  [0x1e2024, [0, 0, -0.03], [0.054, 0.058, 0.24]],
  [0xb83232, [0, 0, -0.165], [0.048, 0.052, 0.045]],
  [0x5a626a, [0, 0, 0.29], [0.040, 0.044, 0.68]],
  [0x6e7680, [0, 0.034, 0.63], [0.040, 0.090, 0.070]],
  [0x78808a, [0, 0.096, 0.665], [0.040, 0.065, 0.065]],
  [0xb83232, [0, 0.128, 0.72], [0.038, 0.034, 0.085]],
]));
