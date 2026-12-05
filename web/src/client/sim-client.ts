// What the page holds of the world sim (ADR 0008: "the page sends commands and draws snapshots"): a SimClient. The
// page never reaches into the WorldSim; it holds one session of the server (one player, named by the host,
// client.player), sends its player's commands (plain data naming no player: the session's is stamped on them) and
// reads what the sim publishes, from its snapshots: the traffic as drawn (TrafficMirror), the crafts in the world
// (piloted or left), its player's seat, car and craft, the outcomes of its commands, the events since a tick.
// The server ticks on its own clock; the page does not drive it. Snapshots wait in a short buffer and are drawn on a
// render clock that runs with the page's frames a little behind the newest snapshot, so snapshots arriving unevenly
// never show as a stop and a jump. What the player must learn at once (seat, results, events, edits, the time of day)
// is read from the newest snapshot as it arrives; what is drawn (agents, bodies, the crafts' poses) from the one the
// render clock is in, but the player's own craft where the client predicts it (run ahead from the player's input,
// predict.ts). A seat input gets its seq and the page's tick it is meant for (the page's own 30 Hz clock: its frames'
// time); the host holds it for the tick that page tick falls on there, so the ticks' inputs keep their spacing however
// the network bunches them, and the session answers with ack (the last one taken, and the host's tick it took it in).
// The client first takes its host's hello (the protocol, the data build, the tuning the page runs with) and refuses a
// host of other code or data: client.hello rejects with what differs, the link is closed and the client sends and takes nothing more.
// A later hello (the link connected again: a new session, perhaps a new host) starts the client's session reads afresh;
// what the player held is gone with the old session, unless the host says the session came back as its player
// (Hello resume): then the player's reads (id, seat, car, crafts) are kept until the new session's first snapshot, so
// the page's vehicle never sees its seat gone in between.
// No three.js, no DOM. The client never imports the server.
import { editNodeOps, opRegion, type WorldOp } from '../core/world-edits';
import { LiveEdits, type Region } from '../core/live-edits';
import type { Frame } from '../core/layers';
import type { TileCache } from '../core/tile-cache';
import type { Car, TrafficData } from '../sim/types';
import type { CraftCore, CraftWorld } from '../sim/craft/craft-core';
import { Prediction } from './predict';
import { CarPrediction, type OwnCar } from './predict-car';
import { makeCore } from '../sim/crafts';
import type { CommandResult, SimCommand } from '../sim/contract/commands';
import type { CraftEventOf } from '../sim/contract/crafts';
import type { CraftId, CraftType, PlayerId, Role, Seat } from '../sim/contract/ids';
import type { FrameTime } from '../sim/contract/inputs';
import { EVENT_TICKS, type DriveNote, type SimEvent } from '../sim/contract/events';
import { SENT_KEYS, SENT_WHEN_CHANGED, type Ack, type AvatarState, type DriverSnapshot, type EditNote, type KitWire, type PickupWire, type PlayerReads, type SeenHook, type SentKey,
  type MountAim, type Passenger, type SentWhenChanged, type Snapshot, type TimeOfDay } from '../sim/contract/snapshot';
import type { Pose, RoadPose } from '../sim/contract/pose';
import type { BodyDraw, BoatView, CarState, Person, PersonState } from '../sim/contract/agents';
import { AgentRead, reckon, type Sampled } from '../sim/agent-wire';
import { ACTIVE_R, laneOffset, PH_RIDE, PH_WALK, RoadNet, signalAt, STEP, type CarPose, type Ground } from '../sim/road-net';
import { carsAt, Flow, type FlowCar } from '../sim/flow';
import { VEHICLES } from '../sim/vehicles';
import { Timetable, type CoachPose } from '../sim/coaches';
import { drawnBodyPose } from '../sim/body-pose';
import { SeatReads } from '../sim/seat-reads';
import { checkHello, readTuning } from '../sim/hello';
import type { ClientTuning } from '../sim/tuning';
import type { Hello } from '../sim/contract/hello';

// (what the page sends, SimCommand, and what it reads: sim/contract/; TrafficMirror: below)

/** a player craft as the page sees it: its id and type, its pilot, whether it is put down, its core's state (read
 * only: pose, drawn(alpha) at the frame's alpha (SimClient.time), the motion or flight its shell shows). Its
 * collision is the sim's; a shell queries the world through its own (nav/). */
export interface CraftView<C extends CraftCore = CraftCore> {
  readonly id: CraftId;
  readonly type: CraftType;
  readonly pilot: PlayerId | null;
  readonly placed: boolean;
  /** a wreck: its health told at 0 (the host sends a vehicle's 0 when it wrecks it; a game mode that keeps
   * one going at 0 would be drawn a wreck) */
  readonly wreck: boolean;
  readonly core: C;
}

