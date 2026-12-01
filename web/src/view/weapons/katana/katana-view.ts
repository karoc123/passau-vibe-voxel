import * as THREE from 'three';
import { meleeView } from '../melee-view';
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

export const katanaView = () => meleeView('katana', swordModel);
