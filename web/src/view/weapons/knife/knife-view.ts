import { meleeView, type SwingLook } from '../melee-view';
import { knifeModel } from './knife-model';

// held forward and in, point up (short as it is, else hardly seen in the own hand): a short quick slash across from
// the right, barely drawn back (a sprint into it: a stab)
const SWING: SwingLook = {
  idle: { pos: [0.08, 0.07, 0.08], rot: [-0.45, -0.25, 0.15], swayPos: [0.004, 0.006, 0], swayRot: [0.014, 0.014, 0.012], swaySpeed: 2.6 },
  windup: { pos: [0.06, 0.04, 0.02], rot: [-0.15, 0.7, 0.2] },
  slash: { duration: 0.07, pos: [-0.16, -0.02, 0.14], rot: [-0.05, -0.85, -0.25], arcPos: [0.02, 0.01, 0.1], arcRot: [0.05, -0.1, -0.15] },
  hold: 0.03, recover: 0.13,
  impact: { hitStop: 0.025, pos: [0.01, 0.0, -0.05], rot: [-0.08, 0.1, 0.05] },
  trail: { radius: 0.42, width: 0.07, angle: Math.PI * 0.55, tiltX: 0.2, tiltZ: 0.2, from: 0.4, span: -0.9, seconds: 0.09 },
  sparks: 0xe8f0ff, punch: 0.05,
};

export const knifeView = () => meleeView('knife', SWING, knifeModel);