export interface SimClient {
  /** the host's hello once it is taken (it matched the client's own); rejects with what differs if the host is refused
   * (the client is then out of the session: it sends, runs and takes nothing more) */
  readonly hello: Promise<Hello>;
  /** the tuning the host's sim runs with, the parts the page runs too (its hello's; the crafts' cores, the own car are
   * made with it): read once the hello is taken */
  readonly tuning: ClientTuning;
  /** the player whose commands this client sends and whose reads it holds: its session's (the host names it; null
   * until the first snapshot) */
  readonly player: PlayerId | null;
  /** the world's tick as last seen: the number of ticks run */
  readonly tick: number;
  /** the frame's time after the last update (its dt, the tick, alpha: how far between the last two ticks to draw) */
  readonly time: FrameTime;
  /** the traffic as drawn */
  readonly traffic: TrafficMirror;
  /** a command of the client's player, applied at the start of the next tick (a seat input given its seq and tick) */
  send(cmd: SimCommand): void;
  /** the frame: the commands sent on, the render clock moved on by dt s and what it is in drawn */
  update(dt: number): void;
  /** the world's time of day and day of the year as last seen (the host's; a player asks for another: a setTime
   * request); null before the first snapshot */
  readonly timeOfDay: TimeOfDay | null;
  /** the sim's events of the ticks after tick, oldest first */
  eventsSince(tick: number): SimEvent[];
  /** the outcomes of the player's commands of kind (a request's: its kind; and of a seat's role) since the last call
   * for it, oldest first */
  results(kind: CommandResult['kind'], role?: Role): CommandResult[];
  /** the seat the player holds, or null */
  seat(): Seat | null;
  /** what the player carries on foot, or null: nothing yet */
  kit(): KitWire | null;
  /** what lies about near the player (cm) */
  pickups(): readonly PickupWire[];
  /** the ids of the stands (stands.json) the host has nothing at: used and not yet refilled */
  emptyStands(): ReadonlySet<number>;
  /** what is sent when changed (contract/snapshot.ts SENT_WHEN_CHANGED: the fires and air strikes near the player in
   * dm, the zone, the supply drops, the poison cloud, the transmitter) as last sent: another object when it changed */
  held<K extends SentKey>(k: K): Readonly<SentWhenChanged[K]>;
  /** the flags the players put on the map, a player's last one each, held FLAG_S from when it was put (another array
   * when they changed) */
  flags(): readonly Flag[];
  /** the last seat input of this client's the sim took (seq, the tick it was applied in), or null */
  ack(): Ack | null;
  /** the player's car, or null while they drive none */
  driver(): DriverSnapshot | null;
  /** what the driver is to be told since the last call (the drive events of their car) */
  driverNotes(): DriveNote[];
  /** the craft the player pilots, or null: run ahead on the page from the player's input (prediction), where the
   * client predicts */
  craftOf(): CraftView | null;
  /** how far into its tick the craft the player pilots is drawn (craftOf's drawn(alpha)): the frame's, or its
   * prediction's */
  readonly ownAlpha: number;
  /** the cars driven by players near this one (its own among them), by car id with its driver */
  drivers(): readonly [number, PlayerId][];
  /** the players riding along in a car or a craft near the player (theirs too; at a mount, with its mount aim: the
   * player's own as aimMount last had it) */
  passengers(): readonly Passenger[];
  /** the player at a mount turns its gun: drawn so at once, told the host (the aim command) as it changes */
  aimMount(yaw: number, pitch: number): void;
  /** the crafts put down in the world, piloted or left (any player may enter one left: enterSeat) */
  crafts(): readonly CraftView[];
  hooks(): readonly SeenHook[];
  /** what happened to the player's craft since the last call, oldest first (the craft events of it) */
  craftEvents(): CraftEventOf[];
  /** an edit command of the player's whose answer is the level-1 nodes it changed, once applied (in the first tick
   * after the host has its nodes in) */
  edit(op: WorldOp): Promise<[number, number][]>;
  /** the world's edited nodes as this client sees them, filled from the snapshots: what the page's streamer and
   * TileCache read */
  readonly edits: LiveEdits;
  /** the name player chose, as the host passed it on ('' none) */
  nameOf(player: PlayerId): string;
  /** a life's health as last told (sim/health.ts lifeKey: "player:p1", "car:12", "craft:3"), or null: full (or never
   * seen hurt) */
  health(life: string): { hp: number; max: number } | null;
  /** the name this client's player goes by for the others ('' none), sent again to each new session */
  setName(name: string): void;
}

/** a client's seat inputs' numbers: each one sent gets the next seq and the page's tick it is meant for */
class Seqs {
  private last = 0;
  stamp(cmd: SimCommand, tick: number): SimCommand {
    if (cmd.kind !== 'seatInput') return cmd;
    return { ...cmd, seq: ++this.last, tick };
  }
}

/** how a MirrorSimClient reaches its sim: the host's hello first (onHello, before any snapshot), the commands sent,
 * the snapshots back on the host's own clock (onSnapshot); close: the session left (the host refused), nothing more
 * sent or taken */
export interface SimLink {
  send(commands: SimCommand[]): void;
  onHello: (h: Hello) => void;
  onSnapshot: (s: Snapshot) => void;
  close(): void;
}

/** a SimLink whose messages cross as they would to a Web Worker or over a socket (the protocol gate: mirror-check,
 * life-edit's left and events; docs/adr/0009-layers-and-owners.md): each snapshot checked to be plain data and
 * structured-cloned (what postMessage does), the commands checked and sent through JSON (what a socket would). So a
 * snapshot or a command that is not plain data, or that shares an object with the sim or the client, fails the gate
 * that runs through it instead of passing by reference. */
export class CloneLink implements SimLink {
  onHello: (h: Hello) => void = () => {};
  onSnapshot: (s: Snapshot) => void = () => {};
  /** the messages that crossed (the hello, snapshots, commands) */
  crossed = 0;
  constructor(private readonly link: SimLink) {
    link.onHello = (h) => { this.crossed++; this.onHello(jsonTrip(h, 'hello')); };
    link.onSnapshot = (s) => { this.crossed++; this.onSnapshot(cloned(s, 'snapshot')); };
  }
  send(commands: SimCommand[]) {
    this.crossed++;
    this.link.send(jsonTrip(commands, 'commands'));
  }
  close() { this.link.close(); }
}

/** v as structuredClone gives it (a worker's postMessage), once it is checked to be plain data (plainData) */
function cloned<T>(v: T, what: string): T {
  plainData(v, what, true);
  return structuredClone(v);
}

/** v sent through JSON (a socket's text), once it is checked to be plain data JSON keeps as it is */
function jsonTrip<T>(v: T, what: string): T {
  plainData(v, what, false);
  return JSON.parse(JSON.stringify(v)) as T;
}

/** throws unless v is plain data: null, booleans, numbers, strings, arrays and objects whose prototype is Object's
 * (or none), no cycle; with typed: typed arrays too (structured clone keeps them), and NaN, Infinity, undefined in an
 * array (only JSON loses those). No function, class instance, Map, Set, Date, symbol or bigint. */
