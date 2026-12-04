import type * as THREE from 'three';

// the throw under arm (s): drawn back and down till BACK, swung forward and up, let go at GO, the hand down by THROW
const BACK = 0.14, GO = 0.24, THROW = 0.5;

/** a thrown weapon's throw as its model in the hand shows it (the grenade's, the charge's), by player from their
 * throw's launch: the model under a pivot (the hand's grip stays as the figure holds it) */
export class Throws {
  private readonly t = new Map<string, number>();

  /** player threw */
  start(player: string) { this.t.set(player, 0); }

  update(dt: number) {
    for (const [p, t] of this.t) { if (t + dt >= THROW) this.t.delete(p); else this.t.set(p, t + dt); }
  }

  /** s since player's throw (undefined: none under way) */
  since(player: string) { return this.t.get(player); }

  /** pivot moved as player's throw has it now; whether it is let go (or no throw under way) */
  pose(player: string, pivot: THREE.Object3D) {
    const t = this.t.get(player);
    if (t === undefined || t >= GO) { pivot.position.set(0, 0, 0); pivot.rotation.set(0, 0, 0); return true; }
    const back = Math.min(1, t / BACK), through = Math.max(0, (t - BACK) / (GO - BACK));
    pivot.position.set(0, -0.12 * back + 0.2 * through, -0.18 * back + 0.5 * through);
    pivot.rotation.set(-0.9 * back + 1.5 * through, 0, 0);
    return false;
  }

  /** whether player's throw has let go and their hand is not yet back down */
  empty(player: string) { const t = this.t.get(player); return t !== undefined && t >= GO; }
}
