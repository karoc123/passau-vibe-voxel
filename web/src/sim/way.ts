import { WALKER_HEAD } from './solids';
import { STEP, type Ground } from './walk';

/** m an NPC's way may drop from one cell to the next (a wall or a ledge higher is a way down it never takes) */
const DROP = 3;
// a square window of cells at most this many a side (160 m: 25 600 cells), its margin round the start and the goal
const MAX_SIDE = 160, MAX_CELLS = MAX_SIDE * MAX_SIDE, MARGIN = 16;
// a cell's cost: across, the diagonal, a step up on top, water (slow, wading or swimming)
const DIAG = Math.SQRT2, UP = 0.5, WET = 3;
// the distance left weighted a little over the cost so far: of the many ways of equal cost across open ground the
// search follows one instead of reading them all
const TIE = 1.01;
const DIR_I = [1, -1, 0, 0, 1, 1, -1, -1], DIR_J = [0, 0, 1, -1, 1, -1, 1, -1];
// (the body's width, 0.35 m to each side)
const BODY_X = [0.35, -0.35, 0, 0], BODY_Z = [0, 0, 0.35, -0.35];
// One search's working arrays, shared by all: a search runs to its end before the next, and a window's worth of new
// arrays each was most of a search's time
const SEARCH_G = new Float32Array(MAX_CELLS), SEARCH_FROM = new Int32Array(MAX_CELLS), SEARCH_DONE = new Uint8Array(MAX_CELLS);

/** the voxels a walkable grid is read from: the walk's ground (water a floor at its made-up bed) and whether a column
 * is loaded (a column not loaded is no floor: waterColumn null) */
export type WayWorld = Ground & { surface(x: number, z: number): number | null; loaded(x: number, z: number): boolean };

// The walkable grid round a walker: a metre a cell, each cell's floor read the first time the search reaches it from a
// neighbour, by the walk's own rules (at most a step up or DROP down, headroom over it), so where a bridge crosses a
// street a cell takes the level the walker comes to it on. A cell inside a wall has no floor: its column is blocked
// at the height it would be stood on. Read as the search goes, not ahead (a search reads a few thousand cells, not
// the window's tens of thousands). Way finding needs no data from the pipeline: any map's voxels do.
export class WalkGrid {
  readonly x0: number;
  readonly z0: number;
  readonly n: number;
  /** each cell's floor (m), NaN: none (a wall, too high, not loaded) or not read */
  readonly floor: Float32Array;
  // 1: read (its floor, NaN or not, is its floor), 2: and in water
  private readonly read: Uint8Array;
  /** an edit touched the window since: the grid no longer says what is walkable */
  stale = false;
  /** a column in the window was not loaded: a way through it may have been missed */
  partial = false;
  /** the cells read */
  cells = 0;
  // what it was made with and asked, to make it again (again)
  private readonly made: readonly [number, number, number, number, number, number];
  private asked: readonly [number, number, number, number, number] | null = null;

  /** the grid round the walker at (x, z), its soles at feet, wide enough for the goal (gx, gz) within side cells (at
   * most MAX_SIDE); drop: m its way may go down from one cell to the next */
  constructor(private readonly w: WayWorld, x: number, z: number, feet: number, gx: number, gz: number, private readonly drop = DROP, side = MAX_SIDE) {
    this.made = [x, z, feet, gx, gz, side];
    const lo = (a: number, b: number) => Math.floor(Math.min(a, b)) - MARGIN, hi = (a: number, b: number) => Math.floor(Math.max(a, b)) + MARGIN;
    side = Math.min(side, MAX_SIDE, Math.max(hi(x, gx) - lo(x, gx), hi(z, gz) - lo(z, gz)) + 1);
    // (the window centred between start and goal, the start always in it)
    const cx = Math.floor(Math.max(Math.min((x + gx) / 2, x + side / 2 - MARGIN / 2), x - side / 2 + MARGIN / 2));
    const cz = Math.floor(Math.max(Math.min((z + gz) / 2, z + side / 2 - MARGIN / 2), z - side / 2 + MARGIN / 2));
    this.n = side; this.x0 = cx - (side >> 1); this.z0 = cz - (side >> 1);
    this.floor = new Float32Array(side * side).fill(NaN);
    this.read = new Uint8Array(side * side);
    const s = this.at(x, z);
    this.floor[s] = feet; this.read[s] = 1;
  }

