// Where vehicles stand for the taking, found from the map's own voxels and roads, a block of the map (3 x 3 nodes) at a
// time, so any map gets them without a hand list; never on a carriageway (the traffic would stop for it). Run once per
// data build over every block (tools/bake-stands.mjs: stands.json), and by the host for a block when the build has
// none (sim/stands.ts). The same code both ways, so a stand baked is the one the host would find. No three.js, no DOM.
import { MAT, paletteId } from '../core/materials';
import { hash } from '../core/num';
import type { Airfield, Meta } from '../core/meta';
import type { CraftSpot } from './contract/commands';
import type { CraftType, VehicleId } from './contract/ids';
import type { Berth } from './boat-traffic';
import { findSpawn, type BoatPose, type BoatTuning } from './craft/boat-motion';
import { craftWorld, SPAWN_HEIGHT } from './craft/craft-collision';
import { SKATE_HEIGHT, type CraftKind } from './craft/craft-motion';
import { CRAFT_TYPES, craftOf } from './crafts';
import type { VoxelCollision } from './craft/voxel-collision';
import { CAR_COLOURS } from './flow';
import { at, MITRE } from './path';
import type { Road } from './types';
import { parkedType } from './vehicles';
import { laneOffset } from './road-net';

/** a stand found: what stands there (a craft's type or a car's), where, a car's paint */
export interface Found {
  readonly kind: 'craft' | 'car';
  readonly type: CraftType | VehicleId;
  readonly spot: CraftSpot & { y: number };
  readonly col?: string;
}

/** the room (m, round its spot) a stand's vehicle takes: nothing else may stand in it when it is stocked */
export const roomOf = (s: Pick<Found, 'kind' | 'type'>) => s.kind === 'car' ? ROOM[s.type] ?? ROOM.car : ROOM[s.type];

/** the blocks of a map: their side (m), how many across and down */
export function blocksOf(meta: Pick<Meta, 'W' | 'D' | 'tiles'>) {
  const side = 3 * meta.tiles.N;
  return { side, nx: Math.ceil(meta.W / side), nz: Math.ceil(meta.D / side) };
}

/** a column as a stand's finder reads it: its ground, the top of what stands on it, its water's top (-1: none) */
interface Column { ground: number; top: number; water: number }
/** the columns a finder may read: null where it may not (off the map, outside what it was given); throws NOT_IN where
 * a node is not in */
interface Columns {
  at(x: number, z: number): Column | null;
  /** what the ground's top voxel is: its palette id's class (GroundKind), null where at() is */
  kind(x: number, z: number): GroundKind | null;
  openWater(x: number, z: number): boolean | null;
}
/** thrown by a finder that met a node not in (its collision not ready) */
export const NOT_IN = new Error('stands: a node not in');

// a column is open where nothing but grass stands on its ground (m); level within LEVEL m of the middle; the room's
// probes ROOM_STEP m apart
const OPEN = 0.3, LEVEL = 0.6, ROOM_STEP = 2;
// a step a walker takes up or down (m: the walk's and the worn crafts')
const STEP = 1.05;

/** Landing room: the height of the ground at (x, z) if a disc of r m round it is level, dry and open (no roof, tree or
 * bridge over it), else null. A craft set down there fits whatever its heading */
function landingRoom(c: Columns, x: number, z: number, r: number): number | null {
  const o = c.at(x, z);
  if (!o || o.water >= 0 || o.top - o.ground > OPEN) return null;
  for (let dz = -r; dz <= r; dz += ROOM_STEP) for (let dx = -r; dx <= r; dx += ROOM_STEP) {
    if (dx * dx + dz * dz > r * r) continue;
    const q = c.at(x + dx, z + dz);
    if (!q || q.water >= 0 || q.top - q.ground > OPEN || Math.abs(q.top - o.top) > LEVEL) return null;
  }
  return o.top;
}

/** Footing: the height at (x, z) if the 3 m square round it is dry and each metre of it open ground or a building's top
 * (BUILT m over its own ground: no tree's crown), within a step (STEP m) of the middle, else null. Where one stands in
 * what one wears: a roof's ridge or a tower's top as well as the ground */
function footing(c: Columns, x: number, z: number): number | null {
  const o = c.at(x, z);
  if (!o) return null;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const q = c.at(x + dx, z + dz);
    if (!q || q.water >= 0 || (q.top - q.ground > OPEN && q.top - q.ground < BUILT) || Math.abs(q.top - o.top) > STEP) return null;
  }
  return o.top;
}

// What the ground is laid with, as the quad's stand reads it: a track's earth or gravel (scripts/voxelize.py paints an
// OSM track or path so: no other data of the tracks reaches the game), or nature (grass, a field, the forest's floor,
// leaves), or anything else (a street, a yard, a roof)
const GroundKind = { OTHER: 0, TRACK: 1, NATURE: 2 } as const;
type GroundKind = typeof GroundKind[keyof typeof GroundKind];
const kinds = new WeakMap<Meta['palette'], Uint8Array>();
function kindsOf(palette: Meta['palette']) {
  let k = kinds.get(palette);
  if (!k) {
    k = new Uint8Array(palette.length);
    for (const hex of TRACK_COLOURS) { const i = paletteId(palette, hex); if (i >= 0) k[i] = GroundKind.TRACK; }
    palette.forEach((p, i) => { if (!k![i] && (NATURE_MATS.includes(p[3]) || NATURE_COLOURS.some((hex) => paletteId(palette, hex) === i))) k![i] = GroundKind.NATURE; });
    kinds.set(palette, k);
  }
  return k;
}
// a track's earth and gravel; the forest's floor, a ploughed field's and a stubble field's (scripts/voxelize.py)
const TRACK_COLOURS = ['#a58a66', '#d8ccb5'], NATURE_COLOURS = ['#8e7455', '#93865a'];
const NATURE_MATS: number[] = [MAT.GRASS, MAT.LEAF, MAT.SOIL];

