import { meleeView, type SwingLook } from '../melee-view';
import { sledgehammerModel } from './sledgehammer-model';

// raised slowly high over the head and brought straight down with the whole body: the slowest blow, the hardest stop
const SWING: SwingLook = {
  idle: { pos: [0.02, -0.06, 0.0], rot: [-0.5, 0.18, 0.24], swayPos: [0.004, 0.008, 0], swayRot: [0.018, 0.008, 0.01], swaySpeed: 1.3 },
  windup: { pos: [-0.04, 0.3, -0.2], rot: [-1.5, 0.06, 0.12] },
  slash: { duration: 0.13, pos: [0.06, -0.3, 0.2], rot: [1.3, -0.12, -0.18], arcPos: [0.02, 0.06, 0.3], arcRot: [0.25, 0, -0.1] },
  hold: 0.16, recover: 0.5,
  impact: { hitStop: 0.085, pos: [0, 0.07, -0.13], rot: [-0.38, 0.05, 0.1] },
  trail: { radius: 0.7, width: 0.2, angle: Math.PI * 0.75, tiltX: 0.1, tiltZ: 1.57, from: -0.45, span: 1.1, seconds: 0.2, color: 0xffd8b0 },
  sparks: 0xffa050, punch: 0.18,
};

export const sledgehammerView = () => meleeView('sledgehammer', SWING, sledgehammerModel);
