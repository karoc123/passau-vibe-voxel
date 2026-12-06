import type { Vec3 } from '../core/vec';
import { COACH_LENGTH, COACH_WIDTH, RAIL_DOWN, RAIL_ON, RAIL_UP, railLine, Timetable, type CoachPose, type TrackPath } from './coaches';
import type { RailBreak } from './contract/snapshot';
import type { TrainPathData } from './types';
import { CARRIED, type Ways, type WayWorld } from './ways';

const COACH_HEIGHT = 4;
const COACH_SIZE = Object.freeze({ x: COACH_WIDTH, y: COACH_HEIGHT, z: COACH_LENGTH });
// (the columns a break's straight crosses, found a step this fine along it: one it only clips at a corner is left out,
// a wall to a coach falling there, sim/coaches.ts railWorld)
const LOOK_STEP = 0.1;

export interface CoachBox extends CoachPose {
  readonly size: typeof COACH_SIZE;
}

/** the host's world as a break looks at it: its voxels, and whether the nodes along a ray are in (world/query.ts;
 * without: they are) */
export type RailWorld = WayWorld & { ready?(o: Vec3, d: Vec3, max: number): boolean };

/** the host's trains: the timetable at the traffic's clock, worked out only where something asks (a hit, a crash, a
 * walker, a craft); and the tracks' breaks, which the host alone finds (from the ways) and sends */
export class TrainTraffic {
  private readonly table: Timetable;
  private t = 0;
  private hour = 12;
  // (worked out once a tick: every walker's pose and every craft's step meet them)
  private now: CoachPose[] | null = null;
  /** the tracks broken: a break at each run of a track's metres not carried, from the tick its look was in to the
   * tick its first metre is carried again (another array when they changed: sent then) */
  breaks: readonly RailBreak[] = [];
  /** the host's ways (their track lines) and world (none: no track breaks) */
  ways: Ways | null = null;
  world: RailWorld | null = null;

  constructor(data: TrainPathData[]) { this.table = new Timetable(data); }

  /** the tracks a train runs on (Ways' track lines, in this order) */
  get tracks(): readonly TrackPath[] { return this.table.tracks; }

  tick(t: number, hour: number) {
    this.t = t; this.hour = hour; this.now = null;
    if (this.ways && this.world && (this.ways.any || this.breaks.length)) this.look(this.ways, this.world);
  }

  coaches(): readonly CoachPose[] { return this.now ??= [...this.table.coaches(this.t, this.hour, this.breaks)]; }

  *coachBoxes(): IterableIterator<CoachBox> {
    for (const pose of this.coaches()) yield { ...pose, size: COACH_SIZE };
  }

  // the breaks as the ways have them now: one closed where its first metre is carried again, one opened at a run not
  // carried whose first metre has none once what lies on from it is in (a page could not tell it otherwise)
  private look(W: Ways, w: RailWorld) {
    const keep = this.breaks.filter((b) => W.at(W.trackLine[b.track], b.a) !== CARRIED), add: RailBreak[] = [];
    if (W.any) this.table.tracks.forEach((p, track) => {
      for (const [a, b] of W.runs(W.trackLine[track])) {
        if (keep.some((k) => k.track === track && k.a === a)) continue;
        const seen = this.lookOn(p, a, b, w);
        if (seen) add.push({ track, a, b, t0: this.t, ...seen });
      }
    });
    if (add.length || keep.length < this.breaks.length) { this.breaks = [...keep, ...add]; this.now = null; }
  }

  // what is solid on from a break over metres a to b of track p, over them and RAIL_ON m on (RailBreak cols, low), or
  // null while it is not in
  private lookOn(p: TrackPath, a: number, b: number, w: RailWorld) {
    const o = railLine(p, a), sx = Math.sin(o.h), sz = Math.cos(o.h), len = b - a + 2 + RAIL_ON;
    if (w.ready && !w.ready({ x: o.x, y: o.y, z: o.z }, { x: sx, y: 0, z: sz }, len)) return null;
    const top = Math.ceil(o.y) + RAIL_UP, low = Math.floor(o.y) - RAIL_DOWN, cols: number[][] = [], seen = new Set<string>();
    for (let d = 0; d <= len; d += LOOK_STEP) {
      const x = Math.floor(o.x + d * sx), z = Math.floor(o.z + d * sz), k = `${x},${z}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const col = [x, z];
      let solid = false;
      for (let y = top - 1; y >= low; y--) {
        const now = w.blocked(x + 0.5, z + 0.5, y, y + 1);
        if (now && !solid) col.push(y + 1, y);
        else if (now) col[col.length - 1] = y;
        solid = now;
      }
      cols.push(col);
    }
    return { low, cols };
  }
}
