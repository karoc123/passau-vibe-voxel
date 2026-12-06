// The world sim's one host (docs/adr/0006-world-sim-seam.md, 0007, 0008): what a server would create and tick, and
// what the viewer (main.ts) and the tools (life-edit.mjs, life-phys.mjs, popin-check.mjs) create and tick the same
// way. It owns the street traffic (traffic.ts, with the trains and the river boats) and, once loaded, the road physics
// (physics/rapier/life-phys.ts, through the loader it is given: Rapier is loaded only when needed). No three.js, no
// DOM, no fetch (tools/core-deps.mjs).
//   inputs:   update(dt): the frame's time, run as whole world ticks (STEP; the rest carried to the next update:
//             FrameTime's alpha); setTime (the world's hour and day: the host's, or a player's request);
//             edited(box, cleared), setBoats, setWorld (ground and
//             water); the players' commands (sim/contract/commands.ts PlayerCommand, sent for a player id: send; the
//             host stamps the id, sim/server/sim-server.ts Session), queued and applied in order at the start of the next tick
//             (apply: the one place a seat is taken or left, and the world's voxels are edited: an edit, if the
//             host was started with edits, world/edits.ts applyNow, its nodes held in by the host before);
//             the crafts made, put down and taken away (addCraft, placeCraft, removeCraft); the controls the
//             players' requests turn (sim/controls.ts), applied with the commands; the spawners (spawnerPlaces)
//   owns:     the world's time of day (hour, day); each player's view (an active circle round every
//             player's focus); the seat table (seat: one seat a player, one player a seat; the driver's car's state is the road
//             physics', a craft's pilot field follows the table); the walks' last poses (bounded: Tuning.walk);
//             which of the world's edits are kept (sim/edit-keeper.ts: while a player is near them); the player
//             crafts (sim/craft/craft-core.ts), each stepped in every world tick, STEP worth of its own fixed steps
//             with that tick's input, through its own collision, piloted or not; the vehicles players left (a craft
//             no one pilots, a parked car), kept by the edits' rule (edit-keeper.ts Presence: dropped once no player
//             has been near them for a while)
//   outputs:  the frame's time (time: FrameTime), the traffic's state (drawn by view/life.ts StreetLife between its
//             last two ticks), the crafts' (crafts: their cores, drawn between their last two ticks by their shells in
//             nav/), the players' state (seat, driverSnapshot, craftOf), the outcomes of their commands
//             (resultsSince: by player, each with the tick that produced it) and the events, each with the tick that
//             produced it (eventsSince: struck, impact, dropped, seated, unseated, craft, drive), so several readers can
//             each take theirs; the entities (sim/entities.ts: cars, people, crafts read through their own stores).
//             The world keeps no reader's state (docs/adr/0009-layers-and-owners.md): what a reader has read,
//             the seat events it has taken, its last seat input taken are its session's (sim/server/sim-server.ts Session)
import type { LifePhysics } from '../physics/rapier/life-phys';
import type { BoatData } from './boat-traffic';
import type { WaterColumns } from './river';
import { applyNow as applyEdit, crater, dropAll, freed, inSpans, worldModel, type SpansOp, type WorldOp } from '../world/edits';
import { PIECE_G } from '../core/support';
import { EditKeeper, Presence } from './edit-keeper';
import { DEFAULT_SEED, fallen, STEP, Traffic, type Focus, type Ground, type WallBox } from './traffic';
import { Bystanders } from './bystanders';
import { DEFAULT_TUNING, type Tuning } from './tuning';
import type { Car, TrafficData } from './types';
import { Entities } from './entities';
import { inArc, laid, mountOf, mountPoint, SEATS, seatsAfter } from './seats';
import { buildOf, PALETTE, vehicleOf, VEHICLES } from './vehicles';
import { Stands, type StandFocus } from './stands';
import type { StandSpot } from './stands-file';
import type { Craft, CraftWorld } from './craft/craft-core';
import { makeCore, type CoreOf } from './crafts';
import { PlaneCore } from './craft/plane-core';
import { SpecialCore } from './craft/special-core';
import { CEILING, VoxelCollision } from './craft/voxel-collision';
import type { CommandResult, CraftSpot, PlayerCommand, Refusal, View } from './contract/commands';
import type { CraftEventOf } from './contract/crafts';
import type { CraftId, CraftType, EntityRef, PlayerId, Role, Seat, VehicleId, WeaponId } from './contract/ids';
import { MAX_DT, PARK, type CraftInput, type FrameTime } from './contract/inputs';
import { EVENT_TICKS, type SimEvent } from './contract/events';
import type { DriverSnapshot, MountAim, TimeOfDay } from './contract/snapshot';
import type { HookLineSample, WalkPose } from './contract/pose';
import { besideBox, boundWalk, reaches, type Box } from './walk-bounds';
import { walkFrame } from './walk';
import { boundedLine, HOOK, reelTo } from './hook';
import { craftBox } from './solids';
import { seatKey } from './seat-reads';
import { control, type WorldControls } from './controls';
import type { SpawnerPlace } from './spawners';
import { REACH, weaponById } from './weapons';
import { INJURED, Kit, type Kept } from './kit';
import { HOSE, hoseEnd } from './hose';
import { crateLoad, DROPPED, Loot } from './loot';
import { ZoneWatch } from './zone';
import { Round, type RoundAct } from './round';
import type { MissionDo } from './mission';
import { Fires, inFire } from './fires';
import { AirStrikes, BOMB, BOMBER_BOMB } from './air-strike';
import { SupplyDrops } from './supply-drop';
import { PoisonCloud } from './poison';
import { TransmitterSite } from './transmitter';
import { Npcs } from './npcs';
import { BODY_HEAD, CHEST, EYE } from './figure';
import { aimFrom, ENEMIES, newMind, type Duty } from './enemies';
import type { Brain, Burst } from './enemies/enemy';
import { Foes } from './enemies/foes';
import type { EnemyKind } from './contract/ids';
import { Spawners } from './spawners';
import { Built } from '../core/built';
import { CellHash } from '../core/cell-hash';
import { BodyTable, carBody, craftBody, footBody, personBody } from './body-table';
import type { World } from '../core/world';
import { newPilot, think as fly, type Pilot } from './pilot-mind';
import { newGunner, think as aimGun, type Gunner } from './gunner-mind';
import { vec3, type Vec3 } from '../core/vec';
import { Tank } from './tank';
import { FLOAT } from './swim';
import { lifeKey, Lives, type Life } from './health';
import type { DamageKind, Toughness } from './toughness';
import type { Shape } from './shape';
import { besideSolids, bodyClear, carried, carShape, COACH_SHAPE, craftSolids, headroom, lightSolids, meetShapes, meetSolids, onRoof, overlap, pushOut, roofSpot, roofUnder, solidAt, vesselShape, WALKER_R, WALKER_STEP, type Solid, type Walls } from './solids';
import { WRECK_COL, type BoatPose } from './contract/agents';
import { bounced, flight, lob, stepProjectile } from './weapons/projectile';
import { aimDir, Heat, Trigger, type Body, type Projectile, type Shot, type ShotWorld, type VoxelRay, type Weapon } from './weapons/weapon';

/** the parts of an update, in order (WorldSim.lap) */
export const TICK_PARTS = ['frame', 'commands', 'settle', 'shots', 'walks', 'voxels', 'keeper', 'stands', 'loot', 'enemies', 'crafts', 'traffic', 'npcs', 'harm', 'events'] as const;
export type TickPart = typeof TICK_PARTS[number];

/** what the sim keeps of a player: where they look (view: the focus simulated round them, the viewer), the entity
 * followed (kept in the sim wherever it goes, no rights over it), the seat held, and, walking as a person, the walk's
 * poses taken (the walk itself is the client's, sent as poses) */
/** a player as the sim holds them; kit: what they carry on foot (made when first asked for) */
export interface PlayerState { view?: View; follow?: EntityRef; seat?: Seat; walk?: Walk; trigger?: Trigger; kit?: Kit;
  /** at a mount: where its gun is turned (taken with the seat: none till the gunner aims) */
  aim?: MountAim }

/** a walk's poses taken: the last (pose, at the sim's clock at), the one an update's poses are bounded against (the
 * last of an earlier update: from, fromAt), the one at the end of the tick before (prev: what is drawn from) and the
 * walk's velocity across (m/s, between the last two ticks a pose was taken in, sent: the last one's place and time:
 * what a tick without one goes on at) */
export interface Walk { pose: WalkPose; at: number; from: WalkPose; fromAt: number; prev: WalkPose; vx: number; vz: number; sent: { x: number; z: number; at: number };
  /** the solid whose roof pose (from) stands on, as it was then */
  on?: Solid | null; fromOn?: Solid | null;
  /** on the grappling hook's line at the last pose taken (no fall counted) */
  hooked?: boolean;
  line?: HookLineSample;
  /** a descent under way: the height it began at, its ticks so far, the ticks since the walker last went down */
  fall?: { top: number; ticks: number; quiet: number };
  /** put there by the host (a drop, out of a wreck): its page's poses from before it heard are not taken till one
   * comes within PUT_NEAR m of it */
  put?: { x: number; z: number } }

// A walker's poses reach the host as their page's frames send them, unevenly: a tick none reached would stand still
// and the next jump, which the other players see as a stutter. Moving, such a tick goes on at the walk's velocity, for
// at most GUESS_S after the last pose taken; the next pose taken replaces the guess.
const GUESS_S = 0.1;
// a horn's blast (s) and how far it draws the zombies (m); a parked car's alarm, set off by a shot, likewise
const HORN = 0.6, HORN_LURE = 80, ALARM = 30, ALARM_LURE = 100;
// a thrown charge stuck this far (m) off the face it met, back along its flight: on it, not in it
const STUCK_OFF = 0.05;

// (a player craft, Craft: sim/craft/craft-core.ts)
// (asleep: a stand's, untouched: not stepped, its collision let go, until a seat is taken or it is harmed; on: the solid
// thing it stands on as it was at the last step, carried with it)
// (down: crashed, 'settling' till it lies still, then 'left': those in it were put out beside it)
type CraftState = { -readonly [K in keyof Craft]: Craft[K] } & { input: unknown; asleep?: boolean; on?: Solid | null; down?: 'settling' | 'left' };

// (what crosses to a client: PlayerId, CraftId, Seat, PilotInput, View, TimeOfDay, FrameTime, MAX_DT, SimEvent,
// EVENT_TICKS: sim/contract/; CraftWorld: sim/craft/craft-core.ts)

// an event yet to be given its tick
type Untimed = SimEvent extends infer E ? (E extends SimEvent ? Omit<E, 'tick'> : never) : never;

// a command queued: for whom (the host's stamp), and what its sender is told when a seat input of it is taken (the
// tick it is applied in: a session's ack) or an edit of it applied (the tick, its outcome: the sender's own)
type Taken = (tick: number, r?: CommandResult) => void;
// (leave, handsOff, damage: the host's, not a client's: leave, handsOff, damage)
interface Queued { player: PlayerId; cmd: PlayerCommand | { kind: 'leave' } | { kind: 'handsOff' } | { kind: 'damage'; op: WorldOp }; taken?: Taken; waited?: number }
// a projectile in flight: whose, of which weapon, the body it left (it flies through that one), its time aloft (s)
interface Flying { id: number; player: PlayerId; weapon: WeaponId; damage: Weapon['damage']; own: EntityRef; p: Projectile; t: number }

export class WorldSim {
  readonly traffic: Traffic;
  // the events of the last EVENT_TICKS ticks, by tick; those of the tick being run (its commands', its crafts')
  private events: SimEvent[] = [];
  private due: Untimed[] = [];
  /** the players, by id (what is followed, the seat held, the walk; a driver's car is the road physics': driverSnapshot) */
  readonly players: ReadonlyMap<PlayerId, Readonly<PlayerState>> = new Map<PlayerId, PlayerState>();
  // the seat table's other side: who holds each seat taken, by seatKey
  private readonly occupants = new Map<string, PlayerId>();
  // the commands sent, applied at the start of the next tick; their outcomes of the last EVENT_TICKS ticks (at: the
  // tick that produced it, as an event's tick)
  private queue: Queued[] = [];
  /** called at each tick's start with that tick, before its commands are taken: the host sends then what it held
   * for it (sim/server/sim-server.ts, the seat inputs by tick) */
  beforeTick: ((tick: number) => void) | null = null;
  /** told as each part of an update ends (the network host's recorder: where a slow tick's time went) */
  lap: ((part: TickPart) => void) | null = null;
  // the views sent since the last update, by player (the latest: taken at the update's start)
  private views = new Map<PlayerId, View | null>();
  // the world's time of day and day of the year (setTime)
  private hour = 12;
  private outcomes: { at: number; player: PlayerId; r: CommandResult }[] = [];
  // the sim's clock (s: the end of the tick being run), what the walks are bounded on; the last update's dt
  private clock = 0;
  private frameDt = 0;
  private phys: LifePhysics | null = null;
  // what a shot flies through (setWorld)
  private voxels: VoxelRay | null = null;
  // whether the world's column at (x, z) is loaded (without: no way to tell, taken as in)
  private columnIn: ((x: number, z: number) => boolean) | null = null;
  // what a walker carried on a roof is kept out of (setWorld; none: carried anywhere)
  private walls: (Walls & Ground) | null = null;
  private loading: Promise<LifePhysics> | null = null;
  // the last load of the road physics failed (a car's seat refused as 'failed' until one is in)
  private physFailed = false;
  // dispose ran: a road physics still loading is let go once it is in, none loads again
  private disposed = false;
  private readonly keeper: EditKeeper;
  private flying: Flying[] = [];
  // the blows drawn back, landing at `at` (s)
  // a vehicle's run into an enemy, by vehicle and enemy: till when it is not hit again
  private readonly runs = new Map<string, number>();
  private blows: { player: PlayerId; w: Weapon; own: EntityRef; dir: Vec3; run?: { x: number; z: number }; at: number }[] = [];
  private nextProjectile = 1;
  // the demolition charges thrown, by player (one each: the one in their slot): the projectile id each was thrown as,
  // where it is; flying: not yet stuck; into: the way into what it stuck to (its blast's middle in that, not in the air
  // before it); on: the vehicle it stuck to, where on it (along its heading, across, up)
  private readonly charges = new Map<PlayerId, { id: number; at: Vec3; flying?: true; into?: Vec3; on?: { entity: EntityRef; u: number; v: number; y: number } }>();
  // the blasts' craters not yet taken by the host (takeDamage), which holds their nodes in before they are applied
  private damaged: { player: PlayerId; op: WorldOp }[] = [];
  // the tick's carves (whose: the first's player), asked after its commands what they cut free
  private carved: WorldOp[] = [];
  private carver: PlayerId | null = null;
  // the pieces falling: the tick each is handed to the host to be put down where it lands
  private landing: { tick: number; player: PlayerId; op: WorldOp }[] = [];
  // what stood on each when it was cut free, by the op that puts it down
  private readonly riders = new WeakMap<WorldOp, EntityRef[]>();
  /** what the carves cut free so far: the column segments searched, the pieces fallen, the ops of crumbs */
  readonly cut = { visited: 0, falls: 0, crumbs: 0 };
  // the vehicles left ("craft:id", "car:id"): when a player was last near them
  private readonly left: Presence<string>;
  /** the player crafts, by craft id */
  readonly crafts: ReadonlyMap<CraftId, Craft> = new Map<CraftId, CraftState>();
  private nextCraft = 1;
  private readonly carAt = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  /** the entities (sim/entities.ts): the cars, people and crafts read through their own stores */
  readonly entities: Entities;
  /** the players' own bodies on foot (avatars), by id: their walker */
  readonly avatars: ReadonlyMap<number, PlayerId> = new Map<number, PlayerId>();
  private nextAvatar = 1;
  /** the lives below full health and the players down (sim/health.ts) */
  readonly lives = new Lives();
  // the vehicles at 0, wrecks ("car:12", "craft:3"); the last place each player stood on the ground
  private readonly wrecks = new Set<string>();
  // the cars whose horn or alarm sounds (Car noise), by id: till when (clock)
  private readonly sounding = new Map<number, number>();
  private readonly safe = new Map<PlayerId, WalkPose>();
  // the revives under way, by the player holding E: whom they bring back, since when (s of the sim's clock)
  private readonly revives = new Map<PlayerId, { who: PlayerId; since: number }>();
  // the stands' cars' ids: far past any the traffic reaches, so stocking a car never shifts the traffic's own
  private nextStandCar = STAND_CARS;
  /** the stands of placed vehicles (sim/stands.ts), when the host asked for them */
  readonly stands: Stands | null = null;
  /** what is found lying about (sim/loot.ts); its density a control */
  readonly loot: Loot;
  /** the zone a control put down and who is inside it (sim/zone.ts) */
  readonly zone = new ZoneWatch();
  /** the round (sim/round.ts) */
  readonly round = new Round();
  // the mission's own: what its phases do not yet done (tried again each tick), its fires (ids) and how many were lit,
  // its fire engines (car ids; held, never dropped while the round lasts)
  private readonly quest = { due: [] as MissionDo[], fires: [] as number[], lit: 0, engines: [] as number[] };
  /** the players held for their coming back (SimServer.disconnect, held): not there for the round */
  readonly away = new Set<PlayerId>();
  /** the fires burning (sim/fires.ts) */
  readonly fires = new Fires();
  /** the air strikes under way (sim/air-strike.ts) */
  readonly strikes = new AirStrikes();
  /** the supply drops under way (sim/supply-drop.ts) */
  readonly drops = new SupplyDrops(DROPPED);
  /** the poison cloud a control put down (sim/poison.ts) */
  readonly poison = new PoisonCloud();
  /** the transmitter a control put down (sim/transmitter.ts) */
  readonly transmitter = new TransmitterSite();
  /** the NPCs on foot (sim/npcs.ts), drawn as avatars */
  readonly npcs = new Npcs<Brain>();
  // the bodies shots, blasts and crushes meet, by place
  private readonly table: BodyTable;
  // the people of the crowd and the guards, as the zombies go for them
  private readonly bystanders = new Bystanders(() => this.traffic, this.npcs);
  /** the enemies on foot: their minds, what they are told, the crowd round the players (sim/enemies/) */
  readonly foes: Foes = new Foes({
    npcs: this.npcs,
    peds: () => this.traffic.peds,
    prey: () => this.prey(),
    clear: (eyes, at, sight) => this.clearLine(eyes, at, sight),
    fire: (n, eyes, dir) => {
      const g = n.arm && weaponById(n.arm);
      if (g && n.trigger.pull(g, this.clock)) this.shoot(`npc${n.id}`, { kind: 'avatar', id: n.id }, g, eyes, dir);
    },
    strike: (n, player, points) => this.struck(n, player, points),
    bystander: (x, z, r, side, sees) => this.bystanders.nearest(x, z, r, side, sees)?.at ?? null,
    maul: (n, points) => this.mauled(n, points),
    burst: (at, b) => this.burst(at, b),
    alarm: (squad) => this.spawners?.alarm(squad, this.clock),
    floor: (x, z, top) => {
      const w = this.npcs.world, c = w?.waterColumn(x, z);
      if (!w || !c) return undefined;
      const y = w.support(x, z, top);
      return Number.isFinite(y) && y >= c.water && !w.blocked(x, z, y + 0.1, y + BODY_HEAD) ? y : undefined;
    },
    load: () => this.traffic.crowd,
    add: (at, kind) => this.addEnemy(at, kind),
  }, () => this.rnd());
  private readonly npcSolids = new CellHash<Solid>(16);
  /** the spawners manned at spawnerPlaces (sim/spawners.ts), made on the first tick with places */
  spawners: Spawners | null = null;
  /** the enemy planes (sim/pilot-mind.ts), by craft id: their pilot's name (an NPC's, never a player's: none of the
   * players' presence, sight or bytes counts it), mind and trigger; 'lost': shot down or crashed, till its wreck goes */
  readonly enemies = new Map<CraftId, { name: PlayerId; mind: Pilot; trigger: Trigger } | 'lost'>();
  /** the NPCs at the anti-aircraft guns, by the gun's craft id: its seat's holder (named as a player is, none of
   * them), its health, its mind, its trigger */
  readonly gunners = new Map<CraftId, { name: PlayerId; hp: number; mind: Gunner; trigger: Trigger; aim?: MountAim }>();
  // each mount's gun's heat, by its seat (seatKey): whoever fires it, a player or an NPC; one cooled off is let go
  private readonly heats = new Map<string, Heat>();

