// The host decides shots, from the player's eyes as it has them (a page's word for where it stands is not trusted),
// so the weapons stand on the world's voxels and bodies here, not on a page's.
import { segDist2 } from '../../core/cell-hash';
import type { Vec3 } from '../../core/vec';
import type { EntityRef, WeaponId } from '../contract/ids';
import type { SwingStyle } from '../contract/events';
import type { KitSlot } from '../contract/snapshot';
import type { DamageKind } from '../toughness';
import { HEAD_DEPTH } from '../figure';

/** the world's voxels as a ray sees them: the distance along unit d from o to the first solid voxel (Infinity: none
 * within max); hold: the voxels within r m of these points (map x, z) kept loaded, those of the call before let go */
export interface VoxelRay {
  raycast(o: Vec3, d: Vec3, max: number): number;
  hold?(around: readonly { x: number; z: number }[], r: number): void;
  /** whether the voxels along the ray up to max m are loaded (the nodes that are not: asked for) */
  ready?(o: Vec3, d: Vec3, max: number): boolean;
}

/** something a shot can hit: an upright box standing on (x, y, z), turned to heading h; r its half width, l its half
 * length (along h), ht its height */
export interface Body { entity: EntityRef; x: number; y: number; z: number; h: number; r: number; l: number; ht: number }

/** a box on the map (x, z): [x0, z0, x1, z1] */
export type MapBox = readonly [number, number, number, number];

/** what a weapon fires into: the voxels and the bodies (the shooter's own left out). bodies: at least those whose foot
 * is in the box; along: at least those whose reach (reachOf) meets the segment (ax, az)-(bx, bz) on the map, to fn */
export interface ShotWorld {
  voxels: VoxelRay | null;
  bodies(near: MapBox): Iterable<Body>;
  along(ax: number, az: number, bx: number, bz: number, fn: (b: Body) => void): void;
}

/** how far on the map from its foot a ray may meet body b: its box's longer half, with a metre to spare */
export const reachOf = (b: Pick<Body, 'r' | 'l'>) => Math.max(b.r, b.l) + 1;

/** a shot world of a few bodies, each one asked every time */
export function fewBodies(voxels: VoxelRay | null, bodies: readonly Body[]): ShotWorld {
  return { voxels, bodies: () => bodies, along: (_ax, _az, _bx, _bz, fn) => { for (const b of bodies) fn(b); } };
}

/** what a shot did: from at to to, what stopped it (null: nothing within its range); head: it met a figure's head */
export interface Shot { kind: 'ray'; at: Vec3; to: Vec3; hit: EntityRef | 'world' | null; head?: true }

/** A ballistic projectile followed across ticks until its first contact or time limit. */
export interface Projectile {
  kind: 'projectile';
  at: Vec3;
  v: Vec3;
  seconds: number;
  /** blast: a burst of radius r (m) where it ends; bounce: it bounces off what it meets and bursts when its seconds
   * are up (a thrown grenade's fuse); bomb: the bomber plane's bomb bursts there (the host's, its blast and crater);
   * stick: it sticks to the first wall, ground or vehicle it meets (the demolition charge, set off by its next fire) */
  effect: { kind: 'direct' } | { kind: 'blast'; radius: number; bounce?: true } | { kind: 'bomb' } | { kind: 'stick' };
  /** come to rest at `at` (a bouncing one): it lies there till its seconds are up */
  rest?: true;
}

/** One close attack, hitting each exposed body at most once. */
export interface Swing {
  kind: 'swing';
  at: Vec3;
  style: SwingStyle;
  hits: EntityRef[];
}

/** One blast of pellets with shared aim, travel and aggregated damage per body. */
export interface Volley {
  kind: 'volley';
  at: Vec3;
  h: number;
  pitch: number;
  stops: number[];
  impacts: { entity: EntityRef; share: number }[];
}

/** a close weapon's fan of rays (sim/weapons/melee.ts): how far it reaches (m), its half angle (rad), its rays */
export interface Fan { readonly reach: number; readonly arc: number; readonly rays: number }

