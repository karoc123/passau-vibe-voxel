// The players' commands to the world sim (ADR 0007: applied per player id, the session's) and their outcomes: plain
// data, so they can cross to a Web Worker or a server. The sim queues them (WorldSim.send) and applies them in the
// order sent at the start of its next tick, in one place (WorldSim.apply); a client never reaches a seat otherwise.
// A player holds at most one seat (WorldSim.seat): taking another leaves the one held first, in the same command;
// refused, the player keeps it. A command names no player: the session it is sent through is one player's, and the host
// stamps that player on it (sim/server/sim-server.ts Session; docs/adr/0009-layers-and-owners.md), so a client cannot
// act as another. Part of the contract between the world sim and its clients
// (docs/adr/0009-layers-and-owners.md, the contract layer): types and constants only (tools/core-deps.mjs R5).
import type { WorldOp } from '../../core/layers';
import type { CarInput, PilotInput } from './inputs';
import type { WalkPose } from './pose';
import type { RoundAsk } from './round';
import type { EnemyKind, EntityRef, CraftType, Role, VehicleId, WeaponId } from './ids';

/** what the page sends: a player's command to the world sim (PlayerCommand) */
export type SimCommand = PlayerCommand;

/** a player's command (the player: the session's it is sent through), applied at the start of the sim's next tick, in order:
 *   view          where the player looks (View): the focus, the middle of what is simulated for them, and the viewer,
 *                 where they see from (agents come and go unseen far from it; by default the focus); null: nowhere
 *                 (no presence). Kept in the player's state until the next; taken at the start of the next update,
 *                 before its ticks (it decides what they simulate), not in tick order with the other commands
 *   follow        follow an entity (a car, a person, a craft; no rights over it), or none
 *   enterSeat     a seat of an entity (sim/seats.ts SEATS: role, index; without, its first): the driver's of a car (as
 *                 type choice), the pilot's of a craft (an avatar's walker seat is the mode's walk's); refused: gone,
 *                 no such seat, held by another ('taken'), from foot (the player's avatar) a vehicle beyond Tuning.walk.board of where the
 *                 sim has the walker ('far'), not allowed (the game mode's mayEnter: sim/mode.ts), or (a car) no road
 *                 physics. The one held is left first
 *   seatInput     the controls of the seat held, until the next: a driver's CarInput, a pilot's their craft's type's
 *                 input, a walker's pose (the walk is the client's), bounded against the last one taken (Tuning.walk:
 *                 clamped, refused); ignored for a role not held. seq: the client's number for it (increasing per client; its session's ack: the last taken), tick: the page's
 *                 own tick it is meant for (its 30 Hz clock); a driver's or pilot's is held by the session for the host's
 *                 tick that page tick falls on (sim/server/sim-server.ts InputBuffer), a walker's applied at the next tick run
 *   changeSeat    the seat switch: to the next seat of the vehicle the player sits in that the host can give them, in
 *                 its seats' order from the one held (sim/seats.ts seatsAfter: the controls, each gun, the plain
 *                 seats, round again), any vehicle with more than one; the seats others hold are passed over. Its
 *                 outcome's role: the seat's taken; refused: on foot, or no other seat to give
 *   leaveSeat     out of the seat held: the avatar gone, the car parked where it is, the craft left where it is,
 *                 hands off (its core's neutral); with pose (a vehicle's
 *                 seat left), out on foot there in the same tick: the player's avatar put down at pose, kept within
 *                 Tuning.walk.board of the vehicle (as the request's walk)
 *   request       a control the player turns (ControlRequest, sim/controls.ts: a craft made, put down again, reset
 *                 or dropped; the car reset; ...); its outcome a result of the request's kind
 *   edit          a change to the world's voxels (op: world/edits.ts), made if the host was started with edits
 *                 (a tool's: no page sends one). The host holds it until the level-1 nodes it touches are in (sim/server/sim-server.ts
 *                 EditTiles) and then sends it on: it is applied at the start of the next tick run after that, so a
 *                 tick or more after the commands sent with it. Its outcome (ref: the client's number for it; nodes:
 *                 the level-1 nodes it changed) goes to the session it came through
 *   fire          the weapon in slot fired once along h (heading) and pitch (up), from the player's eyes as the host has
 *                 them; on foot, or from a seat with a mount (its weapon, whatever the slot: from the mount on the
 *                 vehicle as the host has it, towards `to`, the world point under the crosshair, else along h and
 *                 pitch; kept within the mount's swing). At most at the weapon's rate (sim/weapons/weapon.ts Trigger):
 *                 else ignored, with no outcome (a held trigger sends one ~10 times a second). What it hit is a shot
 *                 event. (`to`, not a direction: the gunner sees the vehicle a ping late, metres behind the host's)
 *   aim           where the gunner at a mount turns its gun: yaw (rad, to the left of the mount's middle) and pitch (up,
 *                 on the vehicle); kept within the mount's swing; the others see the gun turned by it (the snapshot's
 *                 passengers). A fire from the mount aims it as well
 *   reload        the weapon in slot (on foot) reloaded from what its player carries, if its magazine is not full
 *   bandage       a bandage put on while the player stands on foot (sim/kit.ts): their health back by some points
 *                after a few seconds; walking off or being hurt in between undoes it, the bandage kept
 *   revive        E held (held) or let go beside a player down: the host brings back the nearest one down on foot
 *                 within Tuning.health.revive.reach of where it has this walker once it is held that long, the
 *                 walker still on foot and in reach (sim/health.ts); let go, moved off or down itself first, it is undone
 *   transmit      E beside the transmitter (sim/transmitter.ts): started, if it was not, by a player on foot within its
 *                 reach of where the host has the walker
 *   take          the weapon lying nearest the player on foot (sim/loot.ts) swapped for the one in its slot, that one
 *                 put down where they stand (what is of use is taken by walking over it, unasked)
 *   hose          the hose in the player's hands put back; else the hose of the vehicle (sim/hose.ts) whose end is
 *                 within HOSE.reach of where the host has the walker taken up, in the utility slot's place
 *   signal        switch the blue lights and siren of the car at whose wheel the player is, if it has them
 *   horn          sound the horn of the car at whose wheel the player is: the zombies round it come
 *   flag          a flag put on the map at x, z for every player to see (a flag event; the page holds it a while)
 *   round         the player's word to the lobby (contract/round.ts RoundAsk): ready or not, the mission, the difficulty
 *   name          the name the player goes by for the others ('' none: their id), cleaned by the host
 *                 (sim/player-name.ts); taken by the session, never reaching the world sim; the snapshots' names */
