import { CellHash } from '../core/cell-hash';
import type { EnemyKind, WeaponId } from './contract/ids';
import type { WalkPose } from './contract/pose';
import { EYE } from './figure';
import type { Solid } from './solids';
import { Wet } from './swim';
import { Walker, type WalkWorld } from './walker';
import { FlowField, WalkGrid, type WayWorld } from './way';
import { Trigger } from './weapons/weapon';
import { digestOf } from '../world/model';

// An NPC gives up on a way when it got no nearer the point it walks to by NEAR m in STUCK s, and finds it again; after
// TRIES such searches in a row it gives up the goal. A search with columns not yet loaded is made again after RETRY s.
const STUCK = 1.5, NEAR = 0.2, TRIES = 3, RETRY = 1;
// Walking straight at its goal (or by a flow field), an NPC that got less than ON m further in DIRECT_STUCK s finds
// its way on a grid instead, and keeps to it for FALLBACK s
const DIRECT_STUCK = 0.6, ON = 0.15, FALLBACK = 2.5;
// searches a tick at most, and ms of a tick they may take (a search round a block costs a few ms): the others wait
// for the next tick, walking on; a crowd's NPC searches again only after SEARCH_PAUSE s
const SEARCHES = 3, SEARCH_MS = 1.5, SEARCH_PAUSE = 0.8;
// m from a point of the way at which the next is walked to; from the goal at which it is reached
const PASS = 0.5, ARRIVE = 0.35;
// s a dead NPC lies before it is taken away
const LIE = 20;
// a crowd: NPCs nearer each other than APART m pushed apart (at most PUSH of their pace); m from every player past
// which one is stepped every 2nd tick (MID) and every 3rd (FAR)
const APART = 0.7, PUSH = 0.8, MID = 35, FAR = 60;
// the flow fields kept at once (a crowd after a few players), the cells one is made on by a tick, s one is made anew
// after (its goal moves with its player)
const FLOWS = 4, FLOW_CELLS = 350, FLOW_AGE = 0.5;
// m/s a climber goes up a wall
const CLIMB = 3.2;

/** how an NPC walks: drop, m its way may go down (a ledge higher is no way); crowd, one of many after the same goals
 * (steered by shared flow fields, kept apart from the others, stepped less often far from every player, its search
 * window side and cells bounded); climb, up walls to a goal higher up */
export interface Gait { drop: number; crowd: boolean; climb: boolean; side?: number; most?: number }
const PLAIN: Gait = { drop: 3, crowd: false, climb: false };

/** an NPC on foot: its body (the walk the players' pages run), the goal it walks to and the way found there */
export interface Npc<B = unknown> {
  readonly id: number;
  readonly body: Walker;
  readonly gait: Gait;
  /** m/s on land */
  speed: number;
  goal: { x: number; z: number } | null;
  /** the goal's floor, when known (a climber climbs to it) */
  goalY: number | undefined;
  /** walked straight at, without a way found, until it gets stuck */
  direct: boolean;
  way: { x: number; z: number }[];
  next: number;
  grid: WalkGrid | null;
  pose: WalkPose;
  prev: WalkPose;
  /** the searches made for the goal, and those in a row that got it nowhere */
  searches: number;
  tries: number;
  // the nearest it got to the point walked to, and when it last got nearer; when the last search was
  best: number;
  since: number;
  searched: number;
  /** its behaviour (null: it only walks where it is sent); what it is (drawn by it; null: a plain NPC) and the weapon
   * it holds (drawn in its hand while alive); the heading it turns to while it stands (null: as it stopped); its
   * triggers; when it died (s; null: alive); warn: about to do something to see coming (drawn) */
  brain: B | null;
  readonly kind: EnemyKind | null;
  readonly arm: WeaponId | undefined;
  face: number | null;
  readonly trigger: Trigger;
  dead: number | null;
  warn: boolean;
  // where it was when it was last checked for getting on, and when; till when it keeps to a grid's way
  onX: number;
  onZ: number;
  onAt: number;
  gridUntil: number;
  // standing still with nothing to move it: not stepped
  settled: boolean;
  // stepped every lod-th tick: its pose drawn on from (fx, fz) to the body over the ticks between (left of them)
  lod: number;
  fx: number;
  fz: number;
  left: number;
}

