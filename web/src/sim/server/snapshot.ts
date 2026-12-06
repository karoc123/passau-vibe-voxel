// What the world sim publishes to a client after an update (the snapshot, ADR 0008; its types, plain
// data: sim/contract/snapshot.ts). It crosses to the page from a Web Worker or over a socket as it is, its numbers
// rounded to what is drawn (sim/agent-wire.ts); the gates check that (CloneLink). The client's copy of the traffic it is drawn from: client/sim-client.ts
// TrafficMirror.
//   takeSnapshot(sim, player, since)   the sim side (sim/server/sim-server.ts Session): the traffic's agents as they
//                                      are after the update (enough for the client's own path maths: Traffic.carPose,
//                                      personPoint), the bodies' drawn poses, boats, the avatars, the
//                                      crafts (their cores' state), the health of the lives it sees that changed, the events since (the crafts' and the drivers'
//                                      among them), the session's player's reads (id, seat, car, results, ack);
//                                      what is far from the player left out (its sight: interest.ts), what the
//                                      session holds already of the agents, bodies and avatars too (wire)
// No three.js, no DOM (tools/core-deps.mjs).
import type { Car } from '../types';
import type { BodyWire, CarState, CarWire, PersonWire } from '../contract/agents';
import { AgentWire, carSlack, npcSample, round, wireBody, wireCarBody, wireCore, wirePose } from '../agent-wire';
import type { CommandResult } from '../contract/commands';
import type { PlayerId } from '../contract/ids';
import type { Ack, AvatarWire, CraftState, DetachedWire, MountAim, NpcWire, Passenger, SeenHook, Snapshot } from '../contract/snapshot';
import type { WorldSim } from '../world-sim';
import type { Sight } from './interest';
import { lifeKey } from '../health';

// the crafts' wire states at the sim's tick, shared by its sessions (a core of its type's state: sim/crafts/index.ts
// asserts the contract's are the cores')
const craftsAt = new WeakMap<WorldSim, { tick: number; m: Map<number, { state: CraftState; key: string }> }>();
function craftStates(sim: WorldSim) {
  let C = craftsAt.get(sim);
  if (C?.tick === sim.tick) return C.m;
  const m = new Map<number, { state: CraftState; key: string }>();
  for (const c of sim.crafts.values()) {
    if (!c.placed) continue;
    const { core, json } = wireCore(c.core.save()), key = `${c.pilot} ${json}`;
    m.set(c.id, { state: { id: c.id, type: c.type, pilot: c.pilot, placed: c.placed, core } as CraftState, key });
  }
  craftsAt.set(sim, C = { tick: sim.tick, m });
  return m;
}

const npcsAt = new WeakMap<WorldSim, { tick: number; samples: Map<number, NpcWire> }>();

function npcSamples(sim: WorldSim) {
  let cache = npcsAt.get(sim);
  if (!cache) { cache = { tick: sim.tick, samples: new Map() }; npcsAt.set(sim, cache); }
  if (cache.tick !== sim.tick) { cache.samples.clear(); cache.tick = sim.tick; }
  return cache.samples;
}

// m: an NPC nearer the player is sent as its drift asks, one further only every few ticks
const NPC_NEAR = 150;

function* hurtLives(sim: WorldSim) { for (const h of sim.lives.values()) yield { key: lifeKey(h.life), hp: h.hp, max: h.max }; }

// what a client's path maths and drawing read of a car left out of the traffic (the contract's CarState, which Car
// extends): every key, an optional one undefined too (a car's object is reused by id: TrafficMirror apply).
// Object literals, not a copy by a list of keys: an object built key by key from a list (its optional keys undefined)
// is several times slower to make and to read (measured in A11: 0.7 ms a frame of the mirror's apply)
type Every<T> = { [K in keyof Required<T>]: T[K] };
const carState = (c: Car) => ({ id: c.id, e: c.e, lane: c.lane, s: round(c.s, 100), ds: round(c.ds, 100), off: round(c.off, 100),
  dOff: round(c.dOff, 100), prev: c.prev, prevOff: round(c.prevOff, 100), prev2: c.prev2, prev2Off: c.prev2Off, next: c.next,
  next2: c.next2, len: c.len, bus: c.bus, vt: c.vt, col: c.col, brake: c.brake, signal: c.signal, noise: c.noise, v: round(c.v, 100), wait: round(c.wait, 100),
  detachedPose: c.detachedPose && wirePose(c.detachedPose), shift: c.shift, turn: c.turn }) satisfies Every<CarState>;

