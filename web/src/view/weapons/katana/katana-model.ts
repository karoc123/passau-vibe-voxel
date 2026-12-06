import * as THREE from 'three';
import { solid, W, weaponModel } from '../weapon-model';

// a long curved blade, its back and its brass collar, a round guard, a long hilt bound in a red cord over black, a
// pommel cap
export const katanaModel = weaponModel('katana', solid('katana-body', (p) => {
  const { black, blade, bright, brass, amber, wrap } = W;
  // the hilt, the cord's crossings, the pommel
  p.box(black, [0, 0, -0.07], [0.034, 0.042, 0.29]);
  for (const z of [-0.17, -0.12, -0.07, -0.02, 0.03]) {
    p.box(wrap, [0, 0, z], [0.04, 0.046, 0.016], { ry: Math.PI / 7 });
    p.box(wrap, [0, 0, z], [0.04, 0.046, 0.016], { ry: -Math.PI / 7 });
  }
  p.box(brass, [0, 0, -0.222], [0.04, 0.048, 0.024]);
  // the guard (a flat disc), its spacers, the collar
  p.rod(amber, [0, 0, 0.075], [0, 0, 0.086], 0.06, 0.06, 12);
  p.rod(brass, [0, 0, 0.07], [0, 0, 0.075], 0.032, 0.032, 8);
  p.rod(brass, [0, 0, 0.086], [0, 0, 0.091], 0.032, 0.032, 8);
  p.box(brass, [0, 0.008, 0.11], [0.03, 0.05, 0.04]);
  // the blade: its edge and, along its back, a darker ridge, both curving up to the point
  const outline = new THREE.Shape();
  outline.moveTo(0.095, -0.03);
  outline.lineTo(0.6, -0.028);
  outline.quadraticCurveTo(1.09, -0.018, 1.24, 0.087);
  outline.lineTo(1.15, 0.1);
  outline.quadraticCurveTo(0.74, 0.045, 0.095, 0.046);
  outline.closePath();
  p.shape(blade, new THREE.ExtrudeGeometry(outline, { depth: 0.014, bevelEnabled: false, curveSegments: 6 }).rotateY(-Math.PI / 2).translate(0.007, 0, 0));
  const back = new THREE.Shape();
  back.moveTo(0.095, 0.03);
  back.quadraticCurveTo(0.74, 0.03, 1.15, 0.088);
  back.lineTo(1.15, 0.1);
  back.quadraticCurveTo(0.74, 0.047, 0.095, 0.048);
  back.closePath();
  p.shape(bright, new THREE.ExtrudeGeometry(back, { depth: 0.02, bevelEnabled: false, curveSegments: 6 }).rotateY(-Math.PI / 2).translate(0.01, 0, 0));
}));