  /** the grid made again over w and asked its first way again: the floors it reads there (each cell is read as the
   * search first reaches it, so the same search must be run) */
  again(w: WayWorld) {
    const [x, z, feet, gx, gz, side] = this.made, g = new WalkGrid(w, x, z, feet, gx, gz, this.drop, side);
    if (this.asked) g.way(...this.asked);
    return g;
  }

  /** the cell index of map point (x, z), -1 outside the window */
  at(x: number, z: number) {
    const i = Math.floor(x) - this.x0, j = Math.floor(z) - this.z0;
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : i + j * this.n;
  }

  /** whether the window covers any of box [x0, z0, x1, z1) */
  covers(b: readonly [number, number, number, number]) {
    return b[0] < this.x0 + this.n && b[2] > this.x0 && b[1] < this.z0 + this.n && b[3] > this.z0;
  }

  // the floor of cell k, read from a floor at f if it has not been yet
  private cell(k: number, f: number) {
    if (this.read[k]) return this.floor[k];
    const n = this.n;
    this.cells++;
    const v = readCell(this.w, this.x0 + (k % n) + 0.5, this.z0 + ((k / n) | 0) + 0.5, f, this.drop, this.floor, this.read, k);
    if (this.read[k] === UNLOADED) this.partial = true;
    return v;
  }

  // whether a walker goes from cell a straight on to its neighbour b (a diagonal: past both cells beside it)
  private passes(a: number, b: number) {
    const fa = this.floor[a];
    if (!steps(fa, this.cell(b, fa), this.drop)) return false;
    const n = this.n, di = (b % n) - (a % n), dj = ((b / n) | 0) - ((a / n) | 0);
    return !(di && dj) || besideClear(this.cell(a + di, fa), this.cell(a + dj * n, fa), fa);
  }

  /** the way from map point (x, z) to (gx, gz): the points to walk to in turn (each a cell's middle, the straight
   * stretches between them shortened to their ends), the goal's cell last, or the reached cell nearest the goal when
   * the goal is out of reach, outside the window or past the most cells searched; null: the start is no floor */
  way(x: number, z: number, gx: number, gz: number, most = Infinity): { x: number; z: number }[] | null {
    this.asked ??= [x, z, gx, gz, most];
    const n = this.n, F = this.floor, s = this.at(x, z);
    if (s < 0 || Number.isNaN(F[s])) return null;
    const ti = Math.max(0, Math.min(n - 1, Math.floor(gx) - this.x0)), tj = Math.max(0, Math.min(n - 1, Math.floor(gz) - this.z0));
    const h = (c: number) => { const dx = Math.abs(c % n - ti), dz = Math.abs(((c / n) | 0) - tj); return (Math.max(dx, dz) + (DIAG - 1) * Math.min(dx, dz)) * TIE; };
    const size = n * n, g = SEARCH_G.fill(Infinity, 0, size), from = SEARCH_FROM.fill(-1, 0, size), done = SEARCH_DONE.fill(0, 0, size);
    const heap = SEARCH_HEAP;
    heap.size = 0;
    g[s] = 0;
    heap.push(s, h(s));
    let best = s, bestH = h(s), taken = 0;
    while (heap.size) {
      const c = heap.pop();
      if (done[c]) continue;
      done[c] = 1;
      const hc = h(c);
      if (hc < bestH) { best = c; bestH = hc; }
      // (most: cells taken at most, the way then to the one nearest the goal: a crowd's searches each bounded)
      if (hc === 0 || ++taken >= most) break;
      const i = c % n, j = (c / n) | 0;
      for (let d = 0; d < 8; d++) {
        const di = DIR_I[d], dj = DIR_J[d];
        const a = i + di, b = j + dj, k = a + b * n;
        if (a < 0 || b < 0 || a >= n || b >= n || done[k] || !this.passes(c, k)) continue;
        const cost = g[c] + ((di && dj ? DIAG : 1) + Math.max(0, F[k] - F[c]) * UP) * (this.read[k] === 2 ? WET : 1);
        if (cost < g[k]) { g[k] = cost; from[k] = c; heap.push(k, cost + h(k)); }
      }
    }
    // the cells where the way turns (a straight run's ends), then straight on past those the walk can go straight
    // past: a corner turned at the corner, a slope not walked as a staircase of cells
    const cells: number[] = [];
    for (let c = best, d = 0; c >= 0; c = from[c]) {
      const p = from[c], e = p < 0 ? 0 : c - p;
      if (!cells.length || p < 0 || e !== d) cells.push(c);
      d = e;
    }
    cells.reverse();
    const out: { x: number; z: number }[] = [];
    let k = 0;
    while (k < cells.length - 1) {
      let m = k + 1;
      while (m + 1 < cells.length && this.straight(cells[k], cells[m + 1])) m++;
      out.push(this.mid(cells[m]));
      k = m;
    }
    return out;
  }

