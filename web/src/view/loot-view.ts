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
const X_AXIS = new THREE.Vector3(1, 0, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);
const _box = new THREE.Box3(), _size = new THREE.Vector3(), _mid = new THREE.Vector3();

// m laid on its broadest face (its thinnest side turned up, whatever way its model was drawn) and wrapped so that the
// middle of its underside is the wrapper's origin: placed at the host's floor, it rests flat on it
function grounded(m: THREE.Object3D): THREE.Object3D {
  m.updateMatrixWorld(true);
  _box.setFromObject(m).getSize(_size);
  if (_size.x < _size.y && _size.x <= _size.z) m.rotateOnWorldAxis(Z_AXIS, Math.PI / 2);
  else if (_size.z < _size.y) m.rotateOnWorldAxis(X_AXIS, Math.PI / 2);
  m.updateMatrixWorld(true);
  _box.setFromObject(m);
  if (!_box.isEmpty()) m.position.sub(_box.getCenter(_mid).setY(_box.min.y));
  const g = new THREE.Group();
  g.add(m);
  return g;
}

/** what lies about near the page's player (the host's word, sim/loot.ts): a weapon by its own model, rounds as
 * a box, a bandage; each still on the floor the host found under it, turned by its id */
export class LootView {
  readonly group = new THREE.Group();
  private readonly shown = new Map<number, THREE.Object3D>();
  private readonly models = new Map<WeaponId, () => THREE.Object3D>();
  private seen: unknown = null;

  constructor(scene: THREE.Scene, private readonly client: SimClient) {
    scene.add(this.group);
    for (const make of WEAPON_VIEWS) {
      const v = make();
      if (v.model) this.models.set(v.id, v.model);
    }
  }

  update() {
    const list = this.client.pickups();
    if (list === this.seen) return;
    this.seen = list;
    const here = new Set<number>();
    for (const [id, item, x, y, z] of list) {
      here.add(id);
      let o = this.shown.get(id);
      if (!o) {
        o = grounded(this.model(item));
        // (golden-angle steps: neighbouring ids lie at clearly different angles)
        o.rotation.y = (id * 2.39996) % (Math.PI * 2);
        this.shown.set(id, o);
        this.group.add(o);
      }
      o.position.set(x / 100, y / 100, z / 100);
    }
    for (const [id, o] of this.shown) if (!here.has(id)) { o.removeFromParent(); this.shown.delete(id); }
  }

  private model(item: string): THREE.Object3D {
    if (item === 'bandage') return bandageModel();
    if (item.startsWith('ammo:')) return ammoModel();
    return this.models.get(item)?.() ?? new THREE.Group();
  }
}