  /** where the spawners are (a control: the spawners are made again when it is set to other places; none: []) */
  spawnerPlaces: readonly SpawnerPlace[];
  // what the players' requests turn
  private readonly controls: WorldControls = {
    craftOf: (player) => this.craftOf(player),
    addCraft: (type) => this.addCraft(type),
    placeCraft: (id, spot) => this.placeCraft(id, spot),
    removeCraft: (id) => this.removeCraft(id),
    walk: (player, pose) => {
      // (from orbit onto foot: back whole, the kit kept)
      const away = !this.seat(player), ok = this.walk(player, pose);
      if (ok && away) this.whole(player);
      return ok;
    },
    sit: (player, seat) => this.enterSeat(player, seat) === true,
    setTime: (hour, day) => this.setTime(hour, day),
    setZone: (zone) => { this.zone.zone = zone; },
    light: (player, x, z) => {
      const y = this.floorAt(player, x, z);
      return y !== undefined && !!this.fires.light({ x, y, z });
    },
    poison: (player, c) => {
      if (!c) { this.poison.cloud = null; return true; }
      const y = this.floorAt(player, c.x, c.z);
      if (y !== undefined) this.poison.cloud = { ...c, y };
      return y !== undefined;
    },
    transmitter: (player, a) => {
      if (!a) { this.transmitter.put(null); return true; }
      const y = this.floorAt(player, a.x, a.z);
      if (y !== undefined) this.transmitter.put({ ...a, y });
      return y !== undefined;
    },
    strike: (x, z) => {
      const y = this.ground?.support(x, z, ABOVE_ROOFS);
      return y !== undefined && Number.isFinite(y) && !!this.strikes.call({ x, y, z }, this.clock, this.rnd);
    },
    supplyDrop: (x, z) => {
      // (on the highest floor there, where the ground is loaded: one not loaded would put the crate at nought)
      const y = this.traffic.water?.waterColumn(x, z, 0, 0) ? this.ground?.support(x, z, ABOVE_ROOFS) : undefined;
      return y !== undefined && this.drops.call(x, z, y, this.rnd() * Math.PI * 2, this.tick);
    },
    arm: (player, weapon) => {
      const P = this.players.get(player), w = weaponById(weapon);
      if (!P || !w?.kit) return false;
      const kit = this.kitOf(P);
      kit.take(w, this.clock);
      kit.endless = true;
      return true;
    },
    addNpc: (player, kind) => {
      if (kind === 'pilot') {
        const s = this.seat(player), at = s ? this.entities.pose(s.entity) : this.players.get(player)?.view?.focus;
        return !!at && this.callPlane(at) !== null;
      }
      const W = this.players.get(player)?.walk;
      if (this.seat(player)?.role !== 'walker' || !W) return false;
      const p = W.pose, x = p.x + Math.sin(p.h) * NPC_AHEAD, z = p.z + Math.cos(p.h) * NPC_AHEAD;
      const y = this.ground?.support(x, z, p.y + 2) ?? p.y;
      const R = NPC_LOOP, duty: Duty = kind === 'patrol' ? { kind, loop: [[R, R], [R, -R], [-R, -R], [-R, R]].map(([u, v]) => ({ x: x + u, z: z + v })) }
        : { kind, x, z, h: p.h + Math.PI };
      this.addNpc({ x, y, z }, undefined, duty);
      return true;
    },
    addEnemies: (player, kind, count, at) => {
      const p = this.players.get(player)?.walk?.pose;
      if (!at && (this.seat(player)?.role !== 'walker' || !p)) return false;
      // (at a spot: on its highest floor, where the ground is loaded; else ahead of the player on their floor, a guard
      // facing them)
      const c = at ?? { x: p!.x + Math.sin(p!.h) * NPC_AHEAD * 2, z: p!.z + Math.cos(p!.h) * NPC_AHEAD * 2, h: p!.h + Math.PI }, w = this.npcs.world;
      let put = 0;
      for (let i = 0; i < count; i++) {
        // (a few in a cluster, not on one spot)
        const a = this.rnd() * Math.PI * 2, d = i ? 1.5 + this.rnd() * 3 : 0, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
        const y = !at ? this.ground?.support(x, z, p!.y + 2) ?? p!.y : w?.waterColumn(x, z) ? w.support(x, z, ABOVE_ROOFS) : null;
        if (y === null) continue;
        if (kind === 'guard') this.addNpc({ x, y, z }, undefined, { kind, x, z, h: c.h });
        else this.addEnemy({ x, y, z }, kind);
        put++;
      }
      return put > 0;
    },
    setCrowd: (rate, horde) => {
      this.foes.rate = rate;
      if (horde !== undefined) this.foes.horde = horde;
      if (!(rate > 0)) this.foes.clear();
    },
    resetDriver: (player) => {
      if (this.seat(player)?.role !== 'driver' || !this.phys) return false;
      this.phys.resetDriver(player);
      return true;
    },
  };

  /** the world's tuning (read-only, sim/tuning.ts); the physics loader is given it */
  readonly tuning: Tuning;

  /** loadPhysics: makes the road physics with the world's tuning (Rapier initialised, its tiles from a model or a
   * load); crafts: what the crafts' collisions read (without it, addCraft throws); activeR: the radius (m) of the
   * street life's circle round each player; stands: vehicles placed for the taking round the players (needs crafts;
   * standSpots: where, from the data build, sim/stands-file.ts; without: found as players come near);
   * spawners: where the spawners are (without: none); edits: the players may edit the world's voxels (a tool's);
   * loot: the density of what is found lying about (sim/loot.ts; without: none) */
  constructor(data: TrafficData, private readonly opts: {
    seed?: number; tuning?: Tuning; loadPhysics?: (tuning: Tuning) => Promise<LifePhysics>; crafts?: CraftWorld; activeR?: number; stands?: boolean;
    standSpots?: readonly StandSpot[] | null; spawners?: readonly SpawnerPlace[]; edits?: boolean; loot?: number;
  } = {}) {
    this.spawnerPlaces = opts.spawners ?? [];
    this.edits = !!opts.edits;
    this.traffic = new Traffic(data, opts.seed ?? DEFAULT_SEED, opts.activeR);
    this.table = new BodyTable(this.traffic, this.npcs, {
      players: (fn) => {
        for (const [id, by] of this.avatars) { const w = this.players.get(by)?.walk?.pose; if (w) fn(footBody(id, w)); }
      },
      crafts: (fn) => { for (const c of this.crafts.values()) if (c.placed) fn(craftBody(c.id, c.type, c.core.pose)); },
    });
    this.seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
    this.tuning = opts.tuning ?? DEFAULT_TUNING;
    // (every enemy fires the MG: one that saw or fired further than it reaches would fire shots that end in the air)
    const far = Math.max(this.tuning.npc.sight, this.tuning.lookout.sight, this.tuning.pilot.fireFrom), mg = weaponById('mg')!.range;
    if (far > mg) throw new Error(`an enemy's sight or fire (${far} m) is past the MG's range (${mg} m)`);
    this.keeper = new EditKeeper(this.tuning.presence);
    this.left = new Presence(this.tuning.presence);
    const T = this.traffic, at = { x: 0, y: 0, z: 0, h: 0, pitch: 0 }, ahead = { x: 0, y: 0, z: 0 };
    T.inTheWay = (p, before) => this.inTheWay(p, before);
    T.walls = () => this.craftWalls();
    // (a leg of the roster too: one followed or looked up far off)
    const car = (id: number) => T.cars.find((c) => c.id === id) ?? T.legs.find((c) => c.id === id) ?? T.detachedCars.find((c) => c.id === id);
    const person = (id: number) => T.people.find((p) => p.id === id) ?? T.riders.find((p) => p.id === id);
    this.entities = new Entities({
      // (a car out of the traffic, parked, wrecked or driven, where it is; else on its path)
      car: {
        exists: (id) => !!car(id),
        pose: (id) => {
          const c = car(id);
          if (!c) return null;
          const d = c.detachedPose;
          if (d) return { x: d.x, y: d.y, z: d.z, h: d.h };
          T.carPose(c, c.s, c.off, at);
          return { x: at.x, y: at.y, z: at.z, h: at.h };
        },
        seats: (id) => SEATS.car[vehicleOf(car(id)!).id],
      },
      // (on their way: personPoint's x, z on the map as x, y)
      person: {
        exists: (id) => !!person(id),
        pose: (id) => {
          const p = person(id);
          if (!p) return null;
          const P = T.personPoint(p, 0, at), x = P.x, z = P.y, y = P.z, A = T.personPoint(p, 0.4, ahead);
          return { x, y, z, h: Math.atan2(A.x - x, A.y - z) };
        },
        seats: (id) => SEATS.person[person(id)!.bike ? 'bike' : 'foot'],
      },
      // (a craft not yet put down is nowhere)
      craft: {
        exists: (id) => this.crafts.has(id),
        pose: (id) => {
          const c = this.crafts.get(id);
          return c?.placed ? { x: c.core.pose.x, y: c.core.pose.y, z: c.core.pose.z, h: c.core.pose.h } : null;
        },
        seats: (id) => SEATS.craft[this.crafts.get(id)!.type],
      },
      // (where its walker puts it)
      avatar: {
        exists: (id) => this.avatars.has(id),
        pose: (id) => {
          const by = this.avatars.get(id), w = by === undefined ? null : this.players.get(by)?.walk?.pose;
          return w ? { x: w.x, y: w.y, z: w.z, h: w.h } : null;
        },
        seats: () => SEATS.avatar,
      },
    });
    if (opts.stands && opts.crafts) this.stands = this.makeStands(opts.crafts, opts.standSpots ?? null);
    // (a ground not yet loaded answers 0: the floor waits for its column)
    this.loot = new Loot({ peds: this.traffic.net.peds, known: (x, z) => this.columnIn?.(x, z) ?? true, floor: (x, z, top) => this.ground?.support(x, z, top),
      fights: () => this.spawnerPlaces });
    this.loot.density = opts.loot ?? 0;
  }

  /** the road physics, once loaded (loadPhysics) */
  get physics() { return this.phys; }
  /** the world's tick: the number of ticks run */
  get tick() { return this.traffic.tickNumber; }
  get ground() { return this.traffic.ground; }

  /** the world the agents stand on and the boats float on (world.ts World) */
  setWorld(ground: (Ground & Partial<Walls>) | null, water: (WaterColumns & Partial<Pick<World, 'waterLevel' | 'hasColumn'>>) | null = null, voxels: VoxelRay | null = null) {
    this.voxels = voxels;
    this.columnIn = water?.hasColumn ? water.hasColumn.bind(water) : null;
    this.walls = ground?.blocked ? ground as Walls & Ground : null;
    this.traffic.ground = ground;
    this.traffic.water = water;
    const walls = this.walls;
    this.npcs.world = walls && water ? { support: (x, z, top) => walls.support(x, z, top), blocked: (x, z, y0, y1) => walls.blocked(x, z, y0, y1),
      waterColumn: (x, z) => water.waterColumn(x, z, 0, 0),
      ...(water.waterLevel && water.hasColumn ? { waterLevel: water.waterLevel.bind(water), hasColumn: water.hasColumn.bind(water) } : {}) } : null;
  }

  setBoats(data: BoatData) {
    this.traffic.setBoats(data);
    if (this.stands) this.stands.berths = data.berths;
  }

  /** box (map metres [x0, z0, x1, z1)) was edited, or, cleared, is its files' again (the NPCs hear of it apart: their
   * grids are a view of the world's model, host/sim-host.ts) */
  edited(box: [number, number, number, number], cleared = false) {
    this.traffic.edited(box, cleared);
    if (cleared) return;
    // What rests on the voxels falls when they go. What is stepped every tick finds out itself (a body, a walker, an
    // NPC, a craft under way); a craft not stepped (asleep, or come down for good) is asked to here, the one moment
    // its ground changes
    for (const c of (this.crafts as Map<CraftId, CraftState>).values()) {
      if (!c.placed) continue;
      const p = c.core.pose, r = CRAFT_REACH;
      if (p.x <= box[0] - r || p.x >= box[2] + r || p.z <= box[1] - r || p.z >= box[3] + r) continue;
      c.asleep = false;
      c.core.unrest?.();
    }
  }

  /** an NPC on foot put down standing at (x, y, z) (y: its soles), walking at speed m/s; with a duty, a guard that
   * keeps it (sim/enemies/guard/), else one that only walks where it is sent; its avatar's id */
  addNpc(at: { x: number; y: number; z: number }, speed?: number, duty?: Duty, squad: number | null = null) {
    const id = this.nextAvatar++, G = ENEMIES.guard;
    if (duty) this.npcs.add(id, at, speed ?? G.speed, newMind(duty, this.clock, duty.kind === 'lookout' ? this.tuning.lookout : this.tuning.npc, squad), G);
    else this.npcs.add(id, at, speed);
    return id;
  }

  /** an enemy of a kind with no post (the crowd's: sim/enemies/) put down standing at (x, y, z); its avatar's id */
  addEnemy(at: { x: number; y: number; z: number }, kind: EnemyKind) {
    const id = this.nextAvatar++, E = ENEMIES[kind];
    if (!E.mind) throw new Error(`addEnemy: a ${kind} has a post`);
    this.npcs.add(id, at, E.speed, E.mind(this.clock, () => this.rnd()), E);
    return id;
  }

  /** the road physics loaded (once; again after a failure) and attached to the traffic; warm: where the terrain's
   * colliders are wanted soon (a drive about to start). The host's to call (host/sim-host.ts: at its start, on an
   * edit); a car's seat asked for before it is in starts it too (enterSeat) */
  async loadPhysics(warm?: { x: number; z: number }) {
    const load = this.opts.loadPhysics;
    if (!load) throw new Error('WorldSim: no physics loader');
    if (this.disposed) throw new Error('WorldSim: disposed');
    this.loading ??= load(this.tuning).then((p) => {
      if (this.disposed) { p.dispose(); throw new Error('WorldSim: disposed'); }
      this.phys = p;
      this.physFailed = false;
      this.traffic.bodies = p;
      return p;
    }).catch((error) => { this.loading = null; this.physFailed = true; throw error; });
    const p = await this.loading;
    if (warm) await p.warmTerrain(warm);
    return p;
  }

  /** the road physics let go (its Rapier world, its terrain's listener on the world's edits; one still loading once it
   * is in): a host done with its world (host/sim-host.ts hostSim, SimServer.dispose) */
  dispose() {
    this.disposed = true;
    this.stands?.dispose();
    for (const c of this.crafts.values()) c.collision.release();
    this.phys?.dispose();
    this.phys = null;
    this.loading = null;
    this.traffic.bodies = null;
  }

  /** the frame's time when its update has run: what is drawn between the last two ticks is alpha of the way */
  get time(): FrameTime { return { dt: this.frameDt, tick: this.tick, alpha: this.traffic.acc / STEP }; }

  /** the world's time of day (hour, wrapped to 0..24) and day of the year (1..365; without: kept): the host's to
   * set (at its start; later through a player's setTime request) */
  setTime(hour: number, day?: number) {
    if (!Number.isFinite(hour)) return;
    this.hour = ((hour % 24) + 24) % 24;
    if (day !== undefined && Number.isFinite(day)) this.traffic.day = Math.min(365, Math.max(1, Math.round(day)));
  }

  /** the world's time of day and day of the year */
  get timeOfDay(): TimeOfDay { return { hour: this.hour, day: this.traffic.day }; }

  /** the world ticks due after dt s (at most MAX_DT of them; the rest under STEP carried: time.alpha), simulated round
   * the players' views (the views sent taken first); what they did: eventsSince */
  update(dt: number) {
    const T = this.traffic, hour = this.hour;
    for (const [player, view] of this.views) {
      if (view) this.player(player).view = view;
      else delete (this.players.get(player) as PlayerState | undefined)?.view;
    }
    this.views.clear();
    dt = Math.min(MAX_DT, Math.max(0, dt));
    this.frameDt = dt;
    // (an active circle round each player's view; with none, where they were)
    const views: Focus[] = [];
    for (const [id, P] of this.players) if (P.view) views.push({ id, focus: P.view.focus, viewer: P.view.viewer });
    const density = T.frame(hour, views);
    this.lap?.('frame');
    T.acc += dt;
    while (T.acc >= STEP) {
      this.runTick(() => T.tick(density, hour));
      T.acc -= STEP;
    }
  }

  // One world tick (ADR 0007's order): the commands due, the edits and the vehicles left no player is near any more
  // dropped (the tick sees it), the crafts' steps with this tick's input, the traffic's tick (the bodies in it), then
  // the tick's events in order
  private runTick(traffic: () => void) {
    const T = this.traffic, t0 = this.tick;
    this.clock = (t0 + 1) * STEP;
    this.beforeTick?.(t0 + 1);
    const q = this.queue;
    this.queue = [];
    for (const P of this.players.values()) if (P.walk) P.walk.prev = P.walk.pose;
    for (const cmd of q) this.apply(cmd);
    this.lap?.('commands');
    if (this.carved.length) this.settle();
    if (this.landing.length) this.landing = this.landing.filter((l) => l.tick > t0 || (this.damaged.push(l), false));
    this.lap?.('settle');
    this.fly();
    this.rideCharges();
    if (this.sounding.size) this.hush();
    this.lap?.('shots');
    for (const P of this.players.values()) {
      const W = P.walk;
      // (one on a roof is carried with it after the step instead)
      if (W && !W.on && W.at !== this.clock && W.pose.moving && this.clock - W.at <= GUESS_S + 1e-9) this.guess(W);
    }
    const now = t0 * STEP, foci = this.foci();
    this.lap?.('walks');
    this.holdVoxels();
    this.lap?.('voxels');
    this.keeper.update(now, foci);
    this.dropLeft(now, foci);
    this.lap?.('keeper');
    if (this.stands) this.stands.update(now, this.standFoci());
    this.landDrops();
    this.lap?.('stands');
    this.loot.update(now, foci);
    this.findLoot();
    this.keepHoses();
    this.lap?.('loot');
    this.manSpawners(now);
    if (this.enemies.size) this.pilots();
    if (this.gunners.size) this.aimGuns();
    this.lap?.('enemies');
    this.stepCrafts();
    this.lap?.('crafts');
    T.walkers = [...this.players.values()].flatMap((P) => (P.walk ? [P.walk.pose] : []));
    const crafts: Solid[] = [];
    for (const c of this.crafts.values()) if (c.placed) craftSolids(c.type, c.core.pose, crafts);
    T.crafts = crafts;
    traffic();
    for (const P of this.players.values()) if (P.walk?.on) this.carryOn(P.walk);
    this.lap?.('traffic');
    this.foes.crowdTick(now, this.playerSpots());
    if (this.npcs.all.size) { this.bystanders.tick(); this.foes.think(this.clock); this.stepNpcs(foci); }
    this.lap?.('npcs');
    this.landBlows();
    this.runOver();
    this.harm();
    this.lap?.('harm');
    const fresh: SimEvent[] = [];
    if (this.due.length) { for (const e of this.due) fresh.push({ tick: t0 + 1, ...e }); this.due = []; }
    if (T.dropped.length || T.struck.length) {
      fresh.push(...T.dropped.map((d) => ({ kind: 'dropped' as const, ...d })));
      for (const { by, ...s } of T.struck) {
        fresh.push({ kind: 'struck', ...s }, { tick: s.tick, kind: 'impact', entity: { kind: 'person', id: s.person },
          by: { kind: 'car', id: by }, speed: Math.hypot(s.vx, s.vz), at: { x: s.pose.x, y: s.pose.y, z: s.pose.z } });
      }
      T.struck = [];
      T.dropped = [];
    }
    for (const z of this.zone.update(this.whereInWorld())) fresh.push({ tick: t0 + 1, kind: 'zone', ...z });
    const present = [...this.players.keys()].filter((p) => !this.away.has(p));
    if (this.quest.due.length) this.quest.due = this.quest.due.filter((d) => !this.missionDo(d));
    for (const a of this.round.update({ tick: t0 + 1, present, inside: this.zone.inside, down: (p) => this.lives.down.has(p), ...this.questSees() })) this.roundAct(a, fresh, t0 + 1);
    if (this.transmitter.t) this.transmitter.update(this.clock, STEP, this.whereInWorld(), (at, r) => this.foes.lure(at, r, this.clock));
    for (const [player, P] of this.players) {
      if (P.seat?.role !== 'driver') continue;
      for (const note of this.phys?.driverNotes(player) ?? []) fresh.push({ tick: note.tick, kind: 'drive', entity: P.seat.entity, note });
    }
    // (a stable sort: the seats and crafts before the tick's own)
    if (fresh.length) this.events.push(...fresh.sort((a, b) => a.tick - b.tick));
    const old = this.tick - EVENT_TICKS;
    if (this.events.length && this.events[0].tick <= old) this.events = this.events.filter((e) => e.tick > old);
    if (this.outcomes.length && this.outcomes[0].at <= old) this.outcomes = this.outcomes.filter((o) => o.at > old);
    this.lap?.('events');
  }

  /** the events of the ticks after tick (a reader keeps the tick it read up to: WorldSim.tick), oldest first */
  eventsSince(tick: number): SimEvent[] {
    const E = this.events;
    let i = E.length;
    while (i > 0 && E[i - 1].tick > tick) i--;
    return E.slice(i);
  }

  /** the events of the last EVENT_TICKS ticks, oldest first (read only; a reader keeps its own place in it) */
  get eventLog(): readonly SimEvent[] { return this.events; }

