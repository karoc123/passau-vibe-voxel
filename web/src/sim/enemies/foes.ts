// The host's side of the enemies on foot: each tick each mind thinks on what its NPC perceives and the host carries
// out what it wants by the same rules for every kind; what they are told (a shot heard, a hit, a scream, a decoy); the crowd
// round the players, as many as the rate asks, now and then a horde. No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../../core/vec';
import type { EnemyKind, PlayerId } from '../contract/ids';
import { EYE } from '../figure';
import type { Npc, Npcs } from '../npcs';
import { at as pathAt } from '../path';
import type { PedEdge } from '../types';
import { cue, type Act, type Brain, type Burst, type Senses, type Side } from './enemy';
import { enemyOf, ENEMIES } from './index';

/** what the foes act through (WorldSim's) */
export interface FoesWorld {
  readonly npcs: Npcs<Brain>;
  /** the footways (where the crowd is put down) */
  peds(): readonly PedEdge[];
  /** the players an enemy may attack, not down, where it aims at them */
  prey(): readonly { player: PlayerId; at: Vec3; low: boolean }[];
  /** whether the line from eyes to at is clear of the voxels within sight m */
  clear(eyes: Vec3, at: Vec3, sight: number): boolean;
  /** NPC n's weapon fired from eyes along the unit direction dir */
  fire(n: Npc<Brain>, eyes: Vec3, dir: Vec3): void;
  /** a blow of points by NPC n at player */
  strike(n: Npc<Brain>, player: PlayerId, points: number): void;
  /** the nearest within r m of (x, z) of the others on a side hostile to side that sees passes, where it aims at
   * them; null: none */
  bystander(x: number, z: number, r: number, side: Side, sees: (at: Vec3) => boolean): Vec3 | null;
  /** a blow of points by NPC n at the bystander nearest in its reach (none there now: it misses) */
  maul(n: Npc<Brain>, points: number): void;
  /** a blast at `at` (an NPC's: one that burst) */
  burst(at: Vec3, b: Burst): void;
  /** the spawner whose squad has noticed a player */
  alarm(squad: number): void;
  /** the dry floor under top at (x, z) with room over it to stand, or undefined: none known, under water, or no room */
  floor(x: number, z: number, top: number): number | undefined;
  /** the share of the crowd a host over its tick still wants (1: all) */
  load(): number;
  /** a new NPC of kind put down at `at` */
  add(at: Vec3, kind: EnemyKind): number;
}

// the crowd: per player at rate 1 at most PER, in all at most MOST; put down between NEAR and FAR m from a player (on a
// footway, never nearer any), taken away past GONE m from all; a group every EVERY / rate s, a horde of HORDE in a
// HORDE_R m ring, else one or two
// a sound under QUIET m (a blow, not a shot) is drowned for LOUD s after a blast
const QUIET = 20, LOUD = 4;
const PER = 28, MOST = 600, NEAR = 50, FAR_OFF = 135, GONE = 175, EVERY = 1.5, HORDE = [8, 14], HORDE_R = 8;
// a decoy (a flare burning, a car alarm) pulls again every LURE s while it lasts: a zombie come within its reach
// since, or one that searched there and gave up, goes to it
const LURE = 1;
// what a crowd is made of, by weight (the kinds' share: walkers most, the others now and then)
const WEIGHTS: Partial<Record<EnemyKind, number>> = { walker: 0.72, sprinter: 0.12, screamer: 0.04, brute: 0.03, bomber: 0.04, climber: 0.05 };
// the footways' points by cells of CELL m (where a crowd is put down), every SPACING m along them
const CELL = 64, SPACING = 8;

export class Foes {
  /** the crowd's rate round the players (0: none, 1: the usual) and the chance a group is a horde (controls) */
  rate = 0;
  horde = 0.15;
  private readonly crowd = new Set<number>();
  private nextGroup = 0;
  private loudTill = -Infinity;
  private lures: { at: Vec3; r: number; till: number; next: number }[] = [];
  private spots: Map<number, Vec3[]> | null = null;
  private readonly eyes = { x: 0, y: 0, z: 0 };
  private readonly seen = { x: 0, y: 0, z: 0 };
  private readonly nearest = { player: '' as PlayerId, at: this.seen };

  constructor(private readonly w: FoesWorld, private readonly rnd: () => number) {}

  /** how many of the crowd there are */
  get count() { return this.crowd.size; }