  private mid(c: number) { return { x: this.x0 + (c % this.n) + 0.5, z: this.z0 + ((c / this.n) | 0) + 0.5 }; }

  // whether the line between the middles of cells a and b crosses only cells the walk passes from one to the next,
  // with the body's width (0.35 m to each side) on floor too
  private straight(a: number, b: number) {
    const n = this.n, ax = this.x0 + (a % n) + 0.5, az = this.z0 + ((a / n) | 0) + 0.5;
    const dx = this.x0 + (b % n) + 0.5 - ax, dz = this.z0 + ((b / n) | 0) + 0.5 - az, steps = Math.ceil(Math.hypot(dx, dz) / 0.25);
    let prev = a;
    for (let t = 1; t <= steps; t++) {
      const x = ax + dx * t / steps, z = az + dz * t / steps;
      for (let u = 0; u < 4; u++) {
        const c = this.at(x + BODY_X[u], z + BODY_Z[u]);
        if (c < 0 || (c !== prev && !this.near(prev, c))) return false;
      }
      const c = this.at(x, z);
      if (c !== prev) { if (!this.passes(prev, c)) return false; prev = c; }
    }
    return true;
  }

  // whether cell c is a floor a walker on cell p could stand beside (within a step of it)
  private near(p: number, c: number) {
    const f = this.cell(c, this.floor[p]);
    return !Number.isNaN(f) && Math.abs(f - this.floor[p]) <= STEP;
  }
}

// a binary heap of cells by their key (the A* search's open set; a cell pushed again with a lower key, the old entry
// skipped when popped)
class Heap {
  private readonly id: number[] = [];
  private readonly key: number[] = [];
  size = 0;
  push(c: number, k: number) {
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.key[p] <= k) break;
      this.id[i] = this.id[p]; this.key[i] = this.key[p]; i = p;
    }
    this.id[i] = c; this.key[i] = k;
  }
  pop() {
    const top = this.id[0], last = --this.size, c = this.id[last], k = this.key[last];
    let i = 0;
    for (;;) {
      let m = 2 * i + 1;
      if (m >= last) break;
      if (m + 1 < last && this.key[m + 1] < this.key[m]) m++;
      if (this.key[m] >= k) break;
      this.id[i] = this.id[m]; this.key[i] = this.key[m]; i = m;
    }
    this.id[i] = c; this.key[i] = k;
    return top;
  }
}

const SEARCH_HEAP = new Heap();

// a cell's read: 1 read (its floor, NaN or not, is its floor), 2 and in water, 3 its column not loaded
const UNLOADED = 3;

