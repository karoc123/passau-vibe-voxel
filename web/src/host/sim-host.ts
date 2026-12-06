// The one host (docs/adr/0009-layers-and-owners.md): the world sim made and wired as a
// server would, the same for the Web Worker (host/sim.worker.ts), the Node tools and a
// Node server (host/node.ts). The WorldSim (sim/world-sim.ts) with its road physics' loader (Rapier, the tiles through
// the host's world model), its crafts' world (the same model, the clock), its ground and water, the river boats'
// timetable, and the world's edits: set up here (world/edits.ts initWorldEdits), each one told to the sim's agents
// (its box; the road physics loaded on the first unless asked not to) and to its NPCs' grids, a view of the model.
// Its options are the host's (a page's: host/start.ts hostStart, from its URL). The host connects the page's session,
// its player named by the server (SimServer.connect); the page holds only the client
// (client/sim-client.ts SimClient). The data comes in loaded and everything outside is a port (HostPorts: the node
// files, the clock, the log, the road physics' code): no fetch, no clock, no console here (tools/core-deps.mjs), so the
// wiring that ships is the one host-smoke runs in Node. No three.js, no DOM.
import { checkBuild } from '../core/data-contract';
import { frameOf } from '../core/layers';
import { paletteMask, RULES, semanticTable } from '../core/semantics';
import { initWorldEdits } from '../world/edits';
import type { WorldModel } from '../world/model';
import { scratchWorld } from '../world/query';
import type { BoatData } from '../sim/boat-traffic';
import { readStands, type StandsFile } from '../sim/stands-file';
import type { WaterColumns } from '../sim/river';
import { SimServer } from '../sim/server/sim-server';
import { radii } from '../sim/server/interest';
import { ACTIVE_R } from '../sim/road-net';
import { SPAWNERS, type SpawnerPlace } from '../sim/spawners';
import type { Ground } from '../sim/traffic';
import type { Tuning } from '../sim/tuning';
import type { VoxelRay } from '../sim/weapons/weapon';
import type { TrafficData } from '../sim/types';
import { WorldSim } from '../sim/world-sim';
import { Ways } from '../sim/ways';
import { railsFrom, setRails } from '../sim/rails';
import type { RailWorld } from '../sim/train-traffic';
import type { Meta } from '../core/meta';
import type { PhysicsOptions } from '../sim/contract/worker';
import type { TimeOfDay } from '../sim/contract/snapshot';

/** the world's data, loaded by the platform (the page and the worker: fetched; host/node.ts: read from disk) */
export interface HostData {
  meta: Meta;
  /** traffic.json, unpacked (sim/traffic-pack.ts) */
  traffic: TrafficData;
  /** the river boats' timetable (boats.json): given at once, or as it comes (the page's fetch: set when it is in) */
  boats?: BoatData | Promise<BoatData> | null;
  /** the stands the data build found (stands.json; none, or of another build: found as players come near) */
  stands?: StandsFile | null;
  /** streets.json and lines.json: what the skateboards grind (as boats: at once or as they come; none: no rails) */
  rails?: RailData | Promise<RailData> | null;
}

interface RailData { streets: { ways: number[][] }; lines: { lines: number[][] } }

/** the road physics' code (physics/rapier/life-phys.ts: Rapier; the page's own chunk, loaded when first wanted) */
type LifePhysicsModule = typeof import('../physics/rapier/life-phys');

/** what the host reads of the world outside it (host/browser.ts: the page's and the worker's; host/node.ts: files) */
export interface HostPorts {
  /** the world's model (its node files and edits) */
  model: WorldModel;
  /** the clock, ms (the crafts' collisions' budget) */
  now: () => number;
  /** what went wrong where (a load failed, an unknown mode, a build without its identity) */
  log: (what: string, error?: unknown) => void;
  /** the road physics' code */
  physicsLoader: () => Promise<LifePhysicsModule>;
}

export interface HostOptions {
  /** the traffic's seed (without: the traffic's default, sim/traffic.ts DEFAULT_SEED) */
  seed?: number;
  /** what the agents stand on and the boats float on (the viewer: the streamer's World; the worker: world/query.ts query) */
  world: (Ground & WaterColumns & VoxelRay) | null;
  /** the road physics (sim/contract/worker.ts PhysicsOptions) */
  physics: PhysicsOptions;
  /** the world's time of day and day of the year at the start (without: the sim's default; later a mode's, on a
   * player's setTime request) */
  time?: TimeOfDay;
  /** the road physics loaded at once, in the background (the page's host: always, host/start.ts); without, when first
   * wanted: a car's seat asked for (refused while it loads: WorldSim enterSeat) or an edit with bodies */
  eager?: boolean;
  /** the players may edit the world's voxels (a tool's: no page sends an edit) */
  edits?: boolean;
  /** the radius (m) of the street life round each player (?active=; without: sim/road-net.ts ACTIVE_R) */
  activeR?: number;
  /** the radius (m) round each player in which they are sent all the world's things (?interest=; without: by kind,
   * sim/server/interest.ts radii) */
  interest?: number;
  /** vehicles placed for the taking round the players (sim/stands.ts; without: true) */
  stands?: boolean;
  /** the density of what is found lying about round the players (sim/loot.ts; without: 1, 0 none) */
  loot?: number;
  /** the spawners (?spawners=0: none; without: sim/spawners.ts SPAWNERS). A tool that measures goes without, so its numbers stay
   * comparable */
  spawners?: readonly SpawnerPlace[];
  /** the world's tuning (without: the default; a tool's own numbers, its stands' times shortened) */
  tuning?: Tuning;
}

