import * as THREE from 'three';
import { BOLT_SECONDS } from '../../../sim/weapons/crossbow/crossbow';
import { ProjectileView } from '../projectile-view';
import { boxModel, type WeaponView } from '../weapon-view';
import { CROSSBOW_MUZZLE, crossbowModel } from './crossbow-model';

function boltModel() {
  const g = boxModel([
    [0x8c9183, [0, 0, -0.09], [0.033, 0.035, 0.72]],
    [0xd9e4e6, [0, 0, 0.28], [0.064, 0.059, 0.09]],
    [0xc9d798, [0, 0, -0.37], [0.146, 0.020, 0.138]],
    [0xb6c783, [0, 0, -0.37], [0.020, 0.122, 0.138]],
  ]);
  g.name = 'crossbow-bolt';
  return g;
}

export function crossbowView(): WeaponView {
  const group = new THREE.Group(), bolts = new ProjectileView(group, 20, boltModel, BOLT_SECONDS);
  return {
    id: 'crossbow', group, recoil: 0.42, model: crossbowModel, fire: { muzzle: CROSSBOW_MUZZLE, flash: 'puff' },
    event(e) {
      if (e.kind === 'launch') bolts.launch(e);
      else if (e.kind === 'projectileEnd') bolts.stop(e.projectile, e.at, e.hit === 'world' ? 0.35 : 0);
    },
    update(dt) { bolts.update(dt); },
  };
}