// the floor of the cell at (x, z) (its index k in floor and read) as a walker on a floor at f comes to it: at most a
// step up or drop down, headroom over it; NaN none
function readCell(w: WayWorld, x: number, z: number, f: number, drop: number, floor: Float32Array, read: Uint8Array, k: number) {
  read[k] = 1;
  if (!w.loaded(x, z)) { read[k] = UNLOADED; return NaN; }
  const sup = w.support(x, z, f + STEP);
  if (sup < f - drop || w.blocked(x, z, Math.max(sup, f + STEP), Math.max(sup, f) + WALKER_HEAD)) return NaN;
  const s = w.surface(x, z);
  if (s !== null && s > sup) read[k] = 2;
  return floor[k] = sup;
}

// whether a walker steps from a floor at a to one at b
const steps = (a: number, b: number, drop: number) => !Number.isNaN(a) && !Number.isNaN(b) && b - a <= STEP && a - b <= drop;
// whether the two cells beside a diagonal step from a floor at f are floor within a step of it
const besideClear = (p: number, q: number, f: number) => !Number.isNaN(p) && !Number.isNaN(q) && Math.abs(p - f) <= STEP && Math.abs(q - f) <= STEP;

// a flow field's cells (m a side) and their count a side: FLOW_SIDE * FLOW_CELL m round its goal
const FLOW_CELL = 2, FLOW_SIDE = 48, FLOW_CELLS = FLOW_SIDE * FLOW_SIDE;
const BACK = [1, 0, 3, 2, 7, 6, 5, 4];

// The way to one goal for every walker round it at once: a crowd after the same player asks it each its next step
// instead of each searching a grid of its own. The costs spread out from the goal over cells of FLOW_CELL m by the
// walk's rules (each cell's floor read as the walker coming to the goal would step from it), made a share at a time
// (build) so a tick takes only so many cells. A walker outside it, or on a floor it did not read, finds its way
// itself.
export class FlowField {
  /** the goal (its feet at gy), the window's corner; when it was made (s) */
  gx = 0;
  gz = 0;
  x0 = 0;
  z0 = 0;
  madeAt = -Infinity;
  /** made to its end and not touched by an edit since: what it says is walkable */
  ready = false;
  /** an edit touched the window: it no longer says what is walkable */
  stale = false;
  private building = false;
  private w: WayWorld | null = null;
  private drop = DROP;
  private readonly heap = new Heap();
  private readonly floor = new Float32Array(FLOW_CELLS);
  private readonly cost = new Float32Array(FLOW_CELLS);
  // each cell's step towards the goal (a DIR index), -1 none
  private readonly dir = new Int8Array(FLOW_CELLS);
  private readonly read = new Uint8Array(FLOW_CELLS);
  private readonly done = new Uint8Array(FLOW_CELLS);

