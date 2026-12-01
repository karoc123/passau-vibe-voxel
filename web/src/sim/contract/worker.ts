// The contract between the world sim and its clients (docs/adr/0009-layers-and-owners.md, the contract layer): the
// messages between the page (client/sim-worker-link.ts WorkerLink) and the sim in a Web Worker (host/sim.worker.ts),
// and the road physics' options a host starts with (host/start.ts HostStart). Types only (tools/core-deps.mjs R5).
import type { SimCommand } from './commands';
import type { Hello } from './hello';
import type { Snapshot } from './snapshot';

/** the road physics: bodies: traffic cars near edits become bodies (?lifephys=0: none; the drive still loads it);
 * near, maxBodies: their reach and number (?lpnear=, ?lpmax=); look: the bodies look ahead (default: yes;
 * tools/life-phys.mjs --no-look) */
export interface PhysicsOptions { bodies: boolean; near?: number; maxBodies?: number; look?: boolean }

export type ToWorker =
  // (base: where the data is; query: the page's URL's search, which the host reads its start config from:
  // host/start.ts hostStart)
  | { kind: 'init'; base: string; query: string }
  | { kind: 'commands'; commands: SimCommand[] }
  // (a network host's first message from a page: the token of the last hello it had from that host, to come back as
  // its player; null: a new player. A first message of another kind is a new player too)
  | { kind: 'join'; token: string | null }
  // (a network host answers at once with a pong of the same t: the page's round trip; the page's own worker gets none)
  | { kind: 'ping'; t: number }
  // (the page hidden, or shown again: hidden, its player's vehicle hands off and it is sent no snapshots, its own
  // worker's world waits; shown, the next snapshot is the present's)
  | { kind: 'away'; away: boolean };
/** the host's ticks of the last second (ms: mean, max; the NPCs' and the traffic's parts, the snapshots'), what it sent
 * (kbps), and the NPCs it runs: the profiler's read-out (perf.ts) */
export interface HostStats { tick: number; max: number; npcs: number; traffic: number; snap: number; kbps: number; actors: number }

export type FromWorker =
  | { kind: 'hello'; hello: Hello } // (first, once the session is connected: before ready and any snapshot)
  | { kind: 'ready' }
  // (one per tick, on the worker's own clock; ms: the tick's and the snapshot's time there)
  | { kind: 'snapshot'; snapshot: Snapshot; ms: number }
  | { kind: 'pong'; t: number; host?: HostStats };
