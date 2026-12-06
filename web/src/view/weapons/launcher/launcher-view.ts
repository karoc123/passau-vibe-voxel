import * as THREE from 'three';
import { FUSE } from '../../../sim/weapons/launcher/launcher';
import { Blasts } from '../blast-view';
import { ProjectileView } from '../projectile-view';
import type { WeaponEvent, WeaponView } from '../weapon-view';
import { LAUNCHER_MUZZLE, launcherModel } from './launcher-model';

const GRENADES = 16, BLASTS = 8;

/** the grenade launcher's look: the grenade along the host's arc, a fireball and smoke where it
 * bursts (the crater is the world's edit) */
export function launcherView(): WeaponView {
  const group = new THREE.Group();
  const shell = new THREE.MeshLambertMaterial({ color: 0x3a4030 });
  const grenades = new ProjectileView(group, GRENADES, () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.2), shell);
    mesh.name = 'grenade';
    return mesh;
  }, FUSE);
  const blasts = new Blasts(group, BLASTS);

  return {
    id: 'launcher', group, fire: { muzzle: LAUNCHER_MUZZLE, flash: 'blast' },
    event(e: WeaponEvent, _own, muzzle) {
      if (e.kind === 'launch') grenades.launch(e, muzzle);
      else if (e.kind === 'blast') {
        grenades.stop(e.projectile);
        blasts.burst(e.at, e.r);
      }
    },
    update(dt) {
      grenades.update(dt);
      blasts.update(dt);
    },
    model: launcherModel,
  };
}
