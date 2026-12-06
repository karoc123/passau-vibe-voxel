// The world's tuning: every number the motion laws and the car physics read, in one read-only value (ADR 0007). No
// three.js, no DOM, no Rapier (tools/core-deps.mjs). The defaults stay next to the code they tune and are frozen there;
// this gathers them. Each core and constructor takes its part (default: DEFAULT_TUNING's), and nothing changes it at
// run time: one world per server (ADR 0008), so the point is explicit passing, not several instances.
// - ride: the cars' ride (sim/vehicles.ts RIDE): createVehicle/createWheels (physics/rapier/vehicle.ts), RapierCar,
//   LifePhysics. A vehicle type's own differences (CarBuild tune) stay in the catalog, resolved at creation (rideOf).
// - crafts: each player craft's motion law and tank, by type (its package's, sim/crafts/): its core
// - presence: how long the world keeps an edit, or a vehicle a player left, that no player is near (PRESENCE below,
//   the one default kept here: its code, sim/edit-keeper.ts, is the domain's): WorldSim, EditKeeper, Presence
// - walk: how far a client's walk may move the person it walks as (sim/walk-bounds.ts WALK_BOUNDS): WorldSim
// - health: each type's health and what harms it (sim/health.ts HEALTH): WorldSim
// - stands: where placed vehicles are stocked and when they refill (STANDS below, kept here as presence: its code,
//   sim/stands.ts, is the domain's): Stands
// - fuel: how long a car's tank lasts (sim/tank.ts FUEL): WorldSim, the own car
// - npc: an enemy's own numbers (NPC below, kept here as stands: its code, sim/npc-mind.ts, is the domain's): WorldSim
// - lookout: a lookout's (LOOKOUT below, likewise): WorldSim
// - gunner: an anti-aircraft gun's NPC's (GUNNER below, likewise; its code: sim/gunner-mind.ts): WorldSim
// - spawners: when a spawner is manned, how big its squad, when it is refilled, its planes (SPAWNERS below, likewise): Spawners
// - pilot: an enemy plane's pilot's (PILOT below, likewise; its code: sim/pilot-mind.ts): WorldSim
// A tool that varies tuning builds a copy ({ ...RIDE, stiffness: 40 }) and passes it, as tools/rapier-car.mjs --set
// and tools/plane.mjs --set do.
import { frozen } from '../core/frozen';
import { RIDE, type RideTuning } from './vehicles';
import { CRAFT_TUNING, type CraftTunings } from './crafts';
import { WALK_BOUNDS, type WalkBounds } from './walk-bounds';
import { HEALTH, type HealthTuning } from './health';
import { FUEL, type FuelTuning } from './tank';

// radius: m from a focus to the node's square (map metres; a vehicle's place) within which an edit is kept; after: s of
// world time with no focus that near before it is dropped
export interface PresenceTuning { readonly radius: number; readonly after: number }
export const PRESENCE: PresenceTuning = frozen({ radius: 600, after: 120 });

/** wake: m from a player within which a stand is stocked; keep: m past wake an untouched vehicle stays; refill: s after
 * its vehicle was used that a stand is stocked again; unseen: m no player may be within for that (a vehicle appearing
 * in front of someone would look like a cheat); giveUp: s a block's nodes may take to come in before it is left bare */
interface StandTuning { readonly wake: number; readonly ahead: number; readonly keep: number; readonly refill: number; readonly unseen: number; readonly giveUp: number }
// A stand is stocked within wake m of a player and ahead s of their speed, so a jet meets real vehicles as one on foot
// does; further off the page draws it from the stands' list (view/stands-view.ts), so a small wake shows no pop.
const STANDS: StandTuning = frozen({ wake: 150, ahead: 3, keep: 60, refill: 300, unseen: 150, giveUp: 20 });

/** an enemy's own numbers, each NPC's (a lookout's are its own): sight: m within which it notices a player (on foot:
 * their chest; in a vehicle: its body's middle);
 * react: s before its first shot at one; burst: shots in a row, pause: s between bursts; spread: rad its aim strays
 * close by, spreadPerM: what each metre adds; leash: m from its post it follows or searches at most; hear: m within
 * which a shot or a blast sends it to look */
export interface NpcTuning {
  readonly sight: number; readonly react: number; readonly burst: number; readonly pause: number;
  readonly spread: number; readonly spreadPerM: number; readonly leash: number; readonly hear: number;
}
// (a body 0.6 m wide at 20 m is ±0.015 rad: about one shot in three meets it. A leash keeps a spawner a place: without, a
// player draws its squad across the map. The MG reaches 250 m: one firing past the sight is heard)
const NPC: NpcTuning = frozen({ sight: 60, react: 0.6, burst: 3, pause: 0.9, spread: 0.01, spreadPerM: 0.0016, leash: 120, hear: 150 });
// A lookout is air defence's first step (owner 2026-11-27): an NPC with a long sight and a steady aim at a high place.
// (The NPC's spread misses a helicopter at 150 m nearly always; this one strays up to ~2.7 m there, so about half its
// shots land: a helicopter 20 s in its sight 150 m off loses about half its health, the owner's starting point. Its
// react is the warning, time to turn away before the first burst. It never leaves its place: no leash)
const LOOKOUT: NpcTuning = frozen({ sight: 250, react: 2, burst: 4, pause: 2, spread: 0.006, spreadPerM: 0.00008, leash: 0, hear: 150 });
// The anti-aircraft gun's NPC: a lookout's eyes and aim, but its gun hits 35 where the lookout's MG hit 10, so shorter
// bursts and longer pauses keep its harm a second where the lookout's was (~17: 4 x 10 per 2.3 s; owner Q112). A
// player at the gun keeps its full strength.
const GUNNER: NpcTuning = frozen({ ...LOOKOUT, burst: 2, pause: 3.8 });