  /** the outcomes of the player's commands applied in the ticks after tick (a reader keeps the tick it read up to:
   * WorldSim.tick), oldest first; kept EVENT_TICKS ticks, as the events */
  resultsSince(player: PlayerId, tick: number): CommandResult[] {
    const O = this.outcomes, out: CommandResult[] = [];
    let i = O.length;
    while (i > 0 && O[i - 1].at > tick) i--;
    for (; i < O.length; i++) if (O[i].player === player) out.push(O[i].r);
    return out;
  }

  // ------------------------------------------------------------------ the players (ADR 0007), keyed by player id
  // A player holds at most one seat on an entity (ADR 0008: control per seat, Seat; the seats of each entity's model:
  // sim/seats.ts SEATS): the driver's of a car, the walker's of the player's avatar, the pilot's of a craft. Taking a
  // seat (enterSeat) checks it first (the entity there, the seat in its model and free) and, if it may be
  // taken, leaves the one held: one command switches seats, with no tick in between where the player holds none;
  // refused, the player keeps theirs. A seat's input (seatInput) is its role's. Following carries no rights. Only
  // players with sim authority come here: a creative camera (orbit, free flight) is the client's and only moves the
  // focus and the viewer (its view: a presence, unseen by the others).

  /** player's command (player: the host's stamp, never a client's word), applied at the start of the next tick
   * (after those sent before it); taken: told the tick a seat input with a seq is applied in, if the seat held takes
   * it (its sender's ack), and the tick an edit is applied in with its outcome (the sender's alone; without taken, the
   * player's outcomes). An edit's nodes are to be in the world's model by then (world/edits.ts ready: the
   * host's, sim/server/sim-server.ts): a node not in is left out */
  send(player: PlayerId, cmd: PlayerCommand, taken?: Taken) {
    if (cmd.kind === 'view') this.views.set(player, cmd.view && { focus: { x: cmd.view.focus.x, z: cmd.view.focus.z },
      ...(cmd.view.viewer ? { viewer: { x: cmd.view.viewer.x, z: cmd.view.viewer.z, y: cmd.view.viewer.y } } : {}) });
    else this.queue.push({ player, cmd, taken });
  }

  /** the player gone (their host's last connection left: SimServer.disconnect): in the next tick they leave their seat
   * and their entry in players goes (their view: send a null one) */
  leave(player: PlayerId) { this.queue.push({ player, cmd: { kind: 'leave' } }); }

  /** the player's connection lost for now (SimServer.disconnect, held): in the next tick their seat is kept but let go
   * of, as a driver who stepped away briefly would (the car parked, the craft's controls neutral, the body standing),
   * so a vehicle does not go on with the last input sent */
  handsOff(player: PlayerId) { this.queue.push({ player, cmd: { kind: 'handsOff' } }); }

  /** whether the players may edit the world's voxels (a control; on only in a tool's host: no page sends an edit),
   * asked when an edit is applied and by the host before it holds the edit's nodes (sim/server/sim-server.ts holdEdit) */
  edits: boolean;

  /** the seat the player holds (its entity in the world), or null */
  seat(player: PlayerId): Seat | null {
    const s = this.players.get(player)?.seat;
    return s && this.entities.exists(s.entity) ? s : null;
  }

  // the one place a command takes effect
  private apply(q: Queued) {
    const { player: p, cmd, taken } = q;
    switch (cmd.kind) {
      case 'view': break; // (taken at the update's start: send)
      case 'follow': this.follow(p, cmd.entity); break;
      case 'enterSeat': {
        const why = this.mayBoard(p, cmd.entity, cmd.role), r = why === true ? this.enterSeat(p, cmd) : why;
        this.result(p, cmd.kind, r === true, cmd.role ?? this.entities.seat(cmd.entity)?.role, typeof r === 'string' ? r : undefined);
        break;
      }
      case 'changeSeat': {
        const to = this.changeSeat(p);
        this.result(p, cmd.kind, !!to, to?.role);
        break;
      }
      case 'seatInput': {
        const s = this.seat(p);
        if (s?.role !== cmd.role) break;
        if (cmd.seq !== undefined) taken?.(this.tick + 1);
        // (one down, or at the wheel of a wreck, steers nothing: handsOff and wreck let go of the controls once; one
        // down on foot crawls, walkPose)
        if (s.role !== 'walker' && (this.lives.down.has(p) || this.wrecks.has(lifeKey(s.entity as Life)))) break;
        if (cmd.role === 'driver') this.phys?.input(p, cmd.input);
        else if (cmd.role === 'pilot') (this.craftOf(p) as CraftState).input = cmd.input;
        else if (!this.walkPose(p, cmd.input)) this.result(p, cmd.kind, false, 'walker');
        break;
      }
      case 'signal': {
        const s = this.seat(p);
        if (s?.role !== 'driver' || s.entity.id !== cmd.car || this.lives.down.has(p) || this.wrecked(s.entity)) break;
        const car = this.carById(cmd.car);
        if (car && vehicleOf(car).signal) car.signal = !car.signal;
        break;
      }
      case 'horn': {
        const s = this.seat(p), car = s?.role === 'driver' && s.entity.id === cmd.car ? this.carById(cmd.car) : undefined;
        if (car && !this.lives.down.has(p) && !this.wrecked(s!.entity)) this.sound(car, 'horn', HORN, HORN_LURE);
        break;
      }
      case 'reload': {
        const P = this.players.get(p), w = P && this.seat(p)?.role === 'walker' ? this.kitOf(P).weapon(cmd.slot) : null;
        if (w && !this.lives.down.has(p)) this.kitOf(P!).reload(w, this.clock);
        break;
      }
      case 'take': this.swapLoot(p); break;
      case 'hose': this.pullHose(p); break;
      case 'transmit': {
        const f = this.seat(p)?.role === 'walker' ? this.players.get(p)?.walk?.pose : undefined;
        if (f && !this.lives.down.has(p)) this.transmitter.start(f);
        break;
      }
      case 'round': this.round.ask(p, cmd); break;
      case 'flag': if (Number.isFinite(cmd.x) && Number.isFinite(cmd.z)) this.due.push({ kind: 'flag', player: p, x: cmd.x, z: cmd.z }); break;
      case 'revive': {
        const who = cmd.held === true ? this.downNear(p) : null;
        // (a held E sent again goes on with the one it holds for)
        if (!who) this.revives.delete(p);
        else if (this.revives.get(p)?.who !== who) this.revives.set(p, { who, since: this.clock });
        break;
      }
      case 'bandage': {
        const P = this.players.get(p), f = this.seat(p)?.role === 'walker' ? P?.walk?.pose : undefined;
        if (P && f && !this.lives.down.has(p) && this.lives.hp(lifeKey({ kind: 'player', id: p })) !== undefined) this.kitOf(P).bandage(this.clock, f);
        break;
      }
      case 'request': this.result(p, cmd.request.kind, !this.lives.down.has(p) && control(this.controls, p, cmd.request)); break;
      case 'leaveSeat': {
        // (out onto foot: put down beside what was left, in the same tick, so no tick shows neither; one down goes to
        // orbit, which always takes them: no body left for the enemies, and none put back when the down is over)
        const down = this.lives.down.has(p), s = this.seat(p);
        const box = !down && s && s.role !== 'walker' && cmd.pose && finitePose(cmd.pose) ? this.boxOf(s.entity) : null;
        this.leaveSeat(p);
        if (down) this.whole(p);
        if (box) this.walk(p, besideBox({ ...cmd.pose!, moving: false }, box, this.tuning.walk.board));
        break;
      }
      case 'leave': {
        this.leaveSeat(p);
        (this.players as Map<PlayerId, PlayerState>).delete(p);
        this.held();
        this.whole(p);
        this.safe.delete(p);
        this.charges.delete(p);
        break;
      }
      case 'handsOff': {
        const seat = this.seat(p), role = seat?.role, W = this.players.get(p)?.walk;
        if (seat?.role === 'driver') {
          this.signalOff(seat.entity.id);
          this.phys?.input(p, PARK);
        }
        else if (role === 'pilot') { const c = this.craftOf(p) as CraftState | null; if (c) c.input = c.core.neutral; }
        else if (role === 'walker' && W) { W.pose = { ...W.pose, moving: false }; W.vx = W.vz = 0; }
        break;
      }
      case 'edit': {
        const r: CommandResult = { tick: this.tick, kind: 'edit', ok: false, ref: cmd.ref ?? 0 };
        // (a set of voxels is the host's own op: a page's could name any number of them)
        if (cmd.op.kind !== 'spans' && this.edits) {
          // (the world's voxels changed now: its listeners hear of it in this tick, the sim's edited among them)
          try { r.nodes = applyEdit(cmd.op); r.ok = r.nodes.length > 0; } catch { r.ok = false; }
          if (r.ok) this.carve(p, cmd.op);
        }
        if (taken) taken(this.tick + 1, r); else this.outcomes.push({ at: this.tick + 1, player: p, r });
        break;
      }
      case 'aim': {
        const s = this.seat(p), m = s && s.role === 'passenger' ? mountOf(this.entities.seats(s.entity), s) : null;
        if (m && Number.isFinite(cmd.yaw) && Number.isFinite(cmd.pitch)) this.player(p).aim = laid(m, cmd.yaw, cmd.pitch);
        break;
      }
      case 'fire': {
        // (a ray into a node not loaded meets nothing: the shot waits for its nodes, a few ticks at most)
        const a = this.aim(p, cmd), V = this.voxels;
        if (!a) break;
        if ((q.waited ?? 0) >= FIRE_WAIT || !V?.ready || V.ready(a.from, a.dir, a.w.range)) this.fire(p, a);
        else this.queue.push({ ...q, waited: (q.waited ?? 0) + 1 });
        break;
      }
      case 'damage': {
        try {
          if (cmd.op.kind === 'spans') this.crush(cmd.op);
          applyEdit(cmd.op);
          this.keeper.last(cmd.op);
          this.carve(p, cmd.op);
        } catch { /* (no world to edit) */ }
        taken?.(this.tick + 1);
        break;
      }
    }
  }

  // op made air by player: what it cut free is asked once the tick's commands are through
  private carve(player: PlayerId, op: WorldOp) {
    if (op.colour !== 0 || op.kind === 'spans') return;
    this.carver ??= player;
    this.carved.push(op);
  }

  // What the tick's carves cut free of the world: crumbs go at once; a piece is taken out as a whole (what stood on
  // it falls by itself: edited) and put down again where it lands, a fall later, as the same voxels
  private settle() {
    const ops = this.carved, player = this.carver!;
    this.carved = [];
    this.carver = null;
    let found;
    try { found = freed(ops); } catch { return; /* (no world to edit) */ }
    this.cut.visited += found.visited;
    const out = (op: WorldOp) => { applyEdit(op); this.keeper.last(op); };
    if (found.crumbs) { out(found.crumbs); this.cut.crumbs++; }
    for (const f of found.falls) {
      if (f.land) this.riders.set(f.land, this.inSpans(f.cut, (hit, x, y, z) => hit.over(x, y, z)));
      out(f.cut);
      this.cut.falls++;
      this.due.push({ kind: 'fall', at: f.at, col: f.cut.col, row: f.cut.row, z: f.cut.z, drop: f.drop, sinks: !f.land });
      // (handed over two ticks early: the host holds its nodes in and applies it at the start of a tick after)
      if (f.land) this.landing.push({ tick: this.tick + Math.max(0, Math.ceil(Math.sqrt(2 * f.drop / PIECE_G) / STEP) - 2), player, op: f.land });
    }
  }

  // the bodies a spans op's voxels hold, as `holds` says of each one's middle
  private inSpans(op: SpansOp, holds: (hit: ReturnType<typeof inSpans>, x: number, y: number, z: number) => boolean) {
    const hit = inSpans(op), out: EntityRef[] = [];
    this.table.within(NOBODY, hit.box, (b) => { if (holds(hit, b.x, b.y + 0.5, b.z)) out.push(b.entity); });
    return out;
  }

  // a piece put down: a body in its voxels was under it, unless it stood on the piece when that was cut free (a
  // walker falls faster than the piece and is there first: it comes up through it by itself)
  private crush(op: SpansOp) {
    const rode = this.riders.get(op) ?? [];
    for (const e of op.colour === 0 ? [] : this.inSpans(op, (hit, x, y, z) => hit.at(x, y, z))) {
      const life = rode.some((r) => r.kind === e.kind && r.id === e.id) ? null : this.lifeOf(e);
      if (life) this.hurt(life, 'crash', Infinity);
    }
  }

