import { meleeView, type SwingLook } from '../melee-view';
import { katanaModel } from './katana-model';

// a quick cut across, drawn back over the left shoulder and through to the right (a sprint into it: a thrust)
const SWING: SwingLook = {
  idle: { pos: [0, 0, 0], rot: [-0.52, -0.32, 0], swayPos: [0.004, 0.005, 0], swayRot: [0.012, 0.014, 0.012], swaySpeed: 2.2 },
  windup: { pos: [-0.06, 0.02, 0.05], rot: [-0.3, -1.37, -0.2] },
  slash: { duration: 0.09, pos: [-0.12, 0.03, 0.11], rot: [-0.12, 0.96, -0.38], arcPos: [0.03, 0.02, 0.12], arcRot: [0.1, 0.2, -0.2] },
  hold: 0.04, recover: 0.2,
  impact: { hitStop: 0.03, pos: [-0.02, 0.01, -0.06], rot: [-0.12, -0.12, 0.1] },
  trail: { radius: 0.62, width: 0.1, angle: Math.PI * 0.8, tiltX: 0.3, tiltZ: 0.4, from: -0.55, span: 1.2, seconds: 0.12 },
  sparks: 0xe8f0ff, punch: 0.08,
};

export const katanaView = () => meleeView('katana', SWING, katanaModel);
