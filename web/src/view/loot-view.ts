import * as THREE from 'three';
import type { SimClient } from '../client/sim-client';
import type { WeaponId } from '../sim/contract/ids';
import { boxModel } from './weapons/weapon-view';
import { WEAPON_VIEWS } from './weapons';

// a box of rounds (olive, a brass band) and a bandage (white, a red cross)
const ammoModel = () => boxModel([[0x56603a, [0, 0.07, 0], [0.32, 0.14, 0.2]], [0xb59a4a, [0, 0.145, 0], [0.33, 0.02, 0.21]]]);
const bandageModel = () => boxModel([
  [0xf2f0ea, [0, 0.05, 0], [0.24, 0.1, 0.16]],
  [0xc8241c, [0, 0.102, 0], [0.16, 0.006, 0.045]],
  [0xc8241c, [0, 0.102, 0], [0.045, 0.006, 0.12]],
]);

/** what lies about near the page's player (the host's word, sim/loot.ts): a weapon by its own model, laid on its side,
 * rounds as a box, a bandage; turning slowly so that it is seen */
export class LootView {
  readonly group = new THREE.Group();
  private readonly shown = new Map<number, THREE.Object3D>();
  private readonly models = new Map<WeaponId, () => THREE.Object3D>();
  private seen: unknown = null;
  private t = 0;

  constructor(scene: THREE.Scene, private readonly client: SimClient) {
    scene.add(this.group);
    for (const make of WEAPON_VIEWS) {
      const v = make();
      if (v.model) this.models.set(v.id, v.model);
    }
  }

  update(dt: number) {
    this.t += dt;
    const list = this.client.pickups();
    if (list !== this.seen) {
      this.seen = list;
      const here = new Set<number>();
      for (const [id, item, x, y, z] of list) {
        here.add(id);
        let o = this.shown.get(id);
        if (!o) {
          o = this.model(item);
          this.shown.set(id, o);
          this.group.add(o);
        }
        o.position.set(x / 100, y / 100 + 0.15, z / 100);
      }
      for (const [id, o] of this.shown) if (!here.has(id)) { o.removeFromParent(); this.shown.delete(id); }
    }
    for (const [id, o] of this.shown) o.rotation.y = this.t * 0.6 + id;
  }

  private model(item: string): THREE.Object3D {
    if (item === 'bandage') return bandageModel();
    if (item.startsWith('ammo:')) return ammoModel();
    const make = this.models.get(item), g = new THREE.Group();
    if (make) {
      const m = make();
      // (on its side, the grip at its middle)
      m.rotation.z = Math.PI / 2;
      m.position.z = -0.2;
      g.add(m);
    }
    return g;
  }
}