export function plainData(v: unknown, at: string, typed: boolean, path = new Set<object>()): void {
  const t = typeof v;
  if (v === null || t === 'boolean' || t === 'string') return;
  if (t === 'number') { if (!typed && !Number.isFinite(v)) throw new Error(`not plain data: ${at} is ${v}`); return; }
  if (t === 'undefined') return; // (an object's field: left out by JSON, kept by clone; in an array: below)
  if (t !== 'object') throw new Error(`not plain data: ${at} is a ${t}`);
  const o = v as object;
  if (ArrayBuffer.isView(o)) { if (typed) return; throw new Error(`not plain data for JSON: ${at} is a ${o.constructor.name}`); }
  if (path.has(o)) throw new Error(`not plain data: ${at} is a cycle`);
  path.add(o);
  if (Array.isArray(o)) {
    for (let i = 0; i < o.length; i++) {
      if (!typed && o[i] === undefined) throw new Error(`not plain data for JSON: ${at}[${i}] is undefined`);
      plainData(o[i], `${at}[${i}]`, typed, path);
    }
  } else {
    const proto = Object.getPrototypeOf(o);
    if (proto !== Object.prototype && proto !== null) throw new Error(`not plain data: ${at} is a ${proto?.constructor?.name ?? 'class instance'}`);
    for (const k in o) plainData((o as Record<string, unknown>)[k], `${at}.${k}`, typed, path);
  }
  path.delete(o);
}

// The render clock (in ticks) and how far behind the newest snapshot it is held. Each snapshot holds its tick and the
// one before, so the clock may run up to the newest. The least lead seen over the last WINDOW s is kept between
// LEAD_LO and LEAD_HI by running the clock a little faster or slower: per tick out of the band SLOWER when it is about
// to run dry (which would stop what is drawn), FASTER when it lags (which costs only latency), and FAR more per tick
// beyond half a tick out, so a large error goes within a second or two; at most SLEW, a change of pace too small to
// see. Behind by more than RESYNC ticks (the page was hidden, the server stalled), it is set START behind the newest.
const WINDOW = 0.5, LEAD_LO = 0.05, LEAD_HI = 0.3, SLOWER = 0.02, FASTER = 0.005, FAR = 0.02, SLEW = 0.02;
const RESYNC = 6, START = 0.8;
// the snapshots held at most (a page in the background draws none)
const KEEP = 64;

/** a flag a player put on the map (the flag command) at x, z, held until the tick end */
export interface Flag { player: PlayerId; x: number; z: number; end: number }
// (long enough to be seen and gone to, short enough that an old one does not mislead)
const FLAG_S = 30;
const FLAG_TICKS = Math.round(FLAG_S / STEP);
// a gunner's aim told the host 20 times a second at most (the others' turrets as smooth as their snapshots), and not
// for a turn under 0.005 rad (what the wire's hundredths would round away)
const AIM_HZ = 20, AIM_STILL = 0.005;

// what a page holds of what is sent when changed before any is sent
const sentNone = () => Object.fromEntries(SENT_KEYS.map((k) => [k, SENT_WHEN_CHANGED[k].empty])) as unknown as { [K in SentKey]: Readonly<SentWhenChanged[K]> };

/** the sim reached through snapshots (a worker's; a tool's own session): the page draws a copy of the traffic
 * (TrafficMirror) and of the crafts at its render clock; it holds its session's player's reads from the newest
 * snapshot (player: the snapshots name it) */
export class MirrorSimClient implements SimClient {
  readonly traffic: TrafficMirror;
  readonly hello: Promise<Hello>;
  // the host's hello: taken (it matched), or refused (the link closed); settle: the hello's promise
  private greeted: Hello | null = null;
  private hostTuning: ClientTuning | null = null;
  private refused: Error | null = null;
  private settle!: { ok: (h: Hello) => void; fail: (e: Error) => void };
  private queue: SimCommand[] = [];
  private readonly seqs = new Seqs();
  private last: Snapshot & { player: PlayerReads } | null = null;
  // what lies about near the player, as last sent
  private lying: readonly PickupWire[] = [];
  private emptied: ReadonlySet<number> = new Set();
  private sent = sentNone();
  private readonly flagsHeld = new Map<PlayerId, Flag>();
  private flagList: readonly Flag[] = [];
  private dt = 0;
  // the page's tick in progress and the time into it (s): its frames' time in ticks, never reset (a new session's host
  // learns its offset afresh)
  private page = 0;
  private pageAcc = 0;
  // the snapshots not yet drawn past, oldest first (one per tick); the one drawn and how far into its tick; the render
  // clock (ticks; null until the first snapshot); the frames' own clock (s) and the leads seen on it
  private readonly buffer: Taken[] = [];
  private drawn: Taken | null = null;
  private alpha = 0;
  private at: number | null = null;
  private clock = 0;
  private readonly leads: [number, number][] = [];
  private events: SimEvent[] = [];
  private reads = new SeatReads();
  private outcomes: CommandResult[] = [];
  // the crafts by id: a core of each one's class, loaded from the snapshots (never stepped)
  private readonly prediction: Prediction | null;
  // the driver's own car run ahead (none: drawn as the snapshots have it)
  readonly carPrediction: CarPrediction | null;
  private readonly craftList = new Map<CraftId, { -readonly [K in keyof CraftView]: CraftView[K] }>();
  private nextRef = 1;
  private names = new Map<PlayerId, string>();
  private readonly lives = new Map<string, { hp: number; max: number }>();
  private myName = '';
  private readonly pending = new Map<number, { done: (n: [number, number][]) => void; fail: (e: unknown) => void }>();
  // the nodes whose edits wait for their files, by "tx_ty": each note after the one before
  private readonly editing = new Map<string, Promise<unknown>>();

