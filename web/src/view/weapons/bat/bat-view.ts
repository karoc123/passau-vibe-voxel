import { meleeView, type SwingLook } from '../melee-view';
import { batModel } from './bat-model';

// a wide flat swing across, from far back on the right
const SWING: SwingLook = {
  idle: { pos: [-0.02, -0.02, 0.02], rot: [-0.46, -0.16, -0.28], swayPos: [0.005, 0.005, 0], swayRot: [0.014, 0.018, 0.015], swaySpeed: 2.3 },
  windup: { pos: [-0.18, 0.03, -0.12], rot: [-0.22, -1.05, -0.65] },
  slash: { duration: 0.12, pos: [0.36, -0.04, 0.12], rot: [0.28, 1.48, 1.05], arcPos: [0.04, -0.02, 0.26], arcRot: [0.18, 0.35, 0.42] },
  hold: 0.07, recover: 0.27,
  impact: { hitStop: 0.048, pos: [-0.04, 0.01, -0.10], rot: [-0.12, -0.32, -0.22] },
  trail: { radius: 0.66, width: 0.16, angle: Math.PI * 0.90, tiltX: 0.14, tiltZ: 0.08, from: -0.65, span: 1.35, seconds: 0.15, color: 0xffe8c2 },
  sparks: 0xffdf9a, punch: 0.105,
};

export const batView = () => meleeView('bat', SWING, batModel);