  /** the minds' tick at clock now: each thinks, its act carried out */
  think(now: number) {
    const N = this.w.npcs, prey = this.w.prey();
    for (const l of this.lures) if (now >= l.next && now < l.till) { l.next = now + LURE; this.pull(l); }
    for (const n of N.all.values()) {
      const m = n.brain;
      if (!m || n.dead !== null) continue;
      const spec = enemyOf(m), me = n.pose, far = spec.sight(m), E = this.eyes;
      const sight = (q: { low: boolean }) => q.low ? Math.min(far, spec.low ?? far) : far;
      E.x = me.x; E.y = me.y + EYE; E.z = me.z;
      // A mind may try its target and then look for the nearest player from the same spot.
      let checked: (typeof prey)[number] | undefined, visible = false;
      const senses: Senses = {
        nearest: (look) => {
          let best: PlayerId | null = null, bd = Infinity;
          for (const q of prey) {
            const d = Math.hypot(q.at.x - me.x, q.at.z - me.z);
            if (d >= bd || d > sight(q) || (look && !look(q.at))) continue;
            if (q === checked ? !visible : !this.w.clear(E, q.at, sight(q))) continue;
            bd = d; best = q.player; this.copy(q.at);
          }
          if (!best) return null;
          this.nearest.player = best;
          return this.nearest;
        },
        sees: (player) => {
          const q = prey.find((r) => r.player === player);
          checked = q;
          visible = !!q && this.w.clear(E, q.at, sight(q));
          return q && visible ? this.copy(q.at) : null;
        },
        low: (player) => !!prey.find((r) => r.player === player)?.low,
        bystander: (r) => this.w.bystander(me.x, me.z, r, spec.side, (at) => this.w.clear(E, at, far)),
        clear: (a, b) => this.w.clear(a, b, Infinity),
        floor: (x, z, top) => this.w.floor(x, z, top),
      };
      this.act(n, m, spec.think(m, { x: me.x, y: me.y, z: me.z, h: me.h, walking: n.goal !== null }, senses, now, this.rnd));
    }
  }

  // what n's mind wants carried out
  private act(n: Npc<Brain>, m: Brain, act: Act) {
    const N = this.w.npcs, spec = enemyOf(m), me = n.pose;
    n.speed = act.speed;
    n.face = act.face ?? null;
    n.warn = !!act.warn;
    if (act.alarm) {
      if (spec.rally) this.call(me, spec.rally, m);
      else if (m.squad != null) {
        this.w.alarm(m.squad);
        for (const o of N.all.values()) if (o !== n && o.dead === null && o.brain?.squad === m.squad && m.seen) cue(o.brain, m.seen, m.target);
      }
    }
    if (act.call) this.call(me, act.call, m);
    if (act.burst) {
      N.kill(n.id);
      this.w.burst(me, spec.burst!);
      return;
    }
    const g = act.goal;
    if (g === null && n.goal) N.goTo(n.id, null);
    else if (g) N.goTo(n.id, g, act.direct, act.goalY);
    if (act.fire && spec.aim) {
      const eyes = { x: me.x, y: me.y + EYE, z: me.z };
      this.w.fire(n, eyes, spec.aim(m, eyes, act.fire, this.rnd));
    }
    if (act.strike && spec.blow) this.w.strike(n, act.strike, spec.blow);
    if (act.maul && spec.blow) this.w.maul(n, spec.blow);
  }

  // the crowd's enemies within r m of at with no target of their own told where m saw its target
  private call(at: Vec3, r: number, m: Brain) {
    const spot = m.seen ? { ...m.seen } : { x: at.x, y: at.y, z: at.z };
    this.w.npcs.near(at.x, at.z, r, (o) => {
      if (o.brain && o.brain !== m && !o.brain.target && enemyOf(o.brain).rally) cue(o.brain, spot, m.target);
    });
  }

  /** a player's shot or blast at `at` (radius: m it carries, at most) at clock now: the enemies hearing it go to look.
   * A quiet one (under QUIET m) is not heard for LOUD s after a blast */
  heard(at: Vec3, radius = Infinity, now = -Infinity) {
    if (radius < QUIET && now < this.loudTill) return;
    this.w.npcs.near(at.x, at.z, Math.min(radius, 400), (n) => {
      const m = n.brain;
      if (m && !m.cue && Math.hypot(n.pose.x - at.x, n.pose.z - at.z) <= Math.min(radius, enemyOf(m).hear(m))) cue(m, { x: at.x, y: at.y, z: at.z });
    });
  }

  /** a decoy at `at` at clock now (a flare burning, a horn, a car alarm): the zombies within r m go to it, and those
   * that come within r m till clock till. A decoy carries as far as it does, whatever an enemy's hearing of a shot */
  lure(at: Vec3, r: number, now: number, till = now) {
    this.lures = this.lures.filter((l) => l.till > now);
    const l = { at: { x: at.x, y: at.y, z: at.z }, r, till, next: now + LURE };
    this.pull(l);
    if (till > now) this.lures.push(l);
  }

  // the zombies within l.r m of l.at sent there
  private pull(l: { at: Vec3; r: number }) {
    this.w.npcs.near(l.at.x, l.at.z, l.r, (n) => {
      const m = n.brain;
      if (m && enemyOf(m).side === 'zombies' && Math.hypot(n.pose.x - l.at.x, n.pose.z - l.at.z) <= l.r) cue(m, { ...l.at });
    });
  }