  /** data: a TrafficData of the client's own (never the sim's: paths are prepared in place); ground: the page's world;
   * mine: the client's own hello (this code, the build the app loaded); edits: the client's live edits, the snapshots'
   * edits applied into them over the node files of tiles (its TileCache over these edits, the world's frame; none:
   * the edits are not applied); predict: the world the craft the player pilots is run ahead in (none: drawn as the
   * snapshots have it); car: the world the car the player drives is run ahead in, loaded when first driven (none:
   * drawn as the snapshots have it) */
  constructor(private readonly link: SimLink, data: TrafficData, ground: Ground | null, private readonly mine: Pick<Hello, 'protocol' | 'build'>,
    readonly edits: LiveEdits = new LiveEdits(), private readonly tiles: { cache: TileCache; frame: Frame } | null = null,
    predict?: CraftWorld, car?: () => Promise<OwnCar>) {
    this.prediction = predict ? new Prediction(predict, () => this.tuning, (c, s, off, out) => this.traffic.carPose(c, s, off, out), (t, hour) => this.traffic.trains.at(t, hour)) : null;
    this.carPrediction = car ? new CarPrediction(car, () => this.tuning) : null;
    if (tiles && tiles.cache.edits !== edits) throw new Error('sim-client: the TileCache must see the client\'s edits');
    this.traffic = new TrafficMirror(data, ground);
    const C = this.carPrediction;
    if (C) this.traffic.own = (c, draw) => C.pose(c.id, draw);
    this.hello = new Promise((ok, fail) => { this.settle = { ok, fail }; });
    link.onHello = (h) => this.greet(h);
    link.onSnapshot = (s) => this.take(s);
  }

  // the host's hello: taken if it matches the client's own, else refused; a later one, a new session: its reads afresh
  private greet(h: Hello) {
    if (this.refused) return;
    const e = checkHello(h, this.mine);
    if (e) { this.refuse(e); return; }
    const again = this.greeted;
    this.greeted = h;
    this.hostTuning = readTuning(h);
    if (again) { this.restart(!!h.resume?.resumed); return; }
    // (one sent before a first try that failed was dropped with it)
    if (this.myName) this.send({ kind: 'name', name: this.myName });
    // (a page loaded again comes back as its player but starts on the map: the seat it holds nothing of let go)
    if (h.resume?.resumed) this.send({ kind: 'leaveSeat' });
    this.settle.ok(h);
  }

  // a new session (its tick may start anew): nothing of the old one's snapshots, events, outcomes or crafts kept; its
  // edits not yet answered failed. resumed: the same player on the same host, so its reads, the events and the crafts
  // held stay until the new session's snapshots replace them (its events already held skipped: take)
  private restart(resumed: boolean) {
    if (!resumed) {
      this.last = null;
      this.events = [];
      this.outcomes = [];
      this.reads = new SeatReads();
      this.craftList.clear();
      this.names.clear();
      this.flagsHeld.clear();
      this.flagList = [];
    }
    // (a new session's wire sends the lives hurt afresh: one healed meanwhile would be held hurt; what lies about too)
    this.lives.clear();
    this.lying = [];
    this.emptied = new Set();
    this.sent = sentNone();
    this.drawn = null;
    this.buffer.length = 0;
    this.at = null;
    this.leads.length = 0;
    this.traffic.forget();
    if (this.myName) this.send({ kind: 'name', name: this.myName });
    for (const p of this.pending.values()) p.fail(new Error('edit lost: the host connection was lost'));
    this.pending.clear();
  }

  private refuse(e: Error) {
    this.refused = e;
    this.queue = [];
    this.link.close();
    this.settle.fail(e);
  }

  get tuning(): ClientTuning {
    if (!this.hostTuning) throw new Error('sim-client: the tuning read before the host\'s hello');
    return this.hostTuning;
  }

  get player(): PlayerId | null { return this.last?.player.id ?? null; }
  get tick() { return this.last?.tick ?? 0; }
  /** the frame's time: the tick drawn and how far into it */
  get time(): FrameTime { return { dt: this.dt, tick: this.drawn?.tick ?? 0, alpha: this.alpha }; }
  /** how far the render clock is behind the newest snapshot (ticks), for the tools */
  get lead() { return this.last && this.at !== null ? this.last.tick - this.at : 0; }
  get timeOfDay(): TimeOfDay | null { return this.last && { hour: this.last.hour, day: this.last.day }; }

  send(cmd: SimCommand) {
    if (this.refused) return;
    const c = this.seqs.stamp(cmd, this.page);
    if (c.kind === 'seatInput' && c.role === 'pilot') this.prediction?.sentInput(c.seq!, c.input, this.page);
    if (c.kind === 'seatInput' && c.role === 'driver') this.carPrediction?.sentInput(c.seq!, c.input, this.page);
    this.queue.push(c);
  }

  nameOf(player: PlayerId) { return this.names.get(player) ?? ''; }

  health(life: string) { return this.lives.get(life) ?? null; }

  setName(name: string) {
    if (name === this.myName) return;
    this.myName = name;
    this.send({ kind: 'name', name });
  }

  edit(op: WorldOp) {
    if (this.refused) return Promise.reject(this.refused);
    const ref = this.nextRef++;
    return new Promise<[number, number][]>((done, fail) => {
      this.pending.set(ref, { done, fail });
      this.send({ kind: 'edit', op, ref });
    });
  }

  update(dt: number) {
    if (this.refused) return;
    const q = this.queue;
    this.queue = [];
    if (q.length) this.link.send(q);
    this.dt = Math.min(dt, 0.1);
    this.pageAcc += this.dt;
    while (this.pageAcc >= STEP) { this.pageAcc -= STEP; this.page++; }
    this.advance(this.dt);
    const P = this.prediction, s = this.last;
    if (P) {
      const c = this.craftOf(true);
      P.update(this.dt, this.page, this.pageAcc, c, s?.tick ?? 0, c && s ? s.crafts.find((x) => x.id === c.id) ?? null : null, this.ack(), this.buffer[this.buffer.length - 1] ?? null);
    }
    const C = this.carPrediction;
    if (C) {
      const d = this.driver(), kind = d && this.traffic.detachedCars.find((c) => c.id === d.entityId);
      C.update(this.dt, this.page, this.pageAcc, d, kind ?? null, this.ack());
    }
  }

  get ownAlpha() { const c = this.craftOf(true); return c && this.prediction?.coreOf(c.id) ? this.prediction.alpha : this.alpha; }