/** the world sim and its server (sim/server/sim-server.ts: the commands, the snapshots; dispose: the host's listener on
 * the world's edits removed, the road physics let go: WorldSim.dispose) */
export function hostSim(data: HostData, ports: HostPorts, opts: HostOptions) {
  // the build: one this code reads, or none said (core/data-contract.ts: a wrong formatVersion throws)
  const build = checkBuild(data.meta, (w) => ports.log(w));
  const { meta } = data, N = meta.tiles.N, model = ports.model, level = meta.tiles.levels.find((l) => l.s === 1)!;
  const sim = new WorldSim(data.traffic, { seed: opts.seed, loadPhysics: (tuning) => loadLifePhysics(meta, tuning, opts.physics, ports),
    crafts: { meta, model, now: ports.now }, activeR: opts.activeR,
    stands: opts.stands ?? true, standSpots: readStands(data.stands, build?.buildId), tuning: opts.tuning, spawners: opts.spawners ?? SPAWNERS, edits: opts.edits, loot: opts.loot ?? 1 });
  sim.setWorld(opts.world, opts.world, opts.world);
  if (opts.time) sim.setTime(opts.time.hour, opts.time.day);
  // (the world's edits: through the one model; the ways asked again where they changed them, which the agents read
  // (over a gap they fall, before a block they stop), the cars near them bodies, what rests near them woken, the
  // NPCs' ways over them searched again; a node freed is its file again)
  const frame = frameOf(meta), T = sim.traffic, world = opts.world;
  initWorldEdits({ model, frame, nx: level.nx, ny: level.ny, water: paletteMask(semanticTable(meta.palette), RULES.water) });
  const walls = world && 'blocked' in world ? world as RailWorld : null;
  const ways = T.ways = T.trains.ways = new Ways(T.roads, T.peds, T.trains.tracks, frame, () => walls);
  T.trains.world = walls;
  const detach = [model.attach({
    name: 'ways',
    update: (c) => {
      ways.update(c);
      for (const [tx, ty, node] of c.nodes) sim.edited(node && c.box ? c.box : [tx * N, ty * N, tx * N + N, ty * N + N], !node);
      if (c.nodes.some(([, , node]) => node) && opts.physics.bodies) sim.loadPhysics().catch(() => {});
    },
    digest: () => ways.digest(),
    scratch: () => ways.scratch(model, scratchWorld(meta, model)),
  }), model.attach({
    name: 'npc-grids',
    update: (c) => { for (const [tx, ty, node] of c.nodes) sim.npcs.edited(node && c.box ? c.box : [tx * N, ty * N, tx * N + N, ty * N + N]); },
    digest: () => sim.npcs.grids(),
    scratch: () => sim.npcs.grids(scratchWorld(meta, model)),
  })];
  if (opts.eager) sim.loadPhysics().catch(() => {});
  const rails = data.rails;
  if (rails instanceof Promise) rails.then((r) => setRails(meta, railsFrom(r.streets, r.lines))).catch((e) => ports.log('rails', e));
  else if (rails) setRails(meta, railsFrom(rails.streets, rails.lines));
  const boats = data.boats;
  if (boats instanceof Promise) boats.then((bd) => sim.setBoats(bd)).catch((e) => ports.log('boats', e));
  else if (boats) sim.setBoats(boats);
  // (the build goes into the hello each session is told: SimServer.hello; the edits' nodes made ready in the world's
  // model: SimServer's default EditTiles; the listener and the road physics gone with the server, SimServer.dispose)
  const server = new SimServer(sim, build);
  server.interest = radii(opts.activeR ?? ACTIVE_R, opts.interest);
  server.onDispose(() => { for (const d of detach) d(); sim.dispose(); });
  return server;
}

// The road physics (the shared Rapier world), loaded by WorldSim.loadPhysics: at the host's start (eager), else on the
// first edit or the first car's seat asked for
async function loadLifePhysics(meta: Meta, tuning: Tuning, opts: HostOptions['physics'], ports: HostPorts) {
  try {
    const { LifePhysics, DEFAULTS } = await ports.physicsLoader();
    return await LifePhysics.load(meta, {
      near: opts.bodies ? opts.near ?? DEFAULTS.near : 0, maxBodies: opts.maxBodies ?? DEFAULTS.maxBodies,
      ...(opts.look !== undefined ? { look: opts.look } : {}),
    }, { model: ports.model }, tuning.ride);
  } catch (error) { ports.log('road physics', error); throw error; }
}