  /** a blast at clock now: the quiet sounds drowned for a while */
  loud(now: number) { this.loudTill = Math.max(this.loudTill, now + LOUD); }

  /** NPC id hit by player by from `from` at clock now: it turns to them, however far (no free shots from afar) */
  hit(id: number, from: Vec3, by: PlayerId, now: number) {
    const m = this.w.npcs.all.get(id)?.brain;
    if (!m) return;
    cue(m, { ...from }, by);
    enemyOf(m).hit?.(m, from, now);
  }

  /** NPC id knocked back: no blow of its before until */
  stun(id: number, until: number) {
    const m = this.w.npcs.all.get(id)?.brain;
    if (m) enemyOf(m).stun(m, until);
  }

  /** NPC n has died (its burst, if its kind bursts) */
  died(n: Npc<Brain>) {
    const b = n.kind && ENEMIES[n.kind].burst;
    if (b) this.w.burst(n.pose, b);
  }

  /** the crowd's tick at clock now round the players at spots: those far from all taken away, a group put down when
   * it is time and there are fewer than the rate asks */
  crowdTick(now: number, spots: readonly { x: number; z: number }[]) {
    const N = this.w.npcs;
    for (const id of this.crowd) {
      const n = N.all.get(id);
      if (!n || n.dead !== null) { this.crowd.delete(id); continue; }
      const p = n.pose;
      if (!spots.some((f) => (f.x - p.x) ** 2 + (f.z - p.z) ** 2 <= GONE * GONE)) { N.all.delete(id); this.crowd.delete(id); }
    }
    if (!(this.rate > 0) || !spots.length || now < this.nextGroup) return;
    this.nextGroup = now + EVERY / this.rate;
    // (a host over its tick thins its crowd, the enemies' too, to a quarter at the least)
    const cap = Math.min(MOST, Math.round(PER * this.rate * spots.length * Math.max(0.25, Math.min(1, this.w.load()))));
    if (this.crowd.size >= cap) return;
    const f = spots[Math.floor(this.rnd() * spots.length)], at = this.spot(f);
    if (!at || spots.some((q) => (q.x - at.x) ** 2 + (q.z - at.z) ** 2 < NEAR * NEAR)) return;
    const horde = this.rnd() < this.horde, n = Math.min(cap - this.crowd.size, horde ? HORDE[0] + Math.floor(this.rnd() * (HORDE[1] - HORDE[0] + 1)) : 1 + (this.rnd() < 0.35 ? 1 : 0));
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * Math.PI * 2, r = i ? Math.sqrt(this.rnd()) * (horde ? HORDE_R : 2.5) : 0;
      const x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r, y = this.w.floor(x, z, at.y + 1.5);
      if (y === undefined || Math.abs(y - at.y) > 2.5) continue;
      this.crowd.add(this.w.add({ x, y, z }, this.kind()));
    }
  }

  /** the crowd taken away at once (the rate set to 0) */
  clear() {
    for (const id of this.crowd) this.w.npcs.all.delete(id);
    this.crowd.clear();
  }

  // a kind by the crowd's weights
  private kind(): EnemyKind {
    let total = 0;
    for (const k in WEIGHTS) total += WEIGHTS[k as EnemyKind]!;
    let u = this.rnd() * total;
    for (const k in WEIGHTS) if ((u -= WEIGHTS[k as EnemyKind]!) < 0) return k as EnemyKind;
    return 'walker';
  }

  // a point on a footway NEAR..FAR_OFF m from f, on its floor; null: none found there
  private spot(f: { x: number; z: number }): Vec3 | null {
    const S = this.spots ??= this.index();
    for (let i = 0; i < 6; i++) {
      const a = this.rnd() * Math.PI * 2, r = NEAR + this.rnd() * (FAR_OFF - NEAR), x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r;
      const cell = S.get(key(x, z));
      if (!cell?.length) continue;
      const p = cell[Math.floor(this.rnd() * cell.length)], d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d < NEAR || d > FAR_OFF) continue;
      const y = this.w.floor(p.x, p.z, p.y + 1.5);
      if (y !== undefined) return { x: p.x, y, z: p.z };
    }
    return null;
  }

  // the footways' points by cell, made when first asked
  private index() {
    const out = new Map<number, Vec3[]>(), pt = { x: 0, y: 0, z: 0 };
    for (const e of this.w.peds()) for (let s = SPACING / 2; s < e.L; s += SPACING) {
      pathAt(e, s, 0, pt);
      const k = key(pt.x, pt.y);
      let c = out.get(k);
      if (!c) out.set(k, c = []);
      // (a path's point: x, z on the map as x, y; its height as z)
      c.push({ x: pt.x, y: pt.z, z: pt.y });
    }
    return out;
  }

  private copy(at: Vec3) { this.seen.x = at.x; this.seen.y = at.y; this.seen.z = at.z; return this.seen; }
}

const key = (x: number, z: number) => Math.floor(z / CELL) * 65536 + Math.floor(x / CELL);
