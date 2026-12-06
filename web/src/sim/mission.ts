// The missions as data: each a ground (the drop, the extraction zone, the clock) and phases, each phase what is done
// on entering it, what ends it and what loses the round meanwhile, in a small fixed vocabulary (sim/round.ts reads
// it, WorldSim carries out what it does). Only the words a mission uses. No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import type { Zone } from './contract/commands';
import type { EnemyKind } from './contract/ids';
import type { MissionId } from './contract/round';

type Spot = { x: number; z: number };

/** what entering a phase does (WorldSim: each tried again every tick until it takes, as an enemy needs its ground
 * loaded):
 *   zone        the mission's extraction zone put down
 *   fires       the mission's fires lit at those points (in the air at a wall: a window burning)
 *   engines     the mission's fire engines parked at those spots (the round lost once all are wrecked or gone)
 *   enemies     count of a kind at each spot, standing there
 *   lure        the enemies within r m of a spot drawn to it for s s
 *   supplyDrop  a supply plane's crate at a spot */
export type MissionDo =
  | { kind: 'zone' }
  | { kind: 'fires'; at: readonly Vec3[] }
  | { kind: 'engines'; at: readonly (Vec3 & { h: number })[] }
  | { kind: 'enemies'; enemy: EnemyKind; count: number; at: readonly Spot[] }
  | { kind: 'lure'; at: Spot; r: number; s: number }
  | { kind: 'supplyDrop'; at: Spot };

/** what holds (a phase ends once all of its until hold; loses once one of its lose does):
 *   after        s since the phase began
 *   sprayed      water on one of the mission's fires
 *   firesOut     the mission's fires lit and all out
 *   reached      one of the team in the zone
 *   hold         s with one of the team in the zone, added up (the clock stops while it is empty)
 *   allIn        everyone there in the zone
 *   enginesLost  every fire engine of the mission wrecked or gone */
export type MissionIf =
  | { kind: 'after'; s: number } | { kind: 'sprayed' } | { kind: 'firesOut' } | { kind: 'reached' } | { kind: 'hold'; s: number }
  | { kind: 'allIn' } | { kind: 'enginesLost' };

/** a line of the tracker as the data gives it: its words; a count (of the fires put out, of the engines whole); the
 * clock of the phase's after or hold; where it points (engines: at the fire engines, wherever they are) */
export interface GoalLine { text: string; count?: 'fires' | 'engines'; clock?: true; at?: Spot | 'engines' }

export interface Phase { goals: readonly GoalLine[]; enter: readonly MissionDo[]; until: readonly MissionIf[]; lose?: readonly MissionIf[] }

/** a mission's ground: the team drops scattered within spread m of drop, each at least apart m from the others (owner
 * Q77: within about a kilometre, to find each other); the extraction zone; s on the clock; the phases, in order (the
 * last one done: won) */
export interface Mission { drop: Spot; spread: number; apart: number; zone: Zone; secs: number; phases: readonly Phase[] }

const GREEN = 0x4fd18b;

// The fire mission (gamemaster.md): the Kapfinger-Turm (Stadtturm, 38 m, OSM way 27779415) beside the ZOB burns. Its
// fires were found from the ZOB's roadway west of it (STREET), where the roof cannon reaches each one (tools/mission-places.mjs
// checks that on the real data); the engines stand at two real stations, the Hauptwache's (south-west, up the
// Neuburger Strasse) and the Innstadt's (east, over the Inn bridge): two routes that meet only at the roundabout.
// The extraction zone: the Innwiese, the open meadow on the Inn below the town (a helicopter's place).
export const STREET: Spot = { x: 7442, z: 3055 };
export const TOWER_FIRES: readonly Vec3[] = [
  { x: 7460.6, y: 23.0, z: 3037.1 }, { x: 7456.5, y: 27.6, z: 3045.2 }, { x: 7460.2, y: 34.8, z: 3049.2 }, { x: 7462.5, y: 41.9, z: 3052.8 },
  { x: 7471.4, y: 23.9, z: 3062.4 }, { x: 7461.6, y: 34.1, z: 3034.7 }, { x: 7468.4, y: 30.5, z: 3058.3 },
];
export const ENGINE_SPOTS: readonly (Vec3 & { h: number })[] = [
  { x: 6101, y: 77, z: 3951, h: 0 }, // FF Passau, Loeschzug Hauptwache: its yard, facing the street
  { x: 8199, y: 22, z: 3253, h: 0 }, // FF Passau, Loeschzug Innstadt (Jahnstrasse)
];
const TOWER: Spot = { x: 7462, z: 3047 }, INNWIESE: Zone = { x: 7520, z: 3345, r: 22, color: GREEN };
const engines: GoalLine = { text: 'Fire engines whole', count: 'engines', at: 'engines' };
// (while the fire burns the engines are the round: both lost, lost)
const lose: MissionIf[] = [{ kind: 'enginesLost' }];

