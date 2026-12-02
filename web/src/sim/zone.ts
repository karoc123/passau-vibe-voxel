// The zone: a marked area a control puts down, one at a time, and who is inside it, the building block a round's
// extraction or objective is made of. No rules of its own. No three.js, no DOM (tools/core-deps.mjs).
import type { PlayerId } from './contract/ids';
import type { Zone } from './contract/commands';

export class ZoneWatch {
  /** the zone (replaced, never changed in place: the wire sends it when it is another object), or null */
  zone: Readonly<Zone> | null = null;
  /** the players inside it as of the last update */
  readonly inside = new Set<PlayerId>();

  /** the players in the world where they are now: who came in (inside) and who went out since the last update */
  update(at: Iterable<[PlayerId, { x: number; z: number }]>): { player: PlayerId; inside: boolean }[] {
    const Z = this.zone, now = new Set<PlayerId>();
    if (Z) for (const [p, { x, z }] of at) if (Math.hypot(x - Z.x, z - Z.z) <= Z.r) now.add(p);
    const out: { player: PlayerId; inside: boolean }[] = [];
    for (const p of this.inside) if (!now.has(p)) { this.inside.delete(p); out.push({ player: p, inside: false }); }
    for (const p of now) if (!this.inside.has(p)) { this.inside.add(p); out.push({ player: p, inside: true }); }
    return out;
  }
}