  // the render clock moved on by the frame's dt, and the snapshot it is in drawn
  private advance(dt: number) {
    const B = this.buffer;
    if (!B.length) return;
    const newest = B[B.length - 1].tick;
    this.clock += dt;
    if (this.at === null || newest - this.at > RESYNC) { this.at = newest - START; this.leads.length = 0; }
    else {
      const L = this.leads;
      while (L.length && L[0][0] < this.clock - WINDOW) L.shift();
      let least = Infinity;
      for (const [, l] of L) least = Math.min(least, l);
      const off = least === Infinity ? 0 : least < LEAD_LO ? least - LEAD_LO : least > LEAD_HI ? least - LEAD_HI : 0;
      const pace = off * (off < 0 ? SLOWER : FASTER) + Math.sign(off) * Math.max(0, Math.abs(off) - 0.5) * FAR;
      this.at += (dt / STEP) * (1 + Math.max(-SLEW, Math.min(SLEW, pace)));
    }
    this.leads.push([this.clock, newest - this.at]);
    // (nothing newer to draw: held at the newest)
    if (this.at > newest) this.at = newest;
    let i = 0;
    while (B[i].tick < this.at) i++;
    if (i) B.splice(0, i);
    const s = B[0];
    this.alpha = Math.max(0, Math.min(1, this.at - (s.tick - 1)));
    if (s !== this.drawn) this.draw(s);
    this.traffic.acc = this.alpha * STEP;
    this.traffic.reckon(s.tick - 1 + this.alpha);
  }

  // the snapshot drawn from now on: the traffic and the crafts' poses as they were in it
  private draw(s: Taken) {
    this.drawn = s;
    this.traffic.apply(s);
    for (const c of s.crafts) this.craftList.get(c.id)?.core.load(c.core);
  }

  private take(w: Snapshot) {
    if (this.refused) return;
    if (!this.greeted) { this.refuse(new Error('sim: host refused: a snapshot came before its hello')); return; }
    // (the player's reads left out: those before, without their results)
    const held = this.last?.player, after = this.last?.tick ?? -Infinity;
    if (!w.player && !held) { this.refuse(new Error('sim: host sent no player reads')); return; }
    const s = this.last = { ...w, player: w.player ?? { ...held!, results: [] } };
    if (w.pickups) this.lying = w.pickups;
    if (w.emptyStands) this.emptied = new Set(w.emptyStands);
    for (const k of SENT_KEYS) if (w[k] !== undefined) (this.sent as Record<SentKey, unknown>)[k] = w[k];
    const B = this.buffer;
    // (a snapshot of a tick already held is the newer word on it)
    if (B.length && B[B.length - 1].tick >= s.tick) B.pop();
    const t = this.traffic.read(s);
    B.push(t);
    // (the wire carries a craft only when it changed: those held stand for the rest)
    s.crafts = t.crafts;
    if (B.length > KEEP) B.splice(0, B.length - KEEP);
    for (const e of s.edits) this.takeEdit(e);
    if (w.names) this.names = new Map(w.names);
    for (const [k, hp, max] of w.health ?? []) { if (hp < 0) this.lives.delete(k); else this.lives.set(k, { hp, max }); }
    // (a session taken up again sends the log's events from its start: those held already left out)
    let flagged = false;
    for (const e of s.events) {
      if (e.tick <= after) continue;
      this.events.push(e);
      if (e.kind === 'flag') { this.flagsHeld.set(e.player, { player: e.player, x: e.x, z: e.z, end: e.tick + FLAG_TICKS }); flagged = true; }
    }
    for (const [p, f] of this.flagsHeld) if (f.end <= s.tick) { this.flagsHeld.delete(p); flagged = true; }
    if (flagged) this.flagList = [...this.flagsHeld.values()];
    const old = s.tick - EVENT_TICKS;
    if (this.events.length && this.events[0].tick <= old) this.events = this.events.filter((e) => e.tick > old);
    const P = s.player;
    for (const r of P.results) {
      const p = r.kind === 'edit' && r.ref !== undefined ? this.pending.get(r.ref) : undefined;
      if (p) {
        this.pending.delete(r.ref!);
        const nodes = r.nodes;
        // (answered once the page's own nodes show it)
        if (nodes) void Promise.all(nodes.map(([tx, ty]) => this.editing.get(`${tx}_${ty}`))).then(() => p.done(nodes));
        else p.fail(new Error('edit failed'));
      }
      this.outcomes.push(r);
    }
    // (which crafts there are and who pilots them: at once; a new one's pose from here until a snapshot with it is drawn)
    const L = this.craftList, seen = new Set<CraftId>();
    for (const c of s.crafts) {
      let m = L.get(c.id);
      if (!m) { L.set(c.id, m = { id: c.id, type: c.type, pilot: c.pilot, placed: c.placed, wreck: false, core: makeCore(c.type, this.tuning.crafts) }); m.core.load(c.core); }
      m.pilot = c.pilot;
      m.placed = c.placed;
      m.wreck = this.lives.get(`craft:${c.id}`)?.hp === 0;
      seen.add(c.id);
    }
    for (const id of L.keys()) if (!seen.has(id)) L.delete(id);
  }

  // an edit note applied now, or once its node's files are in (after the notes on the node before it)
  private takeEdit(n: EditNote) {
    const T = this.tiles;
    if (!T) return;
    const k = `${n.tx}_${n.ty}`, before = this.editing.get(k);
    if (!before && this.applyEdit(n)) return;
    const { cache } = T;
    const run = (before ?? Promise.resolve()).then(() => cache.acquire(n.tx, n.ty).then(() => {
      try { if (!this.applyEdit(n)) console.warn(`sim-client: node ${k} not in for its edit`); } finally { cache.release(n.tx, n.ty); }
    }, () => console.warn(`sim-client: node ${k}'s files for its edit failed`)));
    this.editing.set(k, run);
    void run.then(() => { if (this.editing.get(k) === run) this.editing.delete(k); });
  }

