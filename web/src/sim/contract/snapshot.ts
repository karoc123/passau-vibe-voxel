// The contract between the world sim and its clients (docs/adr/0009-layers-and-owners.md, the contract layer): what the
// world sim publishes to a client after an update (the snapshot, ADR 0008; made by sim/server/snapshot.ts
// takeSnapshot, read by its TrafficMirror). Plain data, structured-cloneable: it crosses to the page from a Web Worker
// as it is (later, quantised, to a network client); the gates check that (CloneLink). Types and constants only
// (tools/core-deps.mjs R5).
import type { BodyWire, BoatsWire, CarState, CarWire, PersonWire } from './agents';
import type { Cloud, CommandResult, Transmitter, Zone } from './commands';
import type { CraftStates, PowerState } from './crafts';
import type { SimEvent } from './events';
import type { CraftId, CraftType, PlayerId, Seat, WeaponId } from './ids';
import type { HookLineSample, RoadPose, WalkPose } from './pose';
import type { RoundState } from './round';

/** a craft put down: what its shell or the page's drawing reads (core: its core's state, of its type: contract/crafts.ts,
 * sim/craft/craft-core.ts save) */
export type CraftState<K extends CraftType = CraftType> =
  { [T in K]: { id: CraftId; type: T; pilot: PlayerId | null; placed: boolean; core: CraftStates[T] } }[K];

/** a player's own body on foot (an avatar: contract/ids.ts): its id, its player, where its walker put it at the tick
 * and at the tick before (drawn between them) */
export interface AvatarState { id: number; player: PlayerId; pose: WalkPose; prev: WalkPose }
/** an avatar as a snapshot carries it (sim/agent-wire.ts, mm and 1e-4 rad): sent when it moved; prev left out when it
 * is the pose sent before */
export type AvatarWire = Omit<AvatarState, 'prev'> & { prev?: WalkPose };

/** an NPC as a snapshot carries a sample of it, which the page reckons on at its velocity (sim/agent-wire.ts): its
 * avatar's id, its feet (cm), heading (1e-3 rad), velocity on the map (cm/s), what it does (NPC_* bits) */
export type NpcWire = [id: number, x: number, y: number, z: number, h: number, vx: number, vz: number, flags: number];
/** an NPC's flags: walking, swimming, lying dead, armed (the weapon NPC_ARM drawn in its hand), warning; its enemy
 * kind's place in ENEMY_KINDS plus one in the NPC_KIND bits from NPC_KIND_SHIFT (0: a plain NPC) */
export const NPC_MOVING = 1, NPC_SWIM = 2, NPC_DOWN = 4, NPC_ARMED = 8, NPC_WARN = 16, NPC_KIND_SHIFT = 5, NPC_KIND = 15 << 5, NPC_ARM = 'mg';

/** a car out of the traffic as a snapshot carries it: whole when new to the session, then its id and the keys that
 * changed (null: one it has no more) */
export type DetachedWire = { id: number } & { [K in keyof CarState]?: CarState[K] | null };

/** the last seat input a session sent that its player's seat took: its seq (the client's number), the host's tick it
 * was first applied in (less the input's page tick: how far the host's timeline runs behind the page's) */
export interface Ack { seq: number; tick: number }

/** how long (ms) a driver's car sinks, is shaken by a crash, falls before it is reset (physics/rapier/player-car.ts) */
export const SINK_MS = 2000, CRASH_MS = 1100, FALL_MS = 1600;

/** the player's car as its driver reads it (physics/rapier/player-car.ts PlayerCar) */
export interface DriverSnapshot {
  tick: number;
  entityId: number;
  pose: RoadPose;
  kmh: number;
  waiting: boolean;
  onWheels: boolean;
  status: 'ok' | 'water';
  sinkMs: number;
  crashMs: number;
  fallMs: number;
  /** its body (none while it waits for its ground) */
  body?: CarBody;
}

/** a driven car's body after a tick as the host's road physics has it (physics/rapier/car.ts RapierCar save): what
 * its driver's page runs its own copy on from (client/predict-car.ts). Its origin in map metres (p), its rotation (q:
 * x, y, z, w), velocity (v, m/s) and spin (w, rad/s); the front wheels' angle (steer, rad) and the steering input as
 * the bars follow it (bars), its time in the air (air, s), the ground under its origin along its up (ride, m), a
 * bike's lean and wheelie (rad), whether it is in the water */
export interface CarBody extends PowerState {
  p: [number, number, number]; q: [number, number, number, number]; v: [number, number, number]; w: [number, number, number];
  steer: number; bars: number; air: number; ride: number; lean?: number; wheelie?: number; water?: boolean;
}