  // a shot of the player's as this sim has them (never the page's word for where they are), or null: none. On foot:
  // the weapon in slot, from the eyes along h and pitch. In a seat with a mount: its weapon, from the mount on the
  // vehicle towards the page's aim point (the page saw the vehicle a ping back: a direction alone would be off by that
  // much), kept within the mount's swing
  private aim(player: PlayerId, cmd: { slot: number; h: number; pitch: number; to?: Vec3 }) {
    const P = this.players.get(player), s = this.seat(player);
    if (!P || !s || !Number.isFinite(cmd.h) || !Number.isFinite(cmd.pitch) || this.lives.down.has(player)) return null;
    if (s.role === 'walker') {
      const kit = this.kitOf(P), w = kit.weapon(cmd.slot), f = P.walk?.pose;
      return w && f ? { w, kit, own: s.entity, from: { x: f.x, y: f.y + EYE, z: f.z }, dir: aimDir(cmd.h, Math.max(-1.5, Math.min(1.5, cmd.pitch))) } : null;
    }
    const m = mountOf(this.entities.seats(s.entity), s), w = m && weaponById(m.weapon);
    if (!m || !w) return null;
    const c = s.entity.kind === 'craft' ? this.crafts.get(s.entity.id) : undefined;
    // Use the physical chassis pose for a road mount and the aircraft's nose for a gun fixed to it.
    const road = s.entity.kind === 'car' && !this.wrecked(s.entity) ? this.carById(s.entity.id)?.detachedPose : undefined;
    const base = road ?? (m.nose && c?.core instanceof PlaneCore ? c.core.nose : c?.core.pose);
    if (!base) return null;
    // (water falls from the bucket wherever it swings)
    const core = c?.core instanceof SpecialCore ? c.core : null, bucket = w.empties ? core?.bucket : null;
    const from = bucket && core ? vec3() : mountPoint(m, base), t = cmd.to;
    if (bucket && core) bucket.where(core.motion.p, core.motion.velocity, core.motion.heading, from);
    let { h, pitch } = cmd;
    if (t && Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.z) && Math.hypot(t.x - from.x, t.z - from.z) > 1) {
      h = Math.atan2(t.x - from.x, t.z - from.z);
      const d = Math.hypot(t.x - from.x, t.z - from.z);
      pitch = w.lobs ? lob(w.lobs, d, t.y - from.y) : Math.atan2(t.y - from.y, d);
    }
    const pv = m.nose && 'pitch' in base ? base.pitch : 0, k = inArc(m, base.h, h, pitch, pv);
    // (the gun is drawn turned where it fired, though no aim came first)
    (P as PlayerState).aim = [k.yaw, k.pitch - pv];
    return { w, own: s.entity, from, dir: aimDir(k.h, k.pitch), gun: seatKey(s) };
  }

  // a shot aimed (aim), if its weapon is ready: on foot, with a round in its magazine (a mount's has no end)
  private fire(player: PlayerId, a: { w: Weapon; kit?: Kit; own: EntityRef; from: Vec3; dir: Vec3; gun?: string }) {
    const P = this.players.get(player) as PlayerState;
    // (one fired empty with rounds carried reloads: the page need not ask)
    if (a.kit && !a.kit.ready(a.w, this.clock)) { a.kit.reload(a.w, this.clock); return; }
    if (!(P.trigger ??= new Trigger()).pull(a.w, this.clock)) return;
    if (a.gun && !this.heated(a.gun, a.w)) return;
    if (a.w.empties && !this.bucketOf(a.own)?.empty(a.w.empties)) return;
    if (a.w.sets && a.kit) { this.setCharge(player, a.w, a.w.sets.crater, a.kit, a.own, a.from, a.dir); return; }
    a.kit?.spend(a.w, this.clock);
    // (a blow drawn back lands its windup later, from where the player is then, along the aim it was struck at)
    const windup = a.w.swing?.windup ?? 0;
    if (windup > 0) this.blows.push({ player, w: a.w, own: a.own, dir: a.dir, run: this.run(P.walk), at: this.clock + windup });
    else this.shoot(player, a.own, a.w, a.from, a.dir, this.run(P.walk));
  }

  // a demolition charge's fire: the one stuck goes off where it is now (and is used), else one is thrown (none while
  // the one thrown flies)
  private setCharge(player: PlayerId, w: Weapon, r: number, kit: Kit, own: EntityRef, from: Vec3, dir: Vec3) {
    const set = this.charges.get(player);
    if (set?.flying) return;
    if (set) {
      this.charges.delete(player);
      kit.spend(w, this.clock);
      const k = set.into && !set.on ? 2 * STUCK_OFF : 0, i = set.into;
      this.explode(player, w.id, set.id, i ? { x: set.at.x + i.x * k, y: set.at.y + i.y * k, z: set.at.z + i.z * k } : set.at, r, w.damage);
      return;
    }
    const shot = w.fire(this.shotWorld(own), from, dir);
    if (shot.kind !== 'projectile') return;
    const id = this.nextProjectile++;
    this.flying.push({ id, player, weapon: w.id, damage: w.damage, own, p: shot, t: 0 });
    this.charges.set(player, { id, at: { ...shot.at }, flying: true });
    this.due.push({ kind: 'launch', weapon: w.id, player, projectile: id, at: { ...shot.at }, v: { ...shot.v } });
  }

  // a thrown charge f come down (stop: what it met, where, when): stuck to a wall, the ground or a vehicle (riding
  // with it), a hair off the face it met; off a figure it drops; its time up, it is put down on what is under it.
  // Whether it flies on
  private stick(f: Flying, stop: { at: Vec3; hit: Shot['hit']; t: number }) {
    const set = this.charges.get(f.player);
    if (set?.id !== f.id) {
      // (its thrower gone, or the charge put down meanwhile)
      this.due.push({ kind: 'projectileEnd', weapon: f.weapon, player: f.player, projectile: f.id, at: to(stop.at, 100), from: to(f.p.at, 100), hit: null });
      return false;
    }
    const { hit } = stop, at = { ...stop.at };
    if (hit && hit !== 'world' && hit.kind !== 'car' && hit.kind !== 'craft') {
      f.p = { ...f.p, at, v: { x: 0, y: -0.5, z: 0 }, seconds: Math.max(1, f.p.seconds - stop.t) };
      f.own = hit;
      f.t = 0;
      this.due.push({ kind: 'launch', weapon: f.weapon, player: f.player, projectile: f.id, bounce: true, at: { ...at }, v: { ...f.p.v } });
      return true;
    }
    let into: Vec3 | undefined;
    if (hit) {
      const a = flight(f.p.at, f.p.v, Math.max(0, stop.t - 0.01)), b = flight(f.p.at, f.p.v, stop.t), d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (d > 1e-9) {
        into = { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d };
        at.x -= into.x * STUCK_OFF; at.y -= into.y * STUCK_OFF; at.z -= into.z * STUCK_OFF;
      }
    } else { at.y = this.ground?.support(at.x, at.z, at.y) ?? at.y; into = { x: 0, y: -1, z: 0 }; }
    const body = hit && hit !== 'world' ? this.boxOf(hit) : null;
    let on;
    if (body && hit && hit !== 'world') {
      const s = Math.sin(body.h), c = Math.cos(body.h), px = at.x - body.x, pz = at.z - body.z;
      on = { entity: hit, u: px * s + pz * c, v: px * c - pz * s, y: at.y - body.y };
    }
    this.charges.set(f.player, { id: f.id, at, ...(into && { into }), ...(on && { on }) });
    this.due.push({ kind: 'launch', weapon: f.weapon, player: f.player, projectile: f.id, bounce: true, ...(on && { on: on.entity }), at: { ...at }, v: { x: 0, y: 0, z: 0 } });
    return false;
  }

  // the charges stuck to vehicles where their vehicles are now; one whose vehicle is gone put down below it
  private rideCharges() {
    for (const [player, c] of this.charges) {
      if (!c.on) continue;
      const b = this.boxOf(c.on.entity);
      if (b) {
        const s = Math.sin(b.h), co = Math.cos(b.h);
        c.at = { x: b.x + c.on.u * s + c.on.v * co, y: b.y + c.on.y, z: b.z + c.on.u * co - c.on.v * s };
        continue;
      }
      c.on = undefined;
      c.at = { ...c.at, y: this.ground?.support(c.at.x, c.at.z, c.at.y) ?? c.at.y };
      this.due.push({ kind: 'launch', weapon: 'charge', player, projectile: c.id, bounce: true, at: { ...c.at }, v: { x: 0, y: 0, z: 0 } });
    }
  }

  // the blows whose windup is over landed (their player still on foot, not down)
  private landBlows() {
    if (!this.blows.length) return;
    this.blows = this.blows.filter((b) => {
      if (this.clock < b.at - 1e-9) return true;
      const W = this.players.get(b.player)?.walk;
      if (W && this.inWorld(b.player)?.role === 'walker') {
        const p = W.pose;
        this.shoot(b.player, b.own, b.w, { x: p.x, y: p.y + EYE, z: p.z }, b.dir, b.run);
      }
      return false;
    });
  }

  // The enemies on foot a vehicle runs into at speed: hurt as a crash at its speed (a brute's toughness hardly), thrown
  // aside, once a vehicle and enemy a second (a car rolling over one is one hit, not one a tick)
  private runOver() {
    if (!this.npcs.all.size) return;
    const T = this.traffic, at = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
    for (const list of [T.cars, T.detachedCars]) for (const c of list) {
      const v = this.speedOf({ kind: 'car', id: c.id }, c);
      if (v >= RUN_OVER) this.runInto(carBody(T, c, at), v);
    }
    for (const c of this.crafts.values()) {
      const e: EntityRef = { kind: 'craft', id: c.id }, v = c.placed ? this.speedOf(e) : 0;
      if (v >= RUN_OVER) this.runInto(craftBody(c.id, c.type, c.core.pose), v);
    }
    if (this.tick % FORGET_TICKS === 0) for (const [k, t] of this.runs) if (t <= this.clock) this.runs.delete(k);
  }

  // the enemies on foot vehicle b, going v m/s, runs into
  private runInto(b: Body, v: number) {
    const e = b.entity, s = Math.sin(b.h), c = Math.cos(b.h);
    this.npcs.near(b.x, b.z, Math.hypot(b.l, b.r) + 0.5, (n) => {
      const px = n.pose.x - b.x, pz = n.pose.z - b.z, along = px * s + pz * c, across = px * c - pz * s;
      if (Math.abs(along) > b.l + 0.4 || Math.abs(across) > b.r + 0.4 || n.pose.y > b.y + b.ht || n.pose.y + 1.8 < b.y) return;
      const key = `${e.kind}${e.id}:${n.id}`;
      if ((this.runs.get(key) ?? -Infinity) > this.clock) return;
      this.runs.set(key, this.clock + 1);
      this.crash({ kind: 'npc', id: n.id }, 'crash', v);
      // (thrown to the side it was on)
      const side = across >= 0 ? 1 : -1;
      this.npcs.shove(n.id, c * side, -s * side, Math.min(2, v * 0.15), this.walkSolids(n.pose.x, n.pose.z));
      this.foes.stun(n.id, this.clock + STUN * 2);
    });
  }

  // m/s a vehicle goes (a car a player drives: as its physics has it); car: e's, when the caller has it
  private speedOf(e: EntityRef, car?: Car) {
    if (e.kind === 'craft') { const v = this.crafts.get(e.id)?.core.velocity; return v ? Math.hypot(v.x, v.y, v.z) : 0; }
    for (const [p, P] of this.players) if (P.seat?.role === 'driver' && P.seat.entity.id === e.id) return Math.abs(this.driverSnapshot(p)?.kmh ?? 0) / 3.6;
    return Math.abs((car ?? this.carById(e.id))?.v ?? 0);
  }

  // water come down at `at` from `from` (a stream's end, worth `s` s of it; a load's, as wets says), what it met hit:
  // the fires there wetted (sim/fires.ts), an enemy on foot it met knocked back (a load spread over r: each one within
  // r, away from where it came down). Whether it met a fire
  private wet(wets: NonNullable<Weapon['wets']>, s: number, at: Vec3, from: Vec3, hit: Shot['hit']) {
    const met = this.fires.wet(at, wets.s ?? s, wets.r);
    const r = wets.r;
    if (!wets.knock) return met;
    if (r) {
      const on: EntityRef[] = [];
      this.table.within(NOBODY, [at.x - r, at.z - r, at.x + r, at.z + r], (b) => {
        if (Math.hypot(b.x - at.x, b.z - at.z) <= r && Math.abs(b.y - at.y) < r && this.lifeOf(b.entity)?.kind === 'npc') on.push(b.entity);
      });
      for (const e of on) this.knock(e, at, wets.knock);
    } else if (hit && hit !== 'world' && this.lifeOf(hit)?.kind === 'npc') this.knock(hit, from, wets.knock);
    return met;
  }

  // the water bucket of the craft own, if it carries one
  private bucketOf(own: EntityRef) {
    const core = own.kind === 'craft' ? this.crafts.get(own.id)?.core : undefined;
    return core instanceof SpecialCore ? core.bucket : null;
  }

  // the body on foot hit (an NPC, a player walking) knocked d m back, away from `from`, never into a wall; an NPC
  // stunned a moment: no blow of its own before it has its feet again
  private knock(hit: EntityRef, from: Vec3, d: number) {
    const life = this.lifeOf(hit);
    if (life?.kind === 'npc') {
      const n = this.npcs.all.get(life.id);
      if (!n || n.dead !== null) return;
      const u = away(from, n.body.pos);
      this.npcs.shove(n.id, u.x, u.z, d, this.walkSolids(n.body.pos.x, n.body.pos.z));
      this.foes.stun(n.id, this.clock + STUN);
    } else if (life?.kind === 'player' && this.seat(life.id)?.role === 'walker') {
      const W = this.players.get(life.id)?.walk, g = this.npcs.world;
      if (!W || !g) return;
      const p = W.pose, u = away(from, p), at = { x: p.x, z: p.z }, steps = Math.ceil(d / 0.25);
      for (let i = 0; i < steps; i++) if (!walkFrame(g, at, p.y, { x: u.x * d / steps, z: u.z * d / steps }, this.walkSolids(at.x, at.z))) break;
      if ((at.x !== p.x || at.z !== p.z) && this.walk(life.id, { ...p, x: at.x, z: at.z })) this.due.push({ kind: 'back', player: life.id, to: { ...W.pose } });
    }
  }

  // what each player on foot walks over taken, when of use to them
  private findLoot() {
    for (const [p, P] of this.players) {
      const f = P.walk?.pose;
      if (!f || P.seat?.role !== 'walker' || this.lives.down.has(p)) continue;
      for (const s of [...this.loot.near(f.x, f.z, FIND)]) if (Math.abs(s.y - f.y) < 1.5 && this.kitOf(P).find(s.item, this.clock, s.kept)) this.loot.take(s.id);
    }
  }

  // the weapon nearest the player on foot that their kit would not take by itself, swapped for the one in its slot
  // (that one put down where they stand)
  private swapLoot(p: PlayerId) {
    const P = this.players.get(p), f = P?.walk?.pose;
    if (!P || !f || P.seat?.role !== 'walker' || this.lives.down.has(p)) return;
    let best: { id: number; item: string; kept?: Kept } | null = null, d = Infinity;
    for (const s of this.loot.near(f.x, f.z, SWAP)) {
      const w = weaponById(s.item), e = Math.hypot(s.x - f.x, s.z - f.z);
      if (w?.kit && e < d && Math.abs(s.y - f.y) < 1.5) { best = s; d = e; }
    }
    const w = best && weaponById(best.item);
    if (!best || !w) return;
    const was = this.kitOf(P).take(w, this.clock, best.kept), set = was && weaponById(was.item)?.sets ? this.charges.get(p) : undefined;
    this.loot.take(best.id);
    // (a charge set goes with its slot: taken off the wall and put down below it)
    if (set && was) {
      this.charges.delete(p);
      if (set.flying) this.flying = this.flying.filter((f) => f.id !== set.id);
      this.due.push({ kind: 'projectileEnd', weapon: was.item, player: p, projectile: set.id, at: { ...set.at }, from: { ...set.at }, hit: null });
      // (half a metre off the wall's face towards the player: on the floor before it, not on the wall)
      const k = 0.5 / Math.max(0.5, Math.hypot(f.x - set.at.x, f.z - set.at.z)), x = set.at.x + (f.x - set.at.x) * k, z = set.at.z + (f.z - set.at.z) * k;
      this.loot.drop(was, x, this.ground?.support(x, z, set.at.y + 0.5) ?? f.y, z);
    } else if (was) this.loot.drop(was, f.x, f.y, f.z);
  }

  // where the hose of car id leaves it, or null: none, gone, wrecked or not standing apart from the traffic
  private hoseFrom(id: number) {
    const c = this.carById(id), pose = c?.detachedPose;
    return c && pose && !this.wrecked({ kind: 'car', id }) ? hoseEnd(c, pose) : null;
  }

  // the hose in the player's hands put back, or the one whose end they stand beside taken up (sim/hose.ts)
  private pullHose(p: PlayerId) {
    const P = this.players.get(p), f = P?.walk?.pose;
    if (!P || !f || P.seat?.role !== 'walker' || this.lives.down.has(p)) return;
    const kit = this.kitOf(P);
    if (kit.hose !== null) { kit.hose = null; return; }
    const held = new Set([...this.players.values()].map((Q) => Q.kit?.hose));
    let best: number | null = null, d: number = HOSE.reach;
    for (const c of this.traffic.detachedCars) {
      const e = held.has(c.id) ? null : this.hoseFrom(c.id), k = e ? Math.hypot(e.x - f.x, e.z - f.z) : Infinity;
      if (e && k <= d && Math.abs(e.y - f.y) < 2.5) { best = c.id; d = k; }
    }
    kit.hose = best;
  }

  /** the car whose hose the player holds, or null */
  hoseOf(player: PlayerId): number | null { return this.players.get(player)?.kit?.hose ?? null; }

  // each hose held wound back onto its vehicle when its player leaves their feet or goes down, its vehicle is gone or
  // wrecked, or it is walked out past its length (from where it leaves the vehicle to the hand)
  private keepHoses() {
    for (const [p, P] of this.players) {
      const k = P.kit;
      if (k?.hose == null) continue;
      const f = P.walk?.pose, e = this.hoseFrom(k.hose);
      if (!f || !e || P.seat?.role !== 'walker' || this.lives.down.has(p) || Math.hypot(e.x - f.x, e.y - f.y - HAND, e.z - f.z) > HOSE.length) k.hose = null;
    }
  }

  // the player's kit (an empty one when first asked for)
  private kitOf(P: PlayerState) { return P.kit ??= new Kit(); }

  // a walker's run over the ground (m/s), for a weapon whose fire it changes; none while it stands, swims, hangs on the
  // hook, rides a roof or is in the air, or its last pose is older than a few ticks
  private run(W: Walk | undefined) {
    if (!W || !W.pose.moving || W.pose.swim || W.hooked || W.on || this.clock - W.sent.at >= 0.2) return undefined;
    const { x, y, z } = W.pose, floor = this.ground?.support(x, z, y + 0.12);
    return floor === undefined || Math.abs(y - floor) < 0.12 ? { x: W.vx, z: W.vz } : undefined;
  }

  // w fired by `by` (a player, or an NPC: the same shot), from its body own's eyes along unit dir; what it hits harmed.
  // (a shot's points to the cm: their digits were most of its bytes, ten a second a gun)
  private shoot(by: PlayerId, own: EntityRef, w: Weapon, from: Vec3, dir: Vec3, run?: { x: number; z: number }) {
    const shot = w.fire(this.shotWorld(own), from, dir, run), mounted = own.kind === 'craft' || own.kind === 'car';
    switch (shot.kind) {
      case 'ray':
        this.due.push({ kind: 'shot', weapon: w.id, player: by, ...(mounted && { mounted: true }), at: to(shot.at, 100), to: to(shot.to, 100), hit: shot.hit });
        if (shot.hit && shot.hit !== 'world' && w.fills) this.pour(shot.hit, w.fills);
        if (w.wets) this.wet(w.wets, 1 / w.rate, shot.to, from, shot.hit);
        if (!w.damage) return;
        if (shot.hit && shot.hit !== 'world') this.hurtByHit(by, from, w.damage, shot.hit, 1, shot.head);
        break;
      case 'swing':
        this.due.push({ kind: 'swing', weapon: w.id, player: by, at: to(shot.at, 100), style: shot.style, hits: shot.hits });
        for (const hit of shot.hits) {
          this.hurtByHit(by, from, w.damage, hit);
          if (w.swing?.knock) this.knock(hit, from, w.swing.knock);
        }
        if (w.swing) this.heard(by, from, w.swing.noise);
        return;
      case 'volley': {
        const { h, pitch, stops, impacts } = shot;
        this.due.push({ kind: 'volley', weapon: w.id, player: by, at: to(shot.at, 100), h, pitch, stops, hits: impacts.map((i) => i.entity) });
        for (const { entity, share } of impacts) this.hurtByHit(by, from, w.damage, entity, share);
        break;
      }
      case 'projectile': {
        const projectile = this.nextProjectile++;
        const motion = w.drops && own.kind === 'craft' ? this.crafts.get(own.id)?.core.velocity : undefined;
        if (motion) { shot.v.x += motion.x; shot.v.y += motion.y; shot.v.z += motion.z; }
        this.flying.push({ id: projectile, player: by, weapon: w.id, damage: w.damage, own, p: shot, t: 0 });
        this.due.push({ kind: 'launch', weapon: w.id, player: by, projectile, ...(mounted && { mounted: true }), at: { ...shot.at }, v: { ...shot.v } });
        if (w.loud) break;
        return;
      }
    }
    this.heard(by, from);
  }

  // share of a full tank poured into the vehicle e, if it has a tank and is no wreck
  private pour(e: EntityRef, share: number) {
    const tank = e.kind === 'car' ? this.carById(e.id)?.tank : e.kind === 'craft' ? this.crafts.get(e.id)?.core.tank : undefined;
    if (tank && !tank.wrecked) tank.fill(share);
  }

  private hurtByHit(by: PlayerId, from: Vec3, damage: Weapon['damage'], hit: EntityRef, share = 1, head?: true) {
    const life = damage && this.lifeOf(hit);
    if (!life || !damage) return;
    this.hurt(life, damage.kind, (head ? damage.head ?? damage.points : damage.points) * share, from);
    // (a car out of the traffic no one drives is parked: its alarm goes off)
    if (hit.kind === 'car' && !this.wrecked(hit) && ![...this.players.values()].some((P) => P.seat?.role === 'driver' && P.seat.entity.id === hit.id)) {
      const car = this.carById(hit.id);
      if (car?.detachedPose) this.sound(car, 'alarm', ALARM, ALARM_LURE);
    }
    // An NPC hit from outside its view still turns toward its attacker.
    if (life.kind === 'npc' && this.players.has(by)) this.foes.hit(life.id, from, by, this.clock);
  }

  private fly() {
    if (!this.flying.length) return;
    this.flying = this.flying.filter((f) => {
      const start = f.t;
      f.t += STEP;
      const stop = stepProjectile(f.p, this.shotWorld(f.own), start, f.t);
      if (!stop) return true;
      const { at, hit, head } = stop, { effect } = f.p;
      if (effect.kind === 'stick') return this.stick(f, stop);
      if (effect.kind === 'blast' && effect.bounce && hit && stop.t < f.p.seconds) {
        f.p = bounced(f.p, at, stop.t);
        // (its flight on counted from the bounce: what is left of the tick after it is not lost to the fuse)
        f.t -= stop.t;
        this.due.push({ kind: 'launch', weapon: f.weapon, player: f.player, projectile: f.id, bounce: true, at: { ...f.p.at }, v: { ...f.p.v } });
        return true;
      }
      if (effect.kind === 'bomb') {
        this.due.push({ kind: 'projectileEnd', weapon: f.weapon, player: f.player, projectile: f.id, at: to(at, 100), from: to(f.p.at, 100), hit });
        this.burst(at, BOMBER_BOMB);
      } else if (effect.kind === 'blast') this.explode(f.player, f.weapon, f.id, at, effect.radius, f.damage);
      else {
        const w = weaponById(f.weapon), wet = w?.wets ? this.wet(w.wets, 1 / w.rate, at, f.p.at, hit) : false;
        this.due.push({ kind: 'projectileEnd', weapon: f.weapon, player: f.player, projectile: f.id,
          at: to(at, 100), from: to(f.p.at, 100), hit, ...(wet && { wet: true as const }) });
        if (hit && hit !== 'world') this.hurtByHit(f.player, f.p.at, f.damage, hit, 1, head);
        const burns = hit && w?.burns;
        if (burns) this.foes.lure(at, burns.lure, this.clock, this.clock + burns.s);
      }
      return false;
    });
  }

  // a player's weapon going off at `at` (its projectile's id): the blast drawn, the bodies in its reach hurt, the
  // enemies told, a crater of r m
  private explode(by: PlayerId, weapon: WeaponId, projectile: number, at: Vec3, r: number, damage: Weapon['damage']) {
    this.due.push({ kind: 'blast', weapon, player: by, projectile, at: { ...at }, r });
    if (damage) this.blast(at, damage);
    this.heard(by, at);
    this.foes.loud(this.clock);
    try { this.damaged.push({ player: by, op: crater(at.x, at.y, at.z, r) }); } catch { /* (no world to edit) */ }
  }

  // a player's shot or blast at `at`: the NPCs within their hearing go to look (their own shots alarm no one: the
  // squad is told otherwise)
  private heard(by: PlayerId, at: Vec3, radius?: number) {
    if (this.players.has(by)) this.foes.heard(at, radius, this.clock);
  }


  // the spawners at spawnerPlaces manned and let sleep, each player counted once where they are (their body or vehicle,
  // else where they look)
  private manSpawners(now: number) {
    const places = this.spawnerPlaces;
    if (!places?.length) return;
    if (this.spawners?.places !== places) {
      const N = this.npcs;
      for (const [id, n] of N.all) if (n.brain?.squad != null) N.all.delete(id);
      this.spawners = new Spawners({
        man: (x, z, duty, squad) => {
          const w = N.world;
          if (!w?.waterColumn(x, z)) return null;
          return this.addNpc({ x, y: w.support(x, z, ABOVE_ROOFS), z }, undefined, duty, squad);
        },
        alive: (id) => N.all.get(id)?.dead === null,
        remove: (id) => { N.all.delete(id); },
        gun: (x, z, h, squad) => this.manGun(x, z, h, squad),
        manned: (id) => this.gunners.has(id),
        stow: (id) => this.removeCraft(id),
        fly: (x, z) => this.callPlane({ x, z }),
        plane: (id) => { const e = this.enemies.get(id); return e === undefined ? 'gone' : e === 'lost' ? 'lost' : 'up'; },
      }, places, this.tuning.spawners);
    }
    this.spawners.update(now, this.playerSpots());
  }

  // each supply crate come down: its load laid out round it on the floor there, each item put down as a player's
  private landDrops() {
    for (const d of this.drops.update(this.tick)) {
      const load = crateLoad(this.rnd());
      load.forEach((item, i) => {
        const a = d.h + (i / load.length) * Math.PI * 2, x = d.x + Math.sin(a) * CRATE_RING, z = d.z + Math.cos(a) * CRATE_RING;
        this.loot.drop(item, x, this.ground?.support(x, z, d.y + 1.5) ?? d.y, z);
      });
    }
  }

  // the players in the world (inWorld) and where: their body or vehicle (a zone counts them, the poison cloud harms
  // them, they keep the transmitter sending)
  private *whereInWorld(): Generator<[PlayerId, Vec3]> {
    for (const p of this.players.keys()) {
      const s = this.inWorld(p), at = s && this.entities.pose(s.entity);
      if (at) yield [p, at];
    }
  }

  // where each player is, once: their body or vehicle, else where they look
  private playerSpots() {
    const at: { x: number; z: number }[] = [];
    for (const P of this.players.values()) {
      const p = P.seat ? this.entities.pose(P.seat.entity) : null;
      if (p) at.push(p); else if (P.view) at.push(P.view.focus);
    }
    return at;
  }

  /** the blasts' craters since the last call, for the host to hold their nodes in and hand back (damage) */
  takeDamage() { return this.damaged.splice(0); }

  /** a blast's crater (takeDamage), its nodes in the world's model: applied at the start of the next tick, kept
   * whoever is near (sim/edit-keeper.ts last); done: told once it is */
  damage(player: PlayerId, op: WorldOp, done?: () => void) { this.queue.push({ player, cmd: { kind: 'damage', op }, taken: done }); }

  // the voxels round each player on foot kept loaded (a ray into a node not loaded would fly through its houses)
  private holdVoxels() {
    const V = this.voxels;
    if (!V?.hold) return;
    const at: { x: number; z: number }[] = [];
    for (const P of this.players.values()) if (P.walk && P.seat?.role === 'walker') at.push(P.walk.pose);
    for (const n of this.npcs.all.values()) at.push(n.pose);
    // (round the fires too: the roof cannon's stream, from a seat, must stop at the wall a fire burns on)
    for (const f of this.fires.all.values()) at.push(f);
    // (where each projectile is now: a bomb carried on by its plane lands far from where it left)
    for (const f of this.flying) at.push(f.p.rest ? f.p.at : flight(f.p.at, f.p.v, f.t));
    if (this.spawners) at.push(...this.spawners.awake());
    // (an enemy plane up: round every player it may attack, so its sight and its shots meet their cover)
    if ([...this.enemies.values()].some((e) => e !== 'lost')) for (const q of this.prey()) if (!this.players.get(q.player)?.walk) at.push(q.at);
    for (const id of this.gunners.keys()) { const c = this.crafts.get(id); if (c) at.push(c.core.pose); }
    V.hold(at, REACH);
  }

  // whether player may ask for a seat of entity with role from where they are (true), else why not: on foot (their
  // avatar), a vehicle only within Tuning.walk.board of where the host has the walker, not where the page says (a seat
  // a request gives, a craft made, is the request's to place), however fast the vehicle goes; a passenger's only from foot
  // or from another seat of the same vehicle (a player alone goes from the wheel to its gun), not from the map
  private mayBoard(player: PlayerId, entity: EntityRef, role?: Role): boolean | Refusal {
    const held = this.seat(player), W = this.players.get(player)?.walk;
    if (role === 'passenger' && held && held.entity.kind === entity.kind && held.entity.id === entity.id) return true;
    if (role === 'passenger' && (held?.entity.kind !== 'avatar' || !W)) return false;
    if (held?.entity.kind !== 'avatar' || !W || (role ?? this.entities.seat(entity)?.role) === 'walker' || !this.entities.exists(entity)) return true;
    const box = this.boxOf(entity);
    return box && reaches(W.pose, box, this.tuning.walk.board) ? true : 'far';
  }

  // car's horn or alarm sounding for s s, the zombies within lure m going to it meanwhile (a horn: its blast); its
  // alarm not drowned by a horn
  private sound(car: Car, noise: 'horn' | 'alarm', s: number, lure: number) {
    const at = this.entities.pose({ kind: 'car', id: car.id });
    if (!at) return;
    const till = this.clock + s;
    this.foes.lure(at, lure, this.clock, noise === 'alarm' ? till : this.clock);
    if (car.noise === 'alarm' && noise === 'horn') return;
    car.noise = noise;
    this.sounding.set(car.id, Math.max(till, this.sounding.get(car.id) ?? till));
  }

  // the horns and alarms over by now stopped
  private hush() {
    for (const [id, till] of this.sounding) {
      if (this.clock < till) continue;
      this.sounding.delete(id);
      const c = this.carById(id);
      if (c) c.noise = undefined;
    }
  }

  private signalOff(id: number) {
    const c = this.carById(id);
    if (c?.signal) c.signal = false;
  }

  private carById(id: number) { const T = this.traffic; return T.cars.find((c) => c.id === id) ?? T.legs.find((c) => c.id === id) ?? T.detachedCars.find((c) => c.id === id); }

  // entity's footprint as a shot meets it, or null: not in the world
  private boxOf(entity: EntityRef): Body | null {
    const T = this.traffic, { id } = entity;
    switch (entity.kind) {
      case 'car': { const c = this.carById(id); return c ? carBody(T, c, { x: 0, y: 0, z: 0, h: 0, pitch: 0 }) : null; }
      case 'person': { const p = T.person(id); return p ? personBody(T, p) : null; }
      case 'avatar': {
        const by = this.avatars.get(id), w = by === undefined ? undefined : this.players.get(by)?.walk?.pose, n = this.npcs.all.get(id);
        return w ? footBody(id, w) : n && n.dead === null ? footBody(id, n.pose) : null;
      }
      case 'craft': { const c = this.crafts.get(id); return c?.placed ? craftBody(id, c.type, c.core.pose) : null; }
      default: return null;
    }
  }

  // the voxels and the bodies a shot of the player on `own` meets (their own body left out)
  private shotWorld(own: EntityRef): ShotWorld {
    const table = this.table;
    return {
      voxels: this.voxels,
      bodies(near) { const out: Body[] = []; table.within(own, near, (b) => { out.push(b); }); return out; },
      along(ax, az, bx, bz, fn) { table.along(own, ax, az, bx, bz, fn); },
    };
  }

  // (produced by the tick being run, as its events)
  private result(player: PlayerId, kind: CommandResult['kind'], ok: boolean, role?: Role, reason?: Refusal) {
    const r: CommandResult = { tick: this.tick, kind, ok };
    if (role) r.role = role;
    if (reason) r.reason = reason;
    this.outcomes.push({ at: this.tick + 1, player, r });
  }

  // the player follows entity (a car or a person kept in the traffic wherever it goes, a craft kept by the presence
  // rule while followed; no rights over it), or, null, none
  private follow(player: PlayerId, entity: EntityRef | null) {
    const P = this.player(player);
    if (entity) P.follow = { kind: entity.kind, id: entity.id };
    else delete P.follow;
    this.held();
  }

  // the seat taken (the player holds none: leaveSeat first; the seat is free)
  private sit(player: PlayerId, seat: Seat) {
    const P = this.player(player);
    P.seat = seat;
    delete P.aim;
    this.occupants.set(seatKey(seat), player);
    if (seat.role === 'pilot') this.craft(seat.entity.id)!.pilot = player;
    if (seat.role === 'passenger') this.held();
    this.stands?.seated(seat.entity, seat.role);
    this.due.push({ kind: 'seated', player, seat });
  }

  // out of the seat held: the avatar gone (orbit mode has no body); the car parked where it is (the road physics); the
  // craft goes on with hands off (its core's neutral input); a passenger's leaves the vehicle as it was (its
  // passengers stay when its driver or pilot gets out: it comes to rest under them)
  private leaveSeat(player: PlayerId) {
    const P = this.players.get(player) as PlayerState | undefined, s = P?.seat;
    if (!P || !s) return;
    this.occupants.delete(seatKey(s));
    delete P.seat;
    this.due.push({ kind: 'unseated', player, seat: s });
    if (s.role === 'walker') {
      delete P.walk;
      if (s.entity.kind === 'avatar') (this.avatars as Map<number, PlayerId>).delete(s.entity.id);
      this.held();
    } else if (s.role === 'driver') {
      this.signalOff(s.entity.id);
      this.phys?.releaseWheel(player);
    }
    else if (s.role === 'passenger') this.held();
    else if (s.role === 'pilot') {
      const c = this.craft(s.entity.id);
      if (!c) return;
      c.pilot = null;
      c.input = c.core.neutral;
    }
  }

  // a seat of entity (role, index: without, its first) taken, the one held left first; true: held now (also when it
  // was already); false: gone, no such seat, another's, or the role's own refusal (a car: no road physics, a Refusal while it loads or after
  // its load failed, the load started here with the terrain warmed round the car).
  // The walker's from pose (an avatar's: where the request's walk puts it down), the
  // driver's as type choice (the car taken shows in driverSnapshot; the terrain round it warmed)
  private enterSeat(player: PlayerId, cmd: { entity: EntityRef; role?: Role; index?: number; choice?: VehicleId; pose?: WalkPose }): boolean | Refusal {
    const seat = cmd.role === 'passenger' && cmd.index === undefined ? this.freePassengerSeat(player, cmd.entity) : this.entities.seat(cmd.entity, cmd.role, cmd.index);
    if (!seat) return false;
    const by = this.occupants.get(seatKey(seat));
    if (by === player) return true;
    if (by !== undefined) return 'taken';
    if (this.lives.down.has(player)) return false;
    if ((seat.role === 'driver' || seat.role === 'pilot') && this.wrecks.has(lifeKey(seat.entity as Life))) return false;
    const id = seat.entity.id;
    if (seat.role === 'walker') {
      if (!cmd.pose) return false;
      const start = { ...cmd.pose }, t = this.clock - STEP;
      this.leaveSeat(player);
      this.sit(player, seat);
      this.player(player).walk = { pose: start, at: t, from: start, fromAt: t, prev: start, vx: 0, vz: 0, sent: { x: start.x, z: start.z, at: t } };
      this.held();
    } else if (seat.role === 'driver') {
      const phys = this.phys, at = this.entities.pose(seat.entity), warm = at ? { x: at.x, z: at.z } : undefined;
      if (!phys) {
        if (!this.opts.loadPhysics || this.disposed) return false;
        const failed = this.physFailed;
        this.loadPhysics(warm).catch(() => {});
        return failed ? 'failed' : 'loading';
      }
      if (warm) phys.warmTerrain(warm).catch(() => {});
      this.leaveSeat(player);
      // (the tank goes with the car, not the drive: a car parked and taken again is not refilled)
      const car = this.carById(id), rider = !!car && !car.detachedPose && !!vehicleOf(car).rider;
      // (a bicycle's: none, its rider pedals)
      if (car) car.tank ??= new Tank(buildOf(car).pedal ? null : this.tuning.fuel.car);
      if (!phys.takeWheel(this.traffic, player, id, cmd.choice)) return false;
      // (a motorbike of the traffic's: its rider off it, on the footway beside, running)
      if (rider && at) this.traffic.putDown(at.x, at.z, PALETTE.jacket);
      this.sit(player, seat);
    } else {
      this.leaveSeat(player);
      this.sit(player, seat);
    }
    return true;
  }

  // The seat switch, the same for every vehicle: the player to the first seat after theirs, in its seats' order, that
  // enterSeat gives them (another's, a wreck's controls: passed over). The seat now held, or
  // null: on foot or in none, or no other seat to give (the one held kept)
  private changeSeat(player: PlayerId): Seat | null {
    const held = this.seat(player);
    if (!held || held.role === 'walker') return null;
    for (const q of seatsAfter(this.entities.seats(held.entity), held)) {
      if (this.enterSeat(player, { entity: held.entity, role: q.role, index: q.index }) === true) return this.seat(player);
    }
    return null;
  }

  // a passenger's seat of entity: the one player holds, else the first free (all taken: the last, so 'taken'), or null:
  // it has none
  private freePassengerSeat(player: PlayerId, entity: EntityRef): Seat | null {
    let last: Seat | null = null;
    for (const q of this.entities.seats(entity)) {
      if (q.role !== 'passenger') continue;
      last = { entity: { kind: entity.kind, id: entity.id }, role: q.role, index: q.index };
      const by = this.occupants.get(seatKey(last));
      if (by === undefined || by === player) return last;
    }
    return last;
  }

  // where the walk puts the avatar, bounded (Tuning.walk) against the last pose taken in an earlier tick;
  // false: it was out of reach, and was taken clamped (ignored while walking as none)
  private walkPose(player: PlayerId, asked: WalkPose) {
    const W = this.players.get(player)?.walk;
    if (!W) return true;
    // (a page still walking where it was, its tiles for the new place loading: taken, its poses would walk the avatar
    // back and count the way down from a drop on a hill as a fall)
    if (W.put) { if (Math.hypot(asked.x - W.put.x, asked.z - W.put.z) > PUT_NEAR) return true; W.put = undefined; }
    if (W.at !== this.clock) { W.from = W.pose; W.fromAt = W.at; W.fromOn = W.on; }
    const near = this.walkSolids(asked.x, asked.z), { roof: spot, hook, line, ...pose } = asked;
    // (on a roof: its page saw the thing a round trip late; the spot put on it as it is now, so others see the walker
    // where its page has it on the roof, not that far back along it)
    const r = spot && typeof spot.id === 'string' ? near.find((q) => q.id === spot.id) : undefined, at = r && onRoof(r, spot!);
    if (at && this.clear(at.x, at.z, at.y)) Object.assign(pose, at);
    // (on a car's roof: bounded from where the car has carried the last pose since, so a ride is not taken for a run)
    const a = W.fromOn, b = a && near.find((q) => q.id === a.id);
    const to = a && b ? carried(a, b, W.from) : null, gone = to && this.clear(to.x, to.z, W.from.y + to.dy) ? to : null;
    const from = gone ? { ...W.from, x: gone.x, z: gone.z, y: W.from.y + gone.dy } : W.from;
    // (on the hook's line, a point within its reach of the pose before: the reel's speed any way, a little over)
    // (down: a crawl, no line)
    const down = this.lives.down.has(player), reel = HOOK.speed * 1.2, B = this.tuning.walk;
    W.hooked = !down && !!reelTo(W.from, hook);
    const bound = boundWalk(from, pose, this.clock - W.fromAt, down ? { ...B, ...B.crawl } : W.hooked ? { ...B, speed: Math.max(B.speed, reel), climb: Math.max(B.climb, reel) } : B), S = W.sent, dt = this.clock - S.at;
    // Kept out of the solid things as the host has them (a page walking through a parked car is seen beside it, shoots
    // and boards from there); not told: a fair page is only ever in one by the tick or two it sees a moving car late,
    // and its own walk pushes it out in its next frame. A roof within a step is stood on, or being climbed
    const roof = roofUnder(near, bound.x, bound.z, bound.y + WALKER_STEP), P = { x: bound.x, z: bound.z };
    const taken = pushOut(near, P, roof ? Math.max(bound.y, roof.y + roof.top) : bound.y, () => true) ? { ...bound, x: P.x, z: P.z } : bound;
    // (a moving car is a tick or two ahead of where the page saw it: met further out)
    const on = roofUnder(near, taken.x, taken.z, taken.y + 0.5, 4);
    W.on = on && on.y + on.top > taken.y - 0.5 ? on : null;
    W.pose = { ...taken };
    W.line = boundedLine(taken, line);
    W.at = this.clock;
    if (dt > 0) { W.vx = (taken.x - S.x) / dt; W.vz = (taken.z - S.z) / dt; W.sent = { x: taken.x, z: taken.z, at: this.clock }; }
    else { S.x = taken.x; S.z = taken.z; }
    return bound === pose;
  }

  // a walker on a roof taken along by the thing's step this tick (its pose was put on the thing as it was before it):
  // else the snapshot, which has the thing after its step, shows it a tick back along the roof
  private carryOn(W: Walk) {
    const a = W.on!, b = a.id === undefined ? undefined : this.walkSolids(W.pose.x, W.pose.z).find((q) => q.id === a.id);
    const at = b && onRoof(b, roofSpot(a as Solid & { id: string }, W.pose, W.pose.y));
    if (!at) return;
    // (a wall where the roof takes it: left standing there, as its page is, till its next pose)
    if (!this.clear(at.x, at.z, at.y)) { W.on = null; return; }
    W.pose = { ...W.pose, ...at, h: W.pose.h + Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h)) };
    W.on = b;
  }

  // a tick of the walk's velocity, stopped at a wall or slid along it as its page's walk is (sim/walk.ts walkStep):
  // else the others see a walker running at one inside or beyond it, shoot it and board from there, till its next pose
  private guess(W: Walk) {
    const p = W.pose, dx = W.vx * STEP, dz = W.vz * STEP;
    for (const [sx, sz] of [[dx, dz], [dx, 0], [0, dz]]) {
      if ((!sx && !sz) || (this.walls && !bodyClear(this.walls, p.x + sx, p.z + sz, p.y))) continue;
      W.pose = { ...p, x: p.x + sx, z: p.z + sz };
      return;
    }
  }

  private clear(x: number, z: number, feet: number) { return !this.walls || headroom(this.walls, x, z, feet); }

  // the solid things a walker may be in or on, as the host has them now: the cars, the crafts with a shape, the river's
  // vessels, the coaches (not the other walkers); each of a thing at (x, z) reaching r that near takes, put
  private solids(near: (x: number, z: number, r: number) => boolean, put: (s: Solid) => void) {
    const T = this.traffic;
    for (const list of [T.cars, T.detachedCars]) for (const c of list) {
      const d = c.detachedPose;
      if (near(d?.x ?? c.geo.cx, d?.z ?? c.geo.cy, CAR_REACH)) put(solidAt(carShape(c), d ?? T.carPose(c, c.s, c.off, this.carAt), `car${c.id}`));
    }
    for (const c of this.crafts.values()) {
      const q = c.core.pose;
      if (c.placed && near(q.x, q.z, CRAFT_REACH)) for (const s of craftSolids(c.type, q, [], `craft${c.id}`)) put(s);
    }
    for (const b of T.boats?.poses ?? []) if (near(b.x, b.z, b.len / 2 + 6)) put(solidAt(vesselShape(b), { x: b.x, y: b.y, z: b.z, h: b.heading }, `${b.kind}${b.id}`));
    for (const k of T.trains.coaches()) if (near(k.x, k.z, COACH_REACH)) put(solidAt(COACH_SHAPE, { x: k.x, y: k.y, z: k.z, h: k.heading }, `coach${k.id}`));
  }

  // those near a walker at x, z
  private walkSolids(x: number, z: number): Solid[] {
    const out: Solid[] = [];
    this.solids((px, pz, R) => Math.abs(px - x) < R && Math.abs(pz - z) < R, (s) => out.push(s));
    return out;
  }

  // the NPCs' step: the solid things of the tick put in cells once, after the last of them moved, for all of them
  private stepNpcs(foci: readonly { x: number; z: number }[]) {
    const H = this.npcSolids;
    let x = 0, z = 0, r = 0;
    H.clear();
    this.solids((px, pz, R) => { x = px; z = pz; r = R; return true; }, (s) => H.add(s, x, z, r));
    this.npcs.tick(STEP, (px, pz) => H.at(px, pz), foci);
  }

  // the player on foot (a request's walk): their avatar put down at pose (one held: there again, nothing drawn between);
  // else a new one, the player its walker (the seat held left first); false: not seated
  private walk(player: PlayerId, asked: WalkPose) {
    const s = this.seat(player), W = this.players.get(player)?.walk;
    if (!finitePose(asked)) return false;
    const { line, ...requested } = asked, pose = this.inHeight(requested);
    if (s?.entity.kind === 'avatar' && W) {
      const at = { ...pose }, t = this.clock - STEP;
      Object.assign(W, { pose: at, at: t, from: at, fromAt: t, prev: at, vx: 0, vz: 0, sent: { x: at.x, z: at.z, at: t }, line: boundedLine(at, line), fall: undefined, put: { x: at.x, z: at.z } });
      return true;
    }
    const id = this.nextAvatar++, avatars = this.avatars as Map<number, PlayerId>;
    avatars.set(id, player);
    if (this.enterSeat(player, { entity: { kind: 'avatar', id }, role: 'walker', pose }) === true) {
      this.players.get(player)!.walk!.line = boundedLine(pose, line);
      return true;
    }
    avatars.delete(id);
    return false;
  }

  // pose's height kept within the world's: not under the ground of its column (a walk's start is the page's word, and
  // the walk's bound goes on from it), nor over the crafts' ceiling (getting out of one anywhere it flies)
  private inHeight(pose: WalkPose): WalkPose {
    const meta = this.opts.crafts?.meta, under = this.ground?.support(pose.x, pose.z, pose.y);
    const y = Math.min(meta ? meta.H + CEILING : Infinity, Math.max(under ?? -Infinity, pose.y));
    return y === pose.y ? pose : { ...pose, y };
  }

  private player(id: PlayerId) {
    const M = this.players as Map<PlayerId, PlayerState>;
    let P = M.get(id);
    if (!P) M.set(id, P = {});
    return P;
  }

  // Where the players are (map metres), for the edits kept (sim/edit-keeper.ts) and the vehicles left: each player's
  // view's focus, seat entity (the avatar walked, the car driven, the craft piloted) and entity followed
  private foci() {
    const out: { x: number; z: number }[] = [], E = this.entities;
    for (const P of this.players.values()) {
      if (P.view) out.push(P.view.focus);
      for (const ref of [P.seat?.entity, P.follow]) {
        const p = ref && E.pose(ref);
        if (p) out.push({ x: p.x, z: p.z });
      }
    }
    return out;
  }

  // the foci by player and which of theirs (the stands reckon each one's speed)
  private standFoci() {
    const out: StandFocus[] = [], E = this.entities;
    for (const [id, P] of this.players) {
      if (P.view) out.push({ key: `${id} view`, x: P.view.focus.x, z: P.view.focus.z });
      const s = P.seat?.entity && E.pose(P.seat.entity), f = P.follow && E.pose(P.follow);
      if (s) out.push({ key: `${id} seat`, x: s.x, z: s.z });
      if (f) out.push({ key: `${id} follow`, x: f.x, z: f.z });
    }
    return out;
  }

  // the crafts no one pilots and the cars parked (or wrecked) no one drives or follows, dropped once no focus has been
  // near them for the edits' keeping (ADR 0008: a vehicle stays in the world when left, while players are near)
  private dropLeft(now: number, foci: { x: number; z: number }[]) {
    const L = this.left, T = this.traffic, live = new Set<string>();
    for (const c of [...this.crafts.values()]) {
      if (c.pilot !== null) continue;
      const k = `craft:${c.id}`, p = c.core.pose;
      live.add(k);
      if (L.due(k, now, c.placed && L.near(foci, p.x, p.z))) { this.removeCraft(c.id); L.forget(k); }
    }
    for (const c of [...T.detachedCars]) {
      if (T.held.car.has(c.id) || T.bodies?.controlled?.(c)) continue;
      const k = `car:${c.id}`, p = c.detachedPose!;
      live.add(k);
      if (L.due(k, now, L.near(foci, p.x, p.z))) { T.dropParked(c); L.forget(k); }
    }
    L.retain(live);
  }

  // the traffic's held ids, from the players (a car ridden along in is held as one followed)
  private held() {
    const { held } = this.traffic;
    held.car.clear(); held.person.clear();
    for (const P of this.players.values()) {
      if (P.follow?.kind === 'car' || P.follow?.kind === 'person') held[P.follow.kind].add(P.follow.id);
      if (P.seat?.role === 'passenger' && P.seat.entity.kind === 'car') held.car.add(P.seat.entity.id);
    }
    for (const id of this.quest.engines) held.car.add(id);
  }

  // ------------------------------------------------------------------ health (sim/health.ts)
  // One model for every life: damage of a kind times the type's factor; a vehicle passes its share on to those in it.
  // The host alone decides it, from what it has itself (a shot's ray, a blast, the road physics' contacts, a craft's
  // velocity, a walker's poses): a page's word on its own harm would be a cheat's.

  /** whether player is down (their health at 0, not yet back) */
  isDown(player: PlayerId) { return this.lives.down.has(player); }

  /** whether a car or craft is a wreck (its health at 0: its driver's or pilot's input no more taken) */
  wrecked(e: EntityRef) { return this.wrecks.has(lifeKey(e as Life)); }

  // the life an entity is (an avatar: its walker), or null: none
  private lifeOf(e: EntityRef): Life | null {
    if (e.kind === 'avatar') {
      const p = this.avatars.get(e.id);
      return p !== undefined ? { kind: 'player', id: p } : this.npcs.all.has(e.id) ? { kind: 'npc', id: e.id } : null;
    }
    return { kind: e.kind, id: e.id };
  }

  // the seat of a player in the world (seated, not down), or null: no body there to aim at or harm (orbit has none)
  private inWorld(player: PlayerId): Seat | null {
    return this.lives.down.has(player) ? null : this.seat(player) ?? null;
  }

  // life's type's toughness (Tuning.health), or null: not in the world
  private toughness(life: Life): Toughness | null {
    const H = this.tuning.health;
    if (life.kind === 'player') return this.inWorld(life.id) ? H.player : null;
    if (life.kind === 'npc') {
      const n = this.npcs.all.get(life.id);
      return n?.dead === null ? (n.kind ? ENEMIES[n.kind].toughness : H.npc) : null;
    }
    if (life.kind === 'car') { const c = this.carById(life.id); return c ? H.car[vehicleOf(c).id] : null; }
    if (life.kind === 'person') return this.traffic.person(life.id) ? H.person : null;
    const c = this.crafts.get(life.id);
    return c ? H.craft[c.type] : null;
  }

  // points of a kind off life (from: where it came from, if known); at 0 a vehicle is wrecked, a player down (one down
  // takes no more), a person of the crowd falls; one hurt runs from it
  private hurt(life: Life, kind: DamageKind, points: number, from?: Vec3) {
    const t = this.toughness(life), d = t ? points * t.take[kind] : 0;
    if (!t || !(d > 0)) return;
    const { was, hp } = this.lives.take(life, t.max, d);
    if (life.kind === 'player') this.players.get(life.id)?.kit?.unwrap();
    if (life.kind !== 'player' && t.through > 0) {
      // (a crash passes on a share of at most the vehicle's whole health: the jet's at 450 km/h would otherwise kill
      // whoever sits in it outright, where a helicopter's at its top speed never did)
      const share = (kind === 'crash' ? Math.min(d, t.max) : d) * t.through;
      for (const [p, P] of this.players) {
        const e = P.seat?.entity;
        if (e?.kind === life.kind && e.id === life.id) this.hurt({ kind: 'player', id: p }, kind, share);
      }
      // (an NPC at a gun takes its share as one of the players would, by the NPCs' toughness)
      const g = life.kind === 'craft' ? this.gunners.get(life.id) : undefined;
      if (g && (g.hp -= share * this.tuning.health.npc.take[kind]) <= 0) this.unman(life.id);
    }
    if (life.kind === 'person') { this.personHurt(life.id, hp, from); return; }
    if (was > 0 && hp === 0) {
      if (life.kind === 'player') this.goDown(life.id);
      else if (life.kind === 'npc') {
        const n = this.npcs.all.get(life.id);
        this.npcs.kill(life.id);
        if (n) this.foes.died(n);
      }
      else this.wreck(life);
    }
  }

  // person id hurt down to hp by something from `from`: they run from it, or at 0 fall (shoved away from it) and leave
  // the crowd
  private personHurt(id: number, hp: number, from?: Vec3) {
    const T = this.traffic, p = T.person(id);
    if (!p) return;
    if (hp > 0) { if (from) T.scare(p, from.x, from.z); return; }
    const pose = this.entities.pose({ kind: 'person', id });
    this.lives.heal(lifeKey({ kind: 'person', id }));
    if (!pose || !T.removePerson(p)) return;
    const u = from ? away(from, pose) : { x: 0, z: 0 };
    this.due.push({ kind: 'struck', ...fallen(p), pose: { ...pose, pitch: 0, roll: 0 }, vx: u.x * FELLED, vz: u.z * FELLED });
  }

  // NPC n's blow of points at the bystander of a hostile side nearest in its reach, if one is still there
  private mauled(n: { id: number; pose: Vec3; kind: EnemyKind | null }, points: number) {
    if (!n.kind) return;
    const b = this.bystanders.nearest(n.pose.x, n.pose.z, MAUL, ENEMIES[n.kind].side);
    if (!b?.life) return;
    const at = { x: n.pose.x, y: n.pose.y + EYE, z: n.pose.z }, life = b.life;
    this.hurt(life, 'melee', points, at);
    this.due.push({ kind: 'impact', entity: life.kind === 'npc' ? { kind: 'avatar', id: life.id } : { kind: 'person', id: life.id }, by: { kind: 'avatar', id: n.id }, speed: points, at });
  }

  // a crash or a fall at speed (m/s) into life: harmless up to its type's safe speed
  private crash(life: Life, kind: DamageKind, speed: number) {
    const t = this.toughness(life);
    if (t && speed > t.safe) this.hurt(life, kind, (speed - t.safe) * this.tuning.health.perMs);
  }

  // A crash that wrecked vehicle v going along u at speed m/s: what it hit breaks, a crater where it met the voxels
  // (a ray from its body's middle along its way, as far as its boxes reach and the crater across: its boxes are not
  // what the crafts' own collision meets, a helicopter's rotor reaches past them, a plane's nose stops short of their
  // front), else at the point of its boxes furthest along its way; through the weapons' path (every client gets it).
  // Only a wreck makes one: a bump that costs health leaves the wall whole (owner 2026-12-04), and so do a plane its
  // own law wrecks at no speed past its type's safe one (one put down without wheels) and a crash into water (the
  // ground under it is not what it hit)
  private crashCrater(v: Life & { kind: 'car' | 'craft' }, u: Vec3, speed: number) {
    const boxes = this.vehicleSolids(v), n = Math.hypot(u.x, u.y, u.z);
    if (!boxes.length || !(n > 0) || !(speed > (this.toughness(v)?.safe ?? Infinity))) return;
    const d = { x: u.x / n, y: u.y / n, z: u.z / n }, mid = (b: Solid) => ({ x: b.x, y: b.y + b.top / 2, z: b.z });
    const o = mid(boxes[0]), r = Math.min(CRASH_CRATER[1], Math.max(CRASH_CRATER[0], Math.round((1 + speed / CRASH_CRATER_MS) * 4) / 4));
    let far = 0;
    for (const b of boxes) {
      const s = Math.sin(b.h), c = Math.cos(b.h), m = mid(b);
      const e = Math.abs(d.x * s + d.z * c) * b.hz + Math.abs(d.x * c - d.z * s) * b.hx + Math.abs(d.y) * b.top / 2;
      far = Math.max(far, (m.x - o.x) * d.x + (m.y - o.y) * d.y + (m.z - o.z) * d.z + e);
    }
    const L = far + 2 * r, t = this.voxels ? this.voxels.raycast(o, d, L) : Infinity, k = t < L ? t : far;
    const at = { x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k };
    const water = this.traffic.water?.waterColumn(at.x, at.z, 0, 0)?.water ?? -1;
    if (water >= Math.min(...boxes.map((b) => b.y)) - 1) return;
    try { this.damaged.push({ player: 'world', op: crater(at.x, at.y, at.z, r) }); } catch { /* (no world to edit) */ }
  }

  // Those on motorbike id its rider came off (the road physics' word: a hit at speed, a hard landing, a tip over)
  // thrown ahead of it, on foot where they land, each hurt as by a fall at the hit's speed (m/s), the bike left lying
  // there. Never through a wall: a wall hit head on leaves no room ahead, and they land beside it
  private throwOff(id: number, speed: number) {
    const c = this.carById(id), at = this.entities.pose({ kind: 'car', id });
    if (!c || !at) return;
    const b = solidAt(carShape(c), at), W = this.walls, taken: { x: number; z: number }[] = [];
    const u = { x: Math.sin(at.h), z: Math.cos(at.h) }, off = b.hz + WALKER_R + 0.2, far = Math.min(THROWN_FAR, speed * THROWN_S);
    for (const [p, P] of [...this.players]) {
      const e = P.seat?.entity;
      if (e?.kind !== 'car' || e.id !== id) continue;
      const to = { x: b.x + u.x * off, z: b.z + u.z * off };
      let land: WalkPose | null = null;
      if (!W) land = this.landed({ x: to.x + u.x * far, y: b.y, z: to.z + u.z * far }, at.h);
      else if (bodyClear(W, to.x, to.z, b.y)) {
        const steps = Math.ceil(far / 0.25);
        for (let i = 0; i < steps; i++) if (!walkFrame(W, to, b.y, { x: u.x * far / steps, z: u.z * far / steps }, this.walkSolids(to.x, to.z))) break;
        if (taken.every((q) => Math.hypot(q.x - to.x, q.z - to.z) > 2 * WALKER_R)) land = this.landed({ ...to, y: W.support(to.x, to.z, b.y + WALKER_STEP) }, at.h);
      }
      if (land) taken.push(land);
      else land = this.beside([b], at.h, taken);
      this.leaveSeat(p);
      if (this.walk(p, land)) this.due.push({ kind: 'back', player: p, to: { ...this.players.get(p)!.walk!.pose } });
      this.crash({ kind: 'player', id: p }, 'fall', speed);
    }
  }

  // a blast nobody fired (an enemy that bursts, an air strike's bomb) at the foot `at`: drawn as a grenade's (no
  // projectile of its own to end), heard by the enemies, its crater a little over the foot
  private burst(at: Vec3, b: Burst) {
    this.due.push({ kind: 'blast', weapon: 'launcher', player: 'world', projectile: -1, at: { x: at.x, y: at.y, z: at.z }, r: b.crater });
    this.blast(at, { kind: 'blast', points: b.points, reach: b.reach });
    this.foes.loud(this.clock);
    try { this.damaged.push({ player: 'world', op: crater(at.x, at.y + 0.5, at.z, b.crater) }); } catch { /* (no world to edit) */ }
  }

  // a blast at `at`: every body within its reach hurt, less the further its box is from it
  private blast(at: { x: number; y: number; z: number }, damage: NonNullable<Weapon['damage']>) {
    const R = damage.reach ?? 0, m = R + BODY_FAR;
    if (!(R > 0)) return;
    this.table.within(NOBODY, [at.x - m, at.z - m, at.x + m, at.z + m], (b) => {
      const life = this.lifeOf(b.entity);
      if (!life) return;
      const s = Math.sin(b.h), c = Math.cos(b.h), px = at.x - b.x, pz = at.z - b.z;
      const du = Math.max(0, Math.abs(px * s + pz * c) - b.l), dv = Math.max(0, Math.abs(px * c - pz * s) - b.r);
      const d = Math.hypot(du, dv, Math.max(0, b.y - at.y, at.y - b.y - b.ht));
      if (d < R) this.hurt(life, damage.kind, damage.points * (1 - d / R), at);
    });
  }

  // a vehicle at 0 a wreck: its controls let go, nobody takes them again; a car of
  // the traffic put out of it where it is, charred. Those in it stay: only what reaches them harms them
  private wreck(v: Life & { kind: 'car' | 'craft' }) {
    this.wrecks.add(lifeKey(v));
    const spot = this.entities.pose(v);
    if (spot) this.fires.light(spot, v);
    if (v.kind === 'craft') { const c = this.craft(v.id); if (c) c.core.tank.wrecked = true; return; }
    const c = this.carById(v.id), T = this.traffic;
    if (!c) return;
    if (c.tank) c.tank.wrecked = true;
    c.col = WRECK_COL;
    if (c.signal) c.signal = false;
    c.noise = undefined;
    for (const [p, P] of this.players) if (P.seat?.role === 'driver' && P.seat.entity.id === v.id) this.phys?.input(p, PARK);
    if (c.detachedPose || this.phys?.wreckCar(c, T)) return;
    const at = T.carPose(c, c.s, c.off, { x: 0, y: 0, z: 0, h: 0, pitch: 0 });
    if (T.detachCar(c, { x: at.x, y: at.y, z: at.z, h: at.h, pitch: at.pitch, roll: 0 })) { c.v = 0; c.brake = 1; }
  }

  // A craft has crashed (its crash took its last health, or its own law ended its flight: a plane's): a wreck where
  // it is whatever health it had left, and once it lies still those in it are put on foot beside it, in the water
  // swimming (the owner's, 2026-11-29: a plane put back in the air at a safe pose took its pilot somewhere they had
  // not flown to)
  private crashed(c: CraftState, still: boolean) {
    const life = { kind: 'craft' as const, id: c.id }, t = this.toughness(life);
    if (!c.down) {
      c.down = 'settling';
      if (t && this.lives.take(life, t.max, Infinity).was > 0) this.wreck(life);
    }
    if (c.down !== 'settling' || !still) return;
    c.down = 'left';
    const taken: { x: number; z: number }[] = [], boxes = this.vehicleSolids({ kind: 'craft', id: c.id });
    for (const [p, P] of [...this.players]) {
      const e = P.seat?.entity;
      if (e?.kind !== 'craft' || e.id !== c.id) continue;
      const at = this.beside(boxes, c.core.pose.h, taken);
      this.leaveSeat(p);
      if (this.walk(p, at)) this.due.push({ kind: 'back', player: p, to: { ...this.players.get(p)!.walk!.pose } });
    }
  }

  // the solid boxes of vehicle e where it is now, the first its body (a craft's type with no shape among the solid
  // things: the box a shot meets it by); none: not in the world
  private vehicleSolids(e: EntityRef): Solid[] {
    if (e.kind === 'car') { const c = this.carById(e.id), at = this.entities.pose(e); return c && at ? [solidAt(carShape(c), at)] : []; }
    const c = e.kind === 'craft' ? this.crafts.get(e.id) : undefined;
    if (!c) return [];
    const boxes = craftSolids(c.type, c.core.pose), b = craftBox(c.type, c.core.pose);
    if (!boxes.length) boxes.push({ x: b.x, y: b.y, z: b.z, h: b.h, hx: b.r, hz: b.l, top: b.ht });
    return boxes;
  }

  // A player going down in a vehicle put out of it onto foot beside it, there to be down as one on foot is: crawling,
  // revived by another (the owner's, 2026-12-03: one down in a seat was out of reach of a revive). The other seats keep
  // theirs; a driver's or pilot's seat is left as getting out leaves it. Beside it on what is under that spot, afloat
  // where that is water: out of one in the air too, as a rider thrown off lands (the page puts a walker on what is
  // under it anyway, and one down takes no harm, a fall's neither)
  private putOut(player: PlayerId) {
    const s = this.seat(player), at = s && s.role !== 'walker' ? this.entities.pose(s.entity) : null;
    const boxes = at ? this.vehicleSolids(s!.entity) : [];
    if (!at || !boxes.length) return;
    const taken: { x: number; z: number }[] = [], b = boxes[0];
    for (const P of this.players.values()) if (P.seat?.role === 'walker' && P.walk && Math.hypot(P.walk.pose.x - b.x, P.walk.pose.z - b.z) < 30) taken.push(P.walk.pose);
    const by = this.beside(boxes, at.h, taken), under = by.swim ? undefined : this.ground?.support(by.x, by.z, by.y + WALKER_STEP);
    const to = under !== undefined && under < by.y ? this.landed({ x: by.x, y: under, z: by.z }, at.h) : by;
    if (this.walk(player, to)) this.due.push({ kind: 'back', player, to: { ...this.players.get(player)!.walk!.pose } });
  }

  // a spot on foot beside a thing lying still (its boxes, the first its body), clear of it, of the voxels and of the
  // spots taken (each one found is added): on the ground there, or afloat where that is water
  private beside(boxes: readonly Solid[], h: number, taken: { x: number; z: number }[]): WalkPose {
    const W = this.walls, b = boxes[0], free = (x: number, z: number) => taken.every((q) => Math.hypot(q.x - x, q.z - z) > 2 * WALKER_R);
    // (no voxels to ask: out from its side, a step further for each one out already)
    const at = (W && besideSolids(W, boxes, free)) ?? { x: b.x + Math.cos(b.h) * (b.hx + 1 + taken.length), y: b.y, z: b.z - Math.sin(b.h) * (b.hx + 1 + taken.length) };
    taken.push(at);
    return this.landed(at, h);
  }

  // on foot at `at`, facing h: on the ground there, or afloat where that is water
  private landed(at: Vec3, h: number): WalkPose {
    const water = this.traffic.water?.waterColumn(at.x, at.z, 0, 0)?.water ?? -1;
    return water >= at.y - 0.5 ? { x: at.x, y: water - FLOAT, z: at.z, h, moving: false, swim: true } : { x: at.x, y: at.y, z: at.z, h, moving: false };
  }

  // a player down: out of a vehicle first (putOut), their controls let go (as a connection lost), back after
  // Tuning.health.downMs
  private goDown(player: PlayerId) {
    this.putOut(player);
    this.lives.down.set(player, this.clock + this.tuning.health.downMs / 1000);
    this.apply({ player, cmd: { kind: 'handsOff' } });
  }

  // player whole again: not down, full health, no injury carried over (the kit kept)
  private whole(player: PlayerId) {
    this.lives.down.delete(player);
    this.lives.heal(lifeKey({ kind: 'player', id: player }));
    const k = this.players.get(player)?.kit;
    if (k) k.injured = false;
  }

  // a player down back on foot where they last stood (crawled to), at full health or, hp, at that; out of a seat held
  // first
  private comeBack(player: PlayerId, hp?: number) {
    this.whole(player);
    const max = this.tuning.health.player.max;
    if (hp !== undefined && hp < max) this.lives.take({ kind: 'player', id: player }, max, max - hp);
    const P = this.players.get(player), s = this.seat(player), e = s && this.entities.pose(s.entity);
    if (!s) return;
    const was: WalkPose | null = this.safe.get(player) ?? P?.walk?.pose ?? (e ? { ...e, moving: false } : null);
    if (!was) return;
    const at = { x: was.x, y: was.y, z: was.z, h: was.h, moving: false };
    if (s && s.role !== 'walker') this.leaveSeat(player);
    if (this.walk(player, at)) this.due.push({ kind: 'back', player, to: { ...this.players.get(player)!.walk!.pose } });
  }

  // ------------------------------------------------------------------ the round (sim/round.ts decides, this carries out)
  private roundAct(a: RoundAct, fresh: SimEvent[], tick: number) {
    const M = this.round.mission;
    const drop = (p: PlayerId, at: WalkPose | null) => {
      if (!at) return;
      const P = this.players.get(p) as PlayerState | undefined;
      // (everyone starts the round whole and bare-handed: what is of use is found, as loot)
      this.whole(p);
      if (P) delete P.kit;
      this.charges.delete(p);
      this.revives.delete(p);
      this.safe.delete(p);
      if (this.walk(p, at)) fresh.push({ tick, kind: 'back', player: p, to: { ...this.players.get(p)!.walk!.pose }, drop: true });
    };
    if (a.kind === 'drop') {
      this.zone.zone = M.zone;
      const taken: { x: number; z: number }[] = [];
      for (const p of a.players) { const at = this.dropSpot(M.drop, M.spread, M.apart, taken); if (at) taken.push(at); drop(p, at); }
    } else if (a.kind === 'late') {
      // (near a teammate already in: a few dozen metres off, to find them)
      const team = this.round.state.team, mates = [...this.whereInWorld()].filter(([q]) => q !== a.player && team.includes(q) && !this.away.has(q)).map(([, at]) => at);
      const by = mates.length ? mates[Math.floor(this.rnd() * mates.length)] : M.drop;
      drop(a.player, this.dropSpot(by, LATE_NEAR, 0, []));
    } else if (a.kind === 'do') {
      // (enemies spot by spot: one spot's ground loaded puts its own)
      const d = a.act;
      if (d.kind === 'enemies') this.quest.due.push(...d.at.map((at) => ({ ...d, at: [at] })));
      else this.quest.due.push(d);
    } else this.resetWorld();
  }

  // a mission's phase's act carried out (true), or not yet (false: tried again next tick)
  private missionDo(d: MissionDo): boolean {
    const Q = this.quest, T = this.traffic, loaded = (x: number, z: number) => !!this.npcs.world?.waterColumn(x, z);
    switch (d.kind) {
      case 'zone': this.zone.zone = this.round.mission.zone; return true;
      case 'fires':
        // (one not lit, MOST burning already, not counted: it would count as put out)
        for (const at of d.at) { const f = this.fires.light(at); if (f) { Q.fires.push(f.id); Q.lit++; } }
        return true;
      case 'engines': {
        for (const at of d.at.slice(Q.engines.length)) {
          const c = T.parkAgain({ len: VEHICLES.fireEngine.len, bus: false, vt: 'fireEngine', col: VEHICLES.fireEngine.paint! }, { ...at, pitch: 0, roll: 0 });
          if (!c) return false;
          Q.engines.push(c.id);
        }
        return true;
      }
      case 'enemies': {
        const { x, z } = d.at[0];
        if (!loaded(x, z)) return false;
        for (let i = 0; i < d.count; i++) {
          const a = this.rnd() * Math.PI * 2, r = i ? 1.5 + this.rnd() * 3 : 0, ex = x + Math.sin(a) * r, ez = z + Math.cos(a) * r;
          this.addEnemy({ x: ex, y: this.ground?.support(ex, ez, ABOVE_ROOFS) ?? 0, z: ez }, d.enemy);
        }
        return true;
      }
      case 'lure': {
        const { x, z } = d.at;
        this.foes.lure({ x, y: this.ground?.support(x, z, ABOVE_ROOFS) ?? 0, z }, d.r, this.clock, this.clock + d.s);
        return true;
      }
      case 'supplyDrop': return loaded(d.at.x, d.at.z) && this.controls.supplyDrop(d.at.x, d.at.z);
    }
  }

  // what the round sees of the mission's own things (RoundSees)
  private questSees() {
    const Q = this.quest, burning = Q.fires.filter((id) => this.fires.all.has(id));
    const whole = Q.engines.filter((id) => !this.wrecked({ kind: 'car', id })).map((id) => this.carById(id)?.detachedPose).filter((p) => !!p);
    return {
      fires: { lit: Q.lit, burning: burning.length, sprayed: burning.length < Q.lit || burning.some((id) => this.fires.all.get(id)!.wet > 0) },
      engines: { put: Q.engines.length, whole },
    };
  }

  // a spot on a footway within spread m of c, at least apart m from those taken (or, none left so far apart, the
  // farthest from them), facing the zone; without footways there (a tool's world), on the ground
  private dropSpot(c: { x: number; z: number }, spread: number, apart: number, taken: readonly { x: number; z: number }[]): WalkPose | null {
    const spots: [number, number, number][] = [];
    for (const e of this.traffic.peds) for (const q of e.p) if (Math.hypot(q[0] - c.x, q[1] - c.z) <= spread) spots.push(q);
    const Z = this.round.mission.zone, gap = (x: number, z: number) => Math.min(Infinity, ...taken.map((t) => Math.hypot(t.x - x, t.z - z)));
    let best: { x: number; y: number; z: number } | null = null, far = -1;
    for (let k = 0; k < DROP_TRIES && (spots.length || k === 0); k++) {
      let at: { x: number; y: number; z: number } | null;
      if (spots.length) { const [x, z, y] = spots[Math.floor(this.rnd() * spots.length)]; at = { x, y, z }; }
      else {
        const a = this.rnd() * Math.PI * 2, r = spread * Math.sqrt(this.rnd()), x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        const y = this.ground?.support(x, z, ABOVE_ROOFS);
        at = y !== undefined && Number.isFinite(y) ? { x, y, z } : null;
      }
      if (!at) continue;
      const d = gap(at.x, at.z);
      if (d > far) { best = at; far = d; }
      if (d >= apart) break;
    }
    return best && this.landed(best, Math.atan2(Z.x - best.x, Z.z - best.z));
  }

  // the world as it was before the round: the players on foot where they are, whole, bare-handed; the edits (the
  // blasts' craters too), the enemies, the vehicles, the fires and the rest put down in the round gone; the loot
  // lying again where it lay, the stands stocked anew
  private resetWorld() {
    for (const p of this.players.keys()) if (this.seat(p) && this.seat(p)!.role !== 'walker') this.putOut(p);
    for (const id of [...this.crafts.keys()]) this.removeCraft(id);
    const T = this.traffic;
    for (const c of [...T.detachedCars]) if (!T.bodies?.controlled?.(c)) T.dropParked(c);
    this.stands?.refill();
    this.foes.clear();
    this.npcs.all.clear();
    this.spawners = null;
    this.fires.all.clear();
    this.strikes.all.clear();
    this.drops.all = [];
    this.poison.cloud = null;
    this.transmitter.put(null);
    this.zone.zone = null;
    Object.assign(this.quest, { due: [], fires: [], lit: 0, engines: [] });
    this.loot.reset();
    if (worldModel()) dropAll();
    this.flying = [];
    this.blows = [];
    this.damaged = [];
    this.landing = [];
    this.carved = [];
    this.charges.clear();
    this.wrecks.clear();
    this.sounding.clear();
    this.revives.clear();
    for (const { life } of [...this.lives.values()]) this.lives.heal(lifeKey(life));
    for (const [p, P] of this.players) { this.whole(p); delete (P as PlayerState).kit; }
  }

  // m from reviver on foot (not down) to who, down on foot, within Tuning.health.revive.reach; else Infinity
  private reviveReach(reviver: PlayerId, who: PlayerId) {
    const R = this.tuning.health.revive.reach;
    const a = reviver !== who && this.inWorld(reviver)?.role === 'walker' ? this.players.get(reviver)?.walk?.pose : undefined;
    const b = this.lives.down.has(who) && this.seat(who)?.role === 'walker' ? this.players.get(who)?.walk?.pose : undefined;
    const d = a && b && Math.abs(a.y - b.y) <= R ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
    return d <= R ? d : Infinity;
  }

  // the player down nearest to reviver within reach (reviveReach), or null
  private downNear(reviver: PlayerId) {
    let best: PlayerId | null = null, bd = Infinity;
    for (const q of this.lives.down.keys()) { const d = this.reviveReach(reviver, q); if (d < bd) { best = q; bd = d; } }
    return best;
  }

  // the tick's harm the host finds itself (the drivers' contacts, the walkers' falls), the revives held long enough,
  // the players due back, the lives of what left the world forgotten
  private harm() {
    for (const [p, P] of this.players) {
      const s = P.seat;
      if (s?.role === 'driver' && this.phys) {
        // (those thrown off first: what the bike passes on reaches only those still on it)
        const v = this.phys.driverHit(p);
        if (this.phys.cameOff(p)) this.throwOff(s.entity.id, v);
        if (v) {
          const life = { kind: 'car' as const, id: s.entity.id }, was = this.wrecks.has(lifeKey(life));
          this.crash(life, 'crash', v);
          // (the hit's way is not kept: a car's hard hits are head on, so along its heading)
          const at = this.entities.pose(life);
          if (!was && this.wrecks.has(lifeKey(life)) && at) this.crashCrater(life, { x: Math.sin(at.h), y: 0, z: Math.cos(at.h) }, v);
        }
      }
      if (s?.role === 'walker' && P.walk) this.fall(p, P.walk);
    }
    const V = this.tuning.health.revive;
    for (const [p, r] of this.revives) {
      if (this.reviveReach(p, r.who) === Infinity) this.revives.delete(p);
      else if (this.clock - r.since >= V.ms / 1000 - 1e-9) { this.revives.delete(p); this.comeBack(r.who, V.hp); }
    }
    for (const [p, at] of this.lives.down) if (at <= this.clock + 1e-9) this.comeBack(p);
    if (this.fires.all.size) this.burn();
    // (each bomb on what is there when it falls: the one before may have dug it out)
    if (this.strikes.all.size) for (const { x, z } of this.strikes.fall(this.clock)) this.burst({ x, y: this.ground?.support(x, z, ABOVE_ROOFS) ?? 0, z }, BOMB);
    this.poison.seep(this.clock, this.whereInWorld(), (p, points) => this.hurt({ kind: 'player', id: p }, 'poison', points));
    for (const [p, P] of this.players) {
      const k = P.kit, d = k?.mend(this.clock, P.seat?.role === 'walker' && P.walk ? P.walk.pose : null);
      if (d) this.lives.mend(lifeKey({ kind: 'player', id: p }), d);
    }
    if (this.tick % FORGET_TICKS) return;
    for (const { life } of [...this.lives.values()]) {
      const gone = life.kind === 'player' ? !this.players.has(life.id) : life.kind === 'npc' ? !this.npcs.all.has(life.id) : !this.entities.exists(life);
      if (gone) { this.lives.heal(lifeKey(life)); this.wrecks.delete(lifeKey(life)); }
    }
    for (const k of this.wrecks) if (this.lives.hp(k) === undefined) this.wrecks.delete(k);
  }

  // the fires' check (a few times a second): those on foot (players, NPCs, the crowd) standing in one harmed; a
  // vehicle over one shields those in it, and a wreck's own fire follows it and goes out with it
  private burn() {
    this.fires.burn(this.clock, (on) => (this.wrecks.has(lifeKey(on)) ? this.entities.pose(on) : null), (f, points) => {
      this.table.within(NOBODY, [f.x - BODY_FAR, f.z - BODY_FAR, f.x + BODY_FAR, f.z + BODY_FAR], (b) => {
        if (b.entity.kind !== 'avatar' && b.entity.kind !== 'person') return;
        const life = inFire(f, b) && this.lifeOf(b.entity);
        if (life) this.hurt(life, 'fire', points, f);
      });
    });
  }

  // the floor at map x, z a control puts something down on (a fire, the poison cloud, the transmitter): under the player's height on
  // foot (not the roof over them), else the highest; undefined: none known there
  private floorAt(player: PlayerId, x: number, z: number) {
    const W = this.seat(player)?.role === 'walker' ? this.players.get(player)?.walk : undefined;
    const top = W ? W.pose.y + 2 : ABOVE_ROOFS, y = this.ground?.support(x, z, top) ?? W?.pose.y;
    return y !== undefined && Number.isFinite(y) ? y : undefined;
  }

  // A fall on foot, from the walk's poses (the walk is the page's: its own landing is never its word on harm): a
  // descent ends once the walker has gone no lower for FALL_QUIET ticks (a page's poses come unevenly), and hurts by
  // the speed of a drop from its height if it went faster than a walk down steps can. None into the water, or riding
  // a roof. Standing on the ground, the walker's pose is the place they come back to
  private fall(player: PlayerId, W: Walk) {
    const F = W.fall, y = W.pose.y;
    if (W.pose.swim || W.on || W.hooked) W.fall = undefined;
    else if (y < W.prev.y - 0.01) {
      if (F) { F.ticks += F.quiet + 1; F.quiet = 0; } else W.fall = { top: W.prev.y, ticks: 1, quiet: 0 };
    } else if (F && ++F.quiet >= FALL_QUIET) {
      W.fall = undefined;
      const h = F.top - y;
      if (h / (F.ticks * STEP) > FALL_PACE) this.crash({ kind: 'player', id: player }, 'fall', Math.sqrt(2 * GRAVITY * h));
    }
    const p = W.pose, under = this.ground?.support(p.x, p.z, p.y + 0.5);
    if (!W.fall && !p.swim && !W.on && (under === undefined || Math.abs(p.y - under) < 0.5)) this.safe.set(player, p);
  }

  // ------------------------------------------------------------------ the enemies on foot (sim/enemies/)

  // whether the line from eyes to at is clear of the voxels and within sight m (voxels not yet loaded are no clear
  // line: a ray through them meets nothing)
  private clearLine(eyes: Vec3, at: Vec3, sight: number) {
    const V = this.voxels, d = { x: at.x - eyes.x, y: at.y - eyes.y, z: at.z - eyes.z }, L = Math.hypot(d.x, d.y, d.z);
    if (L > sight) return false;
    if (!V || L < 1e-6) return true;
    d.x /= L; d.y /= L; d.z /= L;
    return (!V.ready || V.ready(eyes, d, L)) && V.raycast(eyes, d, L) >= L - 0.3;
  }

  // NPC n's blow of points at player: on foot it hurts them, in a vehicle the vehicle (half: its body takes it); seen
  // as a contact by whom it struck
  private struck(n: { id: number; pose: { x: number; y: number; z: number } }, player: PlayerId, points: number) {
    const s = this.inWorld(player), at = { x: n.pose.x, y: n.pose.y + EYE, z: n.pose.z };
    if (!s) return;
    const walker = s.role === 'walker', life: Life = walker ? { kind: 'player', id: player } : s.entity.kind === 'car' || s.entity.kind === 'craft' ? { kind: s.entity.kind, id: s.entity.id } : { kind: 'player', id: player };
    this.hurt(life, 'melee', walker ? points : points * 0.5);
    const hp = walker ? this.lives.hp(lifeKey(life)) : undefined, P = this.players.get(player);
    if (P && hp !== undefined && hp > 0 && hp < INJURED) this.kitOf(P).injured = true;
    this.due.push({ kind: 'impact', entity: s.entity, by: { kind: 'avatar', id: n.id }, speed: points, at });
  }

  // the players an enemy may attack, not down, where it aims at them: a chest on foot, else the middle of the vehicle's
  // body, which a hit harms and whose share reaches those in it
  private prey() {
    const prey: { player: PlayerId; at: Vec3; low: boolean }[] = [];
    for (const [p, P] of this.players) {
      const s = this.inWorld(p);
      if (!s) continue;
      if (s.role === 'walker') { if (P.walk) prey.push({ player: p, at: { x: P.walk.pose.x, y: P.walk.pose.y + CHEST, z: P.walk.pose.z }, low: !!P.walk.pose.crouch }); continue; }
      const b = this.boxOf(s.entity);
      if (b) prey.push({ player: p, at: { x: b.x, y: b.y + b.ht / 2, z: b.z }, low: false });
    }
    return prey;
  }

  // ------------------------------------------------------------------ the enemy planes (sim/pilot-mind.ts, ADR 0027)
  // A combat plane flown by an NPC with a player's input and trigger: its gun is the pilot's seat's nose mount. Its
  // pilot holds the seat (no player takes it) but is no player. Shot down or crashed, the pilot dies with it: the
  // controls let go for good, so its flight never puts it back up, and the wreck is left as any.

  /** an enemy plane called to guard home: put down flying out of every player's sight (Tuning.pilot.appear) towards
   * home, high over everything; its craft id, or null: no such place on the map now, or no craft world */
  callPlane(home: { x: number; z: number }): CraftId | null {
    const env = this.opts.crafts, k = this.tuning.pilot;
    if (!env) return null;
    const foci = this.foci(), M = env.meta, B = new Built(M), edge = 200;
    let best: { x: number; z: number; d: number } | null = null;
    for (const r of [k.appear + 300, k.appear + 700]) for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, x = home.x + Math.sin(a) * r, z = home.z + Math.cos(a) * r;
      // (on the map well inside what is built: a block not built has no tiles to fly through, and is a wall)
      if (!B.all(x - edge, z - edge, x + edge, z + edge)) continue;
      const d = Math.min(Infinity, ...foci.map((f) => Math.hypot(f.x - x, f.z - z)));
      if (d >= k.appear && (!best || d > best.d)) best = { x, z, d };
    }
    if (!best) return null;
    const plane = this.addCraft('fighter'), c = this.craft(plane.id)!, seat: Seat = { entity: { kind: 'craft', id: c.id }, role: 'pilot', index: 0 };
    this.placeCraft(c.id, { x: best.x, y: M.H + 40, z: best.z, h: Math.atan2(home.x - best.x, home.z - best.z), speed: plane.core.cfg.RESPAWN_SPEED });
    const name = `npc${this.nextAvatar++}`;
    c.pilot = name;
    this.occupants.set(seatKey(seat), name);
    this.enemies.set(c.id, { name, mind: newPilot(home, this.clock, k), trigger: new Trigger() });
    return c.id;
  }

  // each enemy plane's pilot's tick: its input for the crafts' steps, its shot; down, it dies with its plane; gone off
  // out of every player's sight, the plane is taken away
  private pilots() {
    const V = this.voxels, k = this.tuning.pilot;
    let prey: { player: PlayerId; at: Vec3 }[] | null = null;
    for (const [id, e] of [...this.enemies]) {
      const c = this.craft(id);
      if (!c) { this.enemies.delete(id); continue; }
      if (e === 'lost') continue;
      const core = c.core as PlaneCore, seat: Seat = { entity: { kind: 'craft', id }, role: 'pilot', index: 0 }, key = lifeKey(seat.entity as Life);
      if (this.wrecks.has(key) || core.flight.state === 'crashed') {
        this.occupants.delete(seatKey(seat));
        c.pilot = null;
        c.input = core.neutral;
        this.enemies.set(id, 'lost');
        continue;
      }
      const f = core.flight, p = f.p, nose = core.nose;
      if (e.mind.state === 'leave' && this.foci().every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= k.appear)) { this.removeCraft(id); continue; }
      prey ??= this.prey();
      // (a clear line within its sight, read from the target out as far as a shot reaches: the cover is round the
      // target, and the voxels held are there)
      const clear = (at: Vec3) => {
        const d = { x: p.x - at.x, y: p.y - at.y, z: p.z - at.z }, L = Math.hypot(d.x, d.y, d.z), R = Math.min(L, REACH - 1);
        if (L > k.sight) return false;
        if (!V || L < 1e-6) return true;
        d.x /= L; d.y /= L; d.z /= L;
        const from = { x: at.x + d.x * 0.5, y: at.y + d.y * 0.5, z: at.z + d.z * 0.5 };
        return (!V.ready || V.ready(from, d, R)) && V.raycast(from, d, R) >= R - 0.6;
      };
      const all = prey, act = fly(e.mind, { x: p.x, y: p.y, z: p.z, h: f.heading, gamma: f.gamma, v: f.v, nose, fuel: core.tank.share, bankMax: core.cfg.BANK_MAX, g: core.cfg.G }, {
        nearest: (ok) => {
          let best: { player: PlayerId; at: Vec3 } | null = null, bd = Infinity;
          for (const q of all) {
            const d = Math.hypot(q.at.x - p.x, q.at.z - p.z);
            if (d < bd && ok(q.at) && clear(q.at)) { bd = d; best = { player: q.player, at: { ...q.at } }; }
          }
          return best;
        },
        sees: (player) => { const q = all.find((r) => r.player === player); return q && clear(q.at) ? { ...q.at } : null; },
        top: (x, z) => c.collision.surface(x, z)?.top ?? null,
      }, this.clock);
      c.input = act.input;
      const m = mountOf(SEATS.craft.fighter, seat), w = m && weaponById(m.weapon);
      if (!act.fire || !m || !w || !e.trigger.pull(w, this.clock) || !this.heated(seatKey(seat), w)) continue;
      // (its stray first, then the gun's swing: no shot leaves the nose's line further than a player's could)
      const from = mountPoint(m, nose), d = aimFrom(from, act.fire, this.rnd, k), a = inArc(m, nose.h, Math.atan2(d.x, d.z), Math.asin(d.y), nose.pitch);
      this.shoot(e.name, seat.entity, w, from, aimDir(a.h, a.pitch));
    }
  }

  // ------------------------------------------------------------------ the anti-aircraft guns (sim/gunner-mind.ts)
  // An NPC holds the gun's one seat (no player takes it) but is no player and no body of its own: what hits the gun
  // reaches it as it would a player there (hurt), and at 0 it is gone and the seat free for anyone.

  /** an anti-aircraft gun at (x, z) facing h, down on the highest top there, an NPC at it (squad: its spawner's); one
   * standing there already with its seat free is manned instead of another put beside it. Its craft id, or null: no
   * craft world, or a player holds its seat */
  manGun(x: number, z: number, h: number, squad: number | null = null): CraftId | null {
    if (!this.opts.crafts) return null;
    let c: Craft | undefined = [...this.crafts.values()].find((q) => q.type === 'aaGun' && q.placed && !this.wrecks.has(lifeKey({ kind: 'craft', id: q.id }))
      && Math.hypot(q.core.pose.x - x, q.core.pose.z - z) < GUN_NEAR);
    if (!c) { c = this.addCraft('aaGun'); this.placeCraft(c.id, { x, z, h }); }
    const seat = gunSeat(c.id), key = seatKey(seat);
    if (this.occupants.has(key)) return this.gunners.has(c.id) ? c.id : null;
    const name = `npc${this.nextAvatar++}`;
    this.occupants.set(key, name);
    this.gunners.set(c.id, { name, hp: this.tuning.health.npc.max, mind: newGunner(this.tuning.gunner, squad), trigger: new Trigger() });
    return c.id;
  }

  // the gun id's NPC gone from its seat (shot, or the gun wrecked or taken away)
  private unman(id: CraftId) {
    if (this.gunners.delete(id)) this.occupants.delete(seatKey(gunSeat(id)));
  }

  // each gun's NPC's tick: its target among the players its mount reaches in a clear line within its sight, its shot
  private aimGuns() {
    const k = this.tuning.gunner, m = mountOf(SEATS.craft.aaGun, GUN_SEAT)!, w = weaponById(m.weapon)!;
    let prey: { player: PlayerId; at: Vec3 }[] | null = null;
    for (const [id, g] of [...this.gunners]) {
      const c = this.crafts.get(id);
      if (!c || this.wrecks.has(lifeKey({ kind: 'craft', id }))) { this.unman(id); continue; }
      const pose = c.core.pose, from = mountPoint(m, pose), all = prey ??= this.prey();
      const ok = (at: Vec3) => {
        const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z, L = Math.hypot(dx, dy, dz), h = Math.atan2(dx, dz), p = Math.asin(dy / (L || 1));
        const a = inArc(m, pose.h, h, p);
        return Math.abs(Math.atan2(Math.sin(a.h - h), Math.cos(a.h - h))) < 1e-6 && Math.abs(a.pitch - p) < 1e-6 && this.clearLine(from, at, k.sight);
      };
      const act = aimGun(g.mind, {
        nearest: () => {
          let best: { player: PlayerId; at: Vec3 } | null = null, bd = Infinity;
          for (const q of all) {
            const d = Math.hypot(q.at.x - from.x, q.at.y - from.y, q.at.z - from.z);
            if (d < bd && ok(q.at)) { bd = d; best = { player: q.player, at: { ...q.at } }; }
          }
          return best;
        },
        sees: (player) => { const q = all.find((r) => r.player === player); return q && ok(q.at) ? { ...q.at } : null; },
      }, this.clock, w.rate);
      if (act.noticed && g.mind.squad !== null) this.spawners?.alarm(g.mind.squad, this.clock);
      if (!act.fire || !g.trigger.pull(w, this.clock) || !this.heated(seatKey(gunSeat(id)), w)) continue;
      const d = aimFrom(from, act.fire, this.rnd, k), a = inArc(m, pose.h, Math.atan2(d.x, d.z), Math.asin(d.y));
      // (drawn turned to its shot, as a player's gun is)
      g.aim = [a.yaw, a.pitch];
      this.shoot(g.name, { kind: 'craft', id }, w, from, aimDir(a.h, a.pitch));
    }
  }

  // the NPCs' aim's stray: seeded, so a run repeats (mulberry32)
  private seed = 0;
  private readonly rnd = () => {
    let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // whether the gun at seat key (its weapon w) may fire now, its heat then taken on (Weapon.heat; one without: always)
  private heated(key: string, w: Weapon) {
    if (!w.heat) return true;
    let h = this.heats.get(key);
    if (!h) this.heats.set(key, h = new Heat());
    return h.fire(w, this.clock);
  }

  /** the heat of the gun at the player's seat as their page is told it: its share of full in twentieths, 1 while it
   * is stopped (undefined: no gun there that heats) */
  gunHeat(player: PlayerId): [heat: number, hot?: 1] | undefined {
    const s = this.seat(player), m = s && mountOf(this.entities.seats(s.entity), s), w = m && weaponById(m.weapon);
    if (!s || !w?.heat) return undefined;
    const key = seatKey(s), h = this.heats.get(key), now = h?.now(w, this.clock);
    if (!h || !now) return [0];
    if (now.share === 0 && !now.hot) this.heats.delete(key);
    // (rounded up: a gun that is warm at all never reads cold)
    return now.hot ? [Math.ceil(now.share * 20), 1] : [Math.ceil(now.share * 20)];
  }

  // The driver's car: the road physics' (loadPhysics)
  /** the player's car now, or null while they drive none (what its driver is to be told: the car's drive events) */
  /** the player's kit as their page is told it (undefined: they have never carried anything) */
  kit(player: PlayerId) {
    const k = this.players.get(player)?.kit?.wire(this.clock), until = this.lives.down.get(player);
    if (k && until !== undefined) k.down = [Math.max(0, Math.ceil(until - this.clock - 1e-9)), this.tuning.health.downMs / 1000];
    return k;
  }

  driverSnapshot(player: PlayerId): DriverSnapshot | null { return this.phys?.driverSnapshot(player) ?? null; }

  // ------------------------------------------------------------------ the player crafts (sim/craft/craft-core.ts)
  // A craft is an entity with its pilot's seat and, the hovercraft and the helicopter, passengers' (ADR 0008: per
  // seat; a gunner's would be another). It is made (addCraft), put down (placeCraft: stepped from then on, whether or
  // not anyone pilots it: an empty seat is its core's neutral input) and taken away (removeCraft; or, left empty, by the presence rule: dropLeft). Left, it stays where
  // it is for any player to enter. Its pilot's seat is the seat table's (enterSeat, leaveSeat); a tick's steps read
  // the pilot's input as the tick's commands left it.

  /** a new craft of type (its core given its part of the world's tuning), not yet put down: what its shell searches a
   * spot with (craft.collision) before placeCraft */
  addCraft<K extends CraftType>(type: K): Craft<CoreOf<K>> {
    const env = this.opts.crafts;
    if (!env) throw new Error('WorldSim: no craft world');
    const core = makeCore(type, this.tuning.crafts);
    const c: CraftState = { id: this.nextCraft++, type, core, collision: new VoxelCollision(env.meta, env.model, env.now, core.reach),
      pilot: null, placed: false, input: core.neutral };
    (this.crafts as Map<CraftId, CraftState>).set(c.id, c);
    return c as unknown as Craft<CoreOf<K>>;
  }

  /** craft id put down at spot, standing still (or at spot.speed), drawn there: stepped from the next tick */
  placeCraft(id: CraftId, spot: CraftSpot) {
    const c = this.craft(id);
    if (!c) return;
    c.core.reset(spot);
    c.core.clock.acc = 0;
    c.placed = true;
    delete c.down;
  }

  /** craft id taken out of the world (its pilot leaves it first; its passengers are put on foot beside where it was,
   * on the ground under it) */
  removeCraft(id: CraftId) {
    const c = this.craft(id);
    if (!c) return;
    if (c.pilot !== null) this.leaveSeat(c.pilot);
    if (this.enemies.delete(id)) this.occupants.delete(seatKey({ entity: { kind: 'craft', id }, role: 'pilot', index: 0 }));
    this.unman(id);
    const box = c.placed ? craftBox(c.type, c.core.pose) : null;
    let n = 0;
    for (const [p, P] of this.players) {
      if (P.seat?.role !== 'passenger' || P.seat.entity.kind !== 'craft' || P.seat.entity.id !== id) continue;
      this.leaveSeat(p);
      // (to either side in turn, a step apart along it)
      const side = n % 2 ? -1 : 1, along = (Math.floor(n++ / 2) % 4) - 1.5;
      if (!box) continue;
      // (a craft in the air: down on what is under it, where its tiles are in)
      const out = outBeside(box, side, along, this.tuning.walk.board / 2), under = c.collision.surface(out.x, out.z);
      this.walk(p, under ? { ...out, y: under.top } : out);
    }
    c.collision.release();
    (this.crafts as Map<CraftId, CraftState>).delete(id);
  }

  /** the craft the player pilots, or null */
  craftOf(player: PlayerId): Craft | null {
    const s = this.seat(player);
    return s?.role === 'pilot' ? this.crafts.get(s.entity.id) ?? null : null;
  }

  /** The line a wing pilot last sent. Leaving the controls clears the input along with the pull. */
  wingLine(id: CraftId): HookLineSample | undefined {
    const c = this.craft(id);
    return c?.type === 'paraglider' && c.pilot !== null ? boundedLine(c.core.pose, (c.input as CraftInput)?.line) : undefined;
  }

  private craft(id: CraftId) { return (this.crafts as Map<CraftId, CraftState>).get(id); }

  // what the stands act through: their crafts made asleep, their cars parked, both let go as any left vehicle
  private makeStands(env: CraftWorld, spots: readonly StandSpot[] | null) {
    const T = this.traffic, key = (v: EntityRef) => lifeKey(v as Life);
    return new Stands({
      meta: env.meta, model: env.model, now: env.now, tuning: this.tuning, roads: T.net.roads,
      stockCraft: (type, spot) => {
        const c = this.addCraft(type) as unknown as CraftState;
        this.placeCraft(c.id, spot);
        c.asleep = true;
        c.collision.release();
        return c.id;
      },
      stockCar: (type, col, spot) => T.parkAgain({ len: VEHICLES[type].len, bus: false, vt: type, col }, { ...spot, pitch: 0, roll: 0 }, this.nextStandCar++, true)?.id ?? null,
      pose: (v) => this.entities.pose(v),
      harmed: (v) => this.lives.hp(key(v)) !== undefined || this.wrecks.has(key(v)),
      remove: (v) => {
        if (v.kind === 'craft') this.removeCraft(v.id);
        else { const c = this.carById(v.id); if (c) T.dropParked(c); }
      },
      wake: (v) => {
        if (v.kind === 'craft') { const c = this.craft(v.id); if (c) c.asleep = false; } else { const c = this.carById(v.id); if (c) T.standing.delete(c); }
      },
      place: (id, spot) => this.placeCraft(id, spot),
      clear: (x, z, r) => {
        const near = (p: { x: number; z: number }, R: number) => (p.x - x) ** 2 + (p.z - z) ** 2 < (r + R) ** 2;
        for (const c of this.crafts.values()) if (c.placed && near(c.core.pose, CRAFT_REACH)) return false;
        for (const c of T.detachedCars) if (near(c.detachedPose!, CAR_REACH / 2)) return false;
        for (const P of this.players.values()) if (P.walk && near(P.walk.pose, 1)) return false;
        return true;
      },
    }, spots);
  }

  // The solid things (sim/solids.ts, ADR 0010) a craft meets in this tick: those whose boxes may come within its own
  // as they stand at the tick's start: the cars (out of the traffic where they are, else on their paths), the other
  // crafts with a shape (the light ones only to a light one: sim/solids.ts lightSolids), the river's vessels, the train
  // coaches. Not the walkers: their walk is their page's, and a craft shoves them as a car does.
  private solidsNear(own: Craft, shapes: readonly Shape[]): Solid[] {
    const T = this.traffic, p = own.core.pose, v = own.core.velocity, out: Solid[] = [];
    let r = 0;
    for (const s of shapes) r = Math.max(r, Math.hypot(s.hx, s.hz) + Math.abs(s.fwd ?? 0));
    r += Math.hypot(v.x, v.z) * STEP + 1;
    const near = (x: number, z: number, R: number) => Math.abs(x - p.x) < r + R && Math.abs(z - p.z) < r + R;
    for (const list of [T.cars, T.detachedCars]) for (const c of list) {
      const d = c.detachedPose;
      if (near(d?.x ?? c.geo.cx, d?.z ?? c.geo.cy, CAR_REACH)) out.push(solidAt(carShape(c), d ?? T.carPose(c, c.s, c.off, this.carAt), `car${c.id}`));
    }
    for (const c of this.crafts.values()) {
      const q = c.core.pose;
      if (c !== own && c.placed && near(q.x, q.z, CRAFT_REACH)) lightSolids(own.type, c.type, q, craftSolids(c.type, q, out, `craft${c.id}`));
    }
    for (const b of T.boats?.poses ?? []) if (near(b.x, b.z, b.len / 2 + 6)) out.push(vesselAt(b));
    for (const k of T.trains.coaches()) if (near(k.x, k.z, COACH_REACH)) out.push(solidAt(COACH_SHAPE, { x: k.x, y: k.y, z: k.z, h: k.heading }, `coach${k.id}`));
    return out;
  }

  // the crafts with a shape where they are now, as walls to the road physics' cars (ADR 0012): a driven car stops at a
  // parked hovercraft as at a train's coach; the craft does not feel it (its own step pushes it out of the cars)
  private *craftWalls(): Generator<WallBox> {
    for (const c of this.crafts.values()) {
      if (!c.placed) continue;
      let k = 0;
      for (const s of craftSolids(c.type, c.core.pose)) {
        yield { id: `craft:${c.id}${k++ ? `:${k}` : ''}`, x: s.x, y: s.y, z: s.z, heading: s.h, size: { x: 2 * s.hx, y: s.top, z: 2 * s.hz } };
      }
    }
  }

  // whether a craft with a shape is in the way of vessel p: in its box, out by the beside m to either side and before m
  // ahead of its bow; or CROWD_STOPS of the crowd's enemies within CROWD_AHEAD m of half that ahead
  private inTheWay(p: BoatPose, before: number) {
    const s = vesselShape(p), zone = solidAt({ ...s, hx: s.hx + BESIDE, hz: s.hz + before / 2, fwd: before / 2 }, { x: p.x, y: p.y, z: p.z, h: p.heading });
    for (const c of (this.crafts as Map<CraftId, CraftState>).values()) {
      // (one on its deck rides along)
      if (c.placed && c.on?.id !== `${p.kind}${p.id}` && craftSolids(c.type, c.core.pose).some((s) => overlap(zone, s) > 0)) return true;
    }
    // (a crowd of enemies in the water ahead stops it too: one it pushes through, a horde it would plough)
    const ax = p.x + Math.sin(p.heading) * before / 2, az = p.z + Math.cos(p.heading) * before / 2;
    let near = 0;
    this.npcs.near(ax, az, CROWD_AHEAD, (n) => { if (n.dead === null && n.brain && n.kind !== 'guard') near++; });
    return near >= CROWD_STOPS;
  }

  // each craft put down: drawn from where it is now (keep), its collision's tiles fetched round it and ahead, then the
  // tick's steps (STEP worth) at its own fixed step with its pilot's input (or the neutral); a step not taken (a tile
  // not in) drops the rest of the tick. Its core's events become the world's (craft), this tick's
  private stepCrafts() {
    for (const c of (this.crafts as Map<CraftId, CraftState>).values()) {
      if (!c.placed || c.asleep) continue;
      const core = c.core;
      core.keep();
      c.collision.prefetch(core.pose, core.velocity);
      const shapes = meetShapes(c.type), near = shapes.length && core.meet ? this.solidsNear(c, shapes) : null;
      // (on a deck: carried where it has gone since and turned with it, as a walker on a roof)
      const was = c.on, now = was && near?.find((s) => s.id === was.id);
      if (was && now && core.carry) { const p = core.pose, to = carried(was, now, p); core.carry({ x: to.x - p.x, y: to.dy, z: to.z - p.z }, to.dh); }
      const v0 = core.velocity, vx = v0.x, vy = v0.y, vz = v0.z, p0 = core.pose, x0 = p0.x, y0 = p0.y, z0 = p0.z;
      let on = -1, stepped = false;
      core.clock.run(STEP, (step) => {
        if (!core.step(c.input, step, c.collision)) return false;
        stepped = true;
        if (near?.length) on = meetSolids(c.type, core, near, c.collision);
        return true;
      });
      c.on = on >= 0 ? near![on] : null;
      // A crash is the velocity a tick lost or turned, the same rule for every craft; a plane's crash ends its
      // velocity (its own speed counts) and T's putting it back moves it at once (no crash). One crashed takes no
      // more: its wreck coming down on the ground is no second crash for those still in it
      if (!c.down) {
        const v1 = core.velocity, key = lifeKey({ kind: 'craft', id: c.id }), was = this.wrecks.has(key);
        let hit = Math.hypot(v1.x - vx, v1.y - vy, v1.z - vz), crash = 0;
        // (a plane's own law says which touch is a landing: one it took, a skim off a top or a touchdown on the
        // water, is not charged for the speed the law takes off it, 15 % of a jet's)
        for (const e of core.events as { type?: string; kmh?: number }[]) {
          if (e?.type === 'crash') crash = Math.max(crash, (e.kmh ?? 0) / 3.6);
          else if (e?.type === 'respawn' || e?.type === 'skim' || e?.type === 'touchdown') hit = 0;
        }
        hit = Math.max(hit, crash);
        this.crash({ kind: 'craft', id: c.id }, 'crash', hit);
        if (core.crashed || (!was && this.wrecks.has(key))) this.crashed(c, false);
        // (its way the tick's start's: the crash has taken it)
        if (!was && this.wrecks.has(key)) this.crashCrater({ kind: 'craft', id: c.id }, { x: vx, y: vy, z: vz }, hit);
      } else if (c.down === 'settling') {
        // (still: a tick's steps taken that moved it nowhere; one waiting for a tile has not come down. A wreck's
        // first tick of dropping moves it 8 mm, a helicopter's of being let down 10)
        const p1 = core.pose;
        this.crashed(c, stepped && Math.hypot(p1.x - x0, p1.y - y0, p1.z - z0) < 1e-3);
      }
      // (a core of its type's events: sim/crafts/index.ts asserts the contract's are the cores'; only its pilot reads
      // them, so those of a craft no player pilots are not sent)
      if (core.events.length) for (const e of core.events.splice(0)) if (c.pilot !== null && this.players.has(c.pilot)) this.due.push({ kind: 'craft', entity: { kind: 'craft', id: c.id }, ...{ craft: c.type, e } as CraftEventOf });
    }
  }
}