  private at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / FLOW_CELL), j = Math.floor((z - this.z0) / FLOW_CELL);
    return i < 0 || j < 0 || i >= FLOW_SIDE || j >= FLOW_SIDE ? -1 : i + j * FLOW_SIDE;
  }

  /** whether the window covers any of box [x0, z0, x1, z1) */
  covers(b: readonly [number, number, number, number]) {
    const span = FLOW_SIDE * FLOW_CELL;
    return b[0] < this.x0 + span && b[2] > this.x0 && b[1] < this.z0 + span && b[3] > this.z0;
  }

  /** whether it is made (or being made) for a goal within a cell of (x, z) */
  serves(x: number, z: number) { return (this.ready || this.building) && Math.abs(x - this.gx) < FLOW_CELL && Math.abs(z - this.gz) < FLOW_CELL; }

  /** begun anew for the goal (gx, gz), its floor at gy, on w; drop: m a step may go down */
  begin(w: WayWorld, gx: number, gz: number, gy: number, drop: number) {
    Object.assign(this, { w, gx, gz, drop, ready: false, stale: false, building: true });
    const half = (FLOW_SIDE >> 1) * FLOW_CELL;
    this.x0 = Math.floor(gx / FLOW_CELL) * FLOW_CELL - half;
    this.z0 = Math.floor(gz / FLOW_CELL) * FLOW_CELL - half;
    this.floor.fill(NaN); this.cost.fill(Infinity); this.dir.fill(-1); this.read.fill(0); this.done.fill(0);
    this.heap.size = 0;
    const s = this.at(gx, gz), x = this.x0 + (s % FLOW_SIDE + 0.5) * FLOW_CELL, z = this.z0 + (((s / FLOW_SIDE) | 0) + 0.5) * FLOW_CELL;
    const f = w.loaded(x, z) ? w.support(x, z, gy + STEP) : NaN;
    // (the goal's floor as its walker has it: a player on a roof the voxels' top there)
    this.floor[s] = Number.isNaN(f) || f < gy - drop ? gy : f;
    this.read[s] = 1; this.cost[s] = 0;
    this.heap.push(s, 0);
  }

  /** made on by at most most cells, made at now (s): whether it is made to its end */
  build(now: number, most: number) {
    const w = this.w, heap = this.heap;
    if (!w || !this.building) return this.ready;
    for (let taken = 0; heap.size && taken < most;) {
      const c = heap.pop();
      if (this.done[c]) continue;
      this.done[c] = 1;
      taken++;
      const fc = this.floor[c], i = c % FLOW_SIDE, j = (c / FLOW_SIDE) | 0;
      for (let d = 0; d < 8; d++) {
        const di = DIR_I[d], dj = DIR_J[d], a = i + di, b = j + dj, k = a + b * FLOW_SIDE;
        if (a < 0 || b < 0 || a >= FLOW_SIDE || b >= FLOW_SIDE || this.done[k]) continue;
        // (the walker steps from k to c: the way is read backwards from the goal)
        const fk = this.cell(w, k, fc);
        if (!steps(fk, fc, this.drop)) continue;
        if (di && dj && !besideClear(this.cell(w, c + di, fc), this.cell(w, c + dj * FLOW_SIDE, fc), fc)) continue;
        const cost = this.cost[c] + ((di && dj ? DIAG : 1) * FLOW_CELL + Math.max(0, fc - fk) * UP) * (this.read[k] === 2 ? WET : 1);
        if (cost < this.cost[k]) { this.cost[k] = cost; this.dir[k] = BACK[d]; heap.push(k, cost); }
      }
    }
    if (heap.size) return false;
    this.building = false; this.ready = true; this.madeAt = now;
    return true;
  }

  /** the point a walker at (x, z), its soles at feet, walks to next (out); false: none here (outside the window, on
   * another floor, no way from it) */
  steer(x: number, z: number, feet: number, out: { x: number; z: number }) {
    const c = this.ready && !this.stale ? this.at(x, z) : -1;
    if (c < 0 || !(Math.abs(feet - this.floor[c]) <= 2)) return false;
    const d = this.dir[c];
    if (d < 0) {
      if (this.cost[c] !== 0) return false;
      out.x = this.gx; out.z = this.gz;
      return true;
    }
    out.x = this.x0 + (c % FLOW_SIDE + DIR_I[d] + 0.5) * FLOW_CELL;
    out.z = this.z0 + (((c / FLOW_SIDE) | 0) + DIR_J[d] + 0.5) * FLOW_CELL;
    return true;
  }

  // (a cell is floor only if a walker stands on all of it: its quarters' middles each within a step of its floor and
  // clear over it. A wall thinner than a cell, between two middles, would be walked into)
  private cell(w: WayWorld, k: number, f: number) {
    if (this.read[k]) return this.floor[k];
    const x = this.x0 + (k % FLOW_SIDE + 0.5) * FLOW_CELL, z = this.z0 + (((k / FLOW_SIDE) | 0) + 0.5) * FLOW_CELL, q = FLOW_CELL / 4;
    const v = readCell(w, x, z, f, this.drop, this.floor, this.read, k);
    if (Number.isNaN(v)) return v;
    for (let i = 0; i < 4; i++) {
      const qx = x + (i & 1 ? q : -q), qz = z + (i & 2 ? q : -q), sup = w.support(qx, qz, v + STEP);
      if (Math.abs(sup - v) > STEP || w.blocked(qx, qz, Math.max(sup, v) + STEP, Math.max(sup, v) + WALKER_HEAD)) return this.floor[k] = NaN;
    }
    return v;
  }
}