  // note n applied over the client's copy of its node; false: its columns are not at hand (its files to load first)
  private applyEdit(n: EditNote): boolean {
    const { cache, frame } = this.tiles!, E = this.edits, live = E.get(n.tx, n.ty);
    if (!n.ops) { E.set(n.tx, n.ty, null); return true; }
    const have = live?.ops ?? [];
    let ops = n.ops;
    if (n.from !== have.length) {
      // (a new session sends a node's ops from its first again: those applied already skipped, unless the history
      // differs: then from the files)
      const k = have.length - n.from, same = (a: WorldOp, b: WorldOp) => JSON.stringify(a) === JSON.stringify(b);
      if (n.from === 0 && k > 0 && ops.length >= k && ops.slice(0, k).every((op, i) => same(op, have[i]))) ops = ops.slice(k);
      else if (n.from === 0) E.set(n.tx, n.ty, null);
      else console.warn(`sim-client: node ${n.tx}_${n.ty} sent ops from ${n.from}, ${have.length} applied`);
    }
    if (!ops.length) return true;
    const v = cache.view(n.tx, n.ty);
    if (!v) return false;
    const node = editNodeOps(frame, n.tx, n.ty, v, ops, E.get(n.tx, n.ty)?.ops ?? []);
    let region: Region = null;
    for (const op of ops) {
      const r = opRegion(frame, op);
      region = region ? [Math.min(region[0], r[0]), Math.min(region[1], r[1]), Math.max(region[2], r[2]), Math.max(region[3], r[3])] : r;
    }
    E.set(n.tx, n.ty, node, region);
    return true;
  }

  eventsSince(tick: number) {
    const E = this.events;
    let i = E.length;
    while (i > 0 && E[i - 1].tick > tick) i--;
    return E.slice(i);
  }

  results(kind: CommandResult['kind'], role?: Role) {
    const of = (o: CommandResult) => o.kind === kind && (!role || o.role === role);
    const mine = this.outcomes.filter(of);
    if (mine.length) this.outcomes = this.outcomes.filter((o) => !of(o));
    return mine;
  }

  seat() { return this.last?.player.seat ?? null; }
  /** the player's kit as last sent (null: they carry nothing) */
  kit() { return this.last?.player.kit ?? null; }
  pickups() { return this.lying; }
  emptyStands() { return this.emptied; }
  held<K extends SentKey>(k: K) { return this.sent[k]; }
  flags() { return this.flagList; }
  ack() { return this.last?.player.ack ?? null; }
  driver() { return this.last?.player.driver ?? null; }
  driverNotes() { return this.last ? this.reads.take(this.events, this.last.player.id, this.seat(), 'drive', this.tick).map((e) => e.note) : []; }
  // (sent: the snapshots' copy, not the one run ahead)
  craftOf(sent = false): CraftView | null {
    const seat = this.seat(), c = seat?.role === 'pilot' ? this.craftList.get(seat.entity.id) ?? null : null;
    const p = c && !sent ? this.prediction?.coreOf(c.id) : null;
    return p ? { ...c!, core: p } : c;
  }
  crafts(): readonly CraftView[] { return [...this.craftList.values()]; }
  hooks(): readonly SeenHook[] { return this.drawn?.hooks ?? []; }
  drivers(): readonly [number, PlayerId][] { return this.last?.drivers ?? []; }
  passengers() {
    const all = this.last?.passengers ?? [], own = this.ownAim, me = this.last?.player.id, seat = this.seat();
    if (!own || !seat || seat.role !== 'passenger' || own.on !== `${seat.entity.kind} ${seat.entity.id} ${seat.index}`) return all;
    if (this.aimedFor?.of !== all || this.aimedFor.aim !== own.a) {
      this.aimedFor = { of: all, aim: own.a, out: all.map((p) => (p[2] === me ? [p[0], p[1], p[2], p[3], own.a] as Passenger : p)) };
    }
    return this.aimedFor.out;
  }
  // The own gunner's mount aim: drawn as the page has it (the host's comes back a round trip later, a turret behind the
  // crosshair), sent at most AIM_HZ times a second and only when it moved (a gun held still sends nothing)
  private ownAim: { on: string; a: MountAim } | null = null;
  private aimSent: { at: number; a: MountAim | null } = { at: -Infinity, a: null };
  private aimedFor: { of: readonly Passenger[]; aim: MountAim; out: Passenger[] } | null = null;
  aimMount(yaw: number, pitch: number) {
    const seat = this.seat();
    if (!seat || seat.role !== 'passenger' || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
    const on = `${seat.entity.kind} ${seat.entity.id} ${seat.index}`, a: MountAim = [yaw, pitch], was = this.ownAim?.a;
    if (!was || this.ownAim!.on !== on || Math.abs(was[0] - yaw) > 1e-4 || Math.abs(was[1] - pitch) > 1e-4) this.ownAim = { on, a };
    const S = this.aimSent, now = performance.now(), last = S.a;
    if (now - S.at < 1000 / AIM_HZ || (last && Math.abs(last[0] - yaw) < AIM_STILL && Math.abs(last[1] - pitch) < AIM_STILL)) return;
    S.at = now;
    S.a = a;
    this.send({ kind: 'aim', yaw, pitch });
  }
  // (the craft run ahead tells its own a round trip before the host's word on them: those then not told again)
  craftEvents(): CraftEventOf[] {
    if (!this.last) return [];
    const P = this.prediction, c = this.craftOf(true), ahead = c && P?.coreOf(c.id) ? P : null;
    const host = this.reads.take(this.events, this.last.player.id, this.seat(), 'craft', this.tick);
    const out = (ahead ? host.filter((x) => !ahead.heard(x.e, x.tick)) : host).map((x) => ({ craft: x.craft, e: x.e }) as CraftEventOf);
    return ahead ? out.concat(ahead.tell()) : out;
  }
}

/** a snapshot as the client holds it: all its cars and people, each as last sampled, and all the cars out of the
 * traffic, bodies and avatars it holds (TrafficMirror read) */
export type Taken = Omit<Snapshot, 'cars' | 'people' | 'riders' | 'boats' | 'avatars' | 'bodies' | 'detached'> & { cars: Sampled<CarState>[]; people: Sampled<PersonState>[];
  riders: Sampled<PersonState>[]; boats: BoatView | null; avatars: AvatarState[]; bodies: [number, BodyDraw][]; detached: CarState[] };

// A correction (a new sample of a car where the one before was reckoned elsewhere) is blended out over BLEND_S s, eased
// in and out (an exponential's first frame would be a kick); one over SNAP m (a car put elsewhere) is not
const BLEND_S = 0.3, SNAP = 4;
const left = (t: number, from: number) => { const u = Math.min(1, (t - from) * STEP / BLEND_S); return 1 - u * u * (3 - 2 * u); };
// the far traffic's roads listed round a place, again once the viewer is FAR_MOVE m from it
const FAR_MOVE = 100;
interface Reckoned<T> { st: Sampled<T>; old: Sampled<T> | null; es: number; eo: number; from: number }
// the samples of a list in place of the last (a new one's correction worked out when it is next reckoned)
function resample<T extends { id: number }>(R: Map<number, Reckoned<T>>, list: readonly Sampled<T>[], seen: { has(id: number): boolean }) {
  for (const st of list) {
    const r = R.get(st.id);
    if (!r) R.set(st.id, { st, old: null, es: 0, eo: 0, from: 0 });
    else if (r.st !== st) { r.old = r.st; r.st = st; }
  }
  if (R.size > list.length) for (const id of R.keys()) if (!seen.has(id)) R.delete(id);
}

/** the client's copy of the traffic, set from snapshots: what the presentation reads of the traffic (view/life.ts,
 * nav/): the agents between their last two ticks and the path maths that place them (the static roads and footways,
 * re-run on the client's own TrafficData), the signals, trains, boats, the bodies' poses. Read only: what is drawn
 * where is the view's (view/life.ts) */
export class TrafficMirror {
  // the roads, footways and signals, and where on them things are drawn: the sim's own code (sim/road-net.ts)
  private readonly net: RoadNet;
  private readonly carsById = new Map<number, Car>();
  private readonly peopleById = new Map<number, Person>();
  private readonly draws = new Map<number, BodyDraw>();
  // the cars and people as last sent (a snapshot carries what changed since: sim/agent-wire.ts); the samples the cars
  // and people drawn are reckoned on from, and the corrections being blended out
  private readonly wire: AgentRead;
  private readonly sampled = new Map<number, Reckoned<CarState>>();
  private readonly walking = new Map<number, Sampled<PersonState>>();
  readonly cars: Car[] = [];
  readonly detachedCars: Car[] = [];
  people: Person[] = [];
  riders: Person[] = [];
  /** how far into the tick drawn the render clock is (s, under STEP) */
  acc = 0;
  private t = 0;
  boats: BoatView | null = null;
  /** the trains' coaches at the render clock, or at world time t (s) and hour: the host's timetable worked out here */
  readonly trains: { coaches(): IterableIterator<CoachPose>; at(t: number, hour: number): IterableIterator<CoachPose> };
  // the snapshot's tick and hour, and the world clock (s) at the render clock
  private tick = 0;
  private hour = 12;
  private clock = 0;
  /** the players' own bodies on foot (avatarPose: where one is drawn) */
  avatars: AvatarState[] = [];
  /** where the driver's own car is drawn when its client runs it ahead (null: as the snapshots have it) */
  own: ((c: Car, draw: BodyDraw | undefined) => RoadPose | null) | null = null;
  readonly bodies = {
    owns: (c: Car) => !!this.draws.get(c.id)?.owns,
    pose: (c: Car, a: number, under: RoadPose) => this.bodyPose(c, a, under),
  };

