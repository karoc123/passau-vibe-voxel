// The contract between the world sim and its clients (docs/adr/0009-layers-and-owners.md, the contract layer): the ids
// a command, an event or a snapshot names. Types and constants only (tools/core-deps.mjs R5); imports core/ and the
// contract, nothing else (R1).

/** a participant in the world (ADR 0007); the sim numbers none of its own, a host names them (a session's: SimServer
 * connect, a new id when none is given: the page's own) and stamps it on the commands sent through the session */
export type PlayerId = string;

export type CraftId = number;

/** a weapon (sim/weapons/index.ts WEAPONS: its package's id) */
export type WeaponId = string;

/** what an enemy on foot is (sim/enemies/: its package; the order is the wire's, new ones appended) */
export const ENEMY_KINDS = ['guard', 'walker', 'sprinter', 'screamer', 'brute', 'bomber', 'climber'] as const;
export type EnemyKind = typeof ENEMY_KINDS[number];

/** what an entity is; numbered per kind. An avatar is a player's own body on foot (never one of the crowd): made by
 * the game mode on a walk request, gone when its walker leaves it */
export type EntityKind = 'car' | 'person' | 'craft' | 'avatar';
/** an entity of the world: a car (Car.id), a person (Person.id), a craft (CraftId) or an avatar; the kinds are
 * numbered apart */
export interface EntityRef { kind: EntityKind; id: number }

/** what a seat's holder does: drives a car, pilots a craft, walks as a person, rides along in a car or a craft (no
 * input: the driver's or pilot's goes on steering) */
export type Role = 'driver' | 'pilot' | 'walker' | 'passenger';

/** a player's place on an entity (ADR 0008: control per seat): one of the seats of its model (sim/seats.ts SEATS).
 * A seat holds at most one player, a player at most one seat (the seat table: WorldSim seat) */
export interface Seat { entity: EntityRef; role: Role; index: number }

/** a road vehicle's type (sim/vehicles.ts VEHICLES: its build, its look) */
export type VehicleId = 'car' | 'city' | 'coupe' | 'classic' | 'police' | 'electric' | 'fireEngine' | 'tractor' | 'ape' | 'van' | 'pickup' | 'offroad' | 'bus' | 'moto' | 'bicycle' | 'quad' | 'camper' | 'armouredCar';

/** each player craft's type (its package, sim/crafts/) and its family: the core it runs, so what it tells its pilot
 * and what of it crosses the wire (contract/crafts.ts) */
export interface CraftFamilies {
  boat: 'boat'; jetski: 'boat'; fireBoat: 'boat'; kayak: 'boat'; zille: 'boat';
  hovercraft: 'special'; helicopter: 'special'; fireHelicopter: 'special'; paraglider: 'special'; gunship: 'special'; airship: 'special'; jetpack: 'special'; wingsuit: 'special'; skateboard: 'special';
  drone: 'drone';
  floatplane: 'plane'; gyroplane: 'plane'; jet: 'plane'; fighter: 'plane'; bomberPlane: 'plane'; glider: 'plane';
  aaGun: 'stand';
}
/** a player craft's type */
export type CraftType = keyof CraftFamilies;
export type CraftFamily = CraftFamilies[CraftType];
