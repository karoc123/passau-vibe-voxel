// The network host's flight recorder: its last ticks kept in memory, handed out only when asked (./voxel dump). A
// host on a Pi writes to an SD card, so nothing goes to disk while it runs; a lag the players felt a minute ago is
// still in here when the owner asks. Per tick: when it started (a gap longer than a tick: the clock skipped ticks),
// where its time went (the sim's parts, WorldSim.lap, then the host's), the messages handled since the last, and what
// was going on (players, shots, bytes, backlog, the overload's levels). Node's GC pauses beside them.
import { STEP } from '../sim/road-net';
import { TICK_PARTS, type TickPart } from '../sim/world-sim';
import type { HostStats } from '../sim/contract/worker';

// the host's own parts after the sim's: the rest of its update (the craters taken), the snapshots built, the send
const HOST_PARTS = ['server', 'snapshots', 'send'] as const;
type HostPart = typeof HOST_PARTS[number];
const PARTS = [...TICK_PARTS, ...HOST_PARTS];
// what the host counts for a tick (msgsMs: the time handling the pages' messages since the tick before, not in total)
const COUNTS = ['players', 'msgs', 'msgsMs', 'fires', 'sent', 'bytes', 'backlogKB', 'crowd', 'cars', 'every'] as const;
export type Count = typeof COUNTS[number];
// 2 minutes at 30 ticks a second: ~300 kB
const KEEP = 3600;
// the GC pauses kept (a busy host collects young objects many times a second)
const GCS = 2000;
const GC_KINDS: Record<number, string> = { 1: 'minor', 2: 'major', 4: 'incremental', 8: 'weak', 16: 'all' };

export class Recorder {
  private readonly t = new Float64Array(KEEP);
  private readonly total = new Float32Array(KEEP);
  private readonly parts = Object.fromEntries(PARTS.map((p) => [p, new Float32Array(KEEP)])) as Record<TickPart | HostPart, Float32Array>;
  private readonly counts = Object.fromEntries(COUNTS.map((c) => [c, new Float32Array(KEEP)])) as Record<Count, Float32Array>;
  private n = 0;
  private i = 0;
  private t0 = 0;
  private last = 0;
  // the messages since the last tick began
  private msgs = 0;
  private msgsMs = 0;
  private fires = 0;
  private readonly gcs: { t: number; ms: number; kind: string }[] = [];
  private readonly gc = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      this.gcs.push({ t: e.startTime, ms: e.duration, kind: GC_KINDS[(e as { detail?: { kind?: number } }).detail?.kind ?? 0] ?? '?' });
      if (this.gcs.length > GCS) this.gcs.shift();
    }
  });
  constructor() { this.gc.observe({ entryTypes: ['gc'] }); }

  /** a page's message handled in ms (fire: it fired) */
  message(ms: number, fire: boolean) { this.msgs++; this.msgsMs += ms; if (fire) this.fires++; }

  /** a tick begins at t0 (performance.now) */
  begin(t0: number) {
    const i = this.i = this.n % KEEP;
    this.n++;
    this.t0 = this.last = t0;
    this.t[i] = t0;
    for (const p of PARTS) this.parts[p][i] = 0;
    for (const c of COUNTS) this.counts[c][i] = 0;
    this.counts.msgs[i] = this.msgs; this.counts.msgsMs[i] = this.msgsMs; this.counts.fires[i] = this.fires;
    this.msgs = 0; this.msgsMs = 0; this.fires = 0;
  }

  /** the part done now (its time: since the part before ended, or the tick began) */
  readonly lap = (part: TickPart | HostPart) => {
    const now = performance.now();
    this.parts[part][this.i] += now - this.last;
    this.last = now;
  };

  /** the tick done, with what it counted */
  end(counts: Partial<Record<Count, number>>) {
    this.total[this.i] = performance.now() - this.t0;
    for (const [c, v] of Object.entries(counts)) this.counts[c as Count][this.i] = v;
  }

  /** the ticks kept, oldest first, as columns (t: ms since the first; step: a tick's ms), and the GC pauses in them */
  ticks() {
    const len = Math.min(this.n, KEEP), from = this.n - len;
    const col = (a: Float32Array | Float64Array, d = 100) => Array.from({ length: len }, (_, k) => Math.round(a[(from + k) % KEEP] * d) / d);
    const first = len ? this.t[from % KEEP] : 0;
    return {
      step: 1000 * STEP,
      ticks: { t: col(this.t.map((v) => v - first)), total: col(this.total),
        ...Object.fromEntries(PARTS.map((p) => [p, col(this.parts[p])])), ...Object.fromEntries(COUNTS.map((c) => [c, col(this.counts[c])])) },
      gc: this.gcs.filter((g) => g.t >= first).map((g) => ({ t: Math.round(g.t - first), ms: Math.round(g.ms * 100) / 100, kind: g.kind })),
    };
  }

  /** average and peak tick stats over the last ~1 s (called only on ping) */
  summary(actors: number): HostStats {
    const len = Math.min(this.n, 30), from = this.n - len;
    if (!len) return { tick: 0, max: 0, npcs: 0, traffic: 0, snap: 0, kbps: 0, actors };
    let total = 0, max = 0, npcs = 0, traffic = 0, snap = 0, bytes = 0;
    for (let k = 0; k < len; k++) {
      const i = (from + k) % KEEP;
      const t = this.total[i];
      total += t;
      if (t > max) max = t;
      npcs += this.parts.npcs[i];
      traffic += this.parts.traffic[i];
      snap += this.parts.snapshots[i];
      bytes += this.counts.bytes[i];
    }
    const r1 = (v: number) => Math.round((v / len) * 10) / 10;
    return {
      tick: r1(total),
      max: Math.round(max * 10) / 10,
      npcs: r1(npcs),
      traffic: r1(traffic),
      snap: r1(snap),
      kbps: Math.round((bytes * 8) / (len * STEP * 1000)),
      actors,
    };
  }

  close() { this.gc.disconnect(); }
}