export type PlayerCommand =
  | { kind: 'view'; view: View | null }
  | { kind: 'follow'; entity: EntityRef | null }
  | { kind: 'enterSeat'; entity: EntityRef; role?: Role; index?: number; choice?: VehicleId; pose?: WalkPose }
  | ({ kind: 'seatInput'; seq?: number; tick?: number } & SeatInput)
  | { kind: 'changeSeat' }
  | { kind: 'leaveSeat'; pose?: WalkPose }
  | { kind: 'request'; request: ControlRequest }
  | { kind: 'edit'; op: WorldOp; ref?: number }
  | { kind: 'fire'; slot: number; h: number; pitch: number; to?: { x: number; y: number; z: number } }
  | { kind: 'aim'; yaw: number; pitch: number }
  | { kind: 'reload'; slot: number }
  | { kind: 'bandage' }
  | { kind: 'revive'; held: boolean }
  | { kind: 'take' }
  | { kind: 'hose' }
  | { kind: 'transmit' }
  | { kind: 'signal'; car: number }
  | { kind: 'horn'; car: number }
  | { kind: 'flag'; x: number; z: number }
  | ({ kind: 'round' } & RoundAsk)
  | { kind: 'name'; name: string };

/** where a player looks (map metres): focus, the middle of what is simulated round them (the active circle, the
 * presence that keeps edits and vehicles left); viewer, where they see from (the camera; y its height), what agents
 * come and go far from (without: the focus, on the ground) */
export interface View { focus: { x: number; z: number }; viewer?: { x: number; z: number; y?: number } }

/** a seat's input, by its role */
type SeatInput = { role: 'driver'; input: CarInput } | { role: 'pilot'; input: PilotInput } | { role: 'walker'; input: WalkPose };

/** what became of a command that can be refused (enterSeat, changeSeat, seatInput clamped, a request: by the request's kind, edit),
 * at the tick it was applied before; a seat's: its role; an edit's: its ref and the level-1 nodes it changed; a
 * refusal's reason, when it is one a client may wait out (Refusal) */
export interface CommandResult {
  tick: number; kind: Exclude<PlayerCommand['kind'], 'request' | 'fire' | 'signal' | 'horn' | 'flag' | 'transmit' | 'round'> | ControlRequest['kind']; ok: boolean; role?: Role; ref?: number; nodes?: [number, number][];
  reason?: Refusal;
}

/** why a seat was refused although it may be taken later: a car's while the host's road physics loads (ask again), or
 * after its last load failed (the host tries again); another player's ('taken'); too far from the walker ('far') */
export type Refusal = 'loading' | 'failed' | 'taken' | 'far';

