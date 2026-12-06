// The street traffic as a world sim: headless (no three.js, no DOM, no camera: tools/core-deps.mjs), on a fixed tick
// (STEP), drawing from a seeded random number generator, so a server could run it and two runs from one seed are the
// same. view/life.ts (StreetLife) is its presentation: it draws what is here, between the last two ticks.
//
// Live streets on the real OSM networks (scripts/traffic.py): fixed-time signals; cars with the Intelligent Driver
// Model per lane, turn lanes, OSM turn restrictions and junction "box" locks; people on footpaths, waiting for green
// at signalled crossings. Density follows the hour. Every car of the city is here: out of the players' circles as a leg
// (the roster below), in them as an agent, the same car either way. Near player edits some cars are physical bodies (`bodies`:
// physics/rapier/life-phys.ts, stepped in the tick); over a gap the edits left cars and people fall, before what
// blocks the way they stop (`ways`: sim/ways.ts).
import { clamp, pushTo, rng, type Rng } from '../core/num';
import { BoatTraffic, type BoatData, type InTheWay } from './boat-traffic';
import type { WaterColumns } from './river';
import { fallStep, type FallWorld } from './far-fall';
import { TrainTraffic } from './train-traffic';
import { trafficType, VEHICLES } from './vehicles';
import { BUS_COLOUR, CAR_COLOURS, carsAt, Flow, PACE, type FlowCar } from './flow';
import { WRECK_COL } from './contract/agents';
import { at, cellKey, farFrom, landingLane, pt, Turn, turnOf, type Pt, type Viewer } from './path';
import { ACTIVE_CELL, ACTIVE_R, activeKey, BLEND, carAcc, IDM, SHIFT_MIN, shiftLen, stopShort, CAR_POP_R, laneOffset, PED_POP_R, PH_RIDE, PH_WALK, pedGreen, RoadNet, shiftOff, signalAt, STEP, turnRear, turnTime, type CarPose, type Ground } from './road-net';
import { craftAhead, WALKER_R, type Solid } from './solids';
import type { Agent, Car, Controller, PedEdge, Road, TrafficData } from './types';

export { STEP, type CarPose, type Ground } from './road-net';
import { MAX_BIKES, MAX_CARS, MAX_PEOPLE, type BodyDraw, type Person } from './contract/agents';
import type { Fallen } from './contract/events';
import type { VehicleId } from './contract/ids';
import type { RoadPose } from './contract/pose';
import { EditBoxes } from './edit-boxes';
import { BLOCKED as WAY_BLOCKED, GAP, type Ways } from './ways';

const BOX_IN = 7, BOX_OUT = 9;
// Where a car on road e is out of the junction behind it: BOX_OUT m on, but on a short road short of where it stands
// waiting for the junction ahead (IDM's gap before that box's line). Standing in both boxes, cars on the two lanes of
// a short road between two junctions each held the other's box and locked them for minutes (map 6400,2735).
const boxOut = (e: Road) => Math.min(BOX_OUT, e.L - BOX_IN - IDM.s0 - 0.5);
// a stop line this near a road's start is the junction behind's: a car stood at it would stand in that box
const inBox = (e: Road) => !!e.sig && e.sig.s < boxOut(e) + IDM.s0;
// a focus moved more than its circle's radius over this at once (or is new): its circle is filled anew at once, near
// it too (not in sight of the other players)
const JUMP_F = 0.5;
// a focus moved this far (m) from where its circle was placed: the circles are placed anew
const MOVE_R = 120;
const SHIRTS = ['#c8553d', '#3d6fa8', '#e8e3d6', '#2f2f33', '#7a9a5b', '#d9a441', '#8b5fa8', '#5a8fa3', '#b03a48', '#f0f0f0', '#45505c', '#c97f5d'];
const SOFT = ['spatial', 'box-busy', 'no-room-exit', 'hold-at-line', 'next-edge-car'];
// What one player's circle may hold at most: above what the busiest circle of the map wants at its peak hour at
// 900 m, more than a circle of 350 m holds (so a player alone is never cut), well under the meshes' caps (MAX_CARS, ...), which bound all players
// together; more players than those fit get thinner streets each (populate), never more agents.
const BUDGET = { cars: 700, peds: 800, bikes: 80 };
// The cars out of the traffic (parked, wrecks: detachCar) kept by place, so parking in one square never takes away
// another player's car elsewhere: of more than PARKED in one ACTIVE_CELL cell the oldest goes once CAR_POP_R from
// every viewer. PARKED_MAX bounds them all for the host's tick (eight for each of sixteen players spread out); over
// it the fullest cell gives up its oldest, in sight or not. The stands' cars standing untouched (sim/stands.ts) are
// apart, under STANDING_MAX (four for each of sixteen players): a stand never takes a player's parked car's room, nor
// they a stand's.
const PARKED = 8, PARKED_MAX = 128, STANDING_MAX = 64;
// people scared (a zombie near, a blow): they run (m/s; on a bike) away from it for PANIC s, over a red light too; one
// put down off a motorbike stands on the nearest footway within OFF_BIKE m
const RUN = 5.2, RUN_BIKE = 7.5, PANIC = 8, OFF_BIKE = 30;
// Player edits: what they did to the ways is the world model's ways view (sim/ways.ts), so nothing here looks at the
// voxels. A person on a metre over a gap falls (dropped: drawn falling, view/life.ts); a car there falls too: its body
// if it has one (life-phys.ts), else it is put out of the traffic where it is and its ground asked for (loose: a
// wreck's body). Neither brakes for a gap (owner). What blocks the way is stood before like a craft, BLOCK_AHEAD m
// ahead at most; a person turns round TURN_BACK m short of it. Nothing comes into being on a way an edit broke.
const BLOCK_AHEAD = 40, TURN_BACK = 1.5;
// a walker this far (m) across a car's line (its half width, the walker's, a little room) is in its way
const WALKER_LAT = 0.9 + WALKER_R + 0.3;
// Something standing in a car's way (a craft, a player on foot, a car out of the traffic) is got past: after PASS_WAIT s
// still behind it the car drives beside it where the road has room (up to PASS_EDGE m beyond its outer lanes' middles,
// the oncoming lanes too) and nothing comes; with no room it turns round after TURN_WAIT s, with room but never clear
// after GIVE_UP s (a way with none back, or a road too narrow for its turn: it leaves once out of sight). Its way is
// then avoided by the routes for BLOCKED s, so the queue behind it does not grow.
const PASS_WAIT = 1.5, PASS_EDGE = 1.2, TURN_WAIT = 4, GIVE_UP = 15, BLOCKED = 30;
// how far on a car that got past needs, at speed, to be back in its lane (kept free by those coming the other way)
const PASS_BACK = 8;
// what of a craft in a car's way craftAhead tells besides how far
const AHEAD = { ext: 0, need: 0 };
// a lane change at speed takes about as long as a driver's (a few seconds of road), not the steepest shift
const LC_S = 1.5;
// A car turns round within the road: its body at most TURN_EDGE m beyond the outer lanes' middles (half a lane and a
// verge; else up onto the pavement, as a longer car does on a narrow street), on as wide a circle as fits (TURN_R m)
const TURN_EDGE = [3, 4.5], TURN_R = [6, 5, 4.5, 4, 3.5, 3];
// how far across from its lane a car turned round clears those queued in it (two half widths and a little)
const TURN_CLEAR = 2.1;
// The roster: every car of the city is the traffic's, one author for what every player sees of it far and near. Out of
// every circle a car is a leg: on at its road's pace (PACE), LEG_GAP m behind the one ahead in its lane, onto the next
// road chosen as an agent's is, entering spaced behind the last one in on its lane there; in a circle the same car (id,
// look, place) is an agent. Cars come and go only to keep the hour's count (the flow's: sim/flow.ts): born BIRTH_R m
// from every viewer where they can (else CAR_POP_R: a small map), gone at a road's end out of sight; one held up
// GIVE_UP s (a lane on full, rubble ahead) is gone once out of sight too. BIRTHS tries a tick.
// A promoted car meets the full sim's spacing at the ring and may brake once there (3 px tall at 350 m); if that shows,
// legs get the signals' phases (a pure function of time). The roster is city-wide state, about 13 events a tick; if
// its cost ever shows, only the cells near players stay live and the rest is refilled from the hour's counts.
const LEG_GAP = 3, BIRTH_R = 1500, BIRTHS = 6, COUNT_SLACK = 8;
/** how far (m) a car goes on along its road before it is placed again for what is sent (placeOf): HOLD's slack
 * there (sim/server/interest.ts), and the exact place of thousands of legs a tick cost the host most of its snapshots */
const PLACE_EVERY = 10;
/** every how many ticks a leg looks again for the car ahead of it and what blocks its lane (stepLegs) */
const LEG_LOOK = 8;
/** how many numbers a leg has in Traffic.legPlaces */
export const LEG_PLACES = 5;
const mm = (v: number) => Math.round(v * 1000) / 1000 + 0, cm = (v: number) => Math.round(v * 100) / 100 + 0;

export const DEFAULT_SEED = 1;

/** a person fallen out of the crowd as the events name it (struck, dropped: contract/events.ts): by id, with what its
 * fall is drawn with */
export const fallen = (p: Person): Fallen => ({ person: p.id, col: p.col, bike: !!p.bike });

// Physical bodies for some cars (physics/rapier/life-phys.ts): tick() in the traffic's tick, after the cars moved (it
// may slow a car whose body is held up: its ghost waits); owns(c): c has a body; pose(c, a, under): the presentation's
// (view/life.ts, which keeps it): the pose drawn between the last two ticks (a: 0 at the last but one, 1 at the last),
// where its body is, else under (its kinematic pose; for a parked car, where it was drawn last).
export interface TrafficBodies {
  beforeTick?(traffic: Traffic): void;
  tick(dt: number, traffic: Traffic): void;
  owns(c: Car): boolean;
  controlled?(c: Car): boolean;
  /** the drawn pose of car c (a: between the last two ticks; under: what it is drawn at without a body, the path's
   * pose for a car in the traffic, the last drawn otherwise): under itself, or a pose of its own (read it, copy it) */
  pose(c: Car, a: number, under: RoadPose): RoadPose;
  /** what pose(c, a) draws from, for a client's copy of the traffic (client/sim-client.ts TrafficMirror); null: nothing (its path's pose) */
  drawState?(c: Car): BodyDraw | null;
}

/** an upright box (m): its foot's middle, heading, size across (x), up (y) and along (z) */
export interface WallBox { readonly id: string; readonly x: number; readonly y: number; readonly z: number; readonly heading: number;
  readonly size: { readonly x: number; readonly y: number; readonly z: number } }

// (a car's body as drawn, BodyDraw: contract/agents.ts; drawn by sim/body-pose.ts)

export type Density = { cars: number; peds: number; bikes: number };

/** a player's view as the traffic takes it: who (kept from frame to frame), the middle of their circle, where they see
 * from (without: the focus, on the ground) */
export interface Focus { id: unknown; focus: { x: number; z: number }; viewer?: Viewer }

// One player's circle: its middle, its viewer, the ways it owns (those in no earlier player's circle: overlapping
// circles are counted once) with the weights to pick them by, its agents counted and wanted this tick; warm: to be
// filled at once (new, or jumped)
interface Region {
  x: number; z: number; viewer: Viewer; warm: boolean;
  roadAct: number[]; laneKm: number;
  pedAct: number[]; pedW: number[]; pedKm: number; bikeAct: number[]; bikeW: number[]; bikeKm: number;
  cars: number; people: number; riders: number; targetCars: number;
}

