import * as THREE from 'three';
import type { SimClient } from '../../client/sim-client';
import type { SimEvent } from '../../sim/contract/events';
import type { EntityRef, WeaponId } from '../../sim/contract/ids';
import type { FlashKind } from './muzzle-flash';

/** what a weapon's own events are (they name it) */
export type WeaponEvent = Extract<SimEvent, { weapon: WeaponId }>;

/** how a weapon is seen to fire, by the one shared means (weapons-view.ts, muzzle-flash.ts): a flash of a kind at its
 * muzzle (a point of its model, the hand's frame: barrel +z, up +y; a mount's weapon without a model: the mount's
 * point), tracer: its bullets drawn as tracers; or, a weapon with no muzzle, what its fire is seen as instead: its
 * swing, its throw, its drop, its pour */
export type FireSign =
  | { readonly muzzle: readonly [number, number, number]; readonly flash: FlashKind; readonly tracer?: true }
  | { readonly by: 'swing' | 'throw' | 'drop' | 'pour' };

/** where a vehicle is drawn now (x, y, z, heading), or null: not drawn */
export type PoseOf = (e: EntityRef) => { x: number; y: number; z: number; h: number } | null;

/** a weapon package's drawing (view/weapons/<name>/, listed in index.ts) */
export interface WeaponView {
  readonly id: WeaponId;
  readonly group: THREE.Object3D;
  /** how it is seen to fire */
  readonly fire: FireSign;
  /** First-person recoil strength relative to the machine gun. */
  readonly recoil?: number;
  /** how far (m) the eyes are shaken now by the page's own last hit */
  readonly punch?: number;
  /** an event of this weapon from the host; own: the page's player's (its flash was drawn when fired) */
  event(e: WeaponEvent, own: boolean, muzzle?: THREE.Vector3): void;
  /** The page's player pulled the trigger. Draw it immediately from the muzzle along dir. */
  fired?(muzzle: THREE.Vector3, dir: THREE.Vector3, mounted?: boolean): void;
  /** eye: where the frame is seen from */
  update(dt: number, eye: THREE.Vector3): void;
  /** a new model of the gun in the hand (m): the hand at its origin, the barrel along +z, up +y */
  model?(): THREE.Object3D;
  /** its model is in the page's player's hands at a mount too (what they let go of there), not only on foot */
  readonly handAtMount?: true;
  /** what draws a vehicle where (what of it rides on one is drawn with it) */
  ride?(poseOf: PoseOf): void;
  /** each frame, after the others' guns are put in their hands: handOf(player, m), where point m of this weapon's model
   * (the hand's frame) is drawn in that player's hands, about their hands when they hold another (null: not drawn) */
  hands?(client: SimClient, handOf: (player: string, m: readonly [number, number, number]) => THREE.Vector3 | null): void;
  /** Apply a player's active attack to the weapon model in their hand. */
  pose?(player: string, model: THREE.Object3D, held: boolean): void;
}

/** a gun of boxes: [colour, centre, size] each */
export function boxModel(parts: [number, [number, number, number], [number, number, number]][]) {
  const g = new THREE.Group();
  for (const [color, [x, y, z], [w, h, d]] of parts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    g.add(m);
  }
  return g;
}
