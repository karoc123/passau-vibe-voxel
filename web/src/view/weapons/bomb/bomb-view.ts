import * as THREE from 'three';
import { BOMB_SECONDS } from '../../../sim/weapons/bomb/bomb';
import { ProjectileView } from '../projectile-view';
import type { WeaponEvent, WeaponView } from '../weapon-view';
import { boxModel } from '../weapon-view';

const BOMBS = 12;

/** the bomb's look: the bomb along the host's fall, nose first, gone where it ends. Its blast is the air strike's,
 * drawn with the others nobody fired (the launcher's view) */
export function bombView(): WeaponView {
  const group = new THREE.Group();
  const bombs = new ProjectileView(group, BOMBS, () => {
    // a fat dark body, a lighter nose band and fins at its back (+z: along its fall)
    const m = boxModel([
      [0x34372f, [0, 0, 0], [0.32, 0.32, 1.0]],
      [0xb8a040, [0, 0, 0.42], [0.34, 0.34, 0.1]],
      [0x34372f, [0, 0, -0.6], [0.6, 0.06, 0.3]],
      [0x34372f, [0, 0, -0.6], [0.06, 0.6, 0.3]],
    ]);
    m.name = 'bomb';
    return m;
  }, BOMB_SECONDS);
  return {
    id: 'bomb', group,
    event(e: WeaponEvent) {
      if (e.kind === 'launch') bombs.launch(e);
      else if (e.kind === 'projectileEnd') bombs.stop(e.projectile);
    },
    update(dt) { bombs.update(dt); },
  };
}
