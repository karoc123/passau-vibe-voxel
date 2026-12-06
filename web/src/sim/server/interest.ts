// What a session is sent of the world: what lies within a radius of its kind (Radii) of where its player is (their view's focus
// and viewer, their seat's entity, the entity they follow), their own seat's entity always. A thing sent stays sent
// until it is HOLD m further out, so one going back and forth along the edge does not blink. A session whose player is
// nowhere (a tool's, a page's before its first view) is sent everything: one that is somewhere a moment later only
// loses what is far from it. No three.js, no DOM (tools/core-deps.mjs).
import { at } from '../path';
import { carSlack, farLook } from '../agent-wire';
import type { SimEvent } from '../contract/events';
import type { EntityKind, EntityRef, PlayerId } from '../contract/ids';
import type { WorldSim } from '../world-sim';
import type { Car } from '../types';
import { LEG_PLACES } from '../traffic';

/** how far (m) past the radius a thing already sent is still sent */
const HOLD = 50;
/** the default radius beyond the street life's (sim/road-net.ts ACTIVE_R): a long way is simulated wholly when one of
 * its ends or its middle is in a circle, so its agents reach a little out */
const SEND_MARGIN = 150;
/** the cells (m) the cars' places are kept in, so a session looks at those round its eye only (Sight.carsNear) */
const CELL = 250;

/** the radius (m) each kind is sent in: cars, people, the rest (bodies go with their cars) */
export interface Radii { car: number; person: number; other: number }
// Every car of the city is the host's (sim/traffic.ts, the roster) and the page draws only those it is sent, so cars
// go out as far from the eye as a car is drawn (view/life.ts FAR_R), each only as exact as a pixel there (agent-wire.ts carSlack).
// People are spawned and dropped no nearer than PED_POP_R (150 m) from the viewer (sim/road-net.ts), so one coming
// into sight at 200 m is no new pop. The rest (crafts, avatars, bodies, events) is seen from further off than people.
const CAR_R = 1500, PERSON_R = 200, OTHER_R = 1050;

/** the radii of a host whose street life reaches activeR m; one number (a tool's, ?interest=): that for everything */
export function radii(activeR: number, one?: number): Radii {
  if (one) return { car: one, person: one, other: one };
  return { car: CAR_R, person: PERSON_R, other: Math.max(OTHER_R, activeR + SEND_MARGIN) };
}

// the cars' indices by cell (a grid over the roads' bounds, x0 z0 its corner, w by h cells, one more round it for what
// lies past them): the cell's ones from order[start[k]] to order[start[k + 1]] (counting sort, two passes a tick)
interface Cells { x0: number; z0: number; w: number; h: number; start: Int32Array; order: Int32Array }
// cars: x, z by index (the cars, then the legs, then the detached); ids, limits: of the cars and legs, the id and their
// road's limit (m/s) by index, the limit negative for one on another road than a tick before; since: the last tick a
// leg's speed changed (an agent's: this tick, any of it may have); index: by id, the index of a car or leg of this tick
// (stamp: the tick it was of); people: x, z (the people, then the riders)
interface Places {
  tick: number; n: number; cars: Float64Array; ids: Float64Array; limits: Float64Array; since: Float64Array; index: Int32Array; stamp: Int32Array
  people: Float64Array; cells: Cells
}

function grid(sim: WorldSim): Cells {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const e of sim.traffic.net.roads) for (const q of e.p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
  if (!(x1 >= x0)) x0 = x1 = z0 = z1 = 0;
  const w = Math.floor((x1 - x0) / CELL) + 3, h = Math.floor((z1 - z0) / CELL) + 3;
  return { x0: x0 - CELL, z0: z0 - CELL, w, h, start: new Int32Array(w * h + 1), order: new Int32Array(0) };
}
// the cell of (x, z) in G, those past its edge in its edge's
const cellOf = (G: Cells, x: number, z: number) =>
  Math.min(G.w - 1, Math.max(0, Math.floor((x - G.x0) / CELL))) * G.h + Math.min(G.h - 1, Math.max(0, Math.floor((z - G.z0) / CELL)));

// the agents' places (x, z by index: the cars, then the legs, then the detached; the people, then the riders) at a
// tick, shared by the sessions of one sim
const placed = new WeakMap<WorldSim, Places>();

