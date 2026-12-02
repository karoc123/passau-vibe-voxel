// What every enemy on foot is to its host: a package (one folder per kind) gives its numbers, its gait and its mind;
// the host runs the mind each tick on what it perceives and carries out what it wants by the same rules for all (a
// way walked, a shot fired, a blow struck, a blast). No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../../core/vec';
import type { EnemyKind, PlayerId, WeaponId } from '../contract/ids';
import type { Gait } from '../npcs';
import type { Toughness } from '../toughness';

/** what an enemy perceives (its host's: the players, on foot or in a vehicle, and the voxels between, within its
 * sight); a player is where it aims at them */
export interface Senses {
  /** the nearest player it sees (of those where look passes, if given), or null */
  nearest(look?: (at: Vec3) => boolean): { player: PlayerId; at: Vec3 } | null;
  /** where player is if it sees them now, else null (down or gone: null too) */
  sees(player: PlayerId): Vec3 | null;
  /** whether player crouches (seen only near, lost sooner) */
  low(player: PlayerId): boolean;
  /** the nearest it sees within r m of the others on a side hostile to its own (a person of the crowd, an NPC; a
   * player is nearest's), where it aims at them; null: none */
  bystander(r: number): Vec3 | null;
  /** whether the line from a to b is clear of the voxels */
  clear(a: Vec3, b: Vec3): boolean;
  /** the dry floor under top at (x, z) with room over it to stand, or undefined: none known, under water, or no room */
  floor(x: number, z: number, top: number): number | undefined;
}

/** where the enemy is: its feet, the way it faces (rad, as atan2(dx, dz)), and whether it still walks to a goal (false:
 * arrived, or given up) */
export interface Me { x: number; y: number; z: number; h: number; walking: boolean }

/** the sides besides the players (every enemy's foes): the humans (a guard, a lookout, a patrol; the people of the
 * crowd) and the zombies */
export type Side = 'humans' | 'zombies';

/** whether one of side a goes for one of side b */
export const hostile = (a: Side, b: Side) => a !== b;

/** what the mind wants this tick: walk to goal (null: stand; undefined: as before) at speed (m/s), straight at it
 * (direct: a target in sight) and up to its floor goalY (a climber); face h while standing; fire its weapon at a
 * point; strike the player in reach; maul: the bystander in reach (Senses.bystander); warn: about to do something to see coming; alarm: it has just noticed a player
 * (its squad or the crowd near told); call: wakes the enemies within this many m (a scream); burst: blows up */
export interface Act {
  goal?: { x: number; z: number } | null;
  speed: number;
  direct?: boolean;
  goalY?: number;
  face?: number;
  fire?: Vec3;
  strike?: PlayerId;
  maul?: boolean;
  warn?: boolean;
  alarm?: boolean;
  call?: number;
  burst?: boolean;
}

/** every enemy's mind: its kind, what it was told since it last thought (where, and the player, if known), its target
 * and where it was last seen */
export interface Brain {
  readonly kind: EnemyKind;
  cue: { at: Vec3; player: PlayerId | null } | null;
  target: PlayerId | null;
  seen: Vec3 | null;
  /** the spawner whose squad it is in (none: no squad) */
  readonly squad?: number | null;
}

/** m told of something at `at` (by player, if known): unless it fights already, it goes to look at its next thought */
export function cue(m: Brain, at: Vec3, player: PlayerId | null = null) { m.cue = { at, player }; }

/** a blast: points at its middle, reach (m), the crater's radius (m) */
export interface Burst { points: number; reach: number; crater: number }

/** an enemy kind (its package): how much it takes (its toughness), its pace and gait, the weapon it holds
 * (drawn, fired by its mind), the points of a blow, the blast it dies in; sight and hearing (m); its mind thought at
 * now; stunned till until (a blow that knocked it back: no attack before) */
export interface EnemySpec<M extends Brain = Brain> {
  readonly kind: EnemyKind;
  readonly toughness: Toughness;
  readonly speed: number;
  readonly gait: Gait;
  readonly arm?: WeaponId;
  readonly blow?: number;
  readonly burst?: Burst;
  /** m round it within which the others of the crowd are woken when it notices a player (none: its squad is) */
  readonly rally?: number;
  /** its side: it goes for those of the others it sees (players first), and the people of the crowd run from a
   * zombie */
  readonly side: Side;
  /** a new mind at clock now (a kind put down anywhere: the crowd's; one with a post makes its own) */
  mind?(now: number, rnd: () => number): M;
  /** the unit direction its weapon fires in from `from` at `to` (strayed by its own spread) */
  aim?(m: M, from: Vec3, to: Vec3, rnd: () => number): Vec3;
  sight(m: M): number;
  /** m it sees a crouching player within (none: as far as any) */
  low?: number;
  hear(m: M): number;
  think(m: M, me: Me, s: Senses, now: number, rnd: () => number): Act;
  stun(m: M, until: number): void;
  /** hit at clock now by a player's shot from `from` (besides the cue every enemy is given) */
  hit?(m: M, from: Vec3, now: number): void;
}

/** at kept as where m last saw its target (in its own point: what the senses hand over is theirs, reused) */
export function keep(m: Brain, at: Vec3) {
  if (m.seen) { m.seen.x = at.x; m.seen.y = at.y; m.seen.z = at.z; } else m.seen = { x: at.x, y: at.y, z: at.z };
}
