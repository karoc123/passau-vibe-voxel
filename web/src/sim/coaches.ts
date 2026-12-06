// The trains as a timetable: where each coach is is a pure function of the tracks, the world clock and the tracks'
// breaks (the host finds them: sim/train-traffic.ts; sent to the pages only when they change), so the host and every
// page work it out alike. Every route sends a train every half hour; it brakes for its stations and waits there, and
// trains on one track never wait for each other (they are spaced by their departures only). Where its route goes on
// beyond the track's end (into a tunnel, off the map) a train runs in and out RUN m beyond it, drawn only while on the
// track (a coach whose middle is past an end is in the tunnel or off the map: drawn along the straight beyond, trains
// ran through the town); where its route ends at a station on the map (its terminus: TrainService a, b) it starts
// there standing and ends there standing. At a break each coach leaves the rails as its middle comes to it and falls
// (sim/far-fall.ts) onto what the break says lies there, every run (owner): the newest wreck lying there stays, those
// under it go.
import { hash } from '../core/num';
import type { RailBreak } from './contract/snapshot';
import { fallStep, type Falling, type FallWorld } from './far-fall';
import { at, prepPath, pt, type Path } from './path';
import { STEP } from './road-net';
import type { TrainPathData, TrainService } from './types';

export const COACH_LENGTH = 20;
export const COACH_WIDTH = 2.9;
// the gap (m) between two coaches
const GAP = 1;

const V = 16, A = 0.7, B = 0.9, DWELL = 25, HEADWAY = 1800, RUN = 1000;
const EXPRESS = /Intercity|DB|ČD|ÖBB|EC|IC/i;
// what a break looks at (sim/train-traffic.ts): RAIL_ON m on from it (a coach at full speed falling RAIL_DOWN m goes
// about as far), from RAIL_UP m over the rails (a fall's way on looks 2 m over its bottom) to RAIL_DOWN m under them
export const RAIL_ON = 48, RAIL_UP = 3, RAIL_DOWN = 48;
// (a fall onto nothing in the look lands at its low: within 3.2 s; this bounds a fall the look got wrong)
const LAND_MAX = 30 / STEP;

export interface CoachPose {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly express: boolean;
}

export type TrackPath = TrainPathData & Path;

// from time t (s after departure) on, the front is at s + v·u + a·u²/2 (u: time since t) until the next leg's t
interface Leg { t: number; s: number; v: number; a: number }
interface Run { track: number; id: number; n: number; express: boolean; phase: number; legs: Leg[]; dur: number }
// a coach off the rails at break brk: from the world clock tf on it falls from `from`, at rest as `rest` after
// `steps` steps of STEP
interface Fall { brk: RailBreak; tf: number; from: Falling; world: FallWorld; steps: number; rest: Falling }

/** the tracks a train runs on: those with a service, prepared (copies: data kept) */
const trainTracks = (data: readonly TrainPathData[]): TrackPath[] =>
  data.filter((d) => d.svc.length && d.p.length >= 2).map((d) => prepPath({ ...d }));

const trainLength = (n: number) => n * (COACH_LENGTH + GAP) - GAP;

// one run of a service: from RUN m before the track's start at full speed (or standing at its terminus a, its tail
// there), stopping with the train centred on each station (its front no further than the track's end), to RUN m past
// the end with its tail (or to a stand with its front at its terminus b)
function legsOf(svc: TrainService, L: number, len: number) {
  const legs: Leg[] = [], last = svc.b ?? L, end = svc.b ?? L + len + RUN;
  let t = 0, s = -RUN, v = V;
  if (svc.a !== undefined) { s = svc.a + len; v = 0; legs.push({ t, s, v, a: 0 }); t += DWELL; }
  const targets = [...new Set(svc.stops.map((x) => Math.min(x + len / 2, last)))].sort((a, b) => a - b);
  for (const [f, vb] of [...targets.map((f) => [f, 0]), [end, svc.b === undefined ? V : 0]]) {
    const d = f - s;
    if (d <= 0.5) continue;
    // the highest speed reached between here and f: up at A from v, down at B to vb
    const peak = Math.min(V, Math.sqrt(Math.max(v * v, vb * vb, (d + v * v / (2 * A) + vb * vb / (2 * B)) / (1 / (2 * A) + 1 / (2 * B)))));
    if (peak > v) { legs.push({ t, s, v, a: A }); t += (peak - v) / A; s += (peak * peak - v * v) / (2 * A); v = peak; }
    const brake = (v * v - vb * vb) / (2 * B), cruise = f - s - brake;
    if (cruise > 0) { legs.push({ t, s, v, a: 0 }); t += cruise / v; s += cruise; }
    if (v > vb) { const a = -(v * v - vb * vb) / (2 * (f - s)); legs.push({ t, s, v, a }); t += (vb - v) / a; }
    s = f; v = vb;
    if (vb === 0) { legs.push({ t, s, v: 0, a: 0 }); t += DWELL; }
  }
  return { legs, dur: t };
}