export class Traffic {
  // the roads, footways and signals, and where on them the agents are drawn (shared with the client's mirror)
  readonly net: RoadNet;
  // the hour's cars on every road (the roster's count and its first places); its density: the hour's, before any
  // overload cut
  private readonly flow: Flow;
  private flowDensity = 1;
  private readonly flowCar: FlowCar = { lane: 0, s: 0, bus: false, col: '' };
  get ground() { return this.net.ground; }
  set ground(g: Ground | null) { this.net.ground = g; }
  // the world's water columns the boats float on (sim/river.ts; world.ts World); null: none, at a fixed top
  water: WaterColumns | null = null;
  // the entities players follow or control (sim/world-sim.ts WorldSim: follow, enterSeat), by id: kept in the sim
  // wherever they are (not removed out of the circle, trimmed, dropped into a hole or knocked down)
  readonly held = { car: new Set<number>(), person: new Set<number>() };
  bodies: TrafficBodies | null = null;
  /** the ways as the edits left them (the host's view of its world model; none: every way carried) */
  ways: Ways | null = null;
  readonly roads: Road[];
  readonly peds: PedEdge[];
  readonly ctrls: Controller[];
  // the signal heads ([x, z, ground, rotation, controller, axis]: drawn by view/life.ts, their lights from signal())
  readonly heads: NonNullable<TrafficData['heads']>;
  readonly trains: TrainTraffic;
  private boatTraffic: BoatTraffic | null = null;
  /** whether something the river's vessels give way to is in a vessel's way (WorldSim's: the crafts) */
  inTheWay: InTheWay = () => false;
  /** the players on foot, where their walks are this tick (WorldSim's): a car stops for one in its way as for a car */
  walkers: readonly { x: number; y: number; z: number }[] = [];
  /** the crafts' boxes this tick (WorldSim's, sim/solids.ts craftSolids): a car stops for one in its way as for a car */
  crafts: readonly Solid[] = [];
  /** the things the road physics' cars meet as walls it does not move (WorldSim's: the crafts with a shape), upright
   * boxes on their foot */
  walls: () => Iterable<WallBox> = () => [];
  readonly cars: Car[] = [];
  /** the roster's cars out of every circle (legs: in their roads' lane lists as the agents are, moved by stepLegs) */
  readonly legs: Car[] = [];
  /** the legs' places as of their last step, by their index in legs, LEG_PLACES numbers each: x, z (placeOf), id,
   * their road's limit (m/s; negative: on another road than a tick before), vAt, for what is sent
   * (sim/server/interest.ts); of tick legPlacesTick (another: stale) */
  legPlaces = new Float64Array(0);
  legPlacesTick = -1;
  // whether the roster has its first fill; how many cars the hour wants city-wide; the legs falling (their speed down)
  private filled = false;
  private want = 0;
  private readonly falling = new Map<Car, number>();
  readonly detachedCars: Car[] = [];
  // those of them whose ground was edited and whose body has not fallen for it yet (a car at rest is a pose, or a fixed
  // body: neither looks under itself, so an edit is the one moment it is asked to; kept here until the road physics is
  // in and its colliders round the car are built)
  readonly loose = new Set<Car>();
  /** the stands' cars standing untouched (parkAgain standing): neither counted nor trimmed as parked ones; one taken
   * is let go of here and is parked from then on */
  readonly standing = new Set<Car>();
  people: Person[] = [];
  riders: Person[] = [];
  // the people fallen into a hole and knocked down (by a driven car: life-phys.ts) in the ticks since the world sim
  // last took them (WorldSim.update: its events)
  dropped: ({ tick: number } & Fallen)[] = [];
  struck: ({ tick: number; pose: RoadPose; vx: number; vz: number; by: number } & Fallen)[] = [];
  tickNumber = 0;
  // the boxes edited (map metres [x0, z0, x1, z1), a metre round): the cars near one are bodies (life-phys.ts)
  readonly editBoxes = new EditBoxes();
  day = 180;
  /** the share of the hour's people and riders wanted (1: all): a host over its tick thins its crowd first */
  crowd = 1;
  /** the share of the hour's cars wanted (1: all): a host still over its tick with its crowd thinned thins its cars;
   * those over it leave at a road's end out of sight (never one followed or a body in play; one driven is not in cars) */
  carShare = 1;
  t = 0;
  // the time since the last tick (s, under STEP): how far between the last two ticks to draw; kept by whoever runs the
  // ticks (sim/world-sim.ts WorldSim.update; update here for a traffic run alone)
  acc = 0;
  private readonly rand: Rng;
  private readonly outs = new Map<number, number[]>();
  private readonly ins = new Map<number, number[]>();
  private readonly padj = new Map<number, [number, number][]>();
  private readonly restr = new Map<string, { to: number; type: string }[]>();
  private readonly box = new Map<number, Set<Car>>();
  // each road's way back (the other direction of its way; -1: one-way), found on first need
  private backOf: Int32Array | null = null;
  // until when each road is avoided by the routes (something standing in it turned a car round)
  private readonly blockedUntil: Float64Array;
  // whether this tick starts a half second (what is looked at less often than every tick)
  private half = false;
  // whether every leg looks again for what is ahead of it on its next step (an edit changed the ways: stepLegs)
  private lookAll = false;
  // the players' circles, in the order of the views given (an agent's region: the owner of its way), and by id
  private regions: Region[] = [];
  private regionOf = new Map<unknown, Region>();
  // where the players see from (their cameras): agents come and go only far from all of them
  private viewers: Viewer[] = [];
  // the viewers of the circles not being filled at once (populate)
  private settled: Viewer[] = [];
  // the ways' owners (an index into regions; -1: in no circle), and whether they are in one
  private roadOwner = new Int32Array(0);
  private pedOwner = new Int32Array(0);
  private roadOn: boolean[] = [];
  private pedOn: boolean[] = [];
  // the roads and footways by ACTIVE_CELL m cell of their ends and middle, for setActive (built on its first call)
  private wayGrid: { roads: Map<number, number[]>; peds: Map<number, number[]> } | null = null;
  private carGrid = new Map<number, Car[]>();
  // the cars turning round this tick, each with the stretch its turn sweeps (s on its road, and on its way it came by)
  private turning: Car[] = [];
  private readonly zones = new Map<Car, { R: number; lo: number; hi: number; e: number; elo: number; ehi: number }>();
  private readonly sweeps = new Map<string, { ulo: number; uhi: number; vlo: number; vhi: number }>();
  private idSeq = 1;
  // the people's and riders' ids (apart from the cars', whose ids pick their type: trafficType)
  private personSeq = 1;
  // scratch points
  private readonly tmp = pt();
  private readonly sP = pt();
  private readonly sF = pt();
  private readonly sC = pt();
  private readonly pA = pt();
  private readonly pB = pt();
  private readonly wP = pt();
  private readonly gapPose: CarPose = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  // the people running scared: till when, and their pace before
  private readonly panic = new Map<Person, { until: number; v: number }>();

  /** activeR: the radius (m) of each player's circle */
  constructor(data: TrafficData, private readonly seed = DEFAULT_SEED, readonly activeR = ACTIVE_R) {
    this.rand = rng(seed);
    this.trains = new TrainTraffic(data.trains ?? []);
    this.net = new RoadNet(data);
    this.flow = new Flow(this.net.roads);
    ({ roads: this.roads, peds: this.peds, ctrls: this.ctrls, heads: this.heads } = this.net);
    this.roads.forEach((e, i) => { pushTo(this.outs, e.a, i); pushTo(this.ins, e.b, i); });
    this.peds.forEach((e, i) => { pushTo(this.padj, e.a, [i, 0]); pushTo(this.padj, e.b, [i, 1]); });
    for (const [fr, via, to, type] of data.restr ?? []) pushTo(this.restr, `${fr}:${via}`, { to, type });
    this.blockedUntil = new Float64Array(this.roads.length);
  }

  get boats() { return this.boatTraffic; }

  setBoats(data: BoatData) {
    this.boatTraffic = new BoatTraffic(data, (this.seed >>> 0) - DEFAULT_SEED);
  }