/** the world an NPC walks in: the walk's (its water read from it) */
export type NpcWorld = WalkWorld & { waterColumn(x: number, z: number): { water: number } | null };

// The host's NPCs on foot, by id (an avatar's: the same numbers as the players' bodies). Each tick each is stepped by
// the players' walk with the stride towards the next point of its way; a way is found on a walkable grid made round it
// when it is given a goal, when an edit touches the grid, and when it gets stuck. A crowd walks by the flow field to
// its goal, made once for all of them.
export class Npcs<B = unknown> {
  readonly all = new Map<number, Npc<B>>();
  world: NpcWorld | null = null;
  // the grids' view of world (its water a floor at the walk's made-up bed), made once per world
  private way: WayWorld | null = null;
  private wayOf: NpcWorld | null = null;
  private clock = 0;
  private ticks = 0;
  // where a search turn starts (each NPC searches in its turn, however many there are)
  private turn = 0;
  private readonly list: Npc<B>[] = [];
  // the NPCs alive, by place (rebuilt each tick)
  private readonly placed = new CellHash<Npc<B>>(2);
  private readonly flows: FlowField[] = [];
  private readonly toward = { x: 0, z: 0 };
  private readonly stride = { x: 0, z: 0 };

  /** an NPC put down standing at (x, y, z) (y: its soles); kind and arm: what it is and holds (drawn) */
  add(id: number, at: { x: number; y: number; z: number }, speed = 4, brain: B | null = null, look: { kind?: EnemyKind; arm?: WeaponId; gait?: Gait } = {}) {
    const body = new Walker({ x: 0, y: 0, z: 0 }, () => this.world, false);
    body.fallAt(at, { x: 0, y: 0, z: 0 }, 0);
    const pose: WalkPose = { x: at.x, y: at.y, z: at.z, h: 0, moving: false };
    this.all.set(id, { id, body, gait: look.gait ?? PLAIN, speed, goal: null, goalY: undefined, direct: false, way: [], next: 0, grid: null, pose, prev: { ...pose },
      searches: 0, tries: 0, best: Infinity, since: 0, searched: -Infinity, brain, kind: look.kind ?? null, arm: look.arm, face: null, trigger: new Trigger(),
      dead: null, warn: false, onX: at.x, onZ: at.z, onAt: this.clock, gridUntil: -Infinity, settled: false, lod: 1, fx: at.x, fz: at.z, left: 0 });
  }

  /** npc to walk to goal (null: stand); direct: straight at it while it gets on (a target in sight), else by its way;
   * goalY: the goal's floor (a climber climbs to it); false: no such NPC */
  goTo(id: number, goal: { x: number; z: number } | null, direct = false, goalY?: number) {
    const n = this.all.get(id);
    if (!n) return false;
    n.goalY = goalY;
    n.settled = false;
    if (!goal) { Object.assign(n, { goal: null, direct: false, way: [], next: 0, grid: null, searches: 0, tries: 0 }); return true; }
    direct &&= this.clock >= n.gridUntil;
    // (a goal moved a little: the way found or the straight line kept, not searched again)
    if (n.goal && n.direct === direct && (direct || (n.grid && !n.grid.stale)) && Math.hypot(goal.x - n.goal.x, goal.z - n.goal.z) < 2) {
      n.goal.x = goal.x; n.goal.z = goal.z;
      return true;
    }
    Object.assign(n, { goal: { x: goal.x, z: goal.z }, direct, way: [], next: 0, grid: null, searches: 0, tries: 0, onX: n.body.pos.x, onZ: n.body.pos.z, onAt: this.clock });
    return true;
  }

  /** NPC id dead: it drops where it stands, lies LIE s, then is gone */
  kill(id: number) {
    const n = this.all.get(id);
    if (!n || n.dead !== null) return;
    Object.assign(n, { dead: this.clock, goal: null, direct: false, way: [], grid: null, brain: null, warn: false, settled: false });
  }