/** the columns of a craft's collision within box [x0, z0, x1, z1) */
function collisionColumns(col: VoxelCollision, box: readonly [number, number, number, number]): Columns {
  const K = kindsOf(col.palette);
  const contains = (x: number, z: number) =>
    x >= box[0] && z >= box[1] && x < box[2] && z < box[3] && col.built.at(Math.floor(x), Math.floor(z));
  return {
    at(x, z) {
      if (!contains(x, z)) return null;
      const s = col.surface(x, z), w = s && col.waterColumn(x, z, -1e9, -1e9);
      if (!s || !w) throw NOT_IN;
      return { ground: s.ground, top: s.top, water: w.water };
    },
    kind(x, z) {
      if (!contains(x, z)) return null;
      const p = col.groundPal(x, z);
      if (p === null) throw NOT_IN;
      return p < 0 ? GroundKind.OTHER : (K[p] ?? GroundKind.OTHER) as GroundKind;
    },
    openWater(x, z) {
      if (!contains(x, z)) return null;
      const w = col.waterColumn(x, z, -1e9, -1e9);
      if (!w) throw NOT_IN;
      if (w.water < 0) return false;
      const s = col.surface(x, z);
      if (!s) throw NOT_IN;
      // A quay wall or pier can stand in the water and block a boat's launch.
      return s.top <= w.water + OPEN;
    },
  };
}

/** a plane on floats: it stands on open water only, never on land; every other plane stands on an airfield (its
 * strip's take-off end, meta.json airfields), never on water */
export function seaplane(type: CraftType): boolean {
  const c = craftOf(type);
  return c.family === 'plane' && c.tuning.law.WATER_SPEED > 0;
}
// the seaplanes, each with its floats' bottom under its middle (m)
const SEAPLANES = CRAFT_TYPES.filter(seaplane).map((t) => {
  const c = craftOf(t);
  return { t, floatH: c.family === 'plane' ? c.tuning.law.FLOAT_H : 0 };
});

// What a block holds at most, and how far apart (m, between spots) two stands are kept. One craft of a class a block
// is a few in sight of a player; a squad of four finds a second speedboat in the next block along the river.
const CAP: Record<string, number> = { boat: 1, fireBoat: 1, zille: 1, kayak: 1, floatplane: 1, fighter: 1, hovercraft: 1, helicopter: 1, fireHelicopter: 1, paraglider: 1, jetpack: 1, wingsuit: 1, skateboard: 1, car: 3, bicycle: 2, quad: 1 };
// (the planes an airfield puts on their wheels: their wings' half span and a margin; the wingsuit a craft's reach, the
// room a stand is stocked only with no other craft in: a roof's jump right beside the canopy's would leave that empty)
const ROOM: Record<string, number> = { boat: 6, fireBoat: 6, zille: 8, kayak: 3, floatplane: 16, fighter: 16, hovercraft: 8, helicopter: 9, fireHelicopter: 9, paraglider: 4, jetpack: 3, wingsuit: 8, skateboard: 3, car: 4, bicycle: 1.5, quad: 2.5,
  gyroplane: 5, jet: 5, bomberPlane: 10, glider: 8 };
