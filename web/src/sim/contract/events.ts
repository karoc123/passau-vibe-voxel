// The contract between the world sim and its clients (docs/adr/0009-layers-and-owners.md, the contract layer): what
// happened in a tick (WorldSim.eventsSince; a snapshot's events). Types and constants only (tools/core-deps.mjs R5).
import type { Vec3 } from '../../core/vec';
import type { EntityRef, PlayerId, Seat, WeaponId } from './ids';
import type { RoadPose, WalkPose } from './pose';
import type { CraftEventOf } from './crafts';

/** why a rider came off a motorbike (physics/rapier/player-car.ts PlayerCar.fall): running into the world (wall: a
 * wall, a kerb, a parked car), a car of the traffic, a train's coach (speed: m/s lost along the heading, or the shove
 * from what moved into it, whichever threw it); a crash landing (speed: m/s into the ground); tipped over past 60°
 * (side, speed 0) */
export interface FallCause { kind: 'wall' | 'car' | 'train' | 'landing' | 'side'; speed: number }

/** what the driver of a car is to be told (physics/rapier/player-car.ts PlayerCar's notes): its text, for ms; fall:
 * why the rider came off, on the note that says so */
export interface DriveNote { tick: number; text: string; ms: number; fall?: FallCause }

/** a person of the crowd fallen (struck, dropped): its id (contract/agents.ts Person: gone from the crowd then) and
 * what its fall is drawn with (its shirt, on a bike or not) */
export interface Fallen { person: number; col: string; bike: boolean }

export type SwingStyle = 'sweep' | 'dash';

/** what happened in a tick, to an entity or a player; tick: the tick that produced it (WorldSim.tick after it):
 *   struck            a person knocked down by a driven car (where, how fast it went: drawn falling, view/life.ts)
 *   impact            the same contact as a fact about the entity hit: by whom, how fast (m/s), where
 *   dropped           a person fallen into a hole (drawn falling from where it was drawn: by id)
 *   seated, unseated  a player into a seat or out of it (the tick the command was applied in)
 *   craft             what happened to a craft (craft: its type, e: its core's event of that type, as the shell
 *                     reads it: contract/crafts.ts)
 *   drive             what the driver of a car is to be told (life-phys.ts PlayerCar's note)
 *   swing             a close attack at at, its style for animation and the bodies it hit
 *   shot              a player's weapon fired: from at to to, what stopped it there (hit: an entity, 'world' the
 *                     voxels, null nothing within its range)
 *   volley            pellets from at along a shared aim, stops in cm (0: full range, -1: unloaded)
 *   launch            a player's weapon let go a projectile at at with velocity v (m/s): it flies as its weapon's
 *                     package says until its blast; bounce: one bounced on from at (v 0: lying there); a thrown
 *                     charge stuck at at (bounce, v 0) till its blast, on: on that vehicle, riding with it
 *   projectileEnd     a bolt stopped at at or expired (hit: none); from is where it was fired; wet: water that came
 *                     down on a fire there (it steams)
 *   blast             an explosion of a player's weapon at at, radius r (m): the crater it leaves follows as an
 *                     edit of the world's
 *   fall              a piece of the world cut free falls drop m straight down from at (its middle), at core/support.ts
 *                     PIECE_G: its voxels are those of the edit that took it out, a spans op at (col, row, z), which
 *                     the page draws falling; sinks: it ends under water, else an edit puts it down where it lands
 *   back              a player put on foot at to by the host (one who was down, their health at 0, back at full
 *                     health; one out of a craft that crashed, beside its wreck): their page
 *                     puts its walk there; drop: dropped by the round (sim/round.ts), taken from any view, orbit too
 *   flag              a flag a player put on the map at x, z (no place in the world: sent to every page, wherever) */
export type SimEvent =
  | ({ tick: number; kind: 'struck'; pose: RoadPose; vx: number; vz: number } & Fallen)
  | { tick: number; kind: 'impact'; entity: EntityRef; by?: EntityRef; speed: number; at: Vec3 }
  | ({ tick: number; kind: 'dropped' } & Fallen)
  | { tick: number; kind: 'seated' | 'unseated'; player: PlayerId; seat: Seat }
  | ({ tick: number; kind: 'craft'; entity: EntityRef } & CraftEventOf)
  | { tick: number; kind: 'drive'; entity: EntityRef; note: DriveNote }
  | { tick: number; kind: 'swing'; weapon: WeaponId; player: PlayerId; at: Vec3; style: SwingStyle; hits: EntityRef[] }
  | { tick: number; kind: 'shot'; weapon: WeaponId; player: PlayerId; mounted?: true; at: Vec3; to: Vec3; hit: EntityRef | 'world' | null }
  | { tick: number; kind: 'volley'; weapon: WeaponId; player: PlayerId; at: Vec3; h: number; pitch: number; stops: number[]; hits: EntityRef[] }
  | { tick: number; kind: 'launch'; weapon: WeaponId; player: PlayerId; projectile: number; mounted?: true; bounce?: true; on?: EntityRef; at: Vec3; v: Vec3 }
  | { tick: number; kind: 'projectileEnd'; weapon: WeaponId; player: PlayerId; projectile: number; at: Vec3; from: Vec3; hit: EntityRef | 'world' | null; wet?: true }
  | { tick: number; kind: 'blast'; weapon: WeaponId; player: PlayerId; projectile: number; at: Vec3; r: number }
  | { tick: number; kind: 'fall'; at: Vec3; col: number; row: number; z: number; drop: number; sinks: boolean }
  | { tick: number; kind: 'back'; player: PlayerId; to: WalkPose; drop?: true }
  | { tick: number; kind: 'zone'; player: PlayerId; inside: boolean }
  | { tick: number; kind: 'flag'; player: PlayerId; x: number; z: number };

/** the events kept for readers (ticks: 10 s); a reader further behind misses the older ones */
export const EVENT_TICKS = 300;