  /** data: a TrafficData of its own (its paths are prepared in place: never the sim's); ground: the page's */
  constructor(data: TrafficData, ground: Ground | null) {
    this.net = new RoadNet(data);
    this.net.ground = ground;
    this.wire = new AgentRead((e) => this.net.roads[e].L);
    const table = new Timetable(data.trains ?? []);
    this.trains = { coaches: () => table.coaches(this.clock, this.hour), at: (t, hour) => table.coaches(t, hour) };
    this.flow = new Flow(this.net.roads);
  }

  private readonly flow: Flow;
  private readonly flowCar: FlowCar = { lane: 0, s: 0, bus: false, col: '' };
  private readonly flowStub = { kind: 'car', e: 0, lane: 0, len: 0, prev: -1, next: -1, prevOff: 0, off: 0 } as unknown as Car;
  private readonly flowPose: CarPose = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  private readonly sentRoads = new Set<number>();

  /** the far traffic at the render clock round (x, z): the flow cars from the agents' circle (ACTIVE_R) out to far m,
   * on the roads none of whose cars the host sends (their cars are the agents); each with its pose and look. seen: whether
   * a road's cars may be seen (a sphere round all of it: x, height, z across, radius), the others left out */
  farCars(x: number, z: number, far: number, each: (pose: CarPose, car: FlowCar, len: number) => void, seen?: (x: number, y: number, z: number, r: number) => boolean) {
    const sent = this.sentRoads, d = carsAt(this.hour), P = this.flowPose, c = this.flowStub, f = this.flowCar, near2 = ACTIVE_R * ACTIVE_R;
    const roads = this.net.roads;
    sent.clear();
    for (const car of this.cars) sent.add(car.e);
    const R = this.farRoads;
    if (R.far !== far || (R.x - x) ** 2 + (R.z - z) ** 2 > FAR_MOVE * FAR_MOVE) {
      R.x = x; R.z = z; R.far = far; R.list.length = 0;
      roads.forEach((e, i) => { const m = e.p[e.p.length >> 1]; if (Math.sqrt((m[0] - x) ** 2 + (m[1] - z) ** 2) - e.L / 2 <= far + FAR_MOVE) R.list.push(i); });
    }
    for (const i of R.list) {
      if (sent.has(i)) continue;
      const e = roads[i], m = e.p[e.p.length >> 1], r = Math.sqrt((m[0] - x) ** 2 + (m[1] - z) ** 2);
      // (the middle point need not be halfway along: every point is within L of it; a road all inside the agents'
      // circle has none of its flow cars drawn)
      if (r - e.L / 2 > far || r + e.L < ACTIVE_R) continue;
      if (seen && !seen(m[0], m[2], m[1], e.L)) continue;
      for (let j = 0, n = this.flow.count(i, d); j < n; j++) {
        this.flow.car(i, j, n, this.clock, f);
        const len = f.bus ? 12 : VEHICLES[f.vt ?? 'car'].len;
        c.e = i; c.lane = f.lane; c.len = len; c.off = laneOffset(e, f.lane);
        this.net.carPose(c, f.s, c.off, P);
        const d2 = (P.x - x) ** 2 + (P.z - z) ** 2;
        if (d2 > near2 && d2 < far * far) each(P, f, len);
      }
    }
  }
  // the roads that may have far traffic round (x, z)
  private readonly farRoads = { x: 0, z: 0, far: -1, list: [] as number[] };