const legAt = (legs: readonly Leg[], u: number) => {
  let i = legs.length - 1;
  while (i > 0 && legs[i].t > u) i--;
  return legs[i];
};
const frontAt = (legs: readonly Leg[], u: number) => {
  const l = legAt(legs, u), w = u - l.t;
  return l.s + l.v * w + l.a * w * w / 2;
};
const speedAt = (legs: readonly Leg[], u: number) => { const l = legAt(legs, u); return l.v + l.a * (u - l.t); };

// the first time (s after departure) the front is at s or past it, within the run; Infinity: never
function reach(r: Run, s: number) {
  const { legs } = r;
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i], w = (i + 1 < legs.length ? legs[i + 1].t : r.dur) - l.t, d = s - l.s;
    if (d <= 0) return l.t;
    if (l.s + l.v * w + l.a * w * w / 2 < s) continue;
    // (braking, the nearer root)
    return l.t + Math.min(w, l.a ? (-l.v + Math.sqrt(Math.max(0, l.v * l.v + 2 * l.a * d))) / l.a : d / l.v);
  }
  return Infinity;
}

// whether a train u s on from its departure left in the night (the hour now: hour): none leaves between a quarter
// past midnight and half past four
const night = (hour: number, u: number) => { const left = (((hour - u / 3600) % 24) + 24) % 24; return left > 0.25 && left < 4.5; };

/** where a coach leaves track p at a break whose first metre not carried is a: the track at metre a - 1 (x, z on the
 * map, its height y), heading on to metre a */
export function railLine(p: TrackPath, a: number) {
  const P = at(p, a - 1, 0, pt()), Q = at(p, a, 0, pt());
  return { x: P.x, z: P.y, y: P.z, h: Math.atan2(Q.x - P.x, Q.y - P.y) };
}

// the world a coach falls in at break b, as the break says it (a column it does not say, off the straight or beyond
// the look: a wall, so a coach stops at it and comes down where it is)
const railWorlds = new WeakMap<RailBreak, FallWorld>();
function railWorld(b: RailBreak): FallWorld {
  let w = railWorlds.get(b);
  if (w) return w;
  const cols = new Map(b.cols.map((c) => [`${c[0]},${c[1]}`, c]));
  const col = (x: number, z: number) => cols.get(`${Math.floor(x)},${Math.floor(z)}`);
  w = {
    support(x, z, top) {
      const c = col(x, z);
      if (c) for (let i = 2; i < c.length; i += 2) if (c[i] <= top) return c[i];
      return b.low;
    },
    blocked(x, z, z0, z1) {
      const c = col(x, z);
      if (!c || z0 < b.low) return true;
      for (let i = 2; i < c.length; i += 2) if (c[i + 1] < z1 && c[i] > z0) return true;
      return false;
    },
  };
  railWorlds.set(b, w);
  return w;
}

/** the trains of the tracks' timetable */
export class Timetable {
  readonly tracks: TrackPath[];
  private readonly runs: Run[] = [];
  // per break list: each departure's coaches off the rails (by run and departure; null: none), worked out once
  private falls: { breaks: readonly RailBreak[]; by: Map<number, (Fall | null)[] | null> } | null = null;

  constructor(data: readonly TrainPathData[]) {
    this.tracks = trainTracks(data);
    let id = 0;
    this.tracks.forEach((p, track) => {
      const lag = hash(track * 31 + 7);
      p.svc.forEach((svc, k) => {
        const express = EXPRESS.test(svc.op) || EXPRESS.test(svc.ref), n = express ? 8 : 4;
        const phase = (k / p.svc.length + lag) % 1;
        this.runs.push({ track, id: id++, n, express, phase, ...legsOf(svc, p.L, trainLength(n)) });
      });
    });
  }

  /** the coaches at world time t (s) when the hour is hour, the tracks broken as `breaks` (each list another array) */
  *coaches(t: number, hour: number, breaks: readonly RailBreak[] = []): IterableIterator<CoachPose> {
    const a = pt(), b = pt(), R = this.runs.length;
    if (breaks.length && this.falls?.breaks !== breaks) this.falls = { breaks, by: new Map() };
    for (const r of this.runs) {
      const p = this.tracks[r.track];
      for (let m = Math.ceil((t - r.dur) / HEADWAY - r.phase); m <= Math.floor(t / HEADWAY - r.phase); m++) {
        const u = t - (m + r.phase) * HEADWAY;
        if (u < 0 || u >= r.dur || night(hour, u)) continue;
        const s = frontAt(r.legs, u), off = breaks.length ? this.fallsOf(r, m) : null;
        for (let k = 0; k < r.n; k++) {
          const front = s - k * (COACH_LENGTH + GAP), mid = front - COACH_LENGTH / 2;
          if (mid < 0 || mid > p.L || (off?.[k] && off[k]!.tf <= t)) continue;
          at(p, front, 0, a); at(p, front - COACH_LENGTH, 0, b);
          yield {
            id: `${m * R + r.id}:${k}`,
            x: (a.x + b.x) / 2,
            y: Math.max(a.z, b.z) + 0.05,
            z: (a.y + b.y) / 2,
            heading: Math.atan2(a.x - b.x, a.y - b.y),
            express: r.express,
          };
        }
      }
    }
    for (const brk of breaks) yield* this.wrecks(brk, t, hour);
  }

