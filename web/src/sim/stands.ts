// Stands: where the host puts vehicles for anyone to take. Their places come from the data build (stands.json); a
// build without them, or of another map, has them found here a block at a time as players come near (sim/stand-finder.ts,
// the same finder). A stand is stocked while a player is within the wake radius (more ahead of a fast one) and emptied
// again past it while its vehicle is untouched; further off the page draws it itself. Once a vehicle is taken, moved,
// harmed or wrecked it is an ordinary left one (WorldSim keeps it while players are near) and the stand is empty until
// it refills, out of sight. No three.js, no DOM (tools/core-deps.mjs).
import type { Meta } from '../core/meta';
import type { WorldModel } from '../world/model';
import type { CraftSpot } from './contract/commands';
import type { CraftType, EntityRef, VehicleId } from './contract/ids';
import type { Pose } from './contract/pose';
import type { Berth } from './boat-traffic';
import { VoxelCollision } from './craft/voxel-collision';
import { blocksOf, NOT_IN, roomOf, StandFinder, type Found } from './stand-finder';
import type { StandSpot } from './stands-file';
import type { Tuning } from './tuning';
import type { Road } from './types';

/** a stand: what stands there, where, and its vehicle now */
export interface Stand extends StandSpot {
  /** the vehicle stocked and not yet used (a craft's or car's id), or null */
  vehicle: number | null;
  /** when an empty stand may refill (s of the sim's clock): only out of every player's sight */
  due: number;
  /** refused by the world (no room for its car): empty for the host's run */
  refused?: boolean;
}

/** what the stands act through (WorldSim's) */
export interface StandWorld {
  readonly meta: Meta;
  readonly model: WorldModel;
  readonly now: () => number;
  readonly tuning: Tuning;
  readonly roads: readonly Road[];
  /** a craft of type put down at spot, asleep (not stepped until touched); its id */
  stockCraft(type: CraftType, spot: CraftSpot): number;
  /** a car of type parked at spot; its id, or null: no room for it */
  stockCar(type: VehicleId, col: string, spot: CraftSpot & { y: number }): number | null;
  /** where it is, or null: gone */
  pose(v: EntityRef): Pose | null;
  /** below its full health (or a wreck) */
  harmed(v: EntityRef): boolean;
  /** taken out of the world */
  remove(v: EntityRef): void;
  /** an ordinary vehicle from now on: a craft stepped again, a car counted as any parked one */
  wake(v: EntityRef): void;
  /** craft id put down at spot again (its launch) */
  place(id: number, spot: CraftSpot): void;
  /** nothing (a craft, a car, a walker) within r m of (x, z) */
  clear(x: number, z: number, r: number): boolean;
}

/** a point a player is at (their view's focus, their seat's vehicle, whom they follow), by a key that stays its own
 * from tick to tick (its speed is reckoned from it) */
export interface StandFocus { key: string; x: number; z: number }

// a block of the finder run here (no stands file): its stands once found; while found, its collision and the run
interface Block { found: boolean; col: VoxelCollision | null; run: Generator<void, Found[]> | null; since: number }

export class Stands {
  private readonly stands: Stand[] = [];
  // the stands by place, CELL m squares
  private readonly cells = new Map<number, Stand[]>();
  private readonly stocked = new Set<Stand>();
  private readonly byVehicle = new Map<string, Stand>();
  // used and not refilled, or refused: what the page draws none of
  private readonly emptied = new Set<Stand>();
  private emptyIds: readonly number[] = [];
  // the stands to stock, found near the players at their last look
  private readonly want = new Set<Stand>();
  // each focus at the tick before, and its speed (m/s)
  private readonly seen = new Map<string, { x: number; z: number; t: number; v: number }>();
  private ticks = 0;
  private clock = 0;
  // without a stands file: the run-time finder, its blocks, those wanted near the players (nearest first)
  private readonly finder: StandFinder | null;
  private readonly blocks = new Map<number, Block>();
  private pending: number[] = [];
  // when this tick's share of the finder began (ms of the world's clock)
  private slice = 0;
  private nextId = 1;

  /** baked: the stands the data build found (sim/stands-file.ts readStands), null: found here */
  constructor(private readonly w: StandWorld, baked: readonly StandSpot[] | null) {
    if (baked) for (const s of baked) this.add({ ...s, vehicle: null, due: 0 });
    this.finder = baked ? null : new StandFinder({ roads: w.roads, berths: [], boat: w.tuning.crafts.boat.law, airfields: w.meta.airfields ?? [] });
  }

  get tuning() { return this.w.tuning.stands; }
  /** whether the stands came from the data build */
  get baked() { return !this.finder; }