function places(sim: WorldSim): Places {
  const T = sim.traffic, n = T.cars.length + T.legs.length + T.detachedCars.length + T.people.length + T.riders.length;
  let P = placed.get(sim);
  if (P && P.tick === sim.tick && P.n === n) return P;
  const nc = T.cars.length, nl = T.legs.length;
  const cars = new Float64Array(2 * (nc + nl + T.detachedCars.length)), ids = new Float64Array(nc + nl), limits = new Float64Array(nc + nl);
  const since = new Float64Array(nc + nl).fill(sim.tick);
  const people = new Float64Array(2 * (T.people.length + T.riders.length));
  const pt = { x: 0, y: 0, z: 0 }, { roads, peds } = T.net;
  let i = 0;
  // (an agent placed as a leg is: each is within a few hundred metres of a player, sent whatever)
  const put = (c: Car, j: number) => { const turned = T.placeOf(c); cars[2 * j] = c.px!; cars[2 * j + 1] = c.pz!; ids[j] = c.id; limits[j] = turned ? -roads[c.e].v : roads[c.e].v; };
  for (let j = 0; j < nc; j++) put(T.cars[j], j);
  // (the legs as their step placed them, when that was this tick's: thousands of them, each touched once a tick)
  const L = T.legPlaces;
  if (T.legPlacesTick === T.tickNumber && L.length >= LEG_PLACES * nl) {
    for (let j = 0, o = 0; j < nl; j++, o += LEG_PLACES) {
      cars[2 * (nc + j)] = L[o]; cars[2 * (nc + j) + 1] = L[o + 1]; ids[nc + j] = L[o + 2]; limits[nc + j] = L[o + 3]; since[nc + j] = L[o + 4];
    }
  } else for (let j = 0; j < nl; j++) put(T.legs[j], nc + j);
  i = 2 * (nc + nl);
  let index = P?.index ?? new Int32Array(0), stamp = P?.stamp ?? new Int32Array(0);
  for (let j = 0; j < nc + nl; j++) {
    const id = ids[j];
    if (id >= index.length) { const L = 2 * id + 1024, a = new Int32Array(L), b = new Int32Array(L).fill(-1); a.set(index); b.set(stamp); index = a; stamp = b; }
    index[id] = j; stamp[id] = sim.tick;
  }
  for (const c of T.detachedCars) { const p = c.detachedPose; cars[i++] = p?.x ?? NaN; cars[i++] = p?.z ?? NaN; }
  const cells = P?.cells ?? grid(sim), m = cars.length >> 1, start = cells.start, at0 = new Int32Array(m);
  if (cells.order.length < m) cells.order = new Int32Array(2 * m);
  start.fill(0);
  for (let j = 0; j < m; j++) {
    const x = cars[2 * j];
    at0[j] = x === x ? cellOf(cells, x, cars[2 * j + 1]) : -1;
    if (at0[j] >= 0) start[at0[j] + 1]++;
  }
  for (let k = 0; k < cells.w * cells.h; k++) start[k + 1] += start[k];
  const fill = start.slice(0, -1);
  for (let j = 0; j < m; j++) if (at0[j] >= 0) cells.order[fill[at0[j]]++] = j;
  i = 0;
  for (const list of [T.people, T.riders]) for (const p of list) { at(peds[p.e], p.s, 0, pt); people[i++] = pt.x; people[i++] = pt.y; }
  placed.set(sim, P = { tick: sim.tick, n, cars, ids, limits, since, index, stamp, people, cells });
  return P;
}

// a number by car id (the roster's ids count up from 0), as a map is asked: thousands of cars a tick, each a map's get
// cost the host most of a far car's look (0: none)
class ByCar {
  a = new Int32Array(1024);
  get(id: number) { return id < this.a.length && this.a[id] !== 0 ? this.a[id] : undefined; }
  set(id: number, n: number) {
    if (id >= this.a.length) { const b = new Int32Array(2 * id + 1024); b.set(this.a); this.a = b; }
    this.a[id] = n;
  }
  delete(id: number) { if (id < this.a.length) this.a[id] = 0; }
}
type Ids = { car: ByCar } & Record<Exclude<EntityKind, 'car'>, Map<number, number>>;
const ids = (): Ids => ({ car: new ByCar(), person: new Map(), craft: new Map(), avatar: new Map() });
/** every how many snapshots the things not held in the last two are forgotten (Sight.seen) */
// how many snapshots a car steady since a look is held without another: its speed sent to the cm/s, the client's
// reckoning strays under 2 cm in them
const HOLD_LOOKS = 60;
const FORGET = 64;