  // the coaches off the rails at brk by t: falling or lying there, those of the newest train all down there and newer,
  // and any still coming off (an older wreck lies where the newer one fell, under it: it goes)
  private *wrecks(brk: RailBreak, t: number, hour: number): IterableIterator<CoachPose> {
    const found: [dep: number, r: Run, m: number, falls: (Fall | null)[], down: boolean][] = [];
    let keep = -Infinity;
    for (const r of this.runs) {
      if (r.track !== brk.track) continue;
      for (let m = Math.floor(t / HEADWAY - r.phase), lo = Math.ceil((brk.t0 - r.dur) / HEADWAY - r.phase); m >= lo; m--) {
        const dep = (m + r.phase) * HEADWAY, falls = this.fallsOf(r, m);
        if (!falls || night(hour, t - dep)) continue;
        let off = false, down = true;
        for (const f of falls) {
          if (f?.brk !== brk) continue;
          if (f.tf > t) down = false;
          else { off = true; if (Math.floor((t - f.tf) / STEP) < f.steps) down = false; }
        }
        if (!off) continue;
        found.push([dep, r, m, falls, down]);
        if (down) { keep = Math.max(keep, dep); break; }
      }
    }
    const R = this.runs.length;
    for (const [dep, r, m, falls, down] of found) {
      if (dep < keep && down) continue;
      for (let k = 0; k < r.n; k++) {
        const f = falls[k];
        if (f?.brk !== brk || f.tf > t) continue;
        const q = this.fallen(f, t);
        yield { id: `${m * R + r.id}:${k}`, x: q.x, y: q.y, z: q.z, heading: q.h, express: r.express };
      }
    }
  }

  // run r's departure m: each coach's way off the rails (at the first break its middle comes to from the break's t0
  // on, or is in when it comes), or null
  private fallsOf(r: Run, m: number) {
    const F = this.falls!, key = m * this.runs.length + r.id;
    let out = F.by.get(key);
    if (out !== undefined) return out;
    out = null;
    const dep = (m + r.phase) * HEADWAY;
    for (let k = 0; k < r.n; k++) {
      const back = k * (COACH_LENGTH + GAP) + COACH_LENGTH / 2;
      let brk: RailBreak | null = null, tf = Infinity;
      for (const b of F.breaks) {
        if (b.track !== r.track) continue;
        const f = Math.max(dep + reach(r, b.a - 1 + back), b.t0);
        if (f < dep + reach(r, b.b + 1 + back) && f - dep < r.dur && f < tf) { tf = f; brk = b; }
      }
      if (brk) (out ??= Array<Fall | null>(r.n).fill(null))[k] = this.fall(r, dep, k, brk, tf);
    }
    F.by.set(key, out);
    return out;
  }

  // coach k of run r leaving the rails at brk at tf: from its pose and speed then, along the break's straight (its
  // middle put on it: the columns the break looked at are those)
  private fall(r: Run, dep: number, k: number, brk: RailBreak, tf: number): Fall {
    const p = this.tracks[r.track], u = tf - dep, front = frontAt(r.legs, u) - k * (COACH_LENGTH + GAP);
    const a = at(p, front, 0, pt()), b = at(p, front - COACH_LENGTH, 0, pt()), o = railLine(p, brk.a);
    const sx = Math.sin(o.h), sz = Math.cos(o.h), d = Math.max(0, ((a.x + b.x) / 2 - o.x) * sx + ((a.y + b.y) / 2 - o.z) * sz);
    const from: Falling = { x: o.x + d * sx, y: Math.max(a.z, b.z) + 0.05, z: o.z + d * sz, h: o.h, v: speedAt(r.legs, u), vy: 0 };
    const world = railWorld(brk), rest = { ...from };
    let steps = 1;
    while (!fallStep(rest, STEP, world) && steps < LAND_MAX) steps++;
    return { brk, tf, from, world, steps, rest };
  }

  // where f is at t: STEP by STEP from tf, the rest of a step last (the same at any clock on the host and every page)
  private fallen(f: Fall, t: number): Falling {
    const e = t - f.tf, n = Math.floor(e / STEP);
    if (n >= f.steps) return f.rest;
    const q = { ...f.from };
    for (let i = 0; i < n; i++) fallStep(q, STEP, f.world);
    fallStep(q, e - n * STEP, f.world);
    return q;
  }
}