  get heads() { return this.net.heads; }
  get peds() { return this.net.peds; }
  get ground() { return this.net.ground; }
  carPose: RoadNet['carPose'] = (c, s, off, out) => this.net.carPose(c, s, off, out);
  pathPoint: RoadNet['carPoint'] = (c, s, out, off) => this.net.carPoint(c, s, out, off);
  personPoint: RoadNet['personPoint'] = (p, ds, out, flat) => this.net.personPoint(p, ds, out, flat);
  /** a signal's state now: green, amber, red */
  signal = (ctrl: number, axis: number) => signalAt(this.net.ctrls[ctrl], this.t, axis);
  roadVehicles = (): Car[] => this.detachedCars.length ? [...this.cars, ...this.detachedCars] : this.cars;

  /** snapshot s with all the cars and people held after it, read in the order the session sent them (each one, as it
   * arrives) */
  read(s: Snapshot): Taken {
    const [people, riders] = this.wire.readPeople(s.people, s.riders, s.gone[1], s.tick);
    return { ...s, cars: this.wire.readCars(s.cars, s.gone[0], s.tick), people, riders,
      boats: this.wire.readBoats(s.boats, s.gone[2]), ...this.wire.readHeld(s) };
  }

  /** a new session: what the last one sent of the cars and people forgotten */
  forget() { this.wire.clear(); }

  /** the snapshot's agents in place of the last (one object per id) */
  apply(s: Taken) {
    const T = this;
    T.t = s.t; T.tick = s.tick; T.hour = s.hour;
    // (a car the session took out of the traffic is a detached one from that tick: the traffic's sample of it is
    // dropped once its gone comes)
    const out = s.detached.length ? new Set(s.detached.map((c) => c.id)) : null;
    const cars = (list: CarState[], into: Car[], seen: Set<number>, skip: Set<number> | null) => {
      into.length = 0;
      for (const st of list) {
        if (skip?.has(st.id)) continue;
        let c = this.carsById.get(st.id);
        if (!c) this.carsById.set(st.id, c = { kind: 'car' } as Car);
        Object.assign(c, st);
        into.push(c);
        seen.add(st.id);
      }
    };
    const seenCars = new Set<number>();
    cars(s.cars, T.cars, seenCars, out);
    cars(s.detached, T.detachedCars, seenCars, null);
    for (const id of this.carsById.keys()) if (!seenCars.has(id)) this.carsById.delete(id);
    resample(this.sampled, s.cars, seenCars);
    const seenPeople = new Set<number>();
    const people = (list: PersonState[]) => list.map((st) => {
      let p = this.peopleById.get(st.id);
      if (!p) this.peopleById.set(st.id, p = { kind: 'person' } as Person);
      Object.assign(p, st);
      seenPeople.add(st.id);
      return p;
    });
    T.people = people(s.people);
    T.riders = people(s.riders);
    for (const id of this.peopleById.keys()) if (!seenPeople.has(id)) this.peopleById.delete(id);
    const W = this.walking;
    W.clear();
    for (const l of [s.people, s.riders]) for (const st of l) W.set(st.id, st);
    this.draws.clear();
    for (const [id, d] of s.bodies) this.draws.set(id, d);
    this.boats = s.boats;
    this.avatars = s.avatars;
  }

  /** the cars and people where they are at render time t (ticks, as a snapshot's tick: its state is that at
   * t = tick), each reckoned on along its way from its last sample at the speed sent; a car's correction (where the
   * sample before had it now, less where this one has it) blended out; the trains' clock set to t */
  reckon(t: number) {
    this.net.clock = this.clock = this.t + (t - this.tick) * STEP;
    const R = this.sampled, roads = this.net.roads;
    for (const c of this.cars) {
      const r = R.get(c.id);
      if (!r) continue;
      const st = r.st, s = reckon(st.s, st.v, st.at, t);
      if (r.old) {
        const o = r.old, k = left(t, r.from);
        // (the sample before on the road before this one's: its way less that road's length)
        const shift = st.e === o.e ? 0 : st.prev === o.e ? -roads[o.e].L : NaN, es = reckon(o.s, o.v, o.at, t) + r.es * k + shift - s;
        r.es = Math.abs(es) < SNAP ? es : 0;
        r.eo = st.e === o.e ? o.off + r.eo * k - st.off : 0;
        r.from = t;
        r.old = null;
      }
      const k = left(t, r.from);
      c.s = s + r.es * k;
      c.off = st.off + r.eo * k;
    }
    for (const list of [this.people, this.riders]) for (const p of list) {
      const st = this.walking.get(p.id);
      if (!st || st.wait) continue;
      const ds = st.v * (t - st.at) * STEP;
      p.s = st.s + ds * st.dir;
      p.ph = st.ph + ds * (st.bike ? PH_RIDE : PH_WALK);
    }
  }

  /** where avatar a is drawn a (0..1) of the way from its tick before to its tick */
  avatarPose(a: AvatarState, alpha: number, out: Pose): Pose {
    const p = a.prev, q = a.pose, dh = Math.atan2(Math.sin(q.h - p.h), Math.cos(q.h - p.h));
    out.x = p.x + (q.x - p.x) * alpha; out.y = p.y + (q.y - p.y) * alpha; out.z = p.z + (q.z - p.z) * alpha;
    out.h = p.h + dh * alpha;
    return out;
  }

  // as LifePhysics.pose (sim/body-pose.ts drawnBodyPose, the same code): a parked car or a wreck where it is, a body
  // between its last two poses, the fade back onto its path blended out
  private bodyPose(c: Car, a: number, under: RoadPose): RoadPose {
    const d = this.draws.get(c.id);
    return this.own?.(c, d) ?? drawnBodyPose(d, a, c.detachedPose ?? under, STEP);
  }
}
