import { AIRSHIP_SIZE, CRAFT_SCALE, GLIDER_HEIGHT, HOVER_HEIGHT, JET_HEIGHT, SKATE_HEIGHT, type CraftKind, type CraftMotionWorld } from './craft-motion';
import { waterTop } from '../river';
import { railsOf } from '../rails';
import type { Sweep } from './sweep';
import type { VoxelCollision } from './voxel-collision';

// (the helicopter's measures below are its model's before its CRAFT_SCALE, and scaled by it; the military
// helicopter's are in metres)
const S = CRAFT_SCALE;
export const CRAFT_RADIUS = { hovercraft: 0.8, helicopter: 0.59 * S.helicopter, fireHelicopter: 0.59 * S.helicopter, gunship: 0.75, airship: 0.64, paraglider: 0.45, jetpack: 0.24, wingsuit: 0.24, skateboard: 0.24 };
export const SPAWN_HEIGHT = { hovercraft: HOVER_HEIGHT, helicopter: 1.1 * S.helicopter, fireHelicopter: 1.1 * S.helicopter, gunship: 1.32, airship: -AIRSHIP_SIZE.gondolaBottom + 0.02, paraglider: GLIDER_HEIGHT, jetpack: JET_HEIGHT, wingsuit: JET_HEIGHT, skateboard: SKATE_HEIGHT };

// Cubes (CRAFT_RADIUS half-size) over each model, rotated with the heading. The hovercraft's skirt: rows close enough
// that no metre of wall slips between two cubes, and a middle column for what it is lowered onto; its cabin and its
// fan ducts higher up. The helicopter's skids and cabin, tail, and the rotor disc's rim (10 m before the scale) and
// middle; the military helicopter's the same over its own measures (a 15 m rotor, 12 m nose to tail). The pilot and
// the wing's arc.
const rim = (r: number, y: number) => Array.from({ length: 8 }, (_, i): [number, number, number] =>
  [r * Math.sin(i * Math.PI / 4), y, r * Math.cos(i * Math.PI / 4)]);
const scaled = (k: number, ps: [number, number, number][]) => ps.map(([x, y, z]): [number, number, number] => [x * k, y * k, z * k]);
const SKIRT_ROWS = [-5.6, -3.73, -1.87, 0, 1.87, 3.73, 5.6];
// The large envelope and the narrow gondola need different clearance radii.
type Probe = [x: number, y: number, z: number, radius?: number];
const { envelopeCenter: E, envelopeRadius: B, envelopeHalfLength: L } = AIRSHIP_SIZE;
const HELI = scaled(S.helicopter, [[0, -0.5, 0.3], [-0.5, -0.5, 1.2], [0.5, -0.5, 1.2], [-0.5, -0.5, -0.7], [0.5, -0.5, -0.7],
  [0, 0.5, 1.5], [0, 0.6, -2.4], [0, 0.7, -4.3], [0, 1.0, -5.75],
  ...rim(4.4, 2.0), ...rim(2.2, 2.0)]);
const PROBES: Record<CraftKind, readonly Probe[]> = {
  hovercraft: [...SKIRT_ROWS.flatMap((z): [number, number, number][] => [[-2, 0, z], [2, 0, z]]),
    [0, 0, -5.6], [0, 0, -2.8], [0, 0, 0], [0, 0, 2.8], [0, 0, 5.6],
    [0, 1.5, 3], [-1.3, 1.5, 0.6], [1.3, 1.5, 0.6], [0, 1.5, -1.8], [-1.4, 2.3, -5.1], [1.4, 2.3, -5.1]],
  helicopter: HELI,
  fireHelicopter: HELI, // the helicopter's airframe (its bucket hangs free under it, not probed)
  gunship: [[0, -0.55, 0.3], [-0.7, -0.55, 1.9], [0.7, -0.55, 1.9], [-0.7, -0.55, -1.5], [0.7, -0.55, -1.5],
    [0, 0.5, 2.6], [0, 0.8, -0.6], [0, 0.8, -3.0], [0, 0.9, -5.2], [0, 1.0, -7.3], [0, 1.4, -8.5],
    ...rim(6.8, 2.4), ...rim(3.4, 2.4)],
  airship: [
    ...[-2.2, -1.1, 0, 1.1, 2.2].flatMap((z) => [-0.6, 0, 0.6].map((x): Probe => [x, AIRSHIP_SIZE.gondolaBottom + CRAFT_RADIUS.airship, z])),
    ...[-2, 0, 2].flatMap((z) => [-0.55, 0.55].map((x): Probe => [x, 0.60, z])),
    [-1.77, -0.18, -1.49], [1.77, -0.18, -1.49],
    [0, E - 2.45, -6.1, 0.76], [0, E + 2.45, -6.1, 0.76],
    [-2.45, E, -6.1, 0.76], [2.45, E, -6.1, 0.76],
    [0, E, 0, B],
    [0, E, -L * 0.38, B * 0.94], [0, E, L * 0.38, B * 0.94],
    [0, E, -L * 0.68, B * 0.70], [0, E, L * 0.68, B * 0.70],
    [0, E, -L * 0.90, B * 0.32], [0, E, L * 0.90, B * 0.32],
  ],
  paraglider: [[0, 0, 0], [0, 0.95, 0], [0, 7.1, 0.15], [-2.7, 6.4, 0.15], [2.7, 6.4, 0.15], [-4.6, 4.6, 0.15], [4.6, 4.6, 0.15]],
  // its wearer from the soles to the top of the head (a figure's, sim/figure.ts: through a door, under a 1.5 m lintel)
  // and the pack on the back (the soles' probe 2 cm up: put down at JET_HEIGHT it stands clear of the floor, not in it)
  jetpack: [[0, 0.26 - JET_HEIGHT, 0], [0, 0, 0], [0, 0.42, 0], [0, 0.1, -0.2, 0.18]],
  // its wearer as the jetpack's, upright whether it lies on its wings or not: in the air the head and the feet reach
  // out ahead and behind into a wall a moment before it is met, never short of a gap a figure walks through
  wingsuit: [[0, 0.26 - JET_HEIGHT, 0], [0, 0, 0], [0, 0.42, 0]],
  // its rider from 1 m over the wheels (what is lower the board rolls up or meets as a step: CraftMotion) to the top
  // of the head (a figure's on the deck, sim/figure.ts)
  skateboard: [[0, 1.24 - SKATE_HEIGHT, 0]],
};

