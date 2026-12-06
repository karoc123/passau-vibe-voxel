// What a session is sent of the world: what lies within a radius of its kind (Radii) of where its player is (their view's focus
// and viewer, their seat's entity, the entity they follow), their own seat's entity always. A thing sent stays sent
// until it is HOLD m further out, so one going back and forth along the edge does not blink. A session whose player is
// nowhere (a tool's, a page's before its first view) is sent everything: one that is somewhere a moment later only
// loses what is far from it. No three.js, no DOM (tools/core-deps.mjs).
import { at } from '../path';
import type { SimEvent } from '../contract/events';
import type { EntityKind, EntityRef, PlayerId } from '../contract/ids';
import type { WorldSim } from '../world-sim';

/** how far (m) past the radius a thing already sent is still sent */
const HOLD = 50;
/** the default radius beyond the street life's (sim/road-net.ts ACTIVE_R): a long way is simulated wholly when one of
 * its ends or its middle is in a circle, so its agents reach a little out */
const SEND_MARGIN = 150;
/** how far (m) a leg goes on along its road before it is placed again: thousands of them a tick, all of them out of
 * every player's circle (sim/road-net.ts ACTIVE_R) and sent within HOLD's slack, the exact place cost the host most of
 * a tick's snapshots */
const LEG_PLACE = 10;

/** the radius (m) each kind is sent in: cars, people, the rest (bodies go with their cars) */
export interface Radii { car: number; person: number; other: number }
// Every car of the city is the host's (sim/traffic.ts, the roster) and the page draws only those it is sent, so cars
// go out as far as a car is drawn (view/life.ts FAR_R), each only as exact as a pixel there (agent-wire.ts carSlack).
// People are spawned and dropped no nearer than PED_POP_R (150 m) from the viewer (sim/road-net.ts), so one coming
// into sight at 200 m is no new pop. The rest (crafts, avatars, bodies, events) is seen from further off than people.
const CAR_R = 1500, PERSON_R = 200, OTHER_R = 1050;

/** the radii of a host whose street life reaches activeR m; one number (a tool's, ?interest=): that for everything */
export function radii(activeR: number, one?: number): Radii {
  if (one) return { car: one, person: one, other: one };
  return { car: CAR_R, person: PERSON_R, other: Math.max(OTHER_R, activeR + SEND_MARGIN) };
}

interface Places { tick: number; n: number; cars: Float64Array; people: Float64Array }
// the agents' places (x, z by index: the cars, then the legs, then the detached; the people, then the riders) at a
// tick, shared by the sessions of one sim
const placed = new WeakMap<WorldSim, Places>();

function places(sim: WorldSim): Places {
  const T = sim.traffic, n = T.cars.length + T.legs.length + T.detachedCars.length + T.people.length + T.riders.length;
  let P = placed.get(sim);
  if (P && P.tick === sim.tick && P.n === n) return P;
  const cars = new Float64Array(2 * (T.cars.length + T.legs.length + T.detachedCars.length));
  const people = new Float64Array(2 * (T.people.length + T.riders.length));
  const pt = { x: 0, y: 0, z: 0 }, { roads, peds } = T.net;
  let i = 0;
  for (const c of T.cars) { at(roads[c.e], c.s, 0, pt); cars[i++] = pt.x; cars[i++] = pt.y; }
  for (const c of T.legs) {
    let q = c.placed;
    if (!q || q.e !== c.e || Math.abs(q.s - c.s) > LEG_PLACE) { at(roads[c.e], c.s, 0, pt); q = c.placed = { e: c.e, s: c.s, x: pt.x, z: pt.y }; }
    cars[i++] = q.x; cars[i++] = q.z;
  }
  for (const c of T.detachedCars) { const p = c.detachedPose; cars[i++] = p?.x ?? NaN; cars[i++] = p?.z ?? NaN; }
  i = 0;
  for (const list of [T.people, T.riders]) for (const p of list) { at(peds[p.e], p.s, 0, pt); people[i++] = pt.x; people[i++] = pt.y; }
  placed.set(sim, P = { tick: sim.tick, n, cars, people });
  return P;
}

type Ids = Record<EntityKind, Set<number>>;
const ids = (): Ids => ({ car: new Set(), person: new Set(), craft: new Set(), avatar: new Set() });

/** one session's sight: look (where its player is), then sees for each thing, then done */
export class Sight {
  private xs: number[] = [];
  private zs: number[] = [];
  private own: EntityRef | null = null;
  // what the last snapshot held, and what this one does
  private was = ids();
  private now = ids();
  private where: Places | null = null;
  /** how far (m) the last thing seen is from the nearest place of the player (0: their own) */
  d = 0;

  constructor(readonly r: Radii) {}

  /** where player is in sim (false: nowhere, so everything is seen); a new snapshot's start */
  look(sim: WorldSim, player: PlayerId): boolean {
    const P = sim.players.get(player), xs = this.xs, zs = this.zs;
    xs.length = zs.length = 0;
    this.own = P?.seat?.entity ?? null;
    if (P?.view) {
      xs.push(P.view.focus.x); zs.push(P.view.focus.z);
      if (P.view.viewer) { xs.push(P.view.viewer.x); zs.push(P.view.viewer.z); }
    }
    for (const ref of [this.own, P?.follow]) {
      const p = ref && sim.entities.pose(ref);
      if (p) { xs.push(p.x); zs.push(p.z); }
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
    this.d = own ? 0 : this.far(x, z);
    if (!own && !(this.d <= (this.was[kind].has(id) ? r + HOLD : r))) return false;
    this.now[kind].add(id);
    return true;
  }
  /** sees for the i-th car of the traffic's cars, legs, then detached cars, person of its people then riders */
  car(id: number, i: number) { const C = this.where!.cars; return this.sees('car', id, C[2 * i], C[2 * i + 1]); }
  person(id: number, i: number) { const C = this.where!.people; return this.sees('person', id, C[2 * i], C[2 * i + 1]); }

  /** whether a thing of kind and id is sent now or was in the last snapshot (an event about it is then sent) */
  has(kind: EntityKind, id: number) { return this.now[kind].has(id) || this.was[kind].has(id); }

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
    const was = this.was;
    this.was = this.now;
    for (const s of Object.values(was)) s.clear();
    this.now = was;
  }
}
