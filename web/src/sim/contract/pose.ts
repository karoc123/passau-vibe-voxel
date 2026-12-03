// The contract between the world sim and its clients (docs/adr/0009-layers-and-owners.md, the contract layer): where
// something is (map metres, x east, y up, z south; heading h: 0 +z, pi/2 +x). Types only (tools/core-deps.mjs R5).

import type { Vec3 } from '../../core/vec';
import type { EnemyKind, WeaponId } from './ids';

/** A vehicle solid and the point held across (v), along (u) and above its base (y). */
export interface HookHold { id: string; v: number; u: number; y: number }
/** The drawn tip, distinct from where a walker or wing is reeled. A hold follows its vehicle on the observer's page. */
export interface HookLineSample { at: Vec3; hold?: HookHold }

export interface Pose { x: number; y: number; z: number; h: number }
/** where a player walking as a person puts them (their feet, their heading), and whether they walk: the walker's
 * input (contract/commands.ts SeatInput); arm: the weapon in their hand, the page's word (only drawn: the others
 * see that gun on the avatar); swim: afloat in deep water, the page's word too (drawn swimming, the soles FLOAT under
 * the water's top: nav/foot.ts) */
export interface WalkPose extends Pose { moving: boolean; arm?: WeaponId; swim?: boolean; roof?: RoofSpot;
  /** on the grappling hook's line, reeled to this point (only in a walker's input: the host bounds the walk by the
   * reel's speed while it is, and counts no fall) */
  hook?: { x: number; y: number; z: number };
  line?: HookLineSample;
  /** lying where it fell (a dead NPC, a player down: the host's word) */
  down?: boolean;
  /** an NPC's: what enemy it is (drawn as one), about to do something to see coming (a blow drawn back, a fuse) */
  enemy?: EnemyKind;
  warn?: boolean;
  /** crouching, the page's word: slower, lower, and seen by the crowd's enemies only near */
  crouch?: boolean }
/** where on a solid thing's roof the walker stands, as its page saw the thing: the thing's id (sim/solids.ts Solid),
 * v across and u along it from its middle, y over its roof. The page sees a moving car or train a round trip late; the
 * host puts the walker there on the thing as it has it (only in a walker's input: the host keeps its own pose) */
export interface RoofSpot { id: string; v: number; u: number; y: number }

export interface RoadPose extends Pose { pitch: number; roll: number }