/** how far each kind's probes reach from its origin across the ground, whichever way it is turned (a helicopter's: its
 * rotor's rim and its tail's end; the paraglider's: its wing's tips) */
export const PROBE_REACH = Object.fromEntries((Object.keys(PROBES) as CraftKind[]).map((k) =>
  [k, Math.max(...PROBES[k].map(([x, , z, r = CRAFT_RADIUS[k]]) => Math.hypot(x, z) + r))])) as Record<CraftKind, number>;

/** whether a paraglider opened at `at` (its pilot's middle, heading h) has its canopy clear of the voxels: opened in
 * a wall or under a roof it hung there, held on every side; from: and the way there from x, z at its height (out of an
 * aircraft beside it: not through a wall). 'loading': its tiles are not in */
export function canopyFits(col: VoxelCollision, at: { x: number; y: number; z: number; h: number }, from?: { x: number; z: number }) {
  const w = craftWorld('paraglider', col);
  const way = from ? w.sweep({ x: from.x, y: at.y, z: from.z }, { x: at.x - from.x, y: 0, z: at.z - from.z }, at.h, at.h) : null;
  if (way === 'loading' || way?.hit) return way === 'loading' ? way : false;
  const hit = w.sweep(at, { x: 0, y: 1, z: 0 }, at.h, at.h);
  return hit === 'loading' ? hit : !hit.hit;
}

// (the probes' size given, not the collision's: a stand's finder reads through one collision for every kind)
export function craftWorld(kind: CraftKind, col: VoxelCollision): CraftMotionWorld {
  const R = CRAFT_RADIUS[kind];
  return {
    surface(x, z, under) {
      if (x < 0 || z < 0 || x >= col.width || z >= col.depth) return { height: 0, water: false };
      const ground = under === undefined ? col.voxelGround(x, z) : col.solidTop(x, z, under), wet = waterTop(col, x, z);
      if (ground === null || wet === null) return null;
      const water = wet >= 0;
      return { height: water ? Math.max(ground, wet) : ground, water };
    },
    landing: (p) => col.sweep(p, { x: 0, y: -0.25, z: 0 }, R),
    ride: (x, z, y) => x < 0 || z < 0 || x >= col.width || z >= col.depth ? 0 : col.rideTop(x, z, y),
    // (read each time: the rails may come in after the craft)
    get rails() { return railsOf(col.meta); },
    railTop(x, z, h) {
      const s = col.surface(x, z), g = col.voxelGround(x, z);
      if (!s || g === null) return null;
      // (as a barrier is drawn: none where something solid ends between the ground and a little over the rail)
      const over = col.solidTop(x, z, s.ground + h + 1.2);
      return over === null ? null : over > g ? NaN : s.ground + h;
    },
    sweep(p, d, h0, h) {
      const c0 = Math.cos(h0), s0 = Math.sin(h0), c = Math.cos(h), s = Math.sin(h);
      let first: Sweep = { hit: null, fraction: 1 };
      for (const [x, y, z, radius = R] of PROBES[kind]) {
        const dx = x * c0 + z * s0, dz = z * c0 - x * s0;
        const hit = col.sweep({ x: p.x + dx, y: p.y + y, z: p.z + dz },
          { x: d.x + x * c + z * s - dx, y: d.y, z: d.z + z * c - x * s - dz }, radius);
        if (hit === 'loading') return hit;
        if (hit.hit && (!first.hit || hit.fraction < first.fraction)) first = hit;
      }
      return first;
    },
  };
}
