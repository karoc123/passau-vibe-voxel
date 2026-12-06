// stands.json: the stands the data build found (tools/bake-stands.mjs, sim/stand-finder.ts), read by the host (it
// stocks them) and the page (it draws them far off). A stand's id is its place in the list plus one, the same for both.
// No three.js, no DOM.
import type { CraftSpot } from './contract/commands';
import type { CraftType, VehicleId } from './contract/ids';

/** the finder's version (sim/stand-finder.ts), bumped when it decides otherwise: a file of another is found again */
export const FINDER_VERSION = 10;

/** a stand as the file holds it: its type, spot (m, rad), a car's paint (c: a car), a floatplane's on the water (w), a
 * plane's on its wheels (g) */
export interface StandRecord { t: string; x: number; y: number; z: number; h: number; c?: string; w?: 1; g?: 1 }
/** the file: the build it was found on (meta.json world.buildId) and the finder's version (FINDER_VERSION) */
export interface StandsFile { buildId: string; finder: number; stands: StandRecord[] }

/** a stand of the list: its id, what stands there, where, a car's paint */
export interface StandSpot {
  readonly id: number;
  readonly kind: 'craft' | 'car';
  readonly type: CraftType | VehicleId;
  readonly spot: CraftSpot & { y: number };
  readonly col?: string;
}

/** the file's stands, or null when it was found on another build or by another finder (a stale file: not used) */
export function readStands(f: StandsFile | null | undefined, buildId: string | undefined): StandSpot[] | null {
  if (!f || !buildId || f.buildId !== buildId || f.finder !== FINDER_VERSION) return null;
  return f.stands.map((r, i) => ({
    id: i + 1, kind: r.c ? 'car' : 'craft', type: r.t as CraftType | VehicleId,
    spot: { x: r.x, y: r.y, z: r.z, h: r.h, ...(r.w ? { water: true } : {}), ...(r.g ? { ground: true } : {}) }, ...(r.c ? { col: r.c } : {}),
  }));
}

/** a stand as the file holds it: cm and 1e-4 rad (its height up to the next cm: a craft set down a little over what
 * it rests on, never into it) */
export function standRecord(s: Omit<StandSpot, 'id'>): StandRecord {
  const r = (v: number, k: number) => Math.round(v * k) / k, { x, y, z, h, water, ground } = s.spot;
  return { t: s.type, x: r(x, 100), y: Math.ceil(y * 100) / 100, z: r(z, 100), h: r(h, 1e4), ...(s.col ? { c: s.col } : {}),
    ...(water ? { w: 1 as const } : {}), ...(ground ? { g: 1 as const } : {}) };
}