// Each class's finder: the probes' spacing (m), and its numbers. The helicopter's room is the rotor's reach and a
// margin; a hovercraft's its skirt's half length and a margin, with water within SHORE m; a speedboat within BANK m
// of land; a floatplane's run (m) and room either side; a paraglider's drop: the ground under a 1 in 4 glide over
// DROP_RUN m from BACK m short of an edge found within EDGE m, at least DROP m down at its end; a car's verge off the
// outer lane's middle (m), on roads no faster than CAR_ROAD m/s (not the fast roads' shoulders), every CAR_EVERY m; a
// jetpack's wall: a building (BUILT m over its own ground: not a hillside) at least TALL m over its open ground within
// FOOT_NEAR..FOOT_FAR m (a tower to hop onto: what it is for; ten storeys and up, so not every block's houses get
// one, and within the 50 m one charge climbs); a fire helicopter's landing room as the helicopter's, with open water
// within RIVER_NEAR m (its bucket filled a short hop off); a bicycle's promenade: open water within RIVER m but not BIKE_SHORE (the
// rivers' banks, and with them most of the old town between them, not the quay's edge), its stand every BIKE_EVERY m
// of open ground off the carriageways, facing along the bank where CLEAR m ahead is dry; a wingsuit's jump: from the
// ground or a roof (the Dom's towers, the Veste's ridge) SUIT_BACK m short of an edge found within SUIT_EDGE m, a 1 in 4 line
// clear over SUIT_RUN m and at least DROP m down at its end (the suit's own glide is steeper than the canopy's, and a
// roof is where it is meant to be worn).
const HELI_ROOM = 8, HELI_BIG = 14, HOVER_ROOM = 7, SHORE = 30, BANK = 20, RUN = 220, RUN_MAX = 300, SIDE = 24, SIDE_MAX = 60;
const DROP_RUN = 120, DROP = 30, GLIDE = 0.25, EDGE = 24, BACK = 4, CAR_VERGE = 1.5 + 2.4, CAR_ROAD = 14, CAR_EVERY = 25;
// an airfield's strip kept clear of every other stand (m): either side of it, and past its ends under the climb-out
const STRIP_SIDE = 25, STRIP_ENDS = 150;
// a glider's stand at a grass strip: this far in from its far end and off its middle (m)
const GLIDER_IN = 30, GLIDER_SIDE = 5;
const TALL = 30, BUILT = 25, FOOT_NEAR = 3, FOOT_FAR = 14, RIVER_NEAR = 60, FIRE_BOAT_EVERY = 3;
// (m along a landing stage from its middle; the bank's spots tried, best first)
const ZILLE_EVERY = 2, ZILLE_BERTH = 55, ZILLE_TRIES = 12, ZILLE = craftOf('zille').tuning.law;
const RIVER = 80, BIKE_EVERY = 8, BIKE_SHORE = 6, CLEAR = 24;
const SUIT_EDGE = 8, SUIT_BACK = 2, SUIT_RUN = 60, SUIT_SETTLED = 8;
// a skateboard's: on the pavement BOARD_OUT m past a parked car's verge, beside a road no faster than BOARD_ROAD m/s
// (a quiet street's kerbs to grind, not an arterial's), the slowest first
const BOARD_OUT = 1.5, BOARD_ROAD = 10;
// A quad's track: a strip of a track's ground (GroundKind) at least TRACK_RUN m on either side along it and no wider
// than twice TRACK_SIDE m (a track, not a yard or a field of earth), QUAD_ROAD m off every carriageway (out where the
// cars do not go), with nature round it (at least WILD of RING probes NATURE_R m out: the forest's and the fields'
// tracks, not a park's gravel walk in town); its stand every QUAD_EVERY m, facing along it
const QUAD_EVERY = 6, TRACK_RUN = 9, TRACK_SIDE = 3.5, QUAD_ROAD = 20, NATURE_R = 14, RING = 16, WILD = 0.6;

/** what the finder reads besides the voxels: the traffic's roads, the river boats' landing stages (boats.json: a
 * speedboat beside one first), the speedboat's tuning (where its hull fits), the airfields (meta.json: their planes'
 * stands) */
export interface FinderWorld {
  readonly roads: readonly Road[];
  berths: readonly Berth[];
  readonly boat: BoatTuning;
  readonly airfields?: readonly Airfield[];
}

/** the height of the flight's point of a plane on its wheels over the ground's top (null: no wheels) */
function gearHeight(type: CraftType): number | null {
  const c = craftOf(type);
  return c.family === 'plane' ? c.tuning.law.GEAR?.height ?? null : null;
}

export class StandFinder {
  // the roads' boxes (x0, z0, x1, z1 each), made when a block first asks
  private roadBoxes: Float64Array | null = null;

  constructor(readonly w: FinderWorld) {}