const FIRE: Mission = {
  drop: { x: 7050, z: 3150 }, spread: 400, apart: 200, zone: INNWIESE, secs: 25 * 60,
  phases: [
    { goals: [{ text: 'Gear up: the alarm comes in', clock: true }, engines], enter: [{ kind: 'engines', at: ENGINE_SPOTS }], until: [{ kind: 'after', s: 120 }], lose },
    {
      goals: [{ text: 'Take a fire engine to the Kapfinger-Turm', at: STREET }, { text: 'Fires out', count: 'fires' }, engines],
      enter: [{ kind: 'fires', at: TOWER_FIRES }, { kind: 'enemies', enemy: 'walker', count: 2, at: [{ x: 7448, z: 3030 }, { x: 7446, z: 3062 }, { x: 7470, z: 3068 }, { x: 7452, z: 3045 }] }],
      until: [{ kind: 'sprayed' }], lose,
    },
    {
      goals: [{ text: 'Put the fires out: the noise draws them in', count: 'fires', at: STREET }, engines],
      enter: [
        { kind: 'enemies', enemy: 'walker', count: 4, at: [{ x: 7380, z: 2970 }, { x: 7560, z: 3120 }, { x: 7400, z: 3135 }] },
        { kind: 'enemies', enemy: 'sprinter', count: 3, at: [{ x: 7550, z: 2985 }, { x: 7470, z: 2935 }] },
        { kind: 'lure', at: TOWER, r: 160, s: 45 },
      ],
      until: [{ kind: 'firesOut' }], lose,
    },
    {
      goals: [{ text: 'Pick up the supply drop', at: { x: 7445, z: 3095 } }, { text: 'Reach the extraction zone on the Innwiese', at: INNWIESE }],
      enter: [{ kind: 'supplyDrop', at: { x: 7445, z: 3095 } }, { kind: 'zone' }],
      until: [{ kind: 'reached' }],
    },
    {
      goals: [{ text: 'Hold the zone: the helicopter comes in', clock: true, at: INNWIESE }, { text: 'Everyone into the zone' }],
      enter: [{ kind: 'enemies', enemy: 'sprinter', count: 3, at: [{ x: 7470, z: 3290 }, { x: 7560, z: 3300 }] }, { kind: 'lure', at: INNWIESE, r: 140, s: 60 }],
      until: [{ kind: 'hold', s: 60 }, { kind: 'allIn' }],
    },
  ],
};

// The placeholder: dropped round the old town, out to the Kleiner Exerzierplatz (open, a helicopter's place)
const EXTRACT_ZONE: Zone = { x: 7440, z: 3120, r: 30, color: GREEN };
const EXTRACT: Mission = {
  drop: { x: 8150, z: 2780 }, spread: 450, apart: 250, zone: EXTRACT_ZONE, secs: 20 * 60,
  phases: [{ goals: [{ text: 'Reach the extraction zone', at: EXTRACT_ZONE }], enter: [{ kind: 'zone' }], until: [{ kind: 'allIn' }] }],
};

export const MISSION_GROUND: Record<MissionId, Mission> = { extract: EXTRACT, fire: FIRE };
