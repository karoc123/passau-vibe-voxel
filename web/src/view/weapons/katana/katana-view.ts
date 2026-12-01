import * as THREE from 'three';
import { meleeView, type SwingLook } from '../melee-view';
import { boxModel } from '../weapon-view';

function swordModel() {
  const grip = 0x282b36, wrap = 0x8c3549, gold = 0xa68348;
  const sword = boxModel([
    [grip, [0, 0, -0.07], [0.075, 0.087, 0.29]],
    [gold, [0, 0, 0.081], [0.175, 0.13, 0.035]],
    [gold, [0, 0, -0.212], [0.081, 0.094, 0.034]],
  ]);
  for (const z of [-0.16, -0.105, -0.05, 0.005]) {
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.081, 0.096, 0.019), new THREE.MeshLambertMaterial({ color: wrap }));
    knot.position.z = z;
    knot.rotation.y = Math.PI / 7;
    sword.add(knot);
  }
  const outline = new THREE.Shape();
  outline.moveTo(0.095, -0.038);
  outline.lineTo(0.6, -0.036);
  outline.quadraticCurveTo(1.09, -0.026, 1.24, 0.087);
  outline.lineTo(1.15, 0.111);
  outline.quadraticCurveTo(0.74, 0.053, 0.095, 0.054);
  outline.closePath();
  const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.027, bevelEnabled: false }).rotateY(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xcad4df, roughness: 0.3, metalness: 0.25 }));
  edge.position.x = 0.0135;
  sword.add(edge);
  return sword;
}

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

export const katanaView = () => meleeView('katana', SWING, swordModel);