/** a control a player turns (a request command; its outcome is a result of the request's kind):
 *   craft        a craft of type made, the player its pilot, put down at spot (the spot the client's shell found)
 *   placeCraft   the player's craft put down again at spot
 *   resetCraft   the player's craft back to a safe spot nearby
 *   resetDriver  the player's car back on the road
 *   dropCraft    the player's craft taken out of the world (one that does not stay: the paraglider)
 *   walk         the player on foot: their own body (an avatar) put down at pose, the player its walker (its seat
 *                inputs move it; leaving the seat takes it away); on foot already: put down there again
 *   setTime      the world's time of day (hour 0..24) and day of the year (without: the day kept), the same for
 *                every player (docs/adr/0009-layers-and-owners.md: the host owns it)
 *   npc          an NPC enemy put down a few metres ahead of the player on foot (where the host has them): a guard
 *                or a lookout facing them, or a patrol walking a loop round the spot; or, pilot, wherever the player
 *                is, an enemy plane called to guard that place (the menu's Debug)
 *   enemy        count enemies of a kind (sim/enemies/) put down with no spawner: at a spot, wherever the player is,
 *                or without one a few metres ahead of the player on foot (the menu's Debug); a guard stands its post
 *                there
 *   crowd        the crowd of enemies round the players: its rate (0: none, the crowd taken away; 1: the usual) and
 *                the chance a group of it is a horde (without: kept)
 *   arm          the weapon put in its slot of the player's kit to try it out (the orbit menu's): its rounds have
 *                no end from then on
 *   zone         the zone put down, the one before gone (null: cleared); its radius bounded by the host
 *   light        a fire lit at map x, z (sim/fires.ts): on the floor under the player's height on foot, else on the
 *                highest floor there
 *   strike       an air strike called on the circle round map x, z (sim/air-strike.ts)
 *   supplyDrop   a supply plane called over x, z: a crate comes down there (sim/supply-drop.ts)
 *   poison       the poison cloud put down round map x, z (sim/poison.ts), on the floor as a fire's, the one before
 *                gone (null: cleared); its radius bounded as the zone's
 *   transmitter  the transmitter put down at map x, z (sim/transmitter.ts), on the floor as a fire's, not yet started,
 *                the one before gone (null: cleared) */
export type ControlRequest =
  | { kind: 'craft'; type: CraftType; spot: CraftSpot }
  | { kind: 'placeCraft'; spot: CraftSpot }
  | { kind: 'resetCraft' }
  | { kind: 'resetDriver' }
  | { kind: 'dropCraft' }
  | { kind: 'walk'; pose: WalkPose }
  | { kind: 'setTime'; hour: number; day?: number }
  | { kind: 'npc'; duty: 'guard' | 'patrol' | 'lookout' | 'pilot' }
  | { kind: 'enemy'; enemy: EnemyKind; count?: number; at?: EnemySpot }
  | { kind: 'crowd'; rate: number; horde?: number }
  | { kind: 'arm'; weapon: WeaponId }
  | { kind: 'zone'; zone: Zone | null }
  | { kind: 'light'; x: number; z: number }
  | { kind: 'strike'; x: number; z: number }
  | { kind: 'supplyDrop'; x: number; z: number }
  | { kind: 'poison'; cloud: { x: number; z: number; r: number } | null }
  | { kind: 'transmitter'; at: { x: number; z: number } | null };

/** a marked area (sim/zone.ts): the circle of radius r (m) round x, z, drawn in color (0xrrggbb) */
export interface Zone { x: number; z: number; r: number; color: number }

/** the poison cloud (sim/poison.ts): radius r (m) round x, z, on the floor at height y */
export interface Cloud { x: number; y: number; z: number; r: number }
/** m the poison cloud reaches over and under its floor (a few storeys: one flying over it is out of it) */
export const CLOUD_H = 8;

/** the transmitter (sim/transmitter.ts) on the floor at x, y, z: its area, radius r (m) round it, where a player keeps
 * it sending; started (E); sending now; done, how much it has sent (percent, 100: finished) */
export interface Transmitter { x: number; y: number; z: number; r: number; started: boolean; sending: boolean; done: number }
/** m from the transmitter a player on foot starts it (the host's word: a page offers it a step nearer) */
export const START_REACH = 3.5;

/** where enemies are put down: map x, z, on the highest floor there; h: the way a guard there watches */
export interface EnemySpot { x: number; z: number; h: number }

/** where a craft is put down: x, z, heading h, a height for one that starts in the air or afloat, a speed along h for
 * one that starts moving, water: afloat (the floatplane) */
export interface CraftSpot { x: number; y?: number; z: number; h: number; speed?: number; water?: boolean; ground?: boolean }