/** a life's health as a snapshot carries it (sim/health.ts Life): its key ("player:p1", "car:12", "craft:3"), its
 * points (whole, rounded up: one hurt is never shown at 0) and its type's max; hp -1: at full health again, or gone
 * (the client forgets it) */
export type HealthWire = [life: string, hp: number, max: number];

/** the world's time of day (hour 0..24) and day of the year (1..365): world state the host sets, the same for every
 * player */
export interface TimeOfDay { hour: number; day: number }

/** a session's player (id: the host names it, sim/server/sim-server.ts SimServer.connect) and its reads; results since
 * the last snapshot (what their seat's entity did: events); ack: the session's last seat input taken (its seq, the
 * tick it was applied in: the state here is that of tick, after it) */
export interface PlayerReads { id: PlayerId; seat: Seat | null; driver: DriverSnapshot | null; results: CommandResult[]; ack: Ack | null; kit?: KitWire; gun?: GunHeat }

/** the heat of the gun at the player's seat (a mount's that runs hot: sim/weapons/mounted/): its share of full in
 * twentieths, 1 while it is stopped, cooling */
export type GunHeat = [heat: number, hot?: 1];

/** something lying about to be found (sim/loot.ts): its id, what it is (a weapon's id, 'ammo:' and a weapon's id,
 * 'bandage'), where (cm); a weapon a player put down: the rounds it holds, in its magazine and carried with it (none:
 * one fresh, its magazine full) */
export type PickupWire = [id: number, item: string, x: number, y: number, z: number, rounds?: [left: number, reserve: number]];

/** a fire (sim/fires.ts): its id, where (dm), the life key of the wreck it burns on ("car:12"; none: on the ground) */
export type FireWire = [id: number, x: number, y: number, z: number, on?: string];
/** a supply drop under way (sim/supply-drop.ts): its id, its spot and the ground's height there (m), the plane's
 * heading (rad), the tick it was called at */
export interface SupplyDrop { id: number; x: number; y: number; z: number; h: number; tick: number }

/** an air strike under way (sim/air-strike.ts): its id, its circle's middle on the ground and its radius (dm) */
export type StrikeWire = [id: number, x: number, y: number, z: number, r: number];

/** a train's track broken (sim/coaches.ts: a coach whose middle comes to metre a - 1 from t0 on leaves the rails
 * there): its run of metres not carried from metre a to b (sim/ways.ts), since the traffic's clock t0 (s); and what
 * is solid in each column the straight on from metre a - 1 in the track's heading there crosses: [x, z, then its
 * solid runs as top, bottom, ... from the highest down to low] (under low: taken as solid) */
export interface RailBreak { track: number; a: number; b: number; t0: number; low: number; cols: number[][] }

/** what a snapshot carries only when it changed since the session's last (left out: as before): each one's wire form,
 * what a page holds before any is sent (a new session's wire starts from none sent, so a page coming back starts from
 * it too), and how the sim judges it changed: by its string (key: a list made anew each tick) or by identity (ref:
 * its owner replaces it, never changes it in place). Its order is the snapshot's */
export const SENT_WHEN_CHANGED = {
  /** the fires near the player */
  fires: { empty: [] as FireWire[], by: 'key' },
  /** the air strikes under way near the player */
  strikes: { empty: [] as StrikeWire[], by: 'key' },
  /** the zone (sim/zone.ts) */
  zone: { empty: null as Zone | null, by: 'ref' },
  /** the supply drops under way (sim/supply-drop.ts) */
  drops: { empty: [] as SupplyDrop[], by: 'ref' },
  /** the poison cloud (sim/poison.ts) */
  poison: { empty: null as Cloud | null, by: 'ref' },
  /** the transmitter (sim/transmitter.ts) */
  transmitter: { empty: null as Transmitter | null, by: 'ref' },
  /** the round (sim/round.ts) */
  round: { empty: null as RoundState | null, by: 'ref' },
  /** the trains' tracks broken (sim/train-traffic.ts) */
  rails: { empty: [] as RailBreak[], by: 'ref' },
} as const;
export type SentKey = keyof typeof SENT_WHEN_CHANGED;
export const SENT_KEYS = Object.keys(SENT_WHEN_CHANGED) as SentKey[];
export type SentWhenChanged = { [K in SentKey]: (typeof SENT_WHEN_CHANGED)[K]['empty'] };

/** a player's slots, by key 1, 2, 3: the secondary holds a blade or a sidearm, bare hands when empty */
export const KIT_SLOTS = ['primary', 'secondary', 'utility'] as const;
export type KitSlot = typeof KIT_SLOTS[number];
/** a player's kit (sim/kit.ts): the weapon in each slot (KIT_SLOTS' order), the rounds of those that fire (in the
 * magazine, carried besides (-1: no end), 1 while reloading), bandages, 1 while one is put on, 1 while injured */