// the anti-aircraft gun's one seat, its gunner's
const GUN_SEAT = { role: 'passenger', index: 0 } as const;
const gunSeat = (id: CraftId): Seat => ({ entity: { kind: 'craft', id }, ...GUN_SEAT });
// m from a gun's place within which one standing there is manned again rather than another put down
const GUN_NEAR = 3;
const finitePose = (p: WalkPose) => [p.x, p.y, p.z, p.h].every(Number.isFinite);

// a spot on foot out from box's side (+1 its right, -1 its left) by out m, along it by along m from its middle,
// facing as it did
function outBeside(b: Box, side: number, along: number, out: number): WalkPose {
  const c = Math.cos(b.h), s = Math.sin(b.h), a = side * (b.r + out);
  return { x: b.x + a * c + along * s, y: b.y, z: b.z - a * s + along * c, h: b.h, moving: false };
}

// how far a solid thing may be from a craft and still be met in a tick (m, from its pose, past the craft's reach): a
// car's (a bus's half length, the tick its gathered place lags), a craft's (the helicopter's tail and rotor), a coach's
const CAR_REACH = 12, CRAFT_REACH = 8, COACH_REACH = 12;
// the ticks a shot waits at most for the nodes along its aim (a node read off the thread is in within a tick or two)
const FIRE_WAIT = 15;
// what a player walks over is found within FIND m; a weapon to swap is reached within SWAP m
const FIND = 1.2, SWAP = 2;
// m above its feet a walker holds a hose
const HAND = 1.2;
// a vessel gives way to a craft this far (m) beside its hull too: it slows to a stop before it would scrape past
const BESIDE = 2;
// how far (m) past a blast's reach a body's foot may be and its box still be in reach (a bus's half length)
const BODY_FAR = 7;
// the first id of the stands' cars (the traffic numbers its cars from 0, a few thousand an hour)
const STAND_CARS = 1 << 28;
// a fall: the ticks without going lower that end it, the pace (m/s) a walk down steps never makes; m/s²
const FALL_QUIET = 6, FALL_PACE = 3, GRAVITY = 9.81;
// the ticks between forgetting the lives of what left the world
const FORGET_TICKS = 30;
// m ahead of the player an NPC asked for is put down; the half side of its patrol's square
const NPC_AHEAD = 4, NPC_LOOP = 8;
// the crowd's enemies that stop a vessel ahead, within m of half its look ahead
const CROWD_STOPS = 3, CROWD_AHEAD = 3.5;
// s a body knocked back is stunned (no blow of its own); m/s a vehicle runs an enemy over at
const STUN = 0.35, RUN_OVER = 4;
// how far (m) one thrown off a vehicle flies ahead of it: the s at its crash's speed, at most m
const THROWN_S = 0.3, THROWN_FAR = 6;
// a wrecking crash's crater (m): 1 and 1 more per CRASH_CRATER_MS m/s, from 1.5 (a worn car finished just over its
// safe speed) to 4 from 60 m/s on (a plane's; a whole car's wreck, ~40 m/s, gets 3, a launcher's): rare, and at most a
// little over the air strike's bomb: nothing for the edits' bandwidth
const CRASH_CRATER = [1.5, 4] as const, CRASH_CRATER_MS = 20;
// (a blast's, a crush's: nobody's own body left out)
const NOBODY: EntityRef = { kind: 'person', id: -1 };
// m a zombie's blow at a bystander reaches (a little past its own reach: it drew back at where they were); m/s a
// person felled is shoved at
const MAUL = 1.9, FELLED = 2;
// the unit vector across from `from` to p (none apart: along +z)
const away = (from: { x: number; z: number }, p: { x: number; z: number }) => {
  const dx = p.x - from.x, dz = p.z - from.z, l = Math.hypot(dx, dz);
  return l > 1e-4 ? { x: dx / l, z: dz / l } : { x: 0, z: 1 };
};
// m over which an NPC at a place (a spawner's, one put down at a spot) is put down on the highest ground (above any
// roof the map has)
const ABOVE_ROOFS = 1e4;
// footway spots tried for a drop spot far enough from the others; m from a teammate a late joiner drops within; m from
// where the host put a walker that its page's pose shows it has heard
const DROP_TRIES = 64, LATE_NEAR = 40, PUT_NEAR = 15;
// m from a supply crate's middle its load is laid out at: beside it, each item apart from the next
const CRATE_RING = 1.3;
// m a goal may move before an NPC walking to it finds its way again (a search each time)
const to = (v: Vec3, k: number) => ({ x: Math.round(v.x * k) / k, y: Math.round(v.y * k) / k, z: Math.round(v.z * k) / k });
const vesselAt = (b: BoatPose) => solidAt(vesselShape(b), { x: b.x, y: b.y, z: b.z, h: b.heading }, `${b.kind}${b.id}`);

