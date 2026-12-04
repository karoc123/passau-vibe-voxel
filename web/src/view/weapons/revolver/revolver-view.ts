import * as THREE from 'three';
import { bulletView } from '../bullet-view';
import { boxModel } from '../weapon-view';

function revolverModel() {
  const grip = 0x73513a, steel = 0x566270, light = 0x86909b, dark = 0x313840;
  const g = boxModel([
    [steel, [0, 0.04, 0.02], [0.10, 0.14, 0.27]],
    [steel, [0, 0.065, 0.30], [0.071, 0.067, 0.36]],
    [light, [0, 0.108, 0.255], [0.045, 0.024, 0.39]],
    [dark, [0, 0.128, 0.44], [0.025, 0.025, 0.028]],
    [dark, [0, 0.10, -0.10], [0.04, 0.05, 0.07]],
    [grip, [0, -0.12, -0.065], [0.093, 0.23, 0.127]],
    [dark, [0, -0.095, 0.064], [0.043, 0.016, 0.13]],
    [dark, [0, -0.056, 0.125], [0.043, 0.065, 0.017]],
  ]);
  g.children[5].rotation.x = 0.28;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.146, 12).rotateX(Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: dark }));
  drum.position.set(0, 0.064, 0.073);
  g.add(drum);
  return g;
}

export const revolverView = () => bulletView('revolver', revolverModel, [0, 0.065, 0.48], 2.2);
