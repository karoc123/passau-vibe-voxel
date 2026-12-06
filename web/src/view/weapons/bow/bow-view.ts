import * as THREE from 'three';
import { ARROW_SECONDS } from '../../../sim/weapons/bow/bow';
import { ProjectileView } from '../projectile-view';
import { boxModel, type WeaponView } from '../weapon-view';
import { BOW_MUZZLE, bowModel } from './bow-model';

// an arrow in flight, drawn thicker than it is so it is seen at a street's distance
function arrowModel() {
  const g = boxModel([
    [0x9c6c48, [0, 0, -0.12], [0.026, 0.026, 0.78]],
    [0x686c74, [0, 0, 0.3], [0.05, 0.05, 0.07]],
    [0xa83c30, [0, 0, -0.45], [0.012, 0.11, 0.12]],
    [0xe0e4e8, [0, 0, -0.45], [0.11, 0.012, 0.12]],
  ]);
  g.name = 'bow-arrow';
  return g;
}

export function bowView(): WeaponView {
  const group = new THREE.Group(), arrows = new ProjectileView(group, 20, arrowModel, ARROW_SECONDS);
  return {
    id: 'bow', group, recoil: 0.3, model: bowModel, fire: { muzzle: BOW_MUZZLE, flash: 'puff' },
    event(e) {
      if (e.kind === 'launch') arrows.launch(e);
      else if (e.kind === 'projectileEnd') arrows.stop(e.projectile, e.at, e.hit === 'world' ? 0.35 : 0);
    },
    update(dt) { arrows.update(dt); },
  };
}