  private pick(w: number[], sum = w.reduce((a, b) => a + b, 0)) {
    let r = this.rand() * sum;
    for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i; }
    return w.length - 1;
  }
  private anyOf<T>(a: T[]) { return a[(this.rand() * a.length) | 0]; }

  // The ticks due after dt s (at most 0.1 s of them), for a traffic run alone (the world sim runs its own: frame,
  // tick). focus: the middle of what is simulated (the active circle: what is looked at); viewer: where it is seen from (the
  // camera; by default the focus, on the ground), what agents come and go far from.
  update(dt: number, hour: number, focus: { x: number; z: number }, viewer: Viewer = focus) {
    const density = this.frame(hour, [{ id: 0, focus, viewer }]);
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) { this.tick(density, hour); this.acc -= STEP; }
  }

  /** a frame's own part, before its ticks: the active circles round the players' foci, their viewers, the hour's
   * density (what the frame's ticks populate to); a circle new or jumped is filled at once. No views: no one looks
   * (the circles and the viewers kept where they were) */
  frame(hour: number, views: readonly Focus[]): Density {
    if (!this.filled) this.fill(hour);
    if (views.length) {
      let place = views.length !== this.regions.length;
      const jump = (this.activeR * JUMP_F) ** 2;
      const next = views.map(({ id, focus: f, viewer }, i) => {
        let r = this.regionOf.get(id);
        const d2 = r ? (r.x - f.x) ** 2 + (r.z - f.z) ** 2 : Infinity, v: Viewer = viewer ?? f;
        r ??= { x: f.x, z: f.z, viewer: v, warm: true, roadAct: [], laneKm: 0, pedAct: [], pedW: [],
          pedKm: 0, bikeAct: [], bikeW: [], bikeKm: 0, cars: 0, people: 0, riders: 0, targetCars: 0 };
        r.viewer = { x: v.x, z: v.z, y: v.y };
        if (d2 > jump) r.warm = true;
        if (d2 > MOVE_R * MOVE_R || this.regions[i] !== r) place = true;
        return [r, f] as const;
      });
      this.viewers = next.map(([r]) => r.viewer);
      if (place) {
        for (const [r, f] of next) { r.x = f.x; r.z = f.z; }
        this.regionOf = new Map(views.map((v, i) => [v.id, next[i][0]]));
        this.setActive(next.map(([r]) => r));
      }
    }
    const hh = ((hour % 24) + 24) % 24;
    const bell = (c: number, w: number) => Math.exp(-(((hh - c) / w) ** 2));
    const density = {
      cars: (this.flowDensity = carsAt(hour)) * this.carShare,
      peds: Math.min(1, 0.08 + 0.4 * bell(8.5, 1.8) + 0.85 * bell(16, 4.5) + 0.25 * bell(21, 2)) * this.crowd,
      // the counters' day: the commute to work and home, a lunch hump, little at night; a fifth of July's in January
      bikes: (0.03 + 0.85 * bell(8, 1.4) + 1.0 * bell(17, 2.0) + 0.35 * bell(13, 3))
        * (0.2 + 0.4 * (1 - Math.cos(2 * Math.PI * (this.day - 15) / 365))) * this.crowd,
    };
    if (this.regions.some((r) => r.warm)) this.populate(density); // (drawn this frame)
    return density;
  }

  /** one tick (STEP s) at the frame's density and hour */
  tick(density: Density, hour: number) { this.step(STEP, density, hour); }

  // a signal's state now: green, amber, red
  signal(ctrl: number, axis: number) { return signalAt(this.ctrls[ctrl], this.t, axis); }

  // ------------------------------------------------------------------ the areas around the players
  // Only circles round the foci are simulated: a car on a road in one is an agent, out of all a leg (the roster); people
  // left outside are removed. A way in several circles is the first's: what overlaps is counted once.
  // (the ways looked at are those with an end or the middle in the cells a circle touches, not all of the map's)
  private setActive(regions: Region[]) {
    const R = this.activeR, probes = (e: { p: number[][] }) => [e.p[0], e.p[e.p.length >> 1], e.p[e.p.length - 1]];
    const C = ACTIVE_CELL, key = activeKey;
    if (!this.wayGrid) {
      const index = (ways: { p: number[][] }[]) => {
        const g = new Map<number, number[]>();
        ways.forEach((e, i) => { for (const k of new Set(probes(e).map((q) => key(Math.floor(q[0] / C), Math.floor(q[1] / C))))) pushTo(g, k, i); });
        return g;
      };
      this.wayGrid = { roads: index(this.roads), peds: index(this.peds) };
      this.roadOwner = new Int32Array(this.roads.length);
      this.pedOwner = new Int32Array(this.peds.length);
    }
    this.roadOwner.fill(-1);
    this.pedOwner.fill(-1);
    const claim = (g: Map<number, number[]>, ways: { p: number[][] }[], owner: Int32Array, f: number, x: number, z: number) => {
      const out: number[] = [];
      const near = (e: { p: number[][] }) => probes(e).some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < R * R);
      for (let cy = Math.floor((z - R) / C); cy <= Math.floor((z + R) / C); cy++)
        for (let cx = Math.floor((x - R) / C); cx <= Math.floor((x + R) / C); cx++)
          for (const i of g.get(key(cx, cy)) ?? []) if (owner[i] < 0 && near(ways[i])) { owner[i] = f; out.push(i); }
      return out.sort((a, b) => a - b);
    };
    regions.forEach((r, f) => {
      r.roadAct = claim(this.wayGrid!.roads, this.roads, this.roadOwner, f, r.x, r.z);
      r.pedAct = claim(this.wayGrid!.peds, this.peds, this.pedOwner, f, r.x, r.z);
    });
    this.roadOn = Array.from(this.roadOwner, (o) => o >= 0);
    this.pedOn = Array.from(this.pedOwner, (o) => o >= 0);
    for (const r of regions) {
      r.laneKm = r.roadAct.reduce((a, i) => a + this.roads[i].L * this.roads[i].lanes, 0) / 1000;
      r.pedW = r.pedAct.map((i) => this.peds[i].L * this.peds[i].w);
      r.pedKm = r.pedAct.reduce((a, i) => a + this.peds[i].L, 0) / 1000;
      r.bikeAct = r.pedAct.filter((i) => this.peds[i].bk);
      r.bikeW = r.bikeAct.map((i) => this.peds[i].L * this.peds[i].bk!);
      r.bikeKm = r.bikeW.reduce((a, w) => a + w, 0) / 1000;
    }
    this.regions = regions;
    this.riders = this.riders.filter((p) => this.pedOn[p.e]);
    // (one turning round, out beside something or with a body in play is a leg at its next road)
    const out = new Set(this.cars.filter((c) => !this.roadOn[c.e] && !this.held.car.has(c.id) && !c.turn && !c.pass && !this.bodies?.owns(c)));
    for (const c of out) { this.toLeg(c); this.legs.push(c); }
    if (out.size) this.cars.splice(0, this.cars.length, ...this.cars.filter((c) => !out.has(c)));
    const into = new Set(this.legs.filter((c) => this.roadOn[c.e]));
    if (into.size) {
      this.legs.splice(0, this.legs.length, ...this.legs.filter((c) => !into.has(c)));
      for (const c of into) this.cars.push(c);
    }
    this.people = this.people.filter((p) => this.pedOn[p.e] || this.held.person.has(p.id));
  }


  // ------------------------------------------------------------------ spawning
  // is (x, y) at height z at least r m from every viewer (where an agent may come or go)?
  private far(x: number, y: number, z: number, r: number, viewers = this.viewers) {
    for (const v of viewers) if (!farFrom(v, x, y, z, r)) return false;
    return true;
  }

  // may an agent of region r appear at (x, y, z)? Out of every player's sight; while r is filled at once, out of sight
  // of the players whose circles are not (r's own player has just arrived: theirs fills at once)
  private mayAppear(r: Region, x: number, y: number, z: number, R: number) {
    return this.far(x, y, z, R, r.warm ? this.settled : this.viewers);
  }

  // ------------------------------------------------------------------ the roster
  // a car of id on road ei in lane at s, at the road's pace, its look k's (in the road's lane list: whose it is, the
  // agents' or the legs', is the caller's)
  private newCar(id: number, ei: number, lane: number, s: number, k: { bus: boolean; vt?: VehicleId; col: string }): Car {
    const e = this.roads[ei];
    const car: Car = {
      kind: 'car', id, e: ei, lane, s, v: e.v * PACE, len: k.bus ? 12 : VEHICLES[k.vt ?? 'car'].len, bus: k.bus, prev: -1, prevOff: 0, next: -1,
      v0f: 0.85 + this.rand() * 0.25, col: k.col,
      off: laneOffset(e, lane), brake: 0, wait: 0, ghost: 0, ds: 0, dOff: 0, why: 'free', by: null,
      boxNode: -1, boxFrom: -1, boxTo: -1, boxLane: 0, boxT: 0, boxTurn: 0, block: null,
      geo: { px: 0, py: 0, cx: 0, cy: 0, z: 0, fx: 0, fy: 0 },
      // every optional field set from birth: one shape for thousands of cars, else each read of one is slow (megamorphic)
      vt: k.vt && k.vt !== 'car' ? k.vt : undefined, prev2: undefined, prev2Off: undefined, next2: undefined, lcTo: undefined,
      stand: null, pass: undefined, ignore: undefined, ignoreT: undefined, shift: undefined, turn: undefined, px: 0, pz: 0, ps: 0, pe: -1,
      legLead: undefined, legCap: Infinity, vAt: 0,
    };
    this.setNext(car, this.chooseNext(e));
    e.lists[lane].push(car);
    return car;
  }

  // the roster's first fill: the hour's flow cars of every road at the overload's share (none on a way an edit broke),
  // before any circle is placed (setActive makes those in one agents)
  private fill(hour: number) {
    this.filled = true;
    const d = carsAt(hour) * this.carShare;
    for (let i = 0; i < this.roads.length; i++) {
      if (this.ways?.roadBroken(i)) continue;
      const e = this.roads[i];
      for (let j = 0, n = this.flow.count(i, d); j < n; j++) {
        const f = this.flow.car(i, j, n, this.t, this.flowCar);
        if (f.s < (f.bus ? 12 : VEHICLES[f.vt ?? 'car'].len) || !this.laneGapOK(e, f.lane, f.s, null)) continue;
        this.legs.push(this.newCar(this.idSeq++, i, f.lane, f.s, f));
      }
    }
  }

  // as many cars as the hour wants: one born a try on a road picked by its flow weight, out of sight (BIRTH_R, the
  // tick's last try CAR_POP_R), where its lane has room; an agent at once on a road in a circle
  private keepCount() {
    this.want = Math.round(this.flow.total * this.flowDensity * this.carShare);
    let n = this.cars.length + this.legs.length;
    for (let k = 0; k < BIRTHS && n < this.want; k++) {
      const ei = this.flow.pick(this.rand()), e = this.roads[ei];
      if (e.L < 20 || this.ways?.roadBroken(ei)) continue;
      const lane = (this.rand() * e.lanes) | 0, s = 10 + this.rand() * (e.L - 20), P = at(e, s, 0, this.tmp);
      if (!this.far(P.x, P.y, P.z, k < BIRTHS - 1 ? BIRTH_R : CAR_POP_R) || !this.laneGapOK(e, lane, s, null)) continue;
      const id = this.idSeq++, bus = e.c >= 2 && this.rand() < 0.06, vt = bus ? undefined : trafficType(id);
      const c = this.newCar(id, ei, lane, s, { bus, vt, col: bus ? BUS_COLOUR : this.anyOf(CAR_COLOURS) });
      (this.roadOn[ei] ? this.cars : this.legs).push(c);
      // (born between two legs: the one behind looks again for what is ahead of it, see stepLegs)
      for (const o of e.lists[lane]) o.legLead = undefined;
      n++;
    }
  }

  // an agent made a leg where it is (its lane the one it was moving into)
  private toLeg(c: Car) {
    this.boxLeave(c);
    // (whatever it did as an agent since a session last looked at it, that session looks again: sim/server/interest.ts)
    c.legLead = undefined; c.vAt = this.tickNumber;
    if (c.lcTo !== undefined) {
      const l = this.roads[c.e].lists;
      l[c.lane].splice(l[c.lane].indexOf(c), 1);
      l[c.lcTo].push(c);
      c.lane = c.lcTo;
      c.lcTo = undefined;
    }
    Object.assign(c, { block: null, by: null, why: 'free', wait: 0, ghost: 0, stand: null, ignore: undefined });
  }

  /** where car c is on the map for what is sent (c.px, c.pz), placed again only once it is on another road or
   * PLACE_EVERY m on along it; true: on another road than at its last place (a tick before, placed every tick) */
  placeOf(c: Car): boolean {
    if (c.pe === c.e && Math.abs(c.ps! - c.s) <= PLACE_EVERY) return false;
    const P = at(this.roads[c.e], c.s, 0, this.tmp), turned = c.pe !== c.e;
    c.px = P.x; c.pz = P.y; c.pe = c.e; c.ps = c.s;
    return turned;
  }

  // a leg out of its road's lane list
  private dropLeg(c: Car) {
    const l = this.roads[c.e].lists[c.lane];
    l.splice(l.indexOf(c), 1);
  }

  // The legs on by dt: each at its road's pace, short of the one ahead and of what blocks its lane (sim/ways.ts); past
  // its road's end onto the next (legOn), an agent there if that road is in a circle. Which car is ahead and where its
  // lane is blocked is looked for only every LEG_LOOK-th tick of a leg (by its id), on its first step, on a road it is
  // new on and after an edit: those scans cost the host most of a tick with thousands of legs, while each tick's step
  // stays exact against what was found (where it is now), so no leg runs into another nor through a block
  private stepLegs(dt: number) {
    const W = this.ways?.any ? this.ways : null, gone = new Set<Car>(), into = new Set<Car>(), step = PACE * dt;
    const phase = this.tickNumber % LEG_LOOK, all = this.lookAll;
    this.lookAll = false;
    // (the legs kept, placed as they go: a pass over them all for what is sent cost as much again)
    if (this.legPlaces.length < LEG_PLACES * this.legs.length) this.legPlaces = new Float64Array(2 * LEG_PLACES * this.legs.length + 64);
    const out = this.legPlaces;
    let kept = 0;
    for (const c of this.legs) {
      const e = this.roads[c.e], s0 = c.s, e0 = c.e, v0 = c.v, look = all || c.legLead === undefined || c.id % LEG_LOOK === phase;
      if (look) {
        const lane = e.lists[c.lane];
        let lead: Car | null = null, end = Infinity;
        for (let i = 0; i < lane.length; i++) {
          const o = lane[i];
          if (o !== c && (o.s > s0 || (o.s === s0 && o.id < c.id)) && o.s - o.len < end) { lead = o; end = o.s - o.len; }
        }
        // (one further on than it could go before it looks again is none: what is ahead goes on, never back)
        const reach = s0 + e.v * step * LEG_LOOK;
        c.legLead = lead && end - LEG_GAP <= reach ? lead : null;
        const k = W ? W.ahead(W.laneLine(c.e, c.lane), s0, reach + 1, WAY_BLOCKED) : NaN;
        c.legCap = Number.isNaN(k) ? Infinity : k - 0.5;
      }
      let s = Math.min(s0 + e.v * step, c.legCap!);
      const L = c.legLead;
      if (L && L.e === c.e && L.lane === c.lane) s = Math.min(s, L.s - L.len - LEG_GAP);
      c.s = Math.max(s, s0);
      let promoted = false;
      if (c.s > e.L) {
        const r = this.legOn(c, e, c.s - e.L);
        if (r === 'gone') { gone.add(c); continue; }
        if (r === 'on') { c.legLead = undefined; if (this.roadOn[c.e]) { into.add(c); promoted = true; } }
      }
      c.ds = c.e === e0 ? c.s - s0 : c.s + e.L - s0;
      c.v = c.ds / dt;
      if (c.v !== v0) c.vAt = this.tickNumber;
      c.wait = c.ds < 0.01 ? c.wait + dt : 0;
      if (look && c.wait > GIVE_UP && !this.held.car.has(c.id)) {
        const P = at(this.roads[c.e], c.s, c.off, this.tmp);
        if (this.far(P.x, P.y, P.z, CAR_POP_R)) { this.dropLeg(c); gone.add(c); into.delete(c); continue; }
      }
      if (promoted) continue;
      // (the limit negative for one on another road: every page looks at it now, sim/server/interest.ts carLook)
      const turned = this.placeOf(c);
      const o = kept * LEG_PLACES;
      out[o] = c.px!; out[o + 1] = c.pz!; out[o + 2] = c.id; out[o + 3] = turned ? -this.roads[c.e].v : e.v; out[o + 4] = c.vAt!;
      kept++;
    }
    this.legPlacesTick = this.tickNumber;
    if (gone.size || into.size) this.legs.splice(0, this.legs.length, ...this.legs.filter((c) => !gone.has(c) && !into.has(c)));
    for (const c of into) this.cars.push(c);
  }

  // A leg past the end of road e by over m: onto its next road, spaced behind the last one in on its lane there ('on'),
  // gone at the end out of sight with no road on or more cars than the hour wants ('gone'), else held at the line
  private legOn(c: Car, e: Road, over: number): 'on' | 'gone' | 'held' {
    const P = at(e, e.L, c.off, this.tmp), out = this.far(P.x, P.y, P.z, CAR_POP_R) && !this.held.car.has(c.id);
    if (out && (c.next < 0 || this.cars.length + this.legs.length > this.want + COUNT_SLACK)) { this.dropLeg(c); return 'gone'; }
    if (c.next >= 0) {
      const n = this.roads[c.next], lane = landingLane(turnOf(e, n), c.lane, n.lanes);
      let s = over;
      for (const o of n.lists[lane]) s = Math.min(s, o.s - o.len - LEG_GAP);
      if (s >= 0) {
        this.dropLeg(c);
        const h = c.shift, n2 = c.next2 ?? -1;
        Object.assign(c, { prev2: c.prev, prev2Off: c.prevOff, prev: e.i, prevOff: h ? mm(shiftOff(h, e.L)) : c.off, e: n.i, lane, s,
          off: laneOffset(n, lane), shift: undefined });
        n.lists[lane].push(c);
        this.setNext(c, n2 >= 0 ? n2 : this.chooseNext(n));
        return 'on';
      }
    }
    c.s = e.L - 0.01;
    return 'held';
  }

  // a leg over a gap: out of the roster where it is, falling (stepFalls)
  private fall(c: Car) {
    const q = this.carPose(c, c.s, c.off, this.gapPose);
    this.dropLeg(c);
    this.legs.splice(this.legs.indexOf(c), 1);
    Object.assign(c, { detachedPose: { x: q.x, y: q.y, z: q.z, h: q.h, pitch: q.pitch, roll: 0 }, shift: undefined });
    this.detachedCars.push(c);
    this.falling.set(c, 0);
  }

  // the legs falling on by dt: along their heading at their speed, down onto the first solid under them, where they lie
  // as wrecks (one given a body meanwhile, life-phys.ts, or taken out of the world: its own)
  private stepFalls(dt: number) {
    // (the host's ground is its world: its walls stop a fall's way on too)
    const G = this.ground as FallWorld | null;
    for (const [c, vy] of this.falling) {
      const p = c.detachedPose;
      if (!p || this.bodies?.owns(c) || !this.detachedCars.includes(c)) { this.falling.delete(c); continue; }
      const f = { x: p.x, y: p.y, z: p.z, h: p.h, v: c.v, vy }, down = fallStep(f, dt, G);
      Object.assign(p, { x: f.x, y: f.y, z: f.z });
      c.v = f.v;
      if (!down) { p.pitch = Math.atan2(f.vy, Math.max(c.v, 1)); this.falling.set(c, f.vy); continue; }
      p.pitch = 0;
      Object.assign(c, { v: 0, brake: 1, col: WRECK_COL });
      this.falling.delete(c);
      this.trimParked();
    }
  }

  private spawnPed(r: Region) {
    const ei = r.pedAct[this.pick(r.pedW)], e = this.peds[ei], s = this.rand() * e.L;
    if (this.ways?.pedBroken(ei)) return false;
    const P = at(e, s, 0, this.tmp);
    if (!this.mayAppear(r, P.x, P.y, P.z, PED_POP_R)) return false;
    this.people.push({ kind: 'person', id: this.personSeq++, e: ei, dir: this.rand() < 0.5 ? 1 : -1, s, v: 1.05 + this.rand() * 0.55,
      lat: 0.35 + this.rand() * 1.0, ph: this.rand() * 6.28, wait: false, col: this.anyOf(SHIRTS) });
    return true;
  }

  private spawnRider(r: Region) {
    const ei = r.bikeAct[this.pick(r.bikeW)], e = this.peds[ei];
    if (!e || !e.bk || this.ways?.pedBroken(ei)) return false;
    const s = this.rand() * e.L;
    const P = at(e, s, 0, this.tmp);
    if (!this.mayAppear(r, P.x, P.y, P.z, PED_POP_R)) return false;
    this.riders.push({ kind: 'person', id: this.personSeq++, e: ei, dir: this.rand() < 0.5 ? 1 : -1, s, v: 4 + this.rand() * 1.8,
      lat: 0.45 + this.rand() * 0.3, ph: this.rand() * 6.28, wait: false, bike: true, col: this.anyOf(SHIRTS) });
    return true;
  }

  // ------------------------------------------------------------------ routing

  private chooseNext(e: Road) {
    const all = this.outs.get(e.b) ?? [];
    let outs = all.filter((j) => { const o = this.roads[j]; return turnOf(e, o) !== Turn.Back && !(o.b === e.a && o.w === e.w); });
    for (const r of this.restr.get(`${e.w}:${e.b}`) ?? []) {
      if (r.type.startsWith('only_')) outs = outs.filter((j) => this.roads[j].w === r.to);
      else if (r.type.startsWith('no_')) outs = outs.filter((j) => this.roads[j].w !== r.to);
    }
    const open = outs.filter((j) => !(this.blockedUntil[j] > this.t));
    if (open.length) outs = open;
    // a dead end (nothing on but back): turn there rather than vanish
    if (!outs.length && all.length) outs = all;
    if (!outs.length) return -1;
    return outs[this.pick(outs.map((j) => { const o = this.roads[j]; return (turnOf(e, o) === Turn.Straight ? 4 : 1) * o.c * (o.L > 6 ? 1 : 0.3); }))];
  }

  // the road a car on e takes next, and (when that one is too short to blend across on its own) the one after it, chosen
  // now: carPoint blends into both before the car gets there
  private setNext(car: Car, next: number) {
    car.next = next;
    car.next2 = next >= 0 && this.roads[next].L < BLEND ? this.chooseNext(this.roads[next]) : -1;
  }

  private nextTurn(car: Car, e: Road) { return car.next >= 0 ? turnOf(e, this.roads[car.next]) : Turn.Straight; }

  private desiredLane(car: Car, e: Road) {
    if (car.next < 0 || e.lanes === 1) return car.lane;
    const t = this.nextTurn(car, e);
    return t === Turn.Left ? 0 : t === Turn.Right ? e.lanes - 1 : car.lane;
  }

  private laneGapOK(e: Road, lane: number, s: number, car: Car | null) {
    const myLen = car ? car.len : 4.6;
    if (e.lists[lane].some((o) => o !== car && o.s > s - myLen - 5 && o.s - o.len < s + 7)) return false;
    return !e.lists.some((l) => l.some((o) => o !== car && o.lcTo === lane && Math.abs(o.s - s) < 12));
  }

  private removeCar(c: Car) {
    const l = this.roads[c.e].lists[c.lane];
    l.splice(l.indexOf(c), 1);
    this.boxLeave(c);
  }

  // ------------------------------------------------------------------ junction box
  // May this car enter junction n now? Fine alongside: the same approach in lanes ordered like their turns, parallel
  // approaches, opposite flows that don't turn left; never two into the same road at once.
  private boxBlocker(car: Car, e: Road, n: number): Car | null {
    const myTurn = this.nextTurn(car, e);
    for (const h of this.box.get(n) ?? []) {
      if (h === car) continue;
      if (h.boxFrom === e.i) {
        const dl = car.lane - h.boxLane, dt = myTurn - h.boxTurn;
        if (dl === 0) continue;
        if (dl * dt < 0) return h;
        if (h.boxTo === car.next && car.next >= 0) {
          const lanes = this.roads[car.next].lanes;
          if (landingLane(myTurn, car.lane, lanes) === landingLane(h.boxTurn as Turn, h.boxLane, lanes)) return h;
        }
        continue;
      }
      if (h.boxTo === car.next && car.next >= 0) return h;
      const he = this.roads[h.boxFrom], dot = he.endD[0] * e.endD[0] + he.endD[1] * e.endD[1];
      if (dot > 0.75) continue;
      if (dot < -0.75 && myTurn !== Turn.Left && h.boxTurn !== Turn.Left) continue;
      return h;
    }
    return null;
  }

  private boxEnter(car: Car, e: Road, n: number) {
    Object.assign(car, { boxNode: n, boxFrom: e.i, boxTo: car.next, boxLane: car.lane, boxT: this.t, boxTurn: this.nextTurn(car, e) });
    const set = this.box.get(n) ?? new Set<Car>();
    this.box.set(n, set.add(car));
  }

  private boxLeave(car: Car) {
    if (car.boxNode >= 0) { this.box.get(car.boxNode)?.delete(car); car.boxNode = -1; }
  }

  // ------------------------------------------------------------------ what a car must keep its distance to
  private carObstacle(car: Car, e: Road): [number, number] {
    let gap = Infinity, lv = 0, why = 'free', by: Agent | null = null;
    const stop = (d: number, reason: string, who: Agent | null, speed = 0) => { if (d < gap) { gap = Math.max(d, 0.01); lv = speed; why = reason; by = who; } };
    // the nearest thing standing in the way stopped for: its middle, its reach along the car's line, the room it needs across
    let standGap = -1, sx = 0, sz = 0, sExt = 0, sNeed = 0;
    // (short of it by the road it takes to pull out beside it)
    // (not the one it is out beside, clear of it across the road: on a bend its line ahead would cut it)
    // (short: the room across it stops short for, when need is more than the road has: there is no getting past)
    const standStop = (d0: number, reason: string, x: number, z: number, ext: number, need: number, who: Agent | null = null, short = need) => {
      if (car.pass && this.besideClear(car, e, car.s + d0 + ext, x, z)) return;
      const d = stopShort(d0, short);
      if (d >= gap) return;
      stop(d, reason, who);
      standGap = gap; sx = x; sz = z; sExt = ext; sNeed = need;
    };
    const assertive = car.ghost > 0;
    const ig = car.ignore && (car.ignoreT ?? 0) > this.t ? car.ignore : null;
    const lead = (o: Car, g: number) => { if (!(o === ig && o.e !== car.e) && g < gap) { gap = g; lv = o.v; why = o.e === car.e ? 'leader' : 'next-edge-car'; by = o; } };
    for (const o of e.lists[car.lane]) if (o !== car && o.s > car.s) lead(o, o.s - o.len - car.s);
    for (let l = 0; l < e.lanes; l++) {
      if (l === car.lane) continue;
      for (const o of e.lists[l]) if (o.s > car.s && (o.lcTo === car.lane || car.lcTo === l)) lead(o, o.s - o.len - car.s);
    }
    const turn = this.nextTurn(car, e), nextRoad = car.next >= 0 ? this.roads[car.next] : null;
    const nextLane = nextRoad ? landingLane(turn, car.lane, nextRoad.lanes) : 0;
    if (nextRoad) for (let l = 0; l < nextRoad.lanes; l++) for (const o of nextRoad.lists[l]) {
      if ((l === nextLane || o.lcTo === nextLane) && o.s < 30) lead(o, e.L - car.s + o.s - o.len);
    }
    if (!nextRoad && e.L - car.s < 40 && !this.mayLeave(car, e)) stop(e.L - car.s - 0.5, 'dead-end', null);
    // a car turning round: kept out of the stretch it sweeps, on this road or the next
    for (const o of this.turning) {
      const z = this.zones.get(o);
      if (!z || o === car) continue;
      const k = z.R === e.i ? 0 : z.e === e.i ? 1 : z.R === nextRoad?.i ? 2 : z.e === nextRoad?.i ? 3 : -1;
      if (k < 0) continue;
      const lo = (k & 1 ? z.elo : z.lo) + (k > 1 ? e.L : 0), hi = (k & 1 ? z.ehi : z.hi) + (k > 1 ? e.L : 0);
      if (car.s < lo + 0.5 && car.s - car.len < hi) stop(lo - 1 - car.s, 'turning', o);
    }
    // (a stop line in the box behind, crossed into: obeyed at that box's line, below, or one controller's together)
    const sg = e.sig, nearJunction = nextRoad && car.boxNode !== e.b && e.L - car.s < BOX_IN + 15;
    const red = (s: NonNullable<Road['sig']>, d: number) => { const st = signalAt(this.ctrls[s.ctrl], this.t, s.axis); return st === 'R' || (st === 'Y' && d > (car.v * car.v) / (2 * IDM.b) + 1); };
    if (sg && car.s < sg.s + 0.3 && !(car.boxTo === e.i && inBox(e)) && red(sg, sg.s - car.s)) stop(sg.s - car.s, 'signal', null);
    if (nearJunction && inBox(nextRoad) && nextRoad.sig!.ctrl !== sg?.ctrl && red(nextRoad.sig!, e.L - BOX_IN - car.s)) stop(e.L - BOX_IN - car.s, 'signal', null);
    // only into the junction with room to clear it on the exit road: past its box, behind where the one there is in 2 s
    // (a queue crawling off a short road stops again with the next car in the box)
    if (nearJunction) {
      let room = Infinity, rb: Car | null = null;
      for (const o of nextRoad.lists[nextLane]) { const r = o.s - o.len + 2 * o.v; if (r < room) { room = r; rb = o; } }
      if (room < Math.max(car.len + 2, boxOut(nextRoad) + IDM.s0 + 0.5) && nextRoad.L > car.len + 4 && rb !== ig) stop(e.L - BOX_IN - car.s, 'no-room-exit', rb);
    }
    // a player on foot in the way (ahead within its width, at its height): stopped for, assertive or not; one higher
    // than a low car's roof is on a roof (its own: driven on with the walker on top) or a bridge
    const g = car.geo;
    for (const w of this.walkers) {
      if (w.y - g.z > 1.2 || g.z - w.y > 2) continue;
      const rx = w.x - g.px, ry = w.z - g.py, along = rx * g.fx + ry * g.fy;
      if (along > -1 && along < 40 && Math.abs(rx * g.fy - ry * g.fx) < WALKER_LAT) standStop(along - WALKER_R, 'walker', w.x, w.z, WALKER_R, WALKER_LAT);
    }
    // a craft in the way (its box's reach along the car's line and across it): stopped for alike
    for (const s of this.crafts) {
      const d0 = craftAhead(g, s, AHEAD);
      if (!Number.isNaN(d0)) standStop(d0, 'craft', s.x, s.z, AHEAD.ext, AHEAD.need);
    }
    // what the edits left in its lane (sim/ways.ts): stood before like a craft, got past where the lanes beside it are
    // clear there (the way back's too), else turned round from
    const W = this.ways;
    if (W?.any) {
      const blockAt = (r: Road, lane: number, s0: number, s1: number, base: number) => {
        const k = W.ahead(W.laneLine(r.i, lane), s0, s1, WAY_BLOCKED);
        if (Number.isNaN(k)) return false;
        const P = at(r, k, laneOffset(r, lane), this.wP), back = this.back(r);
        let open = false;
        for (let l = 0; l < r.lanes && !open; l++) if (l !== lane && W.at(W.laneLine(r.i, l), k) !== WAY_BLOCKED) open = true;
        if (back >= 0) for (let l = 0; l < this.roads[back].lanes && !open; l++) if (W.at(W.laneLine(back, l), this.roads[back].L - k) !== WAY_BLOCKED) open = true;
        const [lo, hi] = this.width(r);
        standStop(base + k - car.s - 0.5, 'blocked', P.x, P.y, 0.5, open ? 1.7 : hi - lo + 2, null, 1.7);
        return true;
      };
      if (!blockAt(e, car.lane, car.s, car.s + BLOCK_AHEAD, 0) && nextRoad && e.L - car.s < BLOCK_AHEAD)
        blockAt(nextRoad, nextLane, 0, BLOCK_AHEAD - (e.L - car.s), e.L);
    }
    // one coming the other way, out beside something on its way back across this car's line: waited for short of
    // where it will be past; so is one that stopped for something standing first and has waited to get past (the
    // earlier, else the one that waited longer), so that the way out beside it stays free (a car never gives way to one
    // that gives way); what that one stands for is kept as what this one stands for, to get past it in turn
    const bi = this.back(e);
    if (bi >= 0) for (const l of this.roads[bi].lists) for (const o of l) {
      if (e.L - o.s <= car.s) continue;
      if (o.pass) {
        if (Math.abs(o.pass.off + car.off) <= 2.1) stop(e.L - (o.pass.far + o.len + 2 + PASS_BACK) - car.s - 3, 'oncoming', null);
      } else if (o.stand && o.v < 0.5 && o.wait > PASS_WAIT && o.why !== 'oncoming' && !car.pass
        && (!car.stand || car.why === 'oncoming' || o.wait > car.wait || (o.wait === car.wait && o.id < car.id))) {
        const w = o.stand, along = (w.x - g.px) * g.fx + (w.z - g.py) * g.fy;
        if (along < 80 && Math.abs((w.x - g.px) * g.fy - (w.z - g.py) * g.fx) < w.need + 1.8)
          standStop(along - w.ext - o.len - 5 - PASS_BACK, 'oncoming', w.x, w.z, w.ext, w.need);
      }
    }
    const b = car.block;
    if (b && b.o.detachedPose) { // a car out of the traffic (parked, a wreck, driven): never pushed through
      // (got past with room to spare: a car with a body follows its line a little off it, and grazed a wreck at 0.15 m)
      const o = b.o.geo, cosd = Math.abs(o.fx * g.fx + o.fy * g.fy), sind = Math.sqrt(Math.max(0, 1 - cosd * cosd));
      standStop(b.gap, 'spatial', o.cx, o.cy, (b.o.len / 2) * cosd + 0.9 * sind, 1.25 + (b.o.len / 2) * sind + 0.9 * cosd, b.o);
    } else if (b && b.o !== ig) { // physical blocker; circular waits are broken after 6 s when the blocker is stuck too
      const align = b.o.geo.fx * car.geo.fx + b.o.geo.fy * car.geo.fy, sameDir = align > 0.7;
      if ((sameDir || !assertive) && !(car.wait > 6 && b.o.wait > 3 && !sameDir)) stop(b.gap, 'spatial', b.o, b.o.v * Math.max(0, align));
    }
    if (nearJunction && !assertive) {
      const blocker = this.boxBlocker(car, e, e.b);
      if (blocker && car.wait <= 10 && !(ig && blocker === ig)) stop(e.L - BOX_IN - car.s, 'box-busy', blocker);
    }
    car.why = assertive && why === 'free' ? 'assertive' : why;
    car.by = by;
    if (standGap === gap) Object.assign(car.stand ??= { x: 0, z: 0, ext: 0, need: 0 }, { x: sx, z: sz, ext: sExt, need: sNeed });
    // (held by one coming the other way, out beside it or back from it: what it stands behind is still there)
    else if (!(why === 'oncoming' || (why === 'spatial' && bi >= 0 && (by as Car | null)?.e === bi))) car.stand = null;
    return [gap, lv];
  }

  // Every waiting agent waits for one other (by), so cycles are cheap to find; in each, the one with the softest
  // reason ignores its blocker for a few seconds.
  private breakDeadlocks() {
    const rank = (a: Agent) => { const i = SOFT.indexOf(a.why); return i < 0 ? 99 : i; };
    const state = new Map<Agent, 1 | 2>();
    for (const a0 of this.cars) {
      if (state.has(a0)) continue;
      const path: Agent[] = [];
      let a: Agent | null = a0;
      while (a && !state.has(a) && a.v < 0.3 && a.by) { state.set(a, 1); path.push(a); a = a.by; }
      if (a && state.get(a) === 1) {
        let best: Agent | null = null;
        for (const m of path.slice(path.indexOf(a))) if (rank(m) < 99 && (!best || rank(m) < rank(best))) best = m;
        if (best) { best.ignore = best.by; best.ignoreT = this.t + 4; }
      }
      for (const p of path) state.set(p, 2);
    }
  }

  // ------------------------------------------------------------------ one tick
  private step(dt: number, density: Density, hour: number) {
    this.t += dt;
    this.net.clock = this.t;
    this.tickNumber++;
    this.bodies?.beforeTick?.(this);
    this.half = ((this.t / 0.5) | 0) !== (((this.t - dt) / 0.5) | 0);
    if (this.half) this.breakDeadlocks();
    this.populate(density);
    this.snapshot();
    this.keepCount();
    if (this.ways?.any) this.overGaps();
    this.stepCars(dt);
    this.stepLegs(dt);
    if (this.falling.size) this.stepFalls(dt);
    if (this.panic.size) this.calm();
    this.stepPeople(dt);
    this.stepRiders(dt);
    this.trains.tick(this.t, hour);
    this.bodies?.tick(dt, this);
    this.boatTraffic?.tick(this.t, hour, this.day, this.water, this.inTheWay);
  }

  // ------------------------------------------------------------------ player edits
  // Box (map metres [x0, z0, x1, z1)) was edited (world/edits.ts, through the world model), or, cleared,
  // is its files' again (the edit dropped): the edits meeting it are forgotten.
  edited(box: [number, number, number, number], cleared = false) {
    // (what blocks the legs' lanes changed: each looks again, stepLegs)
    this.lookAll = true;
    if (cleared) { this.editBoxes.clear(box); return; }
    this.editBoxes.add([box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1]);
    for (const c of this.detachedCars) {
      // (any of the ground under its length, whichever way it stands)
      const p = c.detachedPose!, r = c.len / 2 + 1;
      if (p.x > box[0] - r && p.x < box[2] + r && p.z > box[1] - r && p.z < box[3] + r) this.loose.add(c);
    }
  }

  /** the boxes edited, as edited() was told of them */
  get edits() { return this.editBoxes.all; }

  // the people and riders on a metre over a gap fall (out of the crowd: dropped, drawn falling), those before what
  // blocks their way turn round; the cars on one without a body are put out of the traffic there, to fall as wrecks
  private overGaps() {
    const W = this.ways!;
    const step = (list: Person[]) => list.filter((p) => {
      if (this.held.person.has(p.id)) return true;
      const e = this.peds[p.e], l = W.pedLineAt(p.e, p.bike || e.side === undefined ? p.lat * p.dir : p.lat * e.side);
      if (W.at(l, p.s) === GAP) { this.dropped.push({ tick: this.tickNumber, ...fallen(p) }); return false; }
      if (!Number.isNaN(W.ahead(l, p.s, p.s + TURN_BACK * p.dir, WAY_BLOCKED))) p.dir *= -1;
      return true;
    });
    this.people = step(this.people);
    this.riders = step(this.riders);
    for (const c of [...this.cars]) {
      // (its middle: a car half over the edge tips in only with a body, which needs none of this)
      if (this.bodies?.owns(c) || this.held.car.has(c.id) || W.at(W.laneLine(c.e, c.lane), c.s - c.len / 2) !== GAP) continue;
      const q = this.carPose(c, c.s, c.off, this.gapPose);
      if (this.detachCar(c, { x: q.x, y: q.y, z: q.z, h: q.h, pitch: q.pitch, roll: 0 })) this.loose.add(c);
    }
    for (const c of [...this.legs]) if (W.roadBroken(c.e) && W.at(W.laneLine(c.e, c.lane), c.s - c.len / 2) === GAP) this.fall(c);
  }

  // As many people and riders as the hour wants in each player's circle, a few more a tick out of sight (all at once
  // anywhere in a circle filled at once), and those over it out of sight gone; the cars a circle wants (the roster
  // brings them: its cars over it leave at a road's end, enterNext). Each circle wants at most BUDGET; all of them
  // together at most the caps, each cut alike (thinner streets for all, never more agents).
  private populate(density: Density) {
    this.trimParked();
    const R = this.regions;
    for (const r of R) { r.cars = 0; r.people = 0; r.riders = 0; }
    for (const c of this.cars) { const f = this.roadOwner[c.e]; if (f >= 0) R[f].cars++; }
    for (const p of this.people) { const f = this.pedOwner[p.e]; if (f >= 0) R[f].people++; }
    for (const p of this.riders) { const f = this.pedOwner[p.e]; if (f >= 0) R[f].riders++; }
    // at July's evening peak 5 riders a km per unit of weight: 10 a km along a main road (at 5 m/s), 5 on an ordinary
    // bike way
    const targets = (want: (r: Region) => number, budget: number, cap: number) => {
      const t = R.map((r) => Math.min(budget, Math.round(want(r)))), sum = t.reduce((a, b) => a + b, 0);
      return sum > cap ? t.map((n) => Math.floor(n * cap / sum)) : t;
    };
    const tCars = targets((r) => r.laneKm * 9 * density.cars, BUDGET.cars, MAX_CARS - PARKED_MAX - STANDING_MAX);
    const tPeds = targets((r) => r.pedKm * 24 * density.peds, BUDGET.peds, MAX_PEOPLE);
    const tBikes = targets((r) => r.bikeKm * 5 * density.bikes, BUDGET.bikes, MAX_BIKES);
    const n = (r: Region, k: number, target: number) => (r.warm ? 4 * target + 50 : k);
    this.settled = R.filter((r) => !r.warm).map((r) => r.viewer);
    R.forEach((r, f) => { r.targetCars = tCars[f]; });
    R.forEach((r, f) => { for (let k = 0, K = n(r, 40, tPeds[f]); k < K && r.people < tPeds[f]; k++) if (this.spawnPed(r)) r.people++; });
    R.forEach((r, f) => { for (let k = 0, K = n(r, 10, tBikes[f]); k < K && r.riders < tBikes[f]; k++) if (this.spawnRider(r)) r.riders++; });
    for (const r of R) r.warm = false;
    // (the person followed stays in the crowd)
    const over = (count: (r: Region) => number, t: number[]) => R.map((r, f) => count(r) - t[f]);
    const oRiders = over((r) => r.riders, tBikes), oPeople = over((r) => r.people, tPeds);
    if (oRiders.some((o) => o > 0)) this.riders = this.trim(this.riders, oRiders);
    if (oPeople.some((o) => o > 0)) this.people = this.trim(this.people, oPeople);
  }

  // where everything is at the start of the tick: cars in a grid, and who physically blocks whom
  private snapshot() {
    const G = 8;
    this.carGrid = new Map();
    this.turning = this.cars.filter((c) => c.turn);
    if (this.zones.size > this.turning.length) for (const c of [...this.zones.keys()]) if (!c.turn || !this.turning.includes(c)) this.zones.delete(c);
    for (const c of this.cars) {
      // (one moving across looks for what is in its way from where it is going)
      const e = this.roads[c.e], P = c.shift ? at(e, c.s, c.off, this.sP) : this.carPoint(c, c.s, this.sP);
      const F = c.shift ? at(e, c.s + 1, c.off, this.sF) : this.carPoint(c, c.s + 1, this.sF), C = this.carPoint(c, c.s - c.len / 2, this.sC);
      const l = Math.hypot(F.x - P.x, F.y - P.y) || 1, g = c.geo;
      g.px = P.x; g.py = P.y; g.cx = C.x; g.cy = C.y; g.z = P.z; g.fx = (F.x - P.x) / l; g.fy = (F.y - P.y) / l;
      c.block = null;
      pushTo(this.carGrid, cellKey(C.x, C.y, G), c);
    }
    for (const c of this.detachedCars) {
      const p = c.detachedPose!;
      const fx = Math.sin(p.h), fy = Math.cos(p.h), g = c.geo;
      g.px = p.x + fx * c.len / 2; g.py = p.z + fy * c.len / 2; g.cx = p.x; g.cy = p.z; g.z = p.y; g.fx = fx; g.fy = fy;
      pushTo(this.carGrid, cellKey(p.x, p.z, G), c);
    }
    for (const c of this.cars) {
      const g0 = c.geo, gx = (g0.px / G) | 0, gy = (g0.py / G) | 0;
      let best = Infinity, who: Car | null = null;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const o of this.carGrid.get((gx + i) * 100003 + (gy + j)) ?? []) {
        if (o === c || Math.abs(o.geo.z - g0.z) > 2) continue;
        const rx = o.geo.cx - g0.px, ry = o.geo.cy - g0.py;
        const along = rx * g0.fx + ry * g0.fy, lat = Math.abs(rx * g0.fy - ry * g0.fx);
        const cosd = Math.abs(o.geo.fx * g0.fx + o.geo.fy * g0.fy), sind = Math.sqrt(Math.max(0, 1 - cosd * cosd));
        const he = (o.len / 2) * cosd + 0.9 * sind, hl = (o.len / 2) * sind + 0.9 * cosd;
        if (lat < 0.95 + hl && along + he > 0.3 && along - he < 12 && along - he - 0.6 < best) { best = along - he - 0.6; who = o; }
      }
      if (who) c.block = { o: who, gap: best };
    }
    for (const c of this.cars) { // both block each other: whoever entered the junction first (else the lower id) goes
      const b = c.block;
      if (b && b.o.block?.o === c) {
        const pc = c.boxNode >= 0 ? c.boxT : Infinity, po = b.o.boxNode >= 0 ? b.o.boxT : Infinity;
        if (pc < po || (pc === po && c.id < b.o.id)) c.block = null;
      }
    }
  }

  private stepCars(dt: number) {
    const removed = new Set<Car>();
    for (const car of this.cars) {
      const e = this.roads[car.e], s0 = car.s, off0 = car.off, e0 = car.e;
      if (car.turn) {
        car.ds = 0; car.dOff = 0;
        if (this.t - car.turn[0] < turnTime(car.turn[1], car.turn[2], car.turn[3])) continue;
        car.turn = undefined;
        this.zones.delete(car);
        const to = laneOffset(e, car.lane);
        if (Math.abs(to - car.off) > 0.01) this.shift(car, to, shiftLen(to - car.off));
      }
      // (one behind a car pulling out to get past something follows it straight away, while there is room behind it;
      // one stopped on a road cars turned round on lately does not wait to turn round too)
      if (this.half && !car.pass && (car.wait > PASS_WAIT || (car.v < 3 && (car.by as Car | null)?.pass) || (car.v < 0.3 && this.blockedUntil[e.i] > this.t))) {
        const r = this.getPast(car, e);
        if (r === 'gone') { removed.add(car); continue; }
        if (r === 'turned') continue;
      }
      this.changeLane(car, e);
      let v0 = e.v * car.v0f;
      if (car.next >= 0 && e.L - car.s < 30 && this.nextTurn(car, e) !== Turn.Straight) v0 = Math.min(v0, this.nextTurn(car, e) === Turn.Right ? 4.5 : 6);
      const [gap, lv] = this.carObstacle(car, e);
      const acc = carAcc(car.v, v0, gap, lv);
      car.brake = acc < -0.8 || car.v < 0.3 ? 1 : 0;
      car.v = Math.max(0, car.v + acc * dt);
      // (creeping up to something standing is still waiting for it: one let go after giving way gets past it at once)
      car.wait = car.v < 0.3 ? car.wait + dt : car.stand && car.v < 3 ? car.wait : 0;
      // stuck too long for a soft reason: push through for a few metres (never through something standing, nor out
      // beside it; nor into a junction with no room past it: the queue there moves on, a car pushed in locked the box)
      if (car.ghost <= 0 && !car.pass && !car.stand && ((car.wait > 15 && SOFT.slice(0, 4).includes(car.why) && car.why !== 'no-room-exit') || (car.wait > 25 && SOFT.slice(4).includes(car.why)))) { car.ghost = 8; car.wait = 0; }
      if (car.ghost > 0) { car.ghost -= car.v * dt; if (car.v < 1.5 && gap > 3) car.v = 1.5; }
      car.s += car.v * dt;
      // past what it drove beside: back into its lane (before the end of its road or the road on, getPast); done once
      // its rear axle is. (Its way out kept till then: out of its lane it is drawn so on the roads either side too.)
      const p = car.pass;
      if (p && !p.back && car.s - car.len > p.far + 1) {
        const o = laneOffset(e, car.lane), n = this.onward(car, e);
        this.shift(car, o, Math.max(SHIFT_MIN * 0.5, Math.min(PASS_BACK, shiftLen(o - car.off), e.L + (n ? n.L : 0) - 0.5 - (car.len - 1.2) - car.s)));
        p.back = true;
      }
      if (car.shift && car.s - (car.len - 1.2) > car.shift[1] && (!p || p.back)) { car.shift = undefined; car.pass = undefined; }
      if (car.next >= 0 && car.boxNode !== e.b && e.L - car.s < Math.min(BOX_IN, e.L - (e.sig?.s ?? 0))) { this.boxLeave(car); this.boxEnter(car, e, e.b); }
      if (car.s > e.L) {
        const r = this.enterNext(car, e, s0);
        if (r === 'leg') { this.legs.push(car); car.ds = car.s + e.L - s0; car.dOff = 0; }
        if (r !== true) { removed.add(car); continue; }
      }
      if (car.boxNode >= 0 && car.e !== car.boxFrom && car.s > boxOut(this.roads[car.e])) this.boxLeave(car);
      car.ds = car.e === e0 ? car.s - s0 : car.s + e.L - s0;
      car.dOff = car.e === e0 ? car.off - off0 : 0;
    }
    if (removed.size) this.cars.splice(0, this.cars.length, ...this.cars.filter((c) => !removed.has(c)));
  }

  // A lane change is a shift (drawn as the car rolls on, never sideways at a standstill) over about LC_S s at its
  // speed, done before the road's end blend (so that the next road's lane is where it lands); it is in its new lane
  // once its rear axle is.
  private changeLane(car: Car, e: Road) {
    if (car.pass) return;
    if (car.lcTo !== undefined) {
      if (car.shift) return;
      const lst = e.lists[car.lane];
      lst.splice(lst.indexOf(car), 1);
      car.lane = car.lcTo; car.lcTo = undefined;
      e.lists[car.lane].push(car);
    }
    if (car.shift) return;
    const lo = laneOffset(e, car.lane);
    // (out of its lane otherwise, e.g. left so on a road too short to change lanes: back as it rolls)
    if (Math.abs(lo - car.off) > 0.01) { this.shift(car, lo, shiftLen(lo - car.off)); return; }
    car.off = lo;
    const want = this.desiredLane(car, e);
    if (want === car.lane || car.s <= 4) return;
    const step = want > car.lane ? 1 : -1, to = laneOffset(e, car.lane + step), wb = car.len - 1.2;
    const len = Math.min(Math.max(shiftLen(to - lo), LC_S * car.v), e.L - BLEND - wb - car.s);
    if (len >= shiftLen(to - lo) && this.laneGapOK(e, car.lane + step, car.s, car)) {
      car.lcTo = car.lane + step;
      this.shift(car, to, len);
    }
  }

  // ------------------------------------------------------------------ getting past something standing
  // the other direction of road e's way (its line the same, reversed: s there is e.L - s here, offsets mirrored)
  private back(e: Road) {
    if (!this.backOf) {
      const b = this.backOf = new Int32Array(this.roads.length).fill(-1);
      for (const r of this.roads) for (const j of this.outs.get(r.b) ?? []) {
        const o = this.roads[j];
        if (o.b === r.a && o.w === r.w && Math.abs(o.L - r.L) < 1) b[r.i] = j;
      }
    }
    return this.backOf[e.i];
  }

  // A car held up PASS_WAIT s: behind one getting past the same thing, it follows it out; behind something standing,
  // it drives beside it where there is room and the way is clear, else (TURN_WAIT, GIVE_UP) turns round
  private getPast(car: Car, e: Road): 'gone' | 'turned' | null {
    const L = car.by as Car | null, queued = (car.why === 'leader' || car.why === 'spatial') && L?.e === car.e && L.lane === car.lane;
    const n = this.onward(car, e);
    if (queued && L.pass) {
      const end = L.pass.far + car.len + 2;
      if (this.passFits(car, e, n, L.pass.off, L.pass.near, L.pass.far) && this.clearFor(car, e, n, L.pass.off, end)) this.startPass(car, L.pass.off, L.pass.near, L.pass.far, L.pass.need);
      return null;
    }
    // (a queue on a road something standing turned a car round on lately, or one waiting for a car turning round
    // there: turned round too, from where it is)
    if ((queued ? L.v < 0.3 : car.why === 'turning' && car.v < 0.3) && this.blockedUntil[e.i] > this.t) return this.turnAround(car, e);
    const o = car.stand;
    if (!o || car.why === 'oncoming') return null;
    if (this.blockedUntil[e.i] > this.t) return this.turnAround(car, e);
    const g = car.geo, along = (o.x - g.px) * g.fx + (o.z - g.py) * g.fy;
    const near = car.s + along - o.ext, far = car.s + along + o.ext, end = far + car.len + 2;
    let room = false;
    if (far < e.L + (n ? n.L : 0)) {
      const so = car.s + along, A = this.lineAt(car, e, so, 0, this.tmp), ax = A.x, ay = A.y, B = this.lineAt(car, e, so, 1, this.tmp);
      const nx = B.x - ax, ny = B.y - ay, mid = ((o.x - ax) * nx + (o.z - ay) * ny) / (nx * nx + ny * ny || 1);
      let [lo, hi] = this.width(e);
      // (its way back on the next road: within that one's width too)
      if (n && this.backLen(car, far) >= e.L - 0.5) { const w = this.width(n); lo = Math.max(lo, w[0]); hi = Math.min(hi, w[1]); }
      const sides = [mid - o.need - 0.05, mid + o.need + 0.05].filter((c) => c >= lo && c <= hi)
        .sort((a, b) => Math.abs(a - car.off) - Math.abs(b - car.off));
      for (const c of sides) {
        if (!this.passFits(car, e, n, c, near, far)) continue;
        room = true;
        if (this.clearFor(car, e, n, c, end)) { this.startPass(car, c, near, far, o.need); return null; }
      }
    }
    return car.wait < (room ? GIVE_UP : TURN_WAIT) ? null : this.turnAround(car, e);
  }

  // the offsets a car may drive at to get past something on road e: its lanes and those of its way back, and a verge
  private width(e: Road): [number, number] {
    const bi = this.back(e), R = bi >= 0 ? this.roads[bi] : null;
    return [Math.min(e.o0, R ? -laneOffset(R, R.lanes - 1) : Infinity) - PASS_EDGE, Math.max(laneOffset(e, e.lanes - 1), R ? -R.o0 : -Infinity) + PASS_EDGE];
  }

  // where a car out beside something past far (s on its road) is back in its lane, its rear axle too
  private backLen(car: Car, far: number) { return far + 1 + car.len + SHIFT_MIN + (car.len - 1.2); }

  // The road on from e a car's way out beside something and back may run onto: its next, straight on (the shift is
  // carried over the junction: road-net.ts carPoint), its lane there where its lane is here, long enough for the way
  // back; null: none
  private onward(car: Car, e: Road): Road | null {
    if (car.next < 0) return null;
    const n = this.roads[car.next];
    if (n.L < 2 * BLEND || e.endD[0] * n.startD[0] + e.endD[1] * n.startD[1] < 0.97) return null;
    return Math.abs(laneOffset(n, landingLane(Turn.Straight, car.lane, n.lanes)) - laneOffset(e, car.lane)) < 0.3 ? n : null;
  }

  // road e's line at s, off across it; s beyond its end on the road on (or before its start on the road before), where
  // the car is drawn there
  private lineAt(car: Car, e: Road, s: number, off: number, out: Pt) {
    if (s > e.L && car.next >= 0) return at(this.roads[car.next], s - e.L, off, out);
    if (s < 0 && car.prev >= 0) { const p = this.roads[car.prev]; return at(p, p.L + s, off, out); }
    return at(e, s, off, out);
  }

  // is there room for a car to pull out to offset off before near, and back into its lane past far, on road e (on n
  // too, the road on)? (Beside it, its rear too, clear of the road's start, where a car is drawn blended into the road
  // before at its lane: something just past a junction is got past from the road before, its way out run on over the
  // junction; the way back done before the end of the road on)
  private passFits(car: Car, e: Road, n: Road | null, off: number, near: number, far: number) {
    return near - car.len > BLEND && near - 1 - car.s >= Math.min(shiftLen(off - car.off), 0.6 * shiftLen(off - car.off) + 1)
      && this.backLen(car, far) < e.L + (n ? n.L : 0) - 0.5;
  }

  // is a car out to get past something across the road from it by its offset (the thing at x, z, about s along the
  // road: as far across as when it pulled out; what it needs across seen along the car's own line changes as that
  // turns)?
  private besideClear(car: Car, e: Road, s: number, x: number, z: number) {
    const p = car.pass!, so = clamp(s, p.near - 1, p.far + 1), A = this.lineAt(car, e, so, 0, this.tmp), ax = A.x, ay = A.y, B = this.lineAt(car, e, so, 1, this.tmp);
    const nx = B.x - ax, ny = B.y - ay, mid = ((x - ax) * nx + (z - ay) * ny) / (nx * nx + ny * ny || 1);
    return Math.abs(mid - car.off) >= p.need - 0.05;
  }

  private startPass(car: Car, off: number, near: number, far: number, need: number) {
    this.shift(car, off, Math.min(shiftLen(off - car.off), near - 1 - car.s));
    car.pass = { off: car.off, near, far, need };
    car.lcTo = undefined;
    car.wait = 0;
  }

  // the car moves across to offset off over the next len m it rolls (its offset that already: what it is drawn to)
  private shift(car: Car, off: number, len: number) {
    car.shift = [mm(car.s), mm(car.s + len), mm(car.off), mm(off)];
    car.off = car.shift[3];
  }

  // is the stretch a car on e would drive beside something, at offset off with its front up to end, free of the other
  // cars: those across its way there (beside it, behind it in another lane, stopped ahead), and those coming the
  // other way (near enough that they could not stop short of it comfortably: they wait for it once it is out; those
  // about to come onto the way back too)?
  private clearFor(car: Car, e: Road, n: Road | null, off: number, end: number) {
    const lo = Math.min(car.off, off) - 2.1, hi = Math.max(car.off, off) + 2.1, stopIn = (v: number) => 1.5 * v + (v * v) / IDM.b;
    const across = (o: Car, k: number) => {
      const p = k * o.off, q = o.pass ? k * o.pass.off : p;
      return Math.max(p, q) > lo && Math.min(p, q) < hi;
    };
    // (the road on, where the stretch looked at reaches onto it: its cars and those coming the other way on it too,
    // s on e being e.L more)
    const on = n && end + 2 + PASS_BACK + stopIn(14) > e.L ? n : null;
    for (const [w, base] of on ? [[e, 0], [on, e.L]] as const : [[e, 0]] as const) for (const l of w.lists) for (const o of l) {
      if (o === car || !across(o, 1)) continue;
      const s = o.s + base;
      if (s > car.s ? s - o.len < end + 5 && o.v < 1 && !o.pass : o.lane !== car.lane && s > car.s - car.len - 3 - o.v * 3) return false;
    }
    const from = car.s - car.len - 3;
    let last = -1, lastL = 0;
    for (const [w, top] of on ? [[e, e.L], [on, e.L + on.L]] as const : [[e, e.L]] as const) {
      const bi = this.back(w);
      if (bi < 0) break;
      for (const l of this.roads[bi].lists) for (const o of l) {
        const s = top - o.s;
        if (across(o, -1) && s + o.len > from && s < end + 2 + PASS_BACK + (o.why === 'oncoming' ? 0 : stopIn(o.v))) return false;
      }
      last = bi; lastL = top;
    }
    if (last < 0) return true;
    const R = this.roads[last], reach = end + 2 + PASS_BACK + stopIn(14) - lastL;
    if (reach > 0) for (const j of this.ins.get(R.a) ?? []) {
      const q = this.roads[j];
      if (j !== e.i && j !== on?.i) for (const l of q.lists) for (const o of l) if (o.next === last && q.L - o.s < reach) return false;
    }
    return true;
  }

  // A car that cannot get past turns round onto its way back, within the road, where the stretch its turn sweeps is
  // free (a U-turn, else a three-point turn: drawn over a few seconds, nobody comes into that stretch meanwhile); on a
  // one-way road, or one too narrow for it, it leaves once out of sight. Its road is avoided by the routes for a while
  private turnAround(car: Car, e: Road): 'gone' | 'turned' | null {
    if (this.bodies?.owns(car)) return null;
    const bi = this.back(e);
    if (bi >= 0 && this.roadOn[bi]) {
      const plan = this.turnPlan(car, e, this.roads[bi]);
      if (plan === 'wait') return null;
      if (plan) {
        const A = { ...this.carPoint(car, car.s, this.sP) }, B = { ...this.carPoint(car, car.s - (car.len - 1.2), this.sF) };
        this.removeCar(car);
        const R = this.roads[bi];
        Object.assign(car, { e: bi, lane: 0, s: plan.s, v: 0, off: plan.off, prev: -1, prev2: -1, lcTo: undefined, pass: undefined, shift: undefined,
          stand: null, wait: 0, ghost: 0, why: 'turning', by: null, ds: 0, dOff: 0, turn: [this.t, plan.r, plan.d, plan.x, plan.u0, plan.v0, 0, 0, 0, 0] });
        R.lists[0].push(car);
        this.setNext(car, this.chooseNext(R));
        // (where the turn has it at its start less where it was drawn: blended out over the turn's first part)
        const A0 = this.carPoint(car, car.s, this.sP), ax = A.x - A0.x, ay = A.y - A0.y, B0 = this.carPoint(car, car.s - (car.len - 1.2), this.sF);
        const k = car.turn!;
        k[6] = mm(ax); k[7] = mm(ay); k[8] = mm(B.x - B0.x); k[9] = mm(B.y - B0.y);
        this.zones.set(car, { R: bi, lo: plan.lo, hi: plan.hi, e: e.i, elo: R.L - plan.hi, ehi: R.L - plan.lo });
        this.blockedUntil[e.i] = this.t + BLOCKED;
        return 'turned';
      }
    }
    if (this.held.car.has(car.id) || !this.far(car.geo.px, car.geo.py, car.geo.z, CAR_POP_R)) return null;
    this.blockedUntil[e.i] = this.t + BLOCKED;
    this.removeCar(car);
    return 'gone';
  }

  // How a car on road e turns round onto R (its way back, s there R.L - s here, offsets mirrored): the widest circle
  // whose sweep stays within the road's width and short of what it stands for, from its rear axle where it is (on as
  // far as its reversing would otherwise reach back into one queued behind) to its front at s in R's first lane, or
  // short of it if its front would swing out beyond the road (it moves over as it drives off); lo, hi: the stretch of
  // R its body sweeps. 'wait': the stretch is not free; null: no turn fits
  private turnPlan(car: Car, e: Road, R: Road) {
    const wb = car.len - 1.2, u0 = cm(R.L - car.s + wb), v0 = cm(-car.off), d0 = cm(laneOffset(R, 0) - v0);
    if (d0 < 0.5) return null;
    let vlo = Infinity, vhi = -Infinity;
    for (let l = 0; l < R.lanes; l++) { vlo = Math.min(vlo, laneOffset(R, l)); vhi = Math.max(vhi, laneOffset(R, l)); }
    for (let l = 0; l < e.lanes; l++) { vlo = Math.min(vlo, -laneOffset(e, l)); vhi = Math.max(vhi, -laneOffset(e, l)); }
    const o = car.stand, g = car.geo, ahead = o ? (o.x - g.px) * g.fx + (o.z - g.py) * g.fy - o.ext : Infinity;
    let back = R.L - 0.5;
    for (const l of e.lists) for (const c of l) if (c !== car && c.s <= car.s) back = Math.min(back, R.L - c.s - 1);
    for (const edge of TURN_EDGE) for (let d = d0; d >= Math.max(0.5, d0 - 2); d = cm(d - 0.25)) for (const r of TURN_R) {
      const w = this.sweep(r, d, wb);
      if (v0 + w.vlo < vlo - edge || v0 + w.vhi > vhi + edge) continue;
      // (ended short of its lane beside the queue: on far enough to be in it before it drives past them)
      const x = cm(Math.max(0, u0 + w.uhi - back, d < TURN_CLEAR ? u0 + 2 * wb + shiftLen(d0 - d) - back : 0));
      const ulo = u0 - x + w.ulo, uhi = u0 - x + w.uhi, s = cm(u0 - x + wb);
      // (short of what it stands for: R.L - (car.s + ahead) on R; its end clear of the blend into R's next road, which
      // a turn does not draw)
      if (ulo < R.L - car.s - ahead + 0.3 || ulo < 0.5 || s > R.L - BLEND || s - 2 * wb < 0.5) continue;
      const lo = ulo - 1, hi = uhi + 1, stopIn = (v: number) => 1.5 * v + (v * v) / IDM.b;
      for (const l of R.lists) for (const c of l) if (c.s > lo - stopIn(c.v) - 2 && c.s - c.len < hi) return 'wait';
      // (those standing queued behind it are behind its sweep already)
      for (const l of e.lists) for (const c of l) if (c !== car && c.s > R.L - hi - (c.v > 0.3 ? stopIn(c.v) + 2 : -1) && c.s - c.len < R.L - lo) return 'wait';
      for (const [w, from] of [[R, lo], [e, R.L - hi]] as const) for (const j of this.ins.get(w.a) ?? []) {
        const p = this.roads[j];
        for (const l of p.lists) for (const c of l) if (c.next === w.i && p.L - c.s + from < stopIn(c.v) + 5) return 'wait';
      }
      return { r, d, x, u0, v0, s, off: cm(v0 + d), lo, hi };
    }
    return null;
  }

  // the box a turn round (radius r across d m, wheelbase wb) sweeps, about its rear axle's start: u along the road, v
  // across it (the same few for every car: kept)
  private sweep(r: number, d: number, wb: number) {
    const key = `${r}/${d}/${wb}`, had = this.sweeps.get(key);
    if (had) return had;
    const q = { u: 0, w: 0, th: 0 }, n = 24, T = turnTime(r, d, 0), out = { ulo: Infinity, uhi: -Infinity, vlo: Infinity, vhi: -Infinity };
    for (let i = 0; i <= n; i++) {
      turnRear(r, d, 0, (T * i) / n, q);
      const c = Math.cos(q.th), sn = Math.sin(q.th);
      for (const [f, l] of [[wb + 0.6, 0.95], [wb + 0.6, -0.95], [-0.6, 0.95], [-0.6, -0.95]]) {
        const u = q.u + c * f - sn * l, v = -(q.w + sn * f + c * l);
        out.ulo = Math.min(out.ulo, u); out.uhi = Math.max(out.uhi, u); out.vlo = Math.min(out.vlo, v); out.vhi = Math.max(out.vhi, v);
      }
    }
    if (this.sweeps.size > 2000) this.sweeps.clear();
    this.sweeps.set(key, out);
    return out;
  }

  // may a car leave the street at the end of road e (out of sight: CAR_POP_R from the viewer)?
  private mayLeave(car: Car, e: Road) { const P = at(e, e.L, car.off, this.tmp); return this.far(P.x, P.y, P.z, CAR_POP_R); }

  // past the end of its road: onto the next one ('leg': out of every circle there), it leaves (false), or hold at the line if the lane there is full (or
  // there is no way on and it may not leave here)
  private enterNext(car: Car, e: Road, s0: number): boolean | 'leg' {
    const lst = e.lists[car.lane];
    lst.splice(lst.indexOf(car), 1);
    const r = this.regions[this.roadOwner[e.i]], over = !!r && r.cars > r.targetCars + 4 && !this.held.car.has(car.id) && !this.bodies?.owns(car);
    if ((car.next < 0 || over) && this.mayLeave(car, e)) { this.boxLeave(car); return false; }
    if (car.next < 0) {
      lst.push(car);
      Object.assign(car, { s: e.L - 0.01, v: 0, why: 'dead-end', by: null });
      car.ds = car.s - s0;
      return true;
    }
    const n = this.roads[car.next], lane = landingLane(turnOf(e, n), car.lane, n.lanes);
    const hold = n.lists[lane].find((o) => o.s < car.len + 1.5);
    if (hold && !(car.ignore === hold && (car.ignoreT ?? 0) > this.t)) {
      lst.push(car);
      Object.assign(car, { s: e.L - 0.01, v: 0, why: 'hold-at-line', by: hold });
      car.ds = car.s - s0;
      return true;
    }
    // (one moving across, out beside something or on its way back, goes on doing so on the next road as far out of its
    // lane there: its shift and what it gets past by that road's s)
    const h = car.shift, k = laneOffset(n, lane) - laneOffset(e, car.lane), p = car.pass;
    const prevOff = h ? mm(shiftOff(h, e.L)) : car.off;
    Object.assign(car, { prev2: car.prev, prev2Off: car.prevOff, prev: car.e, prevOff, s: car.s - e.L, e: car.next, lane, lcTo: undefined,
      off: h ? mm(car.off + k) : laneOffset(n, lane) });
    if (h) car.shift = [mm(h[0] - e.L), mm(h[1] - e.L), mm(h[2] + k), mm(h[3] + k)];
    if (h && p) Object.assign(p, { off: p.off + k, near: p.near - e.L, far: p.far - e.L });
    else car.pass = undefined;
    n.lists[lane].push(car);
    const n2 = car.next2 ?? -1;
    this.setNext(car, n2 >= 0 ? n2 : this.chooseNext(n));
    // (out of every circle: a leg from here, one followed or with a body in play kept an agent)
    if (!this.roadOn[n.i] && !car.pass && !this.held.car.has(car.id) && !this.bodies?.owns(car)) { this.toLeg(car); return 'leg'; }
    if (n.L < 25 && car.next >= 0 && !car.shift) { // too short to change lanes later: take the next turn's lane now if it is free
      const wl = this.desiredLane(car, n);
      if (wl !== car.lane && this.laneGapOK(n, wl, car.s, car)) {
        n.lists[car.lane].splice(n.lists[car.lane].indexOf(car), 1);
        car.lane = wl;
        n.lists[wl].push(car);
        this.shift(car, laneOffset(n, wl), shiftLen(laneOffset(n, wl) - car.off));
      }
    }
    return true;
  }

  // the list cut by over[f] in each region f, the newest out of sight PED_POP_R from the viewers first; none closer,
  // nor kept
  private trim(list: Person[], over: number[]) {
    const gone = new Set<Person>(), P = this.pA;
    let left = over.reduce((a, o) => a + Math.max(0, o), 0);
    for (let i = list.length - 1; i >= 0 && left > 0; i--) {
      const p = list[i], f = this.pedOwner[p.e];
      // (one running scared is in play: kept)
      if (this.held.person.has(p.id) || this.panic.has(p) || f < 0 || over[f] <= 0) continue;
      this.personPoint(p, 0, P);
      if (this.far(P.x, P.y, P.z, PED_POP_R)) { gone.add(p); over[f]--; left--; }
    }
    return gone.size ? list.filter((p) => !gone.has(p)) : list;
  }

  private stepPeople(dt: number) {
    for (const pe of this.people) {
      const e = this.peds[pe.e];
      if (pe.wait) {
        if (!e.x || !pedGreen(this.ctrls[e.x.ctrl], this.t, e.x.axis)) continue;
        pe.wait = false;
      }
      pe.s += pe.v * dt * pe.dir;
      pe.ph += pe.v * dt * PH_WALK;
      if (pe.s >= 0 && pe.s <= e.L) continue;
      const opts = (this.padj.get(pe.s < 0 ? e.a : e.b) ?? []).filter(([j]) => j !== pe.e && this.pedOn[j]);
      if (!opts.length) { pe.dir *= -1; pe.s = Math.min(Math.max(pe.s, 0), e.L); continue; }
      const [j, end] = opts[this.pick(opts.map(([k]) => this.peds[k].w))];
      const n = this.peds[j];
      pe.e = j;
      pe.dir = end === 0 ? 1 : -1;
      pe.s = end === 0 ? 0 : n.L;
      if (n.x && !pedGreen(this.ctrls[n.x.ctrl], this.t, n.x.axis)) pe.wait = true;
    }
  }

  // a rider keeps to the bike ways, the busier more often; off their end (into a street) they are gone, and another
  // starts somewhere else (in sight of the viewer they turn back instead)
  private stepRiders(dt: number) {
    this.riders = this.riders.filter((pe) => {
      const e = this.peds[pe.e];
      if (pe.wait) {
        if (!e.x || !pedGreen(this.ctrls[e.x.ctrl], this.t, e.x.axis)) return true;
        pe.wait = false;
      }
      pe.s += pe.v * dt * pe.dir;
      pe.ph += pe.v * dt * PH_RIDE;
      if (pe.s >= 0 && pe.s <= e.L) return true;
      const opts = (this.padj.get(pe.s < 0 ? e.a : e.b) ?? []).filter(([j]) => j !== pe.e && this.pedOn[j] && this.peds[j].bk);
      if (!opts.length) {
        const P = this.personPoint(pe, 0, this.pA);
        if (this.far(P.x, P.y, P.z, PED_POP_R)) return false;
        pe.dir *= -1; pe.s = Math.min(Math.max(pe.s, 0), e.L);
        return true;
      }
      const [j, end] = opts[this.pick(opts.map(([k]) => this.peds[k].bk! * Math.max(this.peds[k].L, 5)))];
      const n = this.peds[j];
      pe.e = j;
      pe.dir = end === 0 ? 1 : -1;
      pe.s = end === 0 ? 0 : n.L;
      if (n.x && !pedGreen(this.ctrls[n.x.ctrl], this.t, n.x.axis)) pe.wait = true;
      return true;
    });
  }

  // ------------------------------------------------------------------ where things are
  // where things are drawn: sim/road-net.ts RoadNet (the client's mirror draws with the same code)
  private carPoint(car: Car, s: number, out: Pt, off = car.off) { return this.net.carPoint(car, s, out, off); }

  // a car's drawn path (carPoint) at arc length s on its road, for what steers a body along it (TrafficBodies)
  pathPoint(car: Car, s: number, out: Pt, off = car.off) { return this.net.carPoint(car, s, out, off); }

  carPose(c: Car, s: number, off: number, out: CarPose, flat = false) { return this.net.carPose(c, s, off, out, flat); }

  personPoint(p: Person, ds: number, out: Pt, flat = false) { return this.net.personPoint(p, ds, out, flat); }

  // Person p out of the crowd (knocked down: view/life.ts); whether they were in it
  removePerson(p: Person) {
    const list = p.bike ? this.riders : this.people, i = list.indexOf(p);
    if (i < 0 || this.held.person.has(p.id)) return false;
    list.splice(i, 1);
    this.panic.delete(p);
    return true;
  }

  /** the person (on foot or on a bike) by id, or undefined: not in the crowd */
  person(id: number) { return this.people.find((q) => q.id === id) ?? this.riders.find((q) => q.id === id); }

  /** p scared by something at (x, z): running away from it along their way for a while */
  scare(p: Person, x: number, z: number) {
    const was = this.panic.get(p);
    this.panic.set(p, { until: this.t + PANIC, v: was?.v ?? p.v });
    p.v = Math.max(was?.v ?? p.v, p.bike ? RUN_BIKE : RUN);
    p.wait = false;
    const a = this.personPoint(p, 0, this.pA, true), b = this.personPoint(p, 0.5, this.pB, true);
    if ((b.x - x) ** 2 + (b.y - z) ** 2 < (a.x - x) ** 2 + (a.y - z) ** 2) p.dir *= -1;
  }

  /** a person in a shirt of col put down on the footway nearest (x, z), running from there (off a motorbike taken);
   * false: no footway near */
  putDown(x: number, z: number, col: string) {
    let best = -1, bs = 0, bd = OFF_BIKE * OFF_BIKE;
    for (const r of this.regions) for (const ei of r.pedAct) {
      const e = this.peds[ei];
      for (let i = 0; i + 1 < e.p.length; i++) {
        const [ax, az] = e.p[i], [bx, bz] = e.p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
        const d = (ax + u * dx - x) ** 2 + (az + u * dz - z) ** 2;
        if (d < bd) { bd = d; best = ei; bs = e.cum[i] + u * (e.cum[i + 1] - e.cum[i]); }
      }
    }
    if (best < 0) return false;
    const p: Person = { kind: 'person', id: this.personSeq++, e: best, dir: 1, s: bs, v: 1.3, lat: 0.6, ph: 0, wait: false, col };
    this.people.push(p);
    this.scare(p, x, z);
    return true;
  }

  // the scared back at their pace once it is over (or gone from the crowd); till then not waiting at a red light
  private calm() {
    for (const [p, P] of this.panic) {
      if (this.t < P.until && (p.bike ? this.riders : this.people).includes(p)) { p.wait = false; continue; }
      p.v = P.v;
      this.panic.delete(p);
    }
  }

  // ------------------------------------------------------------------ following
  roadVehicles(): Car[] { return this.detachedCars.length ? [...this.cars, ...this.detachedCars] : this.cars; }

  detachCar(car: Car, pose: RoadPose) {
    if (this.detachedCars.includes(car)) { car.detachedPose = { ...pose }; return true; }
    const i = this.cars.indexOf(car);
    if (i < 0) return false;
    car.detachedPose = { ...pose };
    this.removeCar(car);
    this.cars.splice(i, 1);
    car.turn = car.shift = car.pass = undefined;
    car.block = null;
    car.by = null;
    car.why = 'free';
    car.wait = 0;
    this.detachedCars.push(car);
    this.trimParked();
    return true;
  }

  /** a car put out of the traffic (parked) at pose, on no road, as a tool or the stands set up a world (id: one of
   * the caller's, else the traffic's next: the stands keep out of the traffic's ids, which pick its cars' types;
   * standing: a stand's). null: PARKED_MAX already out of the traffic (a stand's: STANDING_MAX standing) */
  parkAgain(k: Pick<Car, 'len' | 'bus' | 'vt' | 'col'>, pose: RoadPose, id?: number, standing = false): Car | null {
    if (standing ? this.standing.size >= STANDING_MAX : this.detachedCars.length - this.standing.size >= PARKED_MAX) return null;
    const car: Car = {
      kind: 'car', id: id ?? this.idSeq++, e: 0, lane: 0, s: 0, v: 0, len: k.len, bus: k.bus, prev: -1, prevOff: 0, next: -1, v0f: 1, col: k.col,
      off: 0, brake: 0, wait: 0, ghost: 0, ds: 0, dOff: 0, why: 'free', by: null, boxNode: -1, boxFrom: -1, boxTo: -1, boxLane: 0, boxT: 0,
      boxTurn: 0, block: null, geo: { px: 0, py: 0, cx: pose.x, cy: pose.z, z: pose.y, fx: 0, fy: 1 }, detachedPose: { ...pose },
    };
    if (k.vt) car.vt = k.vt;
    this.detachedCars.push(car);
    if (standing) this.standing.add(car);
    return car;
  }

  /** a parked car (or a wreck) taken out of the world (WorldSim: no player near it) */
  dropParked(car: Car) {
    const i = this.detachedCars.indexOf(car);
    if (i >= 0) this.detachedCars.splice(i, 1);
    this.loose.delete(car);
    this.standing.delete(car);
  }

  private trimParked() {
    const S = this.standing, D = S.size ? this.detachedCars.filter((c) => !S.has(c)) : this.detachedCars;
    if (D.length <= PARKED) return;
    const canTrim = (c: Car) => !this.held.car.has(c.id) && !this.bodies?.controlled?.(c) && !this.falling.has(c);
    // (oldest first: D is in the order they left the traffic)
    const cells = new Map<number, Car[]>();
    for (const c of D) {
      const p = c.detachedPose!;
      pushTo(cells, activeKey(Math.floor(p.x / ACTIVE_CELL), Math.floor(p.z / ACTIVE_CELL)), c);
    }
    let drop: Car | undefined, most: Car[] = [];
    for (const cell of cells.values()) {
      if (cell.length > most.length) most = cell;
      if (!drop && cell.length > PARKED) drop = cell.find((c) => { const p = c.detachedPose!; return canTrim(c) && this.far(p.x, p.z, p.y, CAR_POP_R); });
    }
    if (!drop && D.length > PARKED_MAX) drop = most.find(canTrim) ?? D.find(canTrim);
    if (drop) { this.detachedCars.splice(this.detachedCars.indexOf(drop), 1); this.loose.delete(drop); }
  }

}