  /** the river boats' landing stages (boats.json): the run-time finder puts a speedboat beside one first */
  set berths(b: readonly Berth[]) { if (this.finder) this.finder.w.berths = b; }

  /** the blocks being looked at let go of their nodes (the host done with its world) */
  dispose() {
    for (const b of this.blocks.values()) { b.col?.release(); b.col = null; b.run = null; }
  }

  /** whether the run-time finder has blocks near the players still to look at (a tool waits for it) */
  get searching() { return this.pending.length > 0; }

  /** every stand known (a tool's) */
  all(): readonly Stand[] { return this.stands; }

  /** every stand to be stocked again, used or not (a round's world reset) */
  refill() {
    this.emptied.clear();
    this.emptyIds = [];
  }

  /** the ids of the stands the page draws nothing at (used and not yet refilled, or refused): a new list when it changed */
  empty(): readonly number[] { return this.emptyIds; }

  /** the stand whose untouched vehicle v is, or undefined */
  of(v: EntityRef) { return this.byVehicle.get(`${v.kind}:${v.id}`); }

  /** a seat of v taken: its stand's vehicle used (a paraglider's pilot launched over its drop) */
  seated(v: EntityRef, role: string) {
    const s = this.of(v);
    if (!s) return;
    this.release(s);
    if (s.type === 'paraglider' && role === 'pilot') {
      const { x, y, z, h } = s.spot;
      this.w.place(v.id, { x, y: y + LAUNCH_UP, z, h, speed: LAUNCH_SPEED });
    }
  }

  /** a tick at now (s of the sim's clock) with the players at foci: their stocked stands checked, the empty ones
   * refilled out of sight, a few stocked near them (nearest first), the vehicles used let go */
  update(now: number, foci: readonly StandFocus[]) {
    const T = this.tuning, dt = now - this.clock;
    this.clock = now;
    this.ticks++;
    // (each focus's reach: the wake, and ahead of its speed)
    const reach = foci.map((f) => {
      const p = this.seen.get(f.key);
      const v = p && dt > 0 ? Math.min(MAX_SPEED, p.v + (Math.hypot(f.x - p.x, f.z - p.z) / dt - p.v) * SPEED_EASE) : 0;
      this.seen.set(f.key, { x: f.x, z: f.z, t: now, v });
      return T.wake + T.ahead * v;
    });
    if (this.seen.size > foci.length) for (const [k, p] of this.seen) if (p.t !== now) this.seen.delete(k);
    const within = (x: number, z: number, more: number) =>
      foci.some((f, i) => (f.x - x) ** 2 + (f.z - z) ** 2 <= (reach[i] + more) ** 2);

    for (const s of this.stocked) {
      const v: EntityRef = { kind: s.kind, id: s.vehicle! }, p = this.w.pose(v), { x, z } = s.spot;
      if (!p) { this.forget(s); continue; }
      if (Math.hypot(p.x - x, p.z - z) > MOVED || this.w.harmed(v)) { this.release(s); continue; }
      if (!within(x, z, T.keep)) { this.w.remove(v); this.forget(s); }
    }
    let changed = false;
    for (const s of this.emptied) {
      if (s.refused || now < s.due || foci.some((f) => (f.x - s.spot.x) ** 2 + (f.z - s.spot.z) ** 2 <= T.unseen ** 2)) continue;
      this.emptied.delete(s);
      changed = true;
    }
    if (changed) this.emptyIds = [...this.emptied].map((s) => s.id);

    // Each focus looks round itself every VISIT ticks, staggered: the cells in its reach, the stands to stock in them
    foci.forEach((f, i) => {
      if ((this.ticks + i) % VISIT) return;
      const r = reach[i];
      if (this.finder) this.wantBlocks(f, r);
      for (let cz = Math.floor((f.z - r) / CELL); cz <= Math.floor((f.z + r) / CELL); cz++)
        for (let cx = Math.floor((f.x - r) / CELL); cx <= Math.floor((f.x + r) / CELL); cx++)
          for (const s of this.cells.get(cx * CELLS + cz) ?? [])
            if (s.vehicle === null && !this.emptied.has(s) && (s.spot.x - f.x) ** 2 + (s.spot.z - f.z) ** 2 <= r * r) this.want.add(s);
    });
    if (this.finder) this.look(now);
    if (!this.want.size) return;
    // (the nearest first, a few a tick: a teleport into a full square would make them all at once)
    const d2 = (s: Stand) => Math.min(...foci.map((f) => (f.x - s.spot.x) ** 2 + (f.z - s.spot.z) ** 2));
    let n = 0;
    for (const s of [...this.want].sort((a, b) => d2(a) - d2(b))) {
      if (s.vehicle !== null || this.emptied.has(s) || !within(s.spot.x, s.spot.z, 0)) { this.want.delete(s); continue; }
      if (n >= STOCK_MAX) break;
      if (!this.w.clear(s.spot.x, s.spot.z, roomOf(s))) continue;
      this.want.delete(s);
      this.stock(s);
      n++;
    }
  }