  /** box [x0, z0, x1, z1) of the voxels was edited: the grids and fields over it are stale, those standing on it stand
   * again */
  edited(box: readonly [number, number, number, number]) {
    for (const n of this.all.values()) {
      if (n.grid?.covers(box)) n.grid.stale = true;
      const P = n.body.pos;
      if (P.x >= box[0] - 1 && P.x <= box[2] + 1 && P.z >= box[1] - 1 && P.z <= box[3] + 1) n.settled = false;
    }
    for (const f of this.flows) if (f.covers(box)) f.stale = true;
  }

  /** the floors of the grids the NPCs walk by (an edit not over them, every column in them loaded), hashed; over
   * world: each made again there (equal unless a grid missed an edit) */
  grids(world?: NpcWorld) {
    const parts: (number | Float32Array)[] = [], w = world ? this.wayOver(world) : null;
    for (const n of [...this.all.values()].sort((a, b) => a.id - b.id)) {
      const g = n.grid;
      if (!g || g.stale || g.partial) continue;
      parts.push(n.id, (w ? g.again(w) : g).floor);
    }
    return digestOf(parts);
  }

  /** each NPC alive within r m of (x, z), to fn (as they stood at the start of the tick) */
  near(x: number, z: number, r: number, fn: (n: Npc<B>) => void) {
    this.placed.near(x, z, r, (n) => { if (n.dead === null) fn(n); });
  }

  /** NPC id pushed d m along (ux, uz) (a unit vector across), in steps the walk checks: never into a wall */
  shove(id: number, ux: number, uz: number, d: number, solids: readonly Solid[]) {
    const n = this.all.get(id);
    if (!n || !this.world) return;
    n.body.shove(ux * d, uz * d, solids);
    Object.assign(n, { settled: false, left: 0 });
    n.pose.x = n.fx = n.body.pos.x; n.pose.z = n.fz = n.body.pos.z;
  }

  /** a world tick of dt s: each NPC stepped among the solid things near it (solids); foci: where the players are (a
   * crowd's NPC far from all of them is stepped less often) */
  tick(dt: number, solids: (x: number, z: number) => readonly Solid[], foci: readonly { x: number; z: number }[] = []) {
    this.clock += dt;
    this.ticks++;
    const w = this.world, list = this.list;
    list.length = 0;
    this.placed.clear();
    for (const n of this.all.values()) {
      if (n.dead !== null && this.clock - n.dead > LIE) { this.all.delete(n.id); continue; }
      list.push(n);
      if (n.dead === null) this.placed.add(n, n.body.pos.x, n.body.pos.z, APART);
    }
    this.buildFlows();
    let budget = SEARCHES;
    const until = performance.now() + SEARCH_MS, count = list.length, start = this.turn % Math.max(1, count);
    // (searched in turn from where the last tick's searches stopped: with a crowd each gets its turn)
    const search = (n: Npc<B>, i: number) => {
      if (budget <= 0 || (n.gait.crowd && this.clock - n.searched < SEARCH_PAUSE)) return;
      if (performance.now() > until) { budget = 0; return; }
      budget--;
      this.search(n);
      this.turn = start + i + 1;
    };
    for (let i = 0; i < count; i++) {
      const n = list[(start + i) % count], B = n.body, P = B.pos;
      // (the pose objects swapped: no new object a tick each)
      const was = n.prev;
      n.prev = n.pose;
      n.pose = was;
      Object.assign(was, n.prev);
      // (on voxels not yet loaded it would fall through the map)
      if (!w || !(w.hasColumn ? w.hasColumn(P.x, P.z) : w.waterColumn(P.x, P.z))) continue;
      const climbing = n.gait.climb && n.dead === null && n.goalY !== undefined && n.goalY > B.feet + 0.5;
      const lod = this.lodOf(n, foci, climbing);
      if (lod > 1 && (this.ticks + n.id) % lod !== 0) { this.between(n); continue; }
      const step = dt * lod, want = n.dead === null ? this.steer(n, climbing, (m) => search(m, i)) : 0;
      if (!want && n.face !== null) B.yaw = n.face;
      const push = n.gait.crowd && n.dead === null ? this.apart(n, step) : null;
      const still = !want && !push && n.gait.crowd && B.vy === 0 && !B.swimming && !B.hook && !B.carry.x && !B.carry.z && !B.roof();
      const x = P.x, z = P.z;
      if (!(still && n.settled)) {
        B.move(step, solids(P.x, P.z), n.speed, (yaw, d) => {
          if (!want && !push) return null;
          const s = Math.min(d, want), S = this.stride;
          S.x = Math.sin(yaw) * s + (push?.x ?? 0); S.z = Math.cos(yaw) * s + (push?.z ?? 0);
          return S;
        });
        n.settled = still;
      }
      // (against a wall it would walk into, a climber goes up it)
      if (climbing && want > 0 && Math.hypot(P.x - x, P.z - z) < 0.03 * step / dt) { B.feet += CLIMB * step; B.vy = 0; P.y = B.feet + EYE; }
      n.lod = lod; n.fx = x; n.fz = z; n.left = lod - 1;
      this.posed(n, want > 0, lod > 1 ? 1 / lod : 1);
    }
  }