/** one session's sight: look (where its player is), then sees for each thing, then done */
export class Sight {
  private xs: number[] = [];
  private zs: number[] = [];
  private own: EntityRef | null = null;
  // where the player sees from (their view's viewer; NaN: none given, the cars then go by all their places)
  private ex = NaN;
  private ez = NaN;
  // whether the player's seat is a car out of the cars' radius round the eye (carsNear then finds no candidates)
  private ownFar = false;
  private readonly near_: number[] = [];
  // the last snapshot each thing is held in, by number (n: this one's), kept from snapshot to snapshot: thousands of
  // far cars a tick, each a set's add into one cleared every snapshot cost the host most of what they cost. A thing
  // seen is held in that snapshot, a car looked at only every few ticks till its next look's (carLook)
  private readonly seen = ids();
  // the tick of the last look at each car (carLook)
  private readonly lookedAt = new ByCar();
  private n = 1;
  private where: Places | null = null;
  /** how far (m) the last thing seen is from the nearest place of the player (0: their own) */
  d = 0;

  constructor(readonly r: Radii) {}

  /** where player is in sim (false: nowhere, so everything is seen); a new snapshot's start */
  look(sim: WorldSim, player: PlayerId): boolean {
    const P = sim.players.get(player), xs = this.xs, zs = this.zs;
    xs.length = zs.length = 0;
    this.own = P?.seat?.entity ?? null;
    this.ex = P?.view?.viewer ? P.view.viewer.x : NaN;
    this.ez = P?.view?.viewer ? P.view.viewer.z : NaN;
    if (P?.view) {
      xs.push(P.view.focus.x); zs.push(P.view.focus.z);
      if (P.view.viewer) { xs.push(P.view.viewer.x); zs.push(P.view.viewer.z); }
    }
    this.ownFar = false;
    for (const ref of [this.own, P?.follow]) {
      const p = ref && sim.entities.pose(ref);
      if (p) { xs.push(p.x); zs.push(p.z); }
      if (p && ref === this.own && ref.kind === 'car') this.ownFar = !(Math.hypot(p.x - this.ex, p.z - this.ez) < this.r.car);
    }
    this.where = xs.length ? places(sim) : null;
    return xs.length > 0;
  }

  /** whether the last look found the player somewhere */
  get somewhere() { return this.xs.length > 0; }

  /** whether (x, z) is within d m of where the player is */
  near(x: number, z: number, d = this.r.other) {
    const xs = this.xs, zs = this.zs, d2 = d * d;
    for (let i = 0; i < xs.length; i++) if ((x - xs[i]) ** 2 + (z - zs[i]) ** 2 <= d2) return true;
    return false;
  }

  // how far (x, z) is from the nearest place of the player
  private far(x: number, z: number) {
    const xs = this.xs, zs = this.zs;
    let d2 = Infinity;
    for (let i = 0; i < xs.length; i++) d2 = Math.min(d2, (x - xs[i]) ** 2 + (z - zs[i]) ** 2);
    return Math.sqrt(d2);
  }