  private add(s: Stand) {
    this.stands.push(s);
    const k = Math.floor(s.spot.x / CELL) * CELLS + Math.floor(s.spot.z / CELL);
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, c = []);
    c.push(s);
  }

  private stock(s: Stand) {
    const id = s.kind === 'craft' ? this.w.stockCraft(s.type as CraftType, s.spot) : this.w.stockCar(s.type as VehicleId, s.col!, s.spot);
    if (id === null) { s.refused = true; this.markEmpty(s); return; }
    s.vehicle = id;
    this.stocked.add(s);
    this.byVehicle.set(`${s.kind}:${id}`, s);
  }

  private forget(s: Stand) {
    if (s.vehicle !== null) this.byVehicle.delete(`${s.kind}:${s.vehicle}`);
    s.vehicle = null;
    this.stocked.delete(s);
  }

  // its vehicle used: an ordinary left one from now on, the stand empty until it refills out of sight
  private release(s: Stand) {
    if (s.vehicle === null) return;
    this.w.wake({ kind: s.kind, id: s.vehicle });
    this.forget(s);
    s.due = this.clock + this.tuning.refill;
    this.markEmpty(s);
  }

  private markEmpty(s: Stand) {
    this.emptied.add(s);
    this.emptyIds = [...this.emptied].map((t) => t.id);
  }

  // (the run-time finder) the blocks in reach r of focus f not yet found, wanted nearest first
  private wantBlocks(f: StandFocus, r: number) {
    const { side: S, nx, nz } = blocksOf(this.w.meta);
    for (let bz = Math.max(0, Math.floor((f.z - r) / S)); bz <= Math.min(nz - 1, Math.floor((f.z + r) / S)); bz++)
      for (let bx = Math.max(0, Math.floor((f.x - r) / S)); bx <= Math.min(nx - 1, Math.floor((f.x + r) / S)); bx++) {
        const k = bz * nx + bx;
        if (this.blocks.get(k)?.found || this.pending.includes(k)) continue;
        this.pending.push(k);
      }
    const d = (k: number) => Math.hypot(((k % nx) + 0.5) * S - f.x, (Math.floor(k / nx) + 0.5) * S - f.z);
    this.pending.sort((a, b) => d(a) - d(b));
  }

  // (the run-time finder) one block a tick: its nodes fetched, then its finder run within the tick's share of time
  private look(now: number) {
    const k = this.pending[0];
    if (k === undefined) return;
    const { side: S, nx } = blocksOf(this.w.meta), W = this.w;
    let b = this.blocks.get(k);
    if (!b) this.blocks.set(k, b = { found: false, col: null, run: null, since: now });
    const box = [(k % nx) * S, Math.floor(k / nx) * S, (k % nx + 1) * S, (Math.floor(k / nx) + 1) * S] as const;
    const c = (b.col ??= new VoxelCollision(W.meta, W.model, W.now));
    c.prefetch({ x: box[0] + S / 2, y: 0, z: box[1] + S / 2 }, { x: 0, y: 0, z: 0 });
    let found: Found[] = [];
    if (c.ready) {
      this.slice = W.now();
      try {
        const r = (b.run ??= this.finder!.block(c, box, () => W.now() - this.slice > LOOK_MS)).next();
        if (!r.done) return;
        found = r.value;
      } catch (e) {
        if (e !== NOT_IN) throw e;
        b.run = null;
        if (now - b.since < this.tuning.giveUp) return;
      }
    } else if (now - b.since < this.tuning.giveUp) return;
    for (const f of found) this.add({ ...f, id: this.nextId++, vehicle: null, due: 0 });
    b.found = true;
    c.release();
    b.col = null;
    b.run = null;
    this.pending.shift();
  }
}

// a stand's vehicle this far (m) from its spot has been moved: used
const MOVED = 2;
// a paraglider is launched from this high over its spot at this speed (m, m/s): clear of the edge at once
const LAUNCH_UP = 2.5, LAUNCH_SPEED = 14;
// the stands' cells (m) and their key's stride; a focus looks round itself every VISIT ticks; at most STOCK_MAX
// vehicles stocked a tick
const CELL = 128, CELLS = 1 << 16, VISIT = 10, STOCK_MAX = 2;
// a focus's speed (m/s) eased in by SPEED_EASE a tick (a jump of a frame's view is no speed), at most MAX_SPEED (a
// teleport is none)
const SPEED_EASE = 0.2, MAX_SPEED = 120;
// the run-time finder's share of a tick (ms)
const LOOK_MS = 2;