export interface Weapon {
  id: WeaponId;
  /** the slot of a player's kit it is carried in (none: a mount's alone, or the hose's, in the hands in place of the
   * utility slot: sim/hose.ts) */
  kit?: KitSlot;
  /** what the page shows the player */
  name: string;
  /** shots a second at most: the host's limit and a held trigger's pace */
  rate: number;
  /** how far a shot on foot throws its player's aim up and (either way, at most) aside (rad): the page's alone */
  kick?: { pitch: number; yaw: number };
  /** its scope's magnifications, stepped through by the right button and back to none: the page's alone */
  scope?: readonly number[];
  /** a shot of it that flies is heard where it leaves, as a ray's is (a rifle's; a bolt's or a flare's is not) */
  loud?: true;
  /** One full action cycle (1/rate seconds) between accepted shots. */
  cycle?: true;
  /** what a carried weapon that fires holds: rounds in its magazine, the time a reload takes (s), the rounds carried
   * besides at most (0: one of its own, gone from its slot once used: a grenade). A mount's or an NPC's has no end */
  magazine?: { size: number; reload: number; carry: number };
  /** a mount's gun that runs hot instead of dry (sim/weapons/mounted/): the share of full heat each shot adds, the
   * share it cools a second (firing or not), the share it must be down to to fire again once it reached full */
  heat?: { readonly shot: number; readonly cool: number; readonly resume: number };
  /** a close weapon's fans (sim/weapons/melee.ts); the windup (s from the pull until the blow lands: drawn back, to see
   * coming), how far a body on foot it hits is knocked back (m), how far its blow is heard (m: a few, not a shot's) */
  swing?: { readonly sweep: Fan; readonly dash: Fan; readonly windup: number; readonly knock: number; readonly noise: number };
  /** how far (m, on the map) its shot gets from where it left at most: there it ends, having hit nothing. A shot
   * without an end costs the host its whole flight, and the voxels kept loaded round every shooter reach this far */
  range: number;
  /** it is let go, not fired: its projectile leaves with the speed of the vehicle it falls from (the bomb) */
  drops?: true;
  /** the share of a full tank it pours into a vehicle it hits (the fuel can) */
  fills?: number;
  /** a shot of it wets the fires where it ends, by its share of a second (sim/fires.ts), and knocks an enemy on foot
   * it meets knock m back, stunned a moment, unharmed (a player it meets is only splashed). A dropped load of water
   * (the bucket's): worth s s of a stream, spread over r m, knocking every one on foot within r */
  wets?: { readonly knock: number; readonly s?: number; readonly r?: number };
  /** m/s its shot leaves at, lobbed: aimed at a point from a mount, it is raised to the low arc that comes down there
   * (sim/weapons/projectile.ts lob), not pointed straight at it (the fire boat's water cannon) */
  lobs?: number;
  /** the share of its craft's water bucket a shot of it lets go (none left: no shot; sim/craft/bucket.ts) */
  empties?: number;
  /** a shot of it that came down burns there for s s, the zombies within lure m going to it (the flare gun) */
  burns?: { readonly s: number; readonly lure: number };
  /** thrown (its fire a projectile that sticks), then set off by its next fire wherever it stuck: a blast of its
   * damage there and a crater of r m (the demolition charge) */
  sets?: { readonly crater: number };
  /** what it does to what it hits: points of a kind (a blast's at its middle, none at reach m from it); head: the
   * points of a hit on a figure's head, if they are not the same */
  damage: { kind: DamageKind; points: number; reach?: number; head?: number } | null;
  /** fired along unit dir by a shooter running over the ground at run (m/s; none: standing, in a seat, in the air) */
  fire(world: ShotWorld, from: Vec3, dir: Vec3, run?: { x: number; z: number }): Outcome;
}

/** what a weapon's fire is: the host acts on each kind once (sim/world-sim.ts), whichever weapon made it */
export type Outcome = Shot | Projectile | Swing | Volley;

/** the unit direction of heading h (0: +z, pi/2: +x) and pitch (up) */
export function aimDir(h: number, pitch: number): Vec3 {
  const c = Math.cos(pitch);
  return { x: Math.sin(h) * c, y: Math.sin(pitch), z: Math.cos(h) * c };
}