  /** whether the thing of kind and id at (x, z) is sent (and noted as sent) */
  sees(kind: EntityKind, id: number, x: number, z: number) {
    const own = this.own?.kind === kind && this.own.id === id;
    const r = kind === 'car' ? this.r.car : kind === 'person' ? this.r.person : this.r.other;
    // (a car by how far it is from the eye, as that is how big it is drawn: from the focus too, it would be sent in two
    // circles, a looking-down player's hundreds more cars than the page could tell from specks)
    this.d = own ? 0 : kind === 'car' && this.ex === this.ex ? Math.hypot(x - this.ex, z - this.ez) : this.far(x, z);
    const M = this.seen[kind];
    if (!own && !(this.d <= r || (this.d <= r + HOLD && (M.get(id) ?? -Infinity) >= this.n - 1))) return false;
    M.set(id, Math.max(this.n, M.get(id) ?? -Infinity));
    return true;
  }
  /** the indices (as car takes them) of the cars that may be seen now, those in the cells round the eye, in no order
   * (null: any may be, each to be asked) */
  carsNear(): number[] | null {
    const P = this.where;
    if (!P || this.ex !== this.ex || this.ownFar) return null;
    const R = this.r.car + HOLD, out = this.near_;
    out.length = 0;
    const G = P.cells, lo = cellOf(G, this.ex - R, this.ez - R), hi = cellOf(G, this.ex + R, this.ez + R);
    const cx0 = Math.floor(lo / G.h), cz0 = lo % G.h, cx1 = Math.floor(hi / G.h), cz1 = hi % G.h;
    for (let cx = cx0; cx <= cx1; cx++) {
      // (a column's cells are one run of order; of each, those that reach into the circle)
      const x = G.x0 + cx * CELL, dx = Math.max(0, x - this.ex, this.ex - x - CELL), dz = Math.sqrt(Math.max(0, R * R - dx * dx));
      const a = G.start[cx * G.h + Math.max(cz0, Math.floor((this.ez - dz - G.z0) / CELL))];
      const b = G.start[cx * G.h + Math.min(cz1, Math.floor((this.ez + dz - G.z0) / CELL)) + 1];
      for (let j = a; j < b; j++) out.push(G.order[j]);
    }
    return out;
  }
  /** the look at the i-th car or leg (as car takes them; one of carsNear): 0 it is not sent; -1 it is, its copy holding
   * without a look; else its slack (carSlack), d set, m every how many snapshots it is looked at while it changes
   * (farLook) and hold how many (from this one) it is held without another look. A leg steady since the last look
   * (its speed, so the client's reckoning, the same: Car.vAt) is looked at again only after HOLD_LOOKS; one that
   * changed on its next turn of every m; one the client holds none of, one on another road than a tick before (the
   * road each page holds it on is the host's) and one near the radius's edge now */
  carLook(i: number): number {
    const P = this.where!, C = P.cars, id = P.ids[i], dx = C[2 * i] - this.ex, dz = C[2 * i + 1] - this.ez, d2 = dx * dx + dz * dz;
    const r = this.r.car, n = this.n, H = this.seen.car.a, v = P.limits[i];
    // (the distance squared first: most are out of reach or held)
    if (d2 > (r + HOLD) ** 2 && !(this.own?.kind === 'car' && this.own.id === id)) return 0;
    const held = d2 <= r * r && v > 0 && id < H.length && H[id] >= n;
    if (held && P.since[i] <= this.lookedAt.a[id]) return -1;
    const m = d2 <= r * r ? farLook(carSlack(Math.sqrt(d2)), Math.abs(v)) : 1;
    if (held && (n + id) % m !== 0) return -1;
    if (!this.car(id, i)) return 0;
    this.m = m;
    this.hold = d2 <= r * r ? HOLD_LOOKS : 1;
    this.seen.car.set(id, n + this.hold - 1);
    this.lookedAt.set(id, P.tick);
    return carSlack(this.d);
  }
  /** of the car of the last carLook: every how many snapshots it is looked at while it changes, how many it is held
   * from this one without another look (carLook) */
  m = 1;
  hold = 1;
  /** the i-th car was looked at but not sent its speed (within its slack): looked at on its turns till it is */
  unsteady(i: number) { this.lookedAt.a[this.where!.ids[i]] = -1; }
  /** whether a car the client holds without a look (carLook) is still the host's and within reach of the eye */
  keeps(id: number): boolean {
    const P = this.where;
    const j = P && id < P.stamp.length && P.stamp[id] === P.tick ? P.index[id] : -1, C = P?.cars;
    if (j >= 0 && (C![2 * j] - this.ex) ** 2 + (C![2 * j + 1] - this.ez) ** 2 <= (this.r.car + HOLD) ** 2) return true;
    this.seen.car.delete(id);
    return false;
  }
  /** sees for the i-th car of the traffic's cars, legs, then detached cars, person of its people then riders */
  car(id: number, i: number) { const C = this.where!.cars; return this.sees('car', id, C[2 * i], C[2 * i + 1]); }
  person(id: number, i: number) { const C = this.where!.people; return this.sees('person', id, C[2 * i], C[2 * i + 1]); }

  /** whether a thing of kind and id is sent now or was in the last snapshot (an event about it is then sent) */
  has(kind: EntityKind, id: number) { return (this.seen[kind].get(id) ?? -Infinity) >= this.n - 1; }

  /** whether event e is sent: one that happened somewhere (its at, or pose) if it is near; one about an entity (or a
   * person of the crowd) if that entity is sent or was; one about a player only (a seat taken) always */
  event(e: SimEvent) {
    const place = 'at' in e ? e.at : 'pose' in e ? e.pose : null;
    if (place) return this.near(place.x, place.z, this.r.other + HOLD);
    if ('entity' in e) return this.has(e.entity.kind, e.entity.id);
    if ('person' in e) return this.has('person', e.person);
    return true;
  }

  /** the snapshot's end: what it held is what the next one keeps a while */
  done() {
    if (this.n % FORGET === 0) for (const M of [this.seen.person, this.seen.craft, this.seen.avatar]) for (const [id, n] of M) if (n < this.n - 1) M.delete(id);
    this.n++;
  }
}
