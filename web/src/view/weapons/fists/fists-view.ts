import * as THREE from 'three';
import { meleeView, type SwingLook } from '../melee-view';
import { boxModel } from '../weapon-view';

// a jab ahead from the guard
const SWING: SwingLook = {
  idle: { pos: [0, 0, 0], rot: [0, 0, 0], swayPos: [0.004, 0.005, 0], swayRot: [0.01, 0.01, 0.01], swaySpeed: 2.2 },
  windup: { pos: [0, 0, -0.03], rot: [0.05, 0, 0] },
  slash: { duration: 0.06, pos: [-0.08, 0.05, 0.30], rot: [-0.24, 0.18, -0.16] },
  hold: 0.02, recover: 0.15,
  impact: { hitStop: 0.03, pos: [0, 0, -0.08], rot: [0, 0, 0] },
  punch: 0.09,
};

// both forearms and fists before the eyes; the hand is held right of them (view/weapons/weapons-view.ts), so they are
// set back left to be centred, a little lower
function fists() {
  const g = new THREE.Group(), arms = boxModel([
    [0x3a4a5e, [0.27, -0.06, -0.02], [0.10, 0.09, 0.22]],
    [0xd8a882, [0.24, -0.02, 0.14], [0.11, 0.11, 0.12]],
    [0xc4906a, [0.23, -0.01, 0.20], [0.10, 0.08, 0.03]],
    [0x3a4a5e, [-0.27, -0.06, -0.02], [0.10, 0.09, 0.22]],
    [0xd8a882, [-0.24, -0.02, 0.14], [0.11, 0.11, 0.12]],
    [0xc4906a, [-0.23, -0.01, 0.20], [0.10, 0.08, 0.03]],
  ]);
  arms.position.set(0.4, -0.055, 0);
  g.add(arms);
  return g;
}

export const fistsView = () => meleeView('fists', SWING, fists, true);