/** a ray from o along unit d through world, up to max m: where it stops and what stopped it */
export function trace(world: ShotWorld, o: Vec3, d: Vec3, max: number): Shot {
  let t = Math.min(max, world.voxels?.raycast(o, d, max) ?? Infinity), hit: Shot['hit'] = t < max ? 'world' : null, met: Body | null = null;
  // (only the bodies near the ray's track on the map: the crowd is thousands, and their poses read the ground's voxels,
  // so asking them all would load the map)
  const ex = o.x + d.x * t, ez = o.z + d.z * t;
  world.along(o.x, o.z, ex, ez, (b) => {
    const reach = reachOf(b);
    if (segDist2(o.x, o.z, ex, ez, b.x, b.z) > reach * reach) return;
    const tb = boxHit(o, d, b);
    if (tb < t) { t = tb; hit = { kind: b.entity.kind, id: b.entity.id }; met = b; }
  });
  const shot: Shot = { kind: 'ray', at: { ...o }, to: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }, hit };
  // (a figure's box: a player's, an NPC's, a passer-by's; a vehicle has no head)
  const m = met as Body | null;
  if (m && (m.entity.kind === 'avatar' || m.entity.kind === 'person') && shot.to.y >= m.y + m.ht - HEAD_DEPTH) shot.head = true;
  return shot;
}

/** the distance along unit d from o into body b (Infinity: it misses; 0: o is inside) */
function boxHit(o: Vec3, d: Vec3, b: Body): number {
  // (in the box's frame: u along its heading, v across, y up from its foot)
  const s = Math.sin(b.h), c = Math.cos(b.h), px = o.x - b.x, pz = o.z - b.z;
  const ou = px * s + pz * c, ov = px * c - pz * s, du = d.x * s + d.z * c, dv = d.x * c - d.z * s;
  let t0 = 0, t1 = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    const p = axis === 0 ? ou : axis === 1 ? ov : o.y - b.y;
    const q = axis === 0 ? du : axis === 1 ? dv : d.y;
    const lo = axis === 0 ? -b.l : axis === 1 ? -b.r : 0;
    const hi = axis === 0 ? b.l : axis === 1 ? b.r : b.ht;
    if (Math.abs(q) < 1e-12) { if (p < lo || p > hi) return Infinity; continue; }
    const a = (lo - p) / q, e = (hi - p) / q;
    t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
    if (t0 > t1) return Infinity;
  }
  return t0;
}

/** a shooter's triggers: how many shots each weapon has in hand. A weapon's rate refills them, up to one and what
 * SLACK s of its rate give, so commands that reach the host bunched (a page's frames, the network) are not refused
 * while the rate over a while holds */
export class Trigger {
  private readonly held = new Map<WeaponId, { n: number; at: number }>();
  /** whether w may fire at clock now (s); it is then spent */
  pull(w: Weapon, now: number) {
    const most = w.cycle ? 1 : 1 + SLACK * w.rate;
    let s = this.held.get(w.id);
    if (!s) this.held.set(w.id, s = { n: most, at: now });
    s.n = Math.min(most, s.n + (now - s.at) * w.rate);
    s.at = now;
    if (s.n < 1 - 1e-9) return false;
    s.n = Math.max(0, s.n - 1);
    return true;
  }
}
// (the MG's 10 a second: two in hand; a slow weapon's command taken up to this early)
const SLACK = 0.1;

/** a gun's heat (its Weapon.heat rule): one per gun, not per shooter, so a gun left hot is hot for whoever takes it */
export class Heat {
  private share = 0;
  private at = 0;
  private stopped = false;
  /** the share of full heat at clock now (s), and whether it is stopped (it reached full and is not yet down to its
   * resume share) */
  now(w: Weapon, now: number): { share: number; hot: boolean } {
    const h = w.heat;
    if (!h) return { share: 0, hot: false };
    this.share = Math.max(0, this.share - Math.max(0, now - this.at) * h.cool);
    this.at = Math.max(this.at, now);
    if (this.stopped && this.share <= h.resume + 1e-9) this.stopped = false;
    return { share: this.share, hot: this.stopped };
  }
  /** whether w may fire at clock now; if so, the shot's heat is added (at full, it stops) */
  fire(w: Weapon, now: number) {
    const h = w.heat;
    if (!h) return true;
    if (this.now(w, now).hot) return false;
    this.share = Math.min(1, this.share + h.shot);
    if (this.share >= 1 - 1e-9) this.stopped = true;
    return true;
  }
}
