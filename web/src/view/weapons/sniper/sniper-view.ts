import * as THREE from 'three';
import { BULLET_SECONDS } from '../../../sim/weapons/sniper/sniper';
import { ProjectileView } from '../projectile-view';
import type { WeaponView } from '../weapon-view';
import { SNIPER_MUZZLE, sniperModel } from './sniper-model';

// a streak drawn where the bullet is: a bullet itself would be a speck, and at 400 m/s gone between two frames
function bulletModel() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 2.2),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  m.geometry.translate(0, 0, -1.1);
  m.name = 'sniper-tracer';
  m.frustumCulled = false;
  return m;
}

export function sniperView(): WeaponView {
  const group = new THREE.Group(), bullets = new ProjectileView(group, 16, bulletModel, BULLET_SECONDS);
  return {
    id: 'sniper', group, recoil: 1.6, model: sniperModel, fire: { muzzle: SNIPER_MUZZLE, flash: 'fire', tracer: true },
    event(e, _own, muzzle) {
      if (e.kind === 'launch') bullets.launch(e, muzzle);
      else if (e.kind === 'projectileEnd') bullets.stop(e.projectile);
    },
    update(dt) { bullets.update(dt); },
  };
}