/** the sim's state after its update for a session of player; since: the tick of the session's last snapshot (its events
 * after it); results: the player's command outcomes since; ack: the session's last seat
 * input taken; sight: which agents, bodies, crafts, avatars and events the session is sent (null: all); wire: what the
 * session was sent of the cars and people (none: they are sent whole) */
// what lies about is sent within this many metres of a player (it is found walking over it)
const PICKUPS_NEAR = 60;
// fires and air strikes are sent within this many metres of a player (seen from afar, its smoke further)
const FIRES_NEAR = 400;

export function takeSnapshot(sim: WorldSim, player: PlayerId, since: number, results: CommandResult[], ack: Ack | null = null,
  sight: Sight | null = null, wire = new AgentWire()): Snapshot {
  const T = sim.traffic, B = T.bodies, S = sight?.look(sim, player) ? sight : null;
  const cars: CarWire[] = [], detached: DetachedWire[] = [], people: PersonWire[] = [], riders: PersonWire[] = [];
  let i = 0;
  const tick = sim.tick;
  // (the agents and the legs alike: the page cannot tell which the host steers a car by)
  // (with thousands of legs, only those in the cells round the session's eye are asked: Sight.carsNear)
  // (each read from the places' arrays: the car itself only once it is looked at)
  const near = S?.carsNear(), nc = T.cars.length, nl = T.legs.length;
  if (near) {
    for (const j of near) if (j < nc + nl) {
      const k = S!.carLook(j);
      if (k <= 0) continue;
      const w = wire.car(j < nc ? T.cars[j] : T.legs[j - nc], tick, k, S!.m, S!.hold);
      if (w) cars.push(w);
      if (!wire.steady) S!.unsteady(j);
    }
    i = nc + nl;
  } else for (const list of [T.cars, T.legs]) for (const c of list) if (!S || S.car(c.id, i++)) {
    const w = wire.car(c, tick, S ? carSlack(S.d) : 1);
    if (w) cars.push(w);
  }
  for (const c of T.detachedCars) if (!S || S.car(c.id, i++)) {
    const d = B?.drawState?.(c), p = d?.p1, q = d?.p0, moving = !!p && !!q && !d.fade && (p.x !== q.x || p.y !== q.y || p.z !== q.z);
    const w = wire.detachedCar(carState(c), tick, moving);
    if (w) detached.push(w);
  }
  i = 0;
  for (const p of T.people) if (!S || S.person(p.id, i++)) { const w = wire.person(p, tick); if (w) people.push(w); }
  for (const p of T.riders) if (!S || S.person(p.id, i++)) { const w = wire.person(p, tick); if (w) riders.push(w); }
  const boats = T.boats && wire.boatsOf(T.boats);
  const bodies: [number, BodyWire][] = [];
  if (B?.drawState) for (const c of T.roadVehicles()) {
    if (S && !S.has('car', c.id)) continue;
    const d = B.drawState(c), w = d && wire.body(c.id, wireBody(d), tick);
    if (w) bodies.push([c.id, w]);
  }
  const avatars: AvatarWire[] = [], hooks: SeenHook[] = [], hoses: [PlayerId, number][] = [];
  for (const [id, owner] of sim.avatars) {
    const w = sim.players.get(owner)?.walk;
    if (!w || (S && !S.sees('avatar', id, w.pose.x, w.pose.z))) continue;
    // (down: drawn lying, the host's word only; on both poses, or a still one would differ from its prev each tick)
    const down = sim.lives.down.has(owner) || undefined;
    const a = wire.avatar({ id, player: owner, pose: { ...w.pose, down }, prev: { ...w.prev, down } });
    if (a) avatars.push(a);
    if (owner !== player && w.line && !sim.lives.down.has(owner)) hooks.push({ player: owner, ...w.line });
    const hose = sim.hoseOf(owner);
    if (hose != null) hoses.push([owner, hose]);
  }
  const npcs: NpcWire[] = [];
  if (sim.npcs.all.size) {
    const samples = npcSamples(sim);
    for (const [id, n] of sim.npcs.all) {
      const p = n.pose;
      if (S && !S.sees('avatar', id, p.x, p.z)) continue;
      let sample = samples.get(id);
      if (!sample) { sample = npcSample(id, p, n.prev); samples.set(id, sample); }
      const w = wire.npc(sample, tick, !!S && !S.near(p.x, p.z, NPC_NEAR));
      if (w) npcs.push(w);
    }
  }
  const drivers: [number, PlayerId][] = [];
  for (const id of sim.players.keys()) {
    const seat = sim.seat(id);
    if (seat?.role === 'driver' && (!S || S.has('car', seat.entity.id))) drivers.push([seat.entity.id, id]);
  }
  const crafts: CraftState[] = [], states = craftStates(sim);
  for (const c of sim.crafts.values()) {
    if (!c.placed || (S && !S.sees('craft', c.id, c.core.pose.x, c.core.pose.z))) continue;
    const s = states.get(c.id)!, w = wire.craft(s.state, s.key);
    if (w) crafts.push(w);
    if (c.type === 'paraglider' && c.pilot !== null && c.pilot !== player) {
      const line = sim.wingLine(c.id);
      if (line) hooks.push({ player: c.pilot, craft: c.id, ...line });
    }
  }
  // (a car held without a look that left the roster or the eye's reach: gone now, alike on every page)
  const gone = wire.done(near ? (id) => S!.keeps(id) : undefined);
  const passengers: Passenger[] = [];
  // (a mount aim to the hundredth of a rad: a barrel 1 m long by a cm at its muzzle)
  const aimed = (p: Passenger, a: MountAim | undefined) => { if (a) p.push([round(a[0], 100), round(a[1], 100)]); return p; };
  for (const [id, P] of sim.players) {
    const s = P.seat?.role === 'passenger' ? P.seat : null, e = s?.entity;
    if (s && (e?.kind === 'car' || e?.kind === 'craft') && sim.entities.exists(e) && (!S || S.has(e.kind, e.id))) passengers.push(aimed([e.kind, e.id, id, s.index], P.aim));
  }
  // (an NPC at a gun is drawn in its seat as a player is)
  for (const [id, g] of sim.gunners) if (!S || S.has('craft', id)) passengers.push(aimed(['craft', id, g.name, 0], g.aim));
  // (a player's health is seen with what they are in or walk as; the session's own always)
  const lifeSeen = (key: string) => {
    if (!S) return true;
    const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
    if (kind === 'npc') return S.has('avatar', +id);
    if (kind !== 'player') return S.has(kind as 'car' | 'craft', +id);
    const e = id === player ? null : sim.seat(id)?.entity;
    return !e || S.has(e.kind, e.id);
  };
  const health = wire.health(hurtLives(sim), lifeSeen);
  let events = sim.eventsSince(since);
  if (S) { events = events.filter((e) => S.event(e)); S.done(); }
  // (rounded: the camera follows the body drawn, the page takes from these only where the fallen are cleared and the
  // speed shown in whole km/h; every tick's 15 places did not deflate)
  const d = sim.driverSnapshot(player), driver = d && { ...d, pose: wirePose(d.pose), kmh: round(d.kmh, 10), ...(d.body ? { body: wireCarBody(d.body) } : {}) };
  const kit = sim.kit(player), gun = sim.gunHeat(player);
  const at = sim.players.get(player)?.walk?.pose ?? sim.players.get(player)?.view?.focus;
  const pickups = wire.pickups(at ? sim.loot.wire(at.x, at.z, PICKUPS_NEAR) : []);
  const emptyStands = sim.stands && wire.emptyStands(sim.stands.empty());
  const changed = wire.changes({
    fires: at ? sim.fires.wire(at.x, at.z, FIRES_NEAR) : [], strikes: at ? sim.strikes.wire(at.x, at.z, FIRES_NEAR) : [],
    zone: sim.zone.zone, drops: sim.drops.all, poison: sim.poison.cloud, transmitter: sim.transmitter.t, round: sim.round.state, rails: T.trains.breaks,
  });
  return {
    tick: sim.tick, t: T.t, hour: sim.timeOfDay.hour, day: T.day,
    cars, detached, people, riders, gone,
    bodies,
    boats,
    avatars, ...(npcs.length ? { npcs } : {}), drivers, passengers, crafts, events,
    ...(hooks.length ? { hooks } : {}),
    ...(hoses.length ? { hoses } : {}),
    ...(pickups && { pickups }),
    ...(emptyStands && { emptyStands }),
    ...changed,
    ...(health.length ? { health } : {}),
    player: wire.player({ id: player, seat: sim.seat(player), driver, results, ack: ack && { ...ack }, ...(kit && { kit }), ...(gun && { gun }) }),
  };
}