export interface KitWire {
  held: [WeaponId | null, WeaponId | null, WeaponId | null];
  rounds: [id: WeaponId, left: number, reserve: number, reloading?: 1][];
  bandages?: number;
  /** a bandage being put on: the s it takes (the time it has left would change the reads every tick) */
  bandaging?: number;
  injured?: 1;
  /** down (crawling): the whole s left till they are back on their own (once a second: not a read every tick), of
   * how many */
  down?: [left: number, of: number];
}

export interface SeenHook extends HookLineSample { player: PlayerId; craft?: CraftId }

/** a session's world after a tick: the traffic's cars, people, trains and boats, the cars out of the traffic, the
 * bodies and the avatars as what changed for the session since its last snapshot (sim/agent-wire.ts: the client
 * keeps the rest; gone: those it holds no more), the rest whole. Its cars, people, bodies, avatars, crafts and events
 * are those near the session's player only (its own seat's entity always) */
/** a passenger sent: what they ride in, the passenger's seat they hold; a gunner's with its mount aim */
export type Passenger = [kind: 'car' | 'craft', id: number, player: PlayerId, seat: number, aim?: MountAim];

/** where a gunner has a mount's gun turned on the vehicle: yaw (rad, to the vehicle's left of the mount's middle,
 * within its swing) and pitch (rad, up, within its limits) */
export type MountAim = readonly [yaw: number, pitch: number];

export interface Snapshot extends Partial<SentWhenChanged> {
  /** the tick whose state this is; what moves is drawn between it and the tick before */
  tick: number;
  /** the world clock (the signals: s) */
  t: number;
  /** the world's time of day and day of the year (the host's: WorldSim.setTime; the page's light follows it) */
  hour: number;
  day: number;
  /** the traffic's cars, people and riders: the samples since the session's last snapshot (contract/agents.ts CarWire) */
  cars: CarWire[];
  /** the cars out of the traffic (left, parked, a wreck) that changed */
  detached: DetachedWire[];
  people: PersonWire[];
  riders: PersonWire[];
  /** the cars, the people and riders, the boats (a ship's id, -1 - a boat's), the cars out of the traffic, the bodies
   * (by car id), the avatars, the crafts, the NPCs, by id, gone from the session's sight (or from the world) */
  gone: [cars: number[], people: number[], boats: number[], detached: number[], bodies: number[], avatars: number[], crafts: number[], npcs: number[]];
  /** the cars with a body (or its fade), by car id, whose draw changed (one at rest: once, its p0 its p1) */
  bodies: [number, BodyWire][];
  boats: BoatsWire | null;
  /** the players' own bodies on foot that moved */
  avatars: AvatarWire[];
  /** the NPCs whose sample changed (none: left out); drawn as avatars */
  npcs?: NpcWire[];
  /** the cars driven by players, by car id with its driver (for a map's markers) */
  drivers: [car: number, player: PlayerId][];
  /** the players riding along in a car or a craft sent, by the passenger's seat they hold (its free seats, its riders
   * drawn in their seats and not on foot, map markers); a gunner's with where its gun is turned (GunAim) */
  passengers: Passenger[];
  /** Lines currently out on visible players. Absence means all lines are in. */
  hooks?: SeenHook[];
  /** the hoses pulled off vehicles (sim/hose.ts) by players seen, the session's own too, by the car they come off
   * (none: all wound on) */
  hoses?: [player: PlayerId, car: number][];
  /** the ids of the stands (stands.json) the host has nothing at, used and not yet refilled: the page draws none
   * there; sent when they changed */
  emptyStands?: number[];
  /** what lies about near the player (sim/loot.ts), sent when it changed ([]: nothing now) */
  pickups?: PickupWire[];
  /** the crafts put down, piloted or left, that changed */
  crafts: CraftState[];
  /** the events of the ticks after the last snapshot's */
  events: SimEvent[];
  /** the names the players chose, all of them (one without none), when they changed since the session's last snapshot */
  names?: [player: PlayerId, name: string][];
  /** the lives whose health changed since the session's last snapshot that it sees (its own player always); left out
   * when none did. One never sent is at full health */
  health?: HealthWire[];
  /** the session's player and its reads, left out when they are those sent before and there are no results */
  player?: PlayerReads;
  /** the world's log since the session's last snapshot (world/log-wire.ts; its first: the log whole); left out when
   * nothing was written. Bytes, not JSON: the network host sends them as a frame of their own (host/ws.ts) */
  log?: Uint8Array;
}