  /** the stands of the block box (map metres [x0, z0, x1, z1)), read through col (its nodes in: a node met that is not
   * throws NOT_IN), the best spot of each class first, kept apart. It yields when late() says the tick's time is up
   * (none: it runs through) */
  *block(col: VoxelCollision, box: readonly [number, number, number, number], late: () => boolean = () => false): Generator<void, Found[]> {
    const C = collisionColumns(col, box), out: Found[] = [], [x0, z0, x1, z1] = box, W = this.w;
    // (a planes' runway: a stand there would be flown into)
    const onStrip = (x: number, z: number, r: number) => (W.airfields ?? []).some((f) => {
      const dx = f.end[0] - f.start[0], dz = f.end[1] - f.start[1], len = Math.hypot(dx, dz), ax = x - f.start[0], az = z - f.start[1];
      const along = (ax * dx + az * dz) / len, side = Math.abs(ax * dz - az * dx) / len;
      return along > -STRIP_ENDS - r && along < len + STRIP_ENDS + r && side < f.width / 2 + STRIP_SIDE + r;
    });
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    type Cand = { spot: CraftSpot & { y: number }; score: number };
    const pick = (kind: 'craft' | 'car', type: string, cands: Cand[], cap = CAP[type], extra?: (c: Cand) => Partial<Found>) => {
      // (best score first; ties by place, so the same map gives the same stands)
      cands.sort((a, b) => a.score - b.score || (a.spot.x - cx) ** 2 + (a.spot.z - cz) ** 2 - (b.spot.x - cx) ** 2 - (b.spot.z - cz) ** 2);
      const r = roomOf({ kind, type: type as CraftType });
      let n = 0;
      for (const c of cands) {
        if (n >= cap) break;
        if (out.some((s) => Math.hypot(s.spot.x - c.spot.x, s.spot.z - c.spot.z) < r + roomOf(s)) || onStrip(c.spot.x, c.spot.z, r)) continue;
        out.push({ kind, type: type as CraftType, spot: c.spot, ...extra?.(c) });
        n++;
      }
    };
    const grid = function* (step: number) {
      for (let z = z0 + step / 2; z < z1; z += step) for (let x = x0 + step / 2; x < x1; x += step) yield [x, z] as const;
    };
    const dirs = Array.from({ length: 8 }, (_, k) => k * Math.PI / 4);
    let near: ReturnType<StandFinder['roadsIn']> | null = null;
    const offRoad = (x: number, z: number, r: number) => (near ??= this.roadsIn(box))(x, z, r);
    const wet = C.openWater;
    const dry = (x: number, z: number) => wet(x, z) === false;
    // The craft's height: what its own probes rest on, swept down from over the ground found. The columns' tops are
    // the sloped caps as drawn, up to a metre under the voxels' the craft collides with; set down at a cap, its skids
    // stood inside the voxels and every sweep out of them met them at once (it could not lift off). null: no room.
    const settle = (kind: CraftKind, x: number, z: number, h: number, top: number) => {
      // (its probes kept within the block's nodes, which its collision holds)
      if (Math.min(x - x0, z - z0, x1 - x, z1 - z) < CRAFT_REACH) return null;
      const from = top + SPAWN_HEIGHT[kind] + SETTLE, hit = craftWorld(kind, col).sweep({ x, y: from, z }, { x: 0, y: -2 * SETTLE, z: 0 }, h, h);
      if (hit === 'loading') throw NOT_IN;
      return hit.hit && hit.fraction > 0 ? from - 2 * SETTLE * hit.fraction + GAP : null;
    };

    // the airfields' planes first (the others keep clear of them): where the field puts them, at its strip's take-off
    // end, on their wheels; a seaplane listed there stands on the water instead (below)
    for (const f of W.airfields ?? []) for (const p of f.planes) {
      const type = p.t as CraftType, gear = gearHeight(type), q = C.at(p.x, p.z);
      if (gear === null || seaplane(type) || !q) continue;
      out.push({ kind: 'craft', type, spot: { x: p.x, y: q.top + gear, z: p.z, h: p.h, ground: true } });
    }
    // a glider at each grass strip: GLIDER_IN m short of its far end, GLIDER_SIDE m off its middle, facing back along
    // it, so that the winch pulls it up over the whole strip (the take-off end is the listed plane's: at Schalding no
    // room beside the bomber)
    const gliderGear = gearHeight('glider')!;
    for (const f of W.airfields ?? []) {
      if (f.kind !== 'grass') continue;
      const dx = f.end[0] - f.start[0], dz = f.end[1] - f.start[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
      const x = f.end[0] - ux * GLIDER_IN - uz * GLIDER_SIDE, z = f.end[1] - uz * GLIDER_IN + ux * GLIDER_SIDE, q = C.at(x, z);
      if (q) out.push({ kind: 'craft', type: 'glider', spot: { x, y: q.top + gliderGear, z, h: Math.atan2(-dx, -dz), ground: true } });
    }

    // speedboats: on open water off a bank, along it; beside a landing stage first; with open water ahead (along the
    // bank either way), so that it can be driven off
    const boats: Cand[] = [];
    const open = (p: BoatPose) => {
      const sx = Math.sin(p.h), sz = Math.cos(p.h);
      for (let d = 2; d <= BOAT_RUN; d += 2) for (const a of [-BOAT_SIDE, 0, BOAT_SIDE])
        if (!wet(p.x + sx * d + sz * a, p.z + sz * d - sx * a)) return false;
      return true;
    };
    // (turned round where only the other way is open)
    const boat = (p: BoatPose | null, score: number, into = boats, hull = W.boat) => {
      if (!p || !C.at(p.x, p.z)) return;
      const back = open(p) ? p : findSpawn(col, p.x, p.z, p.h + Math.PI, 0, hull);
      if (back && open(back)) into.push({ spot: { x: back.x, y: back.y, z: back.z, h: back.h }, score });
    };
    for (const b of W.berths) {
      if (b.x < x0 || b.y < z0 || b.x >= x1 || b.y >= z1) continue;
      for (const d of [30, -30]) {
        const h = Math.atan2(b.dx, b.dy), p = findSpawn(col, b.x + b.dx * d, b.y + b.dy * d, h, 8, W.boat);
        boat(p, -1);
      }
    }
    for (const [x, z] of grid(12)) {
      if (late()) yield;
      if (!wet(x, z)) continue;
      // (the bank's way: the directions land lies in, the nearer the more; the hull along it)
      let land = Infinity, ax = 0, az = 0;
      for (const h of dirs) for (let d = 2; d <= BANK; d += 2) {
        if (!dry(x + Math.sin(h) * d, z + Math.cos(h) * d)) continue;
        land = Math.min(land, d); ax += Math.sin(h) / d; az += Math.cos(h) / d;
        break;
      }
      if (land > BANK) continue;
      const p = findSpawn(col, x, z, Math.atan2(ax, az) + Math.PI / 2, 2, W.boat);
      boat(p, land);
    }
    pick('craft', 'boat', boats);
    // a fire boat beside a landing stage (the speedboat's other side of it), else off a bank in every third block along
    // the rivers: one in reach on the Inn and the Ilz too, not one beside every speedboat
    const third = Math.round((x0 + z0) / (x1 - x0)) % FIRE_BOAT_EVERY === 0;
    pick('craft', 'fireBoat', boats.filter((c) => c.score < 0 || third));
    // a Zille beside a landing stage past the other two, else off a bank in every other block (its longer hull fitted
    // round the best of the speedboat's spots): a boat for a group in reach along every stretch of the rivers
    const zilles: Cand[] = [], other = Math.round((x0 + z0) / (x1 - x0)) % ZILLE_EVERY === 0;
    for (const b of W.berths) {
      if (b.x < x0 || b.y < z0 || b.x >= x1 || b.y >= z1) continue;
      for (const d of [ZILLE_BERTH, -ZILLE_BERTH]) boat(findSpawn(col, b.x + b.dx * d, b.y + b.dy * d, Math.atan2(b.dx, b.dy), 8, ZILLE), -1, zilles, ZILLE);
    }
    if (other) for (const c of boats.filter((c) => c.score >= 0).sort((a, b) => a.score - b.score).slice(0, ZILLE_TRIES))
      boat(findSpawn(col, c.spot.x, c.spot.z, c.spot.h, 6, ZILLE), c.score, zilles, ZILLE);
    pick('craft', 'zille', zilles);

    // the kayak: close under a bank (where it goes and the speedboat does not), the nearer the better, along it with
    // open water ahead either way; the narrow Ilz has banks everywhere, so a block along it has one
    const kayaks: Cand[] = [];
    // (open water ahead and astern: a reach of river, not a garden pond on a hill)
    const roomy = (p: BoatPose) => {
      const sx = Math.sin(p.h), sz = Math.cos(p.h);
      for (let d = -KAYAK_RUN; d <= KAYAK_RUN; d += 2) for (const a of [-KAYAK_SIDE, 0, KAYAK_SIDE])
        if (!wet(p.x + sx * d + sz * a, p.z + sz * d - sx * a)) return false;
      return true;
    };
    for (const [x, z] of grid(KAYAK_EVERY)) {
      if (late()) yield;
      if (!wet(x, z)) continue;
      let land = Infinity, ax = 0, az = 0;
      for (const h of dirs) for (let d = 1; d <= KAYAK_BANK; d += 1) {
        if (!dry(x + Math.sin(h) * d, z + Math.cos(h) * d)) continue;
        land = Math.min(land, d); ax += Math.sin(h) / d; az += Math.cos(h) / d;
        break;
      }
      if (land > KAYAK_BANK) continue;
      const along = Math.atan2(ax, az) + Math.PI / 2;
      for (const h of [along, along + Math.PI]) {
        const p = findSpawn(col, x, z, h, 1, KAYAK);
        if (p && C.at(p.x, p.z) && roomy(p)) { kayaks.push({ spot: { x: p.x, y: p.y, z: p.z, h: p.h }, score: land }); break; }
      }
    }
    pick('craft', 'kayak', kayaks);

    // the seaplanes: the longest straight run of open water with room either side, each its own stand clear of the
    // others'
    const planes: Cand[] = [];
    for (const [x, z] of grid(24)) {
      if (late()) yield;
      const q = C.at(x, z);
      if (!q || q.water < 0) continue;
      for (const h of dirs) {
        const sx = Math.sin(h), sz = Math.cos(h);
        let run = 0, side = 0;
        while (run < RUN_MAX && wet(x + sx * run, z + sz * run)) run += 6;
        if (run < RUN) continue;
        while (side < SIDE_MAX && wet(x + sz * side, z - sx * side) && wet(x - sz * side, z + sx * side)) side += 6;
        if (side >= SIDE) planes.push({ spot: { x, y: q.water, z, h, water: true }, score: -(run + 2 * side) });
      }
    }
    for (const { t, floatH } of SEAPLANES) pick('craft', t, planes.map((c) => ({ ...c, spot: { ...c.spot, y: c.spot.y + floatH } })));

    // the hovercraft: room on the bank, facing the water nearest
    const hovers: Cand[] = [];
    for (const [x, z] of grid(12)) {
      if (late()) yield;
      let water = Infinity, to = 0;
      for (const h of dirs) for (let d = HOVER_ROOM + 2; d <= SHORE && d < water; d += 3) if (wet(x + Math.sin(h) * d, z + Math.cos(h) * d)) { water = d; to = h; }
      if (water > SHORE) continue;
      const top = offRoad(x, z, HOVER_ROOM) ? landingRoom(C, x, z, HOVER_ROOM) : null, y = top === null ? null : settle('hovercraft', x, z, to, top);
      if (y !== null) hovers.push({ spot: { x, y, z, h: to }, score: water });
    }
    pick('craft', 'hovercraft', hovers);

    // the helicopter: landing room, the more the better; the fire helicopter: landing room, the nearer the water the
    // better
    const helis: Cand[] = [], fires: Cand[] = [];
    for (const [x, z] of grid(12)) {
      if (late()) yield;
      const top = offRoad(x, z, HELI_ROOM) ? landingRoom(C, x, z, HELI_ROOM) : null, h = 2 * Math.PI * hash(x * 7 + z);
      const y = top === null ? null : settle('helicopter', x, z, h, top);
      if (y === null) continue;
      const big = landingRoom(C, x, z, HELI_BIG) !== null;
      helis.push({ spot: { x, y, z, h }, score: big ? 0 : 1 });
      let water = Infinity;
      for (const d of dirs) for (let r = HELI_ROOM + 2; r <= RIVER_NEAR && r < water; r += 4) if (wet(x + Math.sin(d) * r, z + Math.cos(d) * r)) water = r;
      if (water <= RIVER_NEAR) fires.push({ spot: { x, y, z, h }, score: water });
    }
    pick('craft', 'helicopter', helis);
    pick('craft', 'fireHelicopter', fires);

    // the paraglider: the highest drop under a clear glide, its spot a few metres back from the edge
    const gliders: Cand[] = [];
    for (const [x0g, z0g] of grid(16)) {
      if (late()) yield;
      const top = landingRoom(C, x0g, z0g, 2);
      if (top === null) continue;
      for (const h of dirs) {
        const sx = Math.sin(h), sz = Math.cos(h);
        let edge = 0;
        for (let d = 2; d <= EDGE && !edge; d += 2) { const q = C.at(x0g + sx * d, z0g + sz * d); if (!q) break; if (q.top < top - 2) edge = d; }
        if (!edge) continue;
        const x = x0g + sx * (edge - BACK), z = z0g + sz * (edge - BACK), y = offRoad(x, z, 2) ? landingRoom(C, x, z, 2) : null;
        if (y === null) continue;
        let ok = true, end = 0;
        for (let d = BACK + 2; d <= DROP_RUN && ok; d += 6) {
          const q = C.at(x + sx * d, z + sz * d);
          ok = !!q && q.top <= y - 1 - GLIDE * (d - BACK);
          if (q) end = y - q.top;
        }
        const at = ok && end >= DROP ? settle('paraglider', x, z, h, y) : null;
        if (at !== null) gliders.push({ spot: { x, y: at, z, h }, score: -end });
      }
    }
    pick('craft', 'paraglider', gliders);

    // the jetpack: open ground at the foot of the tallest thing near, facing it
    const packs: Cand[] = [];
    for (const [x, z] of grid(8)) {
      if (late()) yield;
      const top = offRoad(x, z, 2) ? landingRoom(C, x, z, 2) : null;
      if (top === null) continue;
      let tall = 0, to = 0;
      for (const h of dirs) for (let d = FOOT_NEAR; d <= FOOT_FAR; d += 1.5) {
        const q = C.at(x + Math.sin(h) * d, z + Math.cos(h) * d);
        if (q && q.top - q.ground >= BUILT && q.top - top > tall) { tall = q.top - top; to = h; }
      }
      const y = tall >= TALL ? settle('jetpack', x, z, to, top) : null;
      if (y !== null) packs.push({ spot: { x, y, z, h: to }, score: -tall });
    }
    pick('craft', 'jetpack', packs);

    // the wingsuit: the highest jump, off a roof or the ground, its spot a step back from the edge (a flat roof has
    // many: only the best few are settled, a sweep each)
    const jumps: { x: number; y: number; z: number; h: number; end: number }[] = [];
    for (const [xg, zg] of grid(4)) {
      if (late()) yield;
      const top = footing(C, xg, zg);
      if (top === null) continue;
      for (const h of dirs) {
        const sx = Math.sin(h), sz = Math.cos(h);
        let edge = 0;
        for (let d = 1; d <= SUIT_EDGE && !edge; d += 1) { const q = C.at(xg + sx * d, zg + sz * d); if (!q) break; if (q.top < top - 2) edge = d; }
        if (edge <= SUIT_BACK) continue;
        const x = xg + sx * (edge - SUIT_BACK), z = zg + sz * (edge - SUIT_BACK), y = offRoad(x, z, 1) ? footing(C, x, z) : null;
        if (y === null) continue;
        let ok = true, end = 0;
        for (let d = SUIT_BACK + 1; d <= SUIT_RUN && ok; d += 3) {
          const q = C.at(x + sx * d, z + sz * d);
          ok = !!q && q.top <= y - 1 - GLIDE * (d - SUIT_BACK);
          if (q) end = y - q.top;
        }
        if (ok && end >= DROP) jumps.push({ x, y, z, h, end });
      }
    }
    const suits: Cand[] = [];
    for (const j of jumps.sort((a, b) => b.end - a.end)) {
      if (suits.length >= SUIT_SETTLED) break;
      const at = settle('wingsuit', j.x, j.z, j.h, j.y);
      if (at !== null) suits.push({ spot: { x: j.x, y: at, z: j.z, h: j.h }, score: -j.end });
    }
    pick('craft', 'wingsuit', suits);

    // cars: on the verge of the slower roads, level, along the road
    const cars: Cand[] = [], pt = { x: 0, y: 0, z: 0 }, ahead = { x: 0, y: 0, z: 0 };
    const B = this.roadBounds();
    for (let i = 0; i < W.roads.length; i++) {
      const e = W.roads[i];
      if (e.v > CAR_ROAD) continue;
      const off = laneOffset(e, e.lanes - 1) + CAR_VERGE, reach = MITRE * Math.abs(off);
      if (B[4 * i] > x1 + reach || B[4 * i + 1] > z1 + reach || B[4 * i + 2] < x0 - reach || B[4 * i + 3] < z0 - reach) continue;
      for (let s = CAR_EVERY / 2; s < e.L - CAR_EVERY / 2; s += CAR_EVERY) {
        at(e, s, off, pt);
        if (pt.x < x0 || pt.y < z0 || pt.x >= x1 || pt.y >= z1) continue;
        at(e, s + 1, off, ahead);
        const y = offRoad(pt.x, pt.y, CAR_HALF) ? landingRoom(C, pt.x, pt.y, ROOM.car - 1.5) : null;
        if (y === null || Math.abs(y - pt.z) > LEVEL * 2) continue;
        cars.push({ spot: { x: pt.x, y, z: pt.y, h: Math.atan2(ahead.x - pt.x, ahead.y - pt.y) }, score: hash(e.i * 131 + s) });
      }
    }
    pick('car', 'car', cars, CAP.car, (c) => {
      const k = Math.floor(c.score * 1e6);
      return { type: parkedType(k), col: CAR_COLOURS[k % CAR_COLOURS.length] };
    });

    // bicycles: on open ground off the carriageways near a river (a promenade, a square of the old town), the nearer
    // the water the better, along the bank
    const bikes: Cand[] = [];
    for (const [x, z] of grid(BIKE_EVERY)) {
      if (late()) yield;
      const top = offRoad(x, z, ROOM.bicycle) ? landingRoom(C, x, z, ROOM.bicycle) : null;
      if (top === null) continue;
      let water = Infinity, to = 0;
      for (const h of dirs) for (let d = 6; d <= RIVER && d < water; d += 6) if (wet(x + Math.sin(h) * d, z + Math.cos(h) * d)) { water = d; to = h; }
      // (along the bank, either way, with no water within CLEAR m ahead: not set off into the river from a tip)
      const dry = (h: number) => { for (let d = 3; d <= CLEAR; d += 3) if (wet(x + Math.sin(h) * d, z + Math.cos(h) * d)) return false; return true; };
      const h = dry(to + Math.PI / 2) ? to + Math.PI / 2 : dry(to - Math.PI / 2) ? to - Math.PI / 2 : null;
      if (water > BIKE_SHORE && water <= RIVER && h !== null) bikes.push({ spot: { x, y: top, z, h }, score: water + 6 * hash(x * 13 + z) });
    }
    pick('car', 'bicycle', bikes, CAP.bicycle, (c) => ({ col: CAR_COLOURS[Math.floor(hash(c.spot.x * 7 + c.spot.z) * 1e6) % CAR_COLOURS.length] }));

    // the skateboard: on the pavement of a quiet street, along it
    const boards: Cand[] = [];
    for (let i = 0; i < W.roads.length; i++) {
      const e = W.roads[i];
      if (e.v > BOARD_ROAD) continue;
      const off = laneOffset(e, e.lanes - 1) + CAR_VERGE + BOARD_OUT, reach = MITRE * Math.abs(off);
      if (B[4 * i] > x1 + reach || B[4 * i + 1] > z1 + reach || B[4 * i + 2] < x0 - reach || B[4 * i + 3] < z0 - reach) continue;
      for (let s = CAR_EVERY / 2; s < e.L - CAR_EVERY / 2; s += CAR_EVERY) {
        if (late()) yield;
        at(e, s, off, pt);
        if (pt.x < x0 || pt.y < z0 || pt.x >= x1 || pt.y >= z1) continue;
        at(e, s + 1, off, ahead);
        const h = Math.atan2(ahead.x - pt.x, ahead.y - pt.y), top = offRoad(pt.x, pt.y, 1) ? landingRoom(C, pt.x, pt.y, 1) : null;
        // (on its wheels, as it rides: its probes stand a metre over them, and a sweep down would sink it to there)
        if (top === null || Math.abs(top - pt.z) > LEVEL || Math.min(pt.x - x0, pt.y - z0, x1 - pt.x, z1 - pt.y) < CRAFT_REACH) continue;
        const ride = col.rideTop(pt.x, pt.y, top + 0.5);
        if (ride === null) throw NOT_IN;
        const y = ride + SKATE_HEIGHT + GAP;
        boards.push({ spot: { x: pt.x, y, z: pt.y, h }, score: e.v + hash(e.i * 173 + s) });
      }
    }
    pick('craft', 'skateboard', boards);
    // quads: on a forest's or a field's track, along it, the wilder round it the better
    const quads: Cand[] = [];
    const track = (x: number, z: number) => C.kind(x, z) === GroundKind.TRACK;
    // (its wheels each on the voxel the middle stands on: landingRoom's coarse probes miss a 1 m stair under one, and
    // a quad left on it stands tilted and rolls over as it sets off)
    const level = (x: number, z: number, h: number, top: number) => {
      const ax = Math.sin(h), az = Math.cos(h);
      for (let a = -1.5; a <= 1.5; a += 0.75) for (let b = -1; b <= 1; b += 0.5) {
        const q = C.at(x + ax * a + az * b, z + az * a - ax * b);
        if (!q || Math.abs(q.top - top) > LEVEL) return false;
      }
      return true;
    };
    for (const [x, z] of grid(QUAD_EVERY)) {
      if (late()) yield;
      if (!track(x, z)) continue;
      // (the axis the strip runs along: track ahead and behind, none either side of it)
      const h = [0, 1, 2, 3].map((k) => k * Math.PI / 4).find((a) => {
        const ax = Math.sin(a), az = Math.cos(a);
        for (let d = 3; d <= TRACK_RUN; d += 3) if (!track(x + ax * d, z + az * d) || !track(x - ax * d, z - az * d)) return false;
        for (let d = -6; d <= 6; d += 6) {
          const px = x + ax * d, pz = z + az * d;
          if (track(px + az * TRACK_SIDE, pz - ax * TRACK_SIDE) || track(px - az * TRACK_SIDE, pz + ax * TRACK_SIDE)) return false;
        }
        return true;
      });
      if (h === undefined || !offRoad(x, z, QUAD_ROAD)) continue;
      let wild = 0;
      for (let k = 0; k < RING; k++) {
        const a = 2 * Math.PI * k / RING;
        if (C.kind(x + Math.sin(a) * NATURE_R, z + Math.cos(a) * NATURE_R) === GroundKind.NATURE) wild++;
      }
      const top = wild >= WILD * RING ? landingRoom(C, x, z, 1.5) : null;
      if (top === null || !level(x, z, h, top)) continue;
      const r = hash(x * 11 + z * 3);
      quads.push({ spot: { x, y: top, z, h: r < 0.5 ? h : h + Math.PI }, score: -wild / RING + 0.3 * r });
    }
    pick('car', 'quad', quads, CAP.quad, (c) => ({ col: CAR_COLOURS[Math.floor(hash(c.spot.x * 5 + c.spot.z) * 1e6) % CAR_COLOURS.length] }));
    return out;
  }

  // Road boxes let each block skip distant roads before sampling poses along them.
  private roadBounds() {
    return this.roadBoxes ??= Float64Array.from(this.w.roads.flatMap((e) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const q of e.p) { x0 = Math.min(x0, q[0]); z0 = Math.min(z0, q[1]); x1 = Math.max(x1, q[0]); z1 = Math.max(z1, q[1]); }
      return [x0, z0, x1, z1];
    }));
  }

  // whether a disc of r m round (x, z) keeps off every carriageway near box: what stands on a road stops the traffic
  private roadsIn(box: readonly [number, number, number, number]) {
    const M = ROAD_REACH, cells = new Map<number, number[]>(), pt = { x: 0, y: 0, z: 0 };
    const key = (x: number, z: number) => Math.floor(x / ROAD_CELL) * 65536 + Math.floor(z / ROAD_CELL);
    const B = this.roadBounds(), roads = this.w.roads;
    for (let i = 0; i < roads.length; i++) {
      const e = roads[i], R = M + 20;
      if (B[4 * i] > box[2] + R || B[4 * i + 1] > box[3] + R || B[4 * i + 2] < box[0] - R || B[4 * i + 3] < box[1] - R) continue;
      // (the middle of its lanes, and half their width with the kerb)
      const lo = e.o0 - LANE / 2, hi = laneOffset(e, e.lanes - 1) + LANE / 2, mid = (lo + hi) / 2, half = (hi - lo) / 2;
      for (let s = 0; s <= e.L; s += ROAD_STEP) {
        at(e, s, mid, pt);
        if (pt.x < box[0] - M || pt.y < box[1] - M || pt.x >= box[2] + M || pt.y >= box[3] + M) continue;
        const k = key(pt.x, pt.y);
        let c = cells.get(k);
        if (!c) cells.set(k, c = []);
        c.push(pt.x, pt.y, half);
      }
    }
    return (x: number, z: number, r: number) => {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const c = cells.get(key(x + i * ROAD_CELL, z + j * ROAD_CELL));
        if (c) for (let k = 0; k < c.length; k += 3) if ((c[k] - x) ** 2 + (c[k + 1] - z) ** 2 < (r + c[k + 2]) ** 2) return false;
      }
      return true;
    };
  }
}

