// The host's start config (docs/adr/0009-layers-and-owners.md: host/ is the only place that reads a URL or a clock):
// what a host starts its world with (host/sim-host.ts hostSim), read from a query string (the page's URL: the page's
// thread reads its own, the worker the one the page hands it in its init) and the host's clock. A client learns what
// came of it from its session (the time of day and its player: its snapshots), never sends it.
//   ?seed=        the traffic's seed (else a new one each start)
//   ?spawners=0   no spawners (a tool measuring the host's tick or bytes)
//   ?loot=        how much lies about to be found (sim/loot.ts: 1 the usual, 0 none)
//   ?lifephys=0   no traffic bodies near edits (the drive still loads the road physics); ?lpnear=, ?lpmax=: their
//                 reach and number
//   ?date=MM-DD, ?hour=   the world's day and hour at the start (else today, at its golden hour: sim/sun.ts)
//   ?active=      the radius (m) of the street life round each player (else sim/road-net.ts ACTIVE_R)
//   ?interest=    the radius (m) round each player in which they are sent the agents, crafts, bodies on foot and
//                 events, one for all (else by kind: sim/server/interest.ts radii)
//   ?every=       a network host sends every Nth tick's snapshot (else every one: host/ws.ts)
//   ?edits=1      the players may edit the world's voxels (a page's own host: a browser gate's blasts; a network host
//                 takes its own setting, never its query's)
import type { PhysicsOptions } from '../sim/contract/worker';
import type { TimeOfDay } from '../sim/contract/snapshot';
import type { SpawnerPlace } from '../sim/spawners';
import { dayOfDate, goldenHour } from '../sim/sun';

export interface HostStart {
  seed: number;
  /** the road physics loaded at once, in the background (a page's host: always; the page's port defers its code until
   * the page is idle, host/browser.ts) */
  eager: boolean;
  physics: PhysicsOptions;
  time: TimeOfDay;
  activeR?: number;
  interest?: number;
  every?: number;
  /** none: no spawners (without: sim/spawners.ts SPAWNERS) */
  spawners?: readonly SpawnerPlace[];
  /** the density of what lies about (without: host/sim-host.ts's) */
  loot?: number;
  edits?: boolean;
}

const positive = (v: number | undefined) => (v !== undefined && v > 0 ? v : undefined);

/** the start config of query (a URL's search) at now */
export function hostStart(query: string | URLSearchParams, now = new Date(), random = Math.random): HostStart {
  const qs = typeof query === 'string' ? new URLSearchParams(query) : query;
  const n = (k: string) => (qs.get(k) !== null ? +qs.get(k)! : undefined);
  const year = now.getFullYear(), md = qs.get('date')?.split('-').map(Number);
  const day = md ? dayOfDate(year, md[0] - 1, md[1]) : dayOfDate(year, now.getMonth(), now.getDate());
  return {
    seed: n('seed') ?? (random() * 2 ** 32) >>> 0,
    eager: true,
    physics: { bodies: qs.get('lifephys') !== '0', near: n('lpnear'), maxBodies: n('lpmax') },
    time: { day, hour: qs.get('hour') ? +qs.get('hour')! : goldenHour(day, year) },
    activeR: positive(n('active')), interest: positive(n('interest')), every: positive(n('every')),
    ...(qs.get('spawners') === '0' ? { spawners: [] } : {}),
    ...(qs.get('edits') === '1' ? { edits: true } : {}),
    ...(n('loot') !== undefined && n('loot')! >= 0 ? { loot: n('loot') } : {}),
  };
}