  // how often a crowd's NPC is stepped: every tick near a player, then every 2nd, every 3rd (not while it climbs, falls
  // or swims: those want each tick)
  private lodOf(n: Npc<B>, foci: readonly { x: number; z: number }[], climbing: boolean) {
    const B = n.body;
    if (!n.gait.crowd || n.dead !== null || !foci.length || B.vy !== 0 || B.swimming || B.hook || climbing) return 1;
    let d2 = Infinity;
    for (const f of foci) d2 = Math.min(d2, (f.x - B.pos.x) ** 2 + (f.z - B.pos.z) ** 2);
    return d2 > FAR * FAR ? 3 : d2 > MID * MID ? 2 : 1;
  }

  // a tick an NPC is not stepped: drawn on towards where its body went
  private between(n: Npc<B>) {
    if (n.left > 0) n.left--;
    this.posed(n, n.prev.moving, (n.lod - n.left) / n.lod);
  }

  // its pose this tick: its share k of the way from (fx, fz) to the body
  private posed(n: Npc<B>, moving: boolean, k: number) {
    const B = n.body, P = B.pos, p = n.pose;
    p.x = n.fx + (P.x - n.fx) * k; p.z = n.fz + (P.z - n.fz) * k; p.y = B.feet; p.h = B.yaw; p.moving = moving;
    p.swim = B.swimming || undefined;
    p.down = n.dead !== null || undefined;
    p.arm = n.dead === null ? n.arm : undefined;
    p.enemy = n.kind ?? undefined;
    p.warn = n.warn || undefined;
  }

  // the NPC turned towards where it walks; the metres it wants to go (0: none). search: its turn to find its way
  private steer(n: Npc<B>, climbing: boolean, search: (n: Npc<B>) => void) {
    const B = n.body, P = B.pos, g = n.goal;
    if (!g) return 0;
    const to = this.toward;
    let ahead: { x: number; z: number } | undefined;
    // (a climber below its goal walks straight at it: up the wall in its way)
    if (n.direct || climbing) ahead = g;
    else if (n.gait.crowd && this.clock >= n.gridUntil && this.flow(g, n.goalY ?? B.feet)?.steer(P.x, P.z, B.feet, to)) { ahead = to; n.grid = null; }
    if (ahead) {
      const d = Math.hypot(g.x - P.x, g.z - P.z);
      if (d < ARRIVE && !climbing) { n.goal = null; n.direct = false; return 0; }
      B.yaw = Math.atan2(ahead.x - P.x, ahead.z - P.z);
      if (!climbing && this.stuck(n)) { n.direct = false; n.gridUntil = this.clock + FALLBACK; search(n); }
      return Math.max(d, climbing ? ARRIVE : 0);
    }
    if (!n.grid || n.grid.stale || (n.grid.partial && this.clock - n.searched > RETRY && n.next >= n.way.length)) search(n);
    const p = n.way[n.next];
    if (!p) return 0;
    const d = Math.hypot(p.x - P.x, p.z - P.z);
    if (d < n.best - NEAR) { n.best = d; n.since = this.clock; }
    const last = n.next === n.way.length - 1;
    if (d < (last ? ARRIVE : PASS)) {
      n.next++; n.tries = 0; n.best = Infinity; n.since = this.clock;
      if (last && n.grid && Math.hypot(g.x - p.x, g.z - p.z) < 1) { n.goal = null; n.grid = null; }
      return 0;
    }
    B.yaw = Math.atan2(p.x - P.x, p.z - P.z);
    if (this.clock - n.since > STUCK) { n.tries++; search(n); }
    return d;
  }