// a craft's settling sweep starts this far (m) over the ground found (past the caps' metre and a level room's step),
// and is set down this far over what it met (a sweep from a touching face would meet it at once)
const SETTLE = 1.5, GAP = 0.02;
// a speedboat's open water ahead (m) and either side of its keel (its beam and a margin)
const BOAT_RUN = 24, BOAT_SIDE = 2.5;
// a kayak's: probes every KAYAK_EVERY m, land within KAYAK_BANK m of one (under the bank, not mid-river), and open
// water KAYAK_RUN m ahead and astern and KAYAK_SIDE m either side of its keel (paddled off at once, either way)
const KAYAK_EVERY = 6, KAYAK_BANK = 6, KAYAK_RUN = 16, KAYAK_SIDE = 1;
const KAYAK = craftOf('kayak').tuning.law as BoatTuning;
// the farthest a special craft's probes reach from its middle (m: the helicopter's tail cube)
const CRAFT_REACH = 8;
// the roads sampled every ROAD_STEP m into cells of ROAD_CELL m, out to ROAD_REACH m past a block (a stand's room
// and a road's half width fit in a cell and its neighbours); a lane's width (sim/road-net.ts); a car's half width
const ROAD_STEP = 3, ROAD_CELL = 32, ROAD_REACH = 32, LANE = 3, CAR_HALF = 0.9 + 1;
