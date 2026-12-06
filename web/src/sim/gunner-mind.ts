// An NPC at a gun that stands (the anti-aircraft gun): it cannot walk, so it only picks a target its mount reaches,
// waits its reaction time and fires bursts while it sees it, by its own numbers (Tuning.gunner). No three.js, no DOM
// (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import type { PlayerId } from './contract/ids';
import type { NpcTuning } from './tuning';

export interface Gunner {
  readonly k: NpcTuning;
  /** its spawner's squad (null: none) */
  readonly squad: number | null;
  target: PlayerId | null;
  /** where the target was at the last look that saw it, and when */
  seen: Vec3 | null;
  seenAt: number;
  looked: number;
  /** when it may fire next; the shots left of the burst */
  ready: number;
  burst: number;
}

/** what it perceives (its host's): the nearest player its mount reaches in a clear line, where a player is if it still
 * does */
export interface GunnerSenses {
  nearest(): { player: PlayerId; at: Vec3 } | null;
  sees(player: PlayerId): Vec3 | null;
}

// a look every LOOK s (a ray a player)
const LOOK = 0.1;

export const newGunner = (k: NpcTuning, squad: number | null): Gunner =>
  ({ k, squad, target: null, seen: null, seenAt: -Infinity, looked: -Infinity, ready: Infinity, burst: k.burst });

/** its tick at clock now (s; rate: the gun's shots a second): the point to fire at (none: not now), and whether it has
 * just noticed a player */
export function think(m: Gunner, s: GunnerSenses, now: number, rate: number): { fire?: Vec3; noticed: boolean } {
  let noticed = false;
  if (now - m.looked >= LOOK - 1e-9) {
    m.looked = now;
    const at = m.target ? s.sees(m.target) : null;
    if (at) { m.seen = at; m.seenAt = now; }
    else {
      const n = s.nearest();
      if (n && n.player !== m.target) { m.ready = now + m.k.react; m.burst = m.k.burst; noticed = m.target === null; }
      m.target = n?.player ?? null;
      if (n) { m.seen = n.at; m.seenAt = now; }
    }
  }
  // (a shot only at a target seen at the last look: none into the cover it went behind)
  if (!m.target || !m.seen || now - m.seenAt > LOOK * 1.5 || now < m.ready) return { noticed };
  if (--m.burst > 0) m.ready = now + 1 / rate - 1e-9;
  else { m.burst = m.k.burst; m.ready = now + m.k.pause; }
  return { fire: { ...m.seen }, noticed };
}