/** wake: m from a player within which a spawner is manned; sleep: m no player may be within for its NPCs to be taken
 * away (their number kept); unseen: m no player may be within for one to be put down; refill: s after its first loss
 * that a spawner is at full strength again (its planes too); squad: its size by the players within wake (1, 2, ...;
 * more: the last); loop: m, the half side of its patrol's square; planes: the enemy planes its alarm calls, however
 * many players (a place may list its own); call: s from the alarm until one is called */
export interface SpawnerTuning {
  readonly wake: number; readonly sleep: number; readonly unseen: number; readonly refill: number;
  readonly squad: readonly number[]; readonly loop: number; readonly planes: number; readonly call: number;
}
// (alone a spawner must stay winnable; clearing one should pay off longer than taking a vehicle, whose stand refills in
// 300 s. One plane even for four players (owner 2026-11-27); it shows ~25 s after the call: time to take cover)
const SPAWNERS: SpawnerTuning = frozen({ wake: 300, sleep: 400, unseen: 200, refill: 600, squad: frozen([2, 3, 4, 4]), loop: 8, planes: 1, call: 5 });

/** an enemy plane's pilot's: sight: m within which it sees a player; leash: m from its home a target may be;
 * appear: m no player may be within where it appears or is taken away; circle: m, the radius it circles home at;
 * cruise: m over the ground it circles and leaves at, runIn: that of its turn in; setup: m from the target it turns in
 * at; fireFrom: m from the target it may fire within; fireFor: s it fires a pass at most; breakAt: m from the target it
 * pulls out at; climb: rad, the path it pulls out on, climbFor: s; clear: m over the ground it keeps, attackClear: in a
 * pass; lost: s without its target before it circles; leaveAfter: s without one before it leaves; fuelLeave: the tank's
 * share it leaves at; spread, spreadPerM: its aim's stray (as an NPC's) */
export interface PilotTuning {
  readonly sight: number; readonly leash: number; readonly appear: number; readonly circle: number; readonly cruise: number;
  readonly runIn: number; readonly setup: number; readonly fireFrom: number; readonly fireFor: number; readonly breakAt: number;
  readonly climb: number; readonly climbFor: number; readonly clear: number; readonly attackClear: number; readonly lost: number;
  readonly leaveAfter: number; readonly fuelLeave: number; readonly spread: number; readonly spreadPerM: number;
}
// A pass is ~25-35 s, ~2 s of it fire: the pause is the player's chance. (The nose gun's 8 x 20 a second against the
// MG's 10 x 10 it once had: 1.9 s keeps a pass's harm at the old 3 s's, owner Q112.) It appears past the crafts' send radius
// (1050 m) so no page sees it pop in. (Its stray is up to ~1.4 m at 200 m: a man in the open takes two to four hits
// a pass)
const PILOT: PilotTuning = frozen({ sight: 900, leash: 900, appear: 1100, circle: 400, cruise: 150, runIn: 110, setup: 650,
  fireFrom: 250, fireFor: 1.9, breakAt: 120, climb: 0.3, climbFor: 7, clear: 40, attackClear: 12, lost: 20, leaveAfter: 60,
  fuelLeave: 0.25, spread: 0.005, spreadPerM: 0.00001 });

export interface Tuning {
  readonly ride: RideTuning;
  readonly crafts: CraftTunings;
  readonly presence: PresenceTuning;
  readonly walk: WalkBounds;
  readonly health: HealthTuning;
  readonly stands: StandTuning;
  readonly fuel: FuelTuning;
  readonly npc: NpcTuning;
  readonly lookout: NpcTuning;
  readonly gunner: NpcTuning;
  readonly spawners: SpawnerTuning;
  readonly pilot: PilotTuning;
}

/** the parts the page runs as the host does, so the host sends them in its hello: the crafts' motion laws and tanks
 * (a mirror's and a prediction's cores are made with them) and the cars' ride and tank (the driver's own car run
 * ahead). Not the host's own (presence, walk, health, stands, npc, lookout, gunner, spawners, pilot): they would only lengthen every hello */
export type ClientTuning = Pick<Tuning, 'ride' | 'crafts' | 'fuel'>;

export const DEFAULT_TUNING: Tuning = frozen({ ride: RIDE, crafts: CRAFT_TUNING,
  presence: PRESENCE, walk: WALK_BOUNDS, health: HEALTH, stands: STANDS, fuel: FUEL,
  npc: NPC, lookout: LOOKOUT, gunner: GUNNER, spawners: SPAWNERS, pilot: PILOT });

