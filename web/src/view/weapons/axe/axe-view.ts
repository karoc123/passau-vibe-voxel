import { meleeView, type SwingLook } from '../melee-view';
import { axeModel } from './axe-model';

// a hickory haft, the head painted red, a steel edge and a pick
// raised high and brought straight down: the heaviest blow, the longest to recover from
const SWING: SwingLook = {
  idle: { pos: [0.02, -0.03, 0.03], rot: [-0.42, 0.16, 0.20], swayPos: [0.004, 0.007, 0], swayRot: [0.016, 0.010, 0.012], swaySpeed: 1.6 },
  windup: { pos: [-0.02, 0.24, -0.14], rot: [-1.28, 0.08, 0.18] },
  slash: { duration: 0.105, pos: [0.10, -0.26, 0.18], rot: [1.25, -0.18, -0.24], arcPos: [0.02, 0.04, 0.28], arcRot: [0.22, 0, -0.15] },
  hold: 0.10, recover: 0.34,
  impact: { hitStop: 0.060, pos: [0, 0.05, -0.11], rot: [-0.30, 0.06, 0.12] },
  trail: { radius: 0.62, width: 0.17, angle: Math.PI * 0.75, tiltX: 0.12, tiltZ: 1.55, from: -0.45, span: 1.10, seconds: 0.16, color: 0xffd0b8 },
  sparks: 0xff9a4a, punch: 0.135,
};

export const axeView = () => meleeView('axe', SWING, axeModel);
