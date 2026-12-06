// The local server (ADR 0008): the world sim in a Web Worker, on its own clock. It loads the map and the traffic
// itself, owns the world's model (world/model.ts: its files and edits; this thread's module is the world's), its ground and water and
// the road physics, and runs a SimServer with the start config it reads from the page's URL, with one session: the
// page's player. It ticks every STEP whether or not the page draws, and posts the session's snapshot after each tick
// (with the edits since the last, for the page's own world model); the page's commands are taken as they come and
// applied at the start of the next tick. While the page is hidden (away) the world waits: a game left in a background
// tab neither runs on without its player nor spends a phone's battery; shown again, it goes on from where it was.
// The messages:
//   in:  init { base, query }; commands { commands }; away { away }
//   out: hello (before anything else; the page refuses a host that differs); ready; snapshot { snapshot, ms }
// greet, handle and step are exported: the Node tools drive them without a clock; the WebSocket host (host/ws.ts)
// shares the clock and the handler.
import { browserPorts, fetchJson, modelAt } from './browser';
import { hostSim } from './sim-host';
import { hostStart } from './start';
import type { FromWorker, ToWorker } from '../sim/contract/worker';
import type { Session } from '../sim/server/sim-server';
import type { BoatData } from '../sim/boat-traffic';
import type { StandsFile } from '../sim/stands-file';
import { STEP } from '../sim/road-net';
import { Overload } from './overload';
import { unpackTraffic } from '../sim/traffic-pack';
import type { TrafficData } from '../sim/types';
import { query } from '../world/query';
import { dataUrl, HOST_FILES } from '../core/data-contract';
import type { Meta } from '../core/meta';

/** how the worker answers (a Web Worker: its postMessage; a tool: a list) */
export type Post = (m: FromWorker) => void;

// at most this many ticks caught up at once; further behind, the time is dropped (the world slows, it never races to
// catch up and starves the page of snapshots)
const CATCH_UP = 3;

// (only as a Web Worker: in Node, the tools import the functions alone)
const scope = typeof self !== 'undefined' && typeof (self as { importScripts?: unknown }).importScripts === 'function'
  ? self as unknown as { postMessage(m: FromWorker): void; onmessage: ((e: MessageEvent<ToWorker>) => void) | null } : null;
let session: Session | null = null;
const early: ToWorker[] = [];
// the world's tick once it is loaded; the clock's stop while it runs
let run: (() => void) | null = null, stop: (() => void) | null = null, away = false;
// (started afresh on coming back: the time hidden is not caught up)
function ticking() {
  const on = !!run && !away;
  if (on && !stop) stop = clock(run!);
  else if (!on && stop) { stop(); stop = null; }
}

if (scope) {
  const post: Post = (m) => scope.postMessage(m);
  scope.onmessage = (e: MessageEvent<ToWorker>) => {
    const m = e.data;
    if (m.kind === 'init') { void init(m, post); return; }
    if (m.kind === 'away') { away = m.away; if (away) session?.handsOff(); ticking(); return; }
    if (!session) { early.push(m); return; }
    handle(session, m);
  };
}

async function init(m: Extract<ToWorker, { kind: 'init' }>, post: Post) {
  // (a build without stands.json: the host finds them itself)
  const [meta, raw, stands] = await Promise.all([fetchJson<Meta>(dataUrl(HOST_FILES.meta, m.base)), fetchJson<TrafficData>(dataUrl(HOST_FILES.traffic, m.base)),
    fetchJson<StandsFile>(dataUrl(HOST_FILES.stands, m.base)).catch(() => null)]);
  const model = modelAt(meta.tiles.N, m.base), world = query(meta, model);
  const boats = fetchJson<BoatData>(dataUrl(HOST_FILES.boats, m.base));
  const rails = Promise.all([fetchJson<{ ways: number[][] }>(dataUrl(HOST_FILES.streets, m.base)).catch(() => ({ ways: [] })),
    fetchJson<{ lines: number[][] }>(dataUrl(HOST_FILES.lines, m.base)).catch(() => ({ lines: [] }))]).then(([streets, lines]) => ({ streets, lines }));
  const server = hostSim({ meta, traffic: unpackTraffic(raw), boats, stands, rails }, browserPorts(model), { ...hostStart(m.query), world });
  server.trackEdits();
  server.onDispose(world.dispose);
  const s = session = server.connect();
  greet(s, post);
  post({ kind: 'ready' });
  for (const q of early.splice(0)) handle(s, q);
  // (the page's own host sends to no one else: of the overload's steps only the crowd's)
  const load = new Overload(server.sim.traffic, 1, Math.round(1 / STEP), STEP * 1000);
  run = () => load.tick(step(s, post));
  ticking();
}

/** the host's clock: tick() each STEP when it is due (a timer to the next one), until the stop it returns */
export function clock(tick: () => void) {
  const ms = STEP * 1000;
  let next = performance.now() + ms, timer = setTimeout(due, ms);
  function due() {
    const now = performance.now();
    for (let n = 0; next <= now && n < CATCH_UP; n++, next += ms) tick();
    if (next <= now) next = now + ms;
    timer = setTimeout(due, next - performance.now());
  }
  return () => clearTimeout(timer);
}

/** what the page is told first when its session connects: the session's hello (the page compares it with its own) */
export function greet(s: Session, post: Post) { post({ kind: 'hello', hello: s.hello }); }

/** one message from the page to session s: its commands, for the next tick */
export function handle(s: Session, m: ToWorker) {
  if (m.kind === 'commands') for (const c of m.commands) s.send(c);
}

/** one tick of the world, then the session's snapshot posted with the time both took (returned) */
export function step(s: Session, post: Post) {
  const t0 = performance.now();
  s.server.update(STEP);
  const snapshot = s.snapshot(), ms = performance.now() - t0;
  post({ kind: 'snapshot', snapshot, ms });
  return ms;
}
