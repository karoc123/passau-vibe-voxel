import * as THREE from 'three';
import { bomb, BOMB_SECONDS } from '../../../sim/weapons/bomb/bomb';
import { ProjectileView } from '../projectile-view';
import type { WeaponEvent, WeaponView } from '../weapon-view';
import { boxModel } from '../weapon-view';

const BOMBS = 12;
// the bomb in the bomb aimer's hands: low in the middle of the sight's view, nose ahead (the hand's frame is low and
// right of the eyes, turned to face ahead); gone at the drop for most of the time till the next is ready
const HELD_AT = new THREE.Vector3(0.2, -0.3, 0.8), GONE_MS = 800 / bomb.rate;

// a fat dark body, a lighter nose band and fins at its back (+z: nose first)
const model = () => boxModel([
  [0x34372f, [0, 0, 0], [0.32, 0.32, 1.0]],
  [0xb8a040, [0, 0, 0.42], [0.34, 0.34, 0.1]],
  [0x34372f, [0, 0, -0.6], [0.6, 0.06, 0.3]],
  [0x34372f, [0, 0, -0.6], [0.06, 0.6, 0.3]],
]);

/** the bomb's look: the bomb along the host's fall, nose first, gone where it ends; the next one in the bomb aimer's
 * hands. Its blast is drawn with the others nobody fired (the launcher's view) */
export function bombView(): WeaponView {
  const group = new THREE.Group();
  const bombs = new ProjectileView(group, BOMBS, () => {
    const m = model();
    m.name = 'bomb';
    return m;
  }, BOMB_SECONDS);
  let dropped = -Infinity;
  return {
    id: 'bomb', group, handAtMount: true, fire: { by: 'drop' },
    event(e: WeaponEvent) {
      if (e.kind === 'launch') bombs.launch(e);
      else if (e.kind === 'projectileEnd') bombs.stop(e.projectile);
    },
    fired() { dropped = performance.now(); },
    update(dt) { bombs.update(dt); },
    model() {
      const g = new THREE.Group(), m = model();
      m.position.copy(HELD_AT);
      g.add(m);
      return g;
    },
    pose(_player, m, held) { if (held) m.visible = performance.now() - dropped > GONE_MS; },
  };
}
