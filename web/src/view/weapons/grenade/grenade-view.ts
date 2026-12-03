import * as THREE from 'three';
import { GRENADE_FUSE } from '../../../sim/weapons/grenade/grenade';
import { Blasts } from '../blast-view';
import { ProjectileView } from '../projectile-view';
import { boxModel, type WeaponView } from '../weapon-view';

const GRENADES = 8, BLASTS = 8;

// an olive body, ribbed, its fuse head and lever on top
const grenadeModel = () => boxModel([
  [0x4b5a32, [0, 0, 0.04], [0.075, 0.09, 0.075]],
  [0x3c4828, [0, 0, 0.04], [0.085, 0.03, 0.085]],
  [0x8a8d94, [0, 0.06, 0.04], [0.03, 0.03, 0.03]],
  [0x9aa0a6, [0.03, 0.03, 0.04], [0.012, 0.09, 0.02]],
  [0xc9b36a, [-0.025, 0.07, 0.04], [0.025, 0.006, 0.006]],
]);

/** the hand grenade's look: thrown along the host's arc, bouncing as the host says (each bounce a launch of its own),
 * lying still where it came to rest, a fireball and smoke where it goes off */
export function grenadeView(): WeaponView {
  const group = new THREE.Group();
  const grenades = new ProjectileView(group, GRENADES, () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.09), new THREE.MeshLambertMaterial({ color: 0x4b5a32 }));
    m.name = 'hand-grenade';
    return m;
  }, GRENADE_FUSE);
  const blasts = new Blasts(group, BLASTS);
  return {
    id: 'grenade', group, recoil: 0.2, model: grenadeModel,
    event(e, _own, muzzle) {
      if (e.kind === 'launch') {
        if (!e.bounce) { grenades.launch(e, muzzle); return; }
        grenades.stop(e.projectile);
        grenades.launch(e);
        // (at rest: lying there till it goes off)
        if (!e.v.x && !e.v.y && !e.v.z) grenades.stop(e.projectile, e.at, GRENADE_FUSE);
      } else if (e.kind === 'blast') {
        grenades.stop(e.projectile);
        blasts.burst(e.at, e.r);
      }
    },
    update(dt) {
      grenades.update(dt);
      blasts.update(dt);
    },
  };
}