  // whether it got less than ON m further since it was last checked, DIRECT_STUCK s ago
  private stuck(n: Npc<B>) {
    if (this.clock - n.onAt < DIRECT_STUCK) return false;
    const P = n.body.pos, got = Math.hypot(P.x - n.onX, P.z - n.onZ) >= ON;
    n.onX = P.x; n.onZ = P.z; n.onAt = this.clock;
    return !got;
  }

  // the push away from the crowd's others nearer than APART on its floor, at most PUSH of its pace; null: none
  private apart(n: Npc<B>, dt: number) {
    const P = n.body.pos;
    let x = 0, z = 0;
    for (const o of this.placed.at(P.x, P.z)) {
      if (o === n || !o.gait.crowd || o.dead !== null || Math.abs(o.body.feet - n.body.feet) > 1.5) continue;
      const dx = P.x - o.body.pos.x, dz = P.z - o.body.pos.z, d = Math.hypot(dx, dz);
      if (d >= APART) continue;
      // (two on one spot: apart by their ids, each its own way)
      if (d < 1e-3) { const a = (n.id - o.id) * 2.39996; x += Math.sin(a) * 0.05; z += Math.cos(a) * 0.05; continue; }
      const k = Math.min(0.08, (APART - d) * 0.35) / d;
      x += dx * k; z += dz * k;
    }
    if (!x && !z) return null;
    const most = n.speed * dt * PUSH, l = Math.hypot(x, z);
    if (l > most) { x *= most / l; z *= most / l; }
    return { x, z };
  }

  // the flow field to goal g (its floor gy): one made for it, or begun now in place of the oldest; null while it is
  // being made
  private flow(g: { x: number; z: number }, gy: number) {
    let f = this.flows.find((q) => q.serves(g.x, g.z) && !q.stale);
    if (f?.ready && this.clock - f.madeAt < FLOW_AGE) return f;
    if (!f || f.ready) {
      // (one being made already: the others wait their turn)
      if (this.flows.some((q) => !q.ready && !q.stale && q !== f)) return f?.ready ? f : null;
      const fresh = this.flows.length < FLOWS ? new FlowField() : this.flows.reduce((a, b) => (a.madeAt <= b.madeAt ? a : b));
      if (!this.flows.includes(fresh)) this.flows.push(fresh);
      fresh.begin(this.ground(), g.x, g.z, gy, 100);
      fresh.build(this.clock, FLOW_CELLS);
      // (the old one walked by while the new one is made)
      return f?.ready && f !== fresh ? f : fresh.ready ? fresh : null;
    }
    return null;
  }

  // the field being made made on by a tick's share
  private buildFlows() {
    for (const f of this.flows) if (!f.ready && !f.stale) { f.build(this.clock, FLOW_CELLS); return; }
  }

  // a way to the goal on a new grid round the NPC; given up after TRIES in a row that got it nowhere
  private search(n: Npc<B>) {
    const B = n.body, P = B.pos, g = n.goal!;
    if (n.tries >= TRIES) { Object.assign(n, { goal: null, direct: false, way: [], next: 0, grid: null }); return; }
    n.grid = new WalkGrid(this.ground(), P.x, P.z, B.feet, g.x, g.z, n.gait.drop, n.gait.side);
    n.way = n.grid.way(P.x, P.z, g.x, g.z, n.gait.most) ?? [];
    Object.assign(n, { next: 0, best: Infinity, since: this.clock, searched: this.clock, onX: P.x, onZ: P.z, onAt: this.clock });
    n.searches++;
  }

  private ground(): WayWorld {
    const w = this.world!;
    if (this.way && this.wayOf === w) return this.way;
    this.wayOf = w;
    return this.way = this.wayOver(w);
  }

  private wayOver(w: NpcWorld): WayWorld {
    const wet = new Wet(() => w);
    return {
      support: (x, z, top) => wet.support(x, z, top), blocked: (x, z, y0, y1) => wet.blocked(x, z, y0, y1),
      surface: (x, z) => wet.surface(x, z), loaded: (x, z) => (w.hasColumn ? w.hasColumn(x, z) : w.waterColumn(x, z) !== null),
    };
  }
}
