// Spawners: a place a mode lists where a squad of NPCs keeps watch, and a lookout or a manned anti-aircraft gun where
// it has one. Manned only near players and never in front of one; stood down (its NPCs taken away, their number kept)
// once all are far; a squad cut down stays so until the refill is due. Its alarm calls its planes, if it has any left. No three.js, no DOM
// (tools/core-deps.mjs).
import type { Duty } from './enemies';
import type { SpawnerTuning } from './tuning';

// The owner chose the places (a few, not spread over the map). Veste Oberhaus: its inner courtyard, ~30 x 40 m
// open and level at 94 m, walled round; the guard watches the old town. Its gun (the lookout's place before it): the
// edge of a level top at 109 m at the west end, ~115 m off, chosen from the voxels: of rays to a helicopter 60 m over
// the ground 150 and 250 m off all round, ~80 % clear, and all over the old town and the rivers (from the courtyard:
// 4 %).
// Hafen Racklau (owner 2026-12-02: no plane): the winter harbour's south quay, open and level at 12-13 m along the
// basin, ~20 m deep; the guard at its edge watches the basin, the patrol walks 180 m of it (a square round the guard
// would reach into the water). Its lookout: the north edge of the flat roof at 31 m of the hall ~150 m south, the
// highest level top near, the quay and the basin before it.
/** the spawners the world starts with */
export const SPAWNERS: readonly SpawnerPlace[] = [
  { name: 'Veste Oberhaus', x: 8474.5, z: 2385.5, h: -0.76, gun: { x: 8358.5, z: 2380.5, h: -0.76 } },
  { name: 'Hafen Racklau', x: 5560.5, z: 3010.5, h: Math.PI, lookout: { x: 5420.5, z: 3166.5, h: Math.PI }, planes: 0,
    patrol: [{ x: 5470.5, z: 3022.5 }, { x: 5650.5, z: 3022.5 }] },
];

/** a spawner's place as a mode lists it: where its guard stands (map x, z) and the way it watches (h); where its lookout
 * stands, on the highest floor there, and the way it watches (none: no lookout); where its anti-aircraft gun stands,
 * likewise, and the way it faces (none: no gun); the enemy planes its alarm calls
 * (none: Tuning.spawners.planes); the loop its patrols walk (none: a square round its guard) */
export interface SpawnerPlace {
  readonly name: string; readonly x: number; readonly z: number; readonly h: number;
  readonly lookout?: { readonly x: number; readonly z: number; readonly h: number };
  readonly gun?: { readonly x: number; readonly z: number; readonly h: number };
  readonly planes?: number;
  readonly patrol?: readonly { readonly x: number; readonly z: number }[];
}

/** what the spawners act through (WorldSim's) */
export interface SpawnerWorld {
  /** an enemy put down on the ground at (x, z), keeping duty, in squad; its id, or null: the ground there not loaded */
  man(x: number, z: number, duty: Duty, squad: number): number | null;
  /** whether NPC id is in the world and alive */
  alive(id: number): boolean;
  /** NPC id taken out of the world */
  remove(id: number): void;
  /** an anti-aircraft gun at (x, z) facing h, on the highest floor there, manned by an NPC of squad; its craft id, or
   * null: not now */
  gun(x: number, z: number, h: number, squad: number): number | null;
  /** whether gun id still has its NPC at it */
  manned(id: number): boolean;
  /** gun id taken out of the world */
  stow(id: number): void;
  /** an enemy plane called to guard (x, z), appearing out of every player's sight; its craft id, or null: not now */
  fly(x: number, z: number): number | null;
  /** enemy plane id: flying, shot down or crashed (lost), or flown off and taken away (gone) */
  plane(id: number): 'up' | 'lost' | 'gone';
}

interface Spawner {
  readonly place: SpawnerPlace;
  awake: boolean;
  /** its squad's NPCs in the world, alive; its lookout's (null: none now) and whether it was lost (back at the
   * refill) */
  npcs: number[];
  lookout: number | null;
  lookoutLost: boolean;
  /** its gun while manned (null: none now; lost: its NPC was, back at the refill) */
  gun: number | null;
  gunLost: boolean;
  /** how many it has (null: not yet woken); when it is full again (Infinity: none lost) */
  strength: number | null;
  due: number;
  /** its planes up; how many it lost (none again till the refill: planeDue); when its alarm's call is answered
   * (Infinity: no call) */
  planes: number[];
  planesLost: number;
  planeDue: number;
  call: number;
}

export class Spawners {
  private readonly spawners: Spawner[];

  constructor(private readonly w: SpawnerWorld, readonly places: readonly SpawnerPlace[], private readonly T: SpawnerTuning) {
    this.spawners = places.map((place) => ({ place, awake: false, npcs: [], lookout: null, lookoutLost: false, gun: null, gunLost: false, strength: null, due: Infinity,
      planes: [], planesLost: 0, planeDue: Infinity, call: Infinity }));
  }

  /** the places of the spawners awake (the host keeps their voxels in) */
  awake() { return this.spawners.filter((c) => c.awake).map((c) => c.place); }

  /** spawner squad's alarm at now (s): one of its NPCs noticed a player; it calls a plane if it has one left */
  alarm(squad: number, now: number) {
    const c = this.spawners[squad];
    if (c && c.call === Infinity && c.planes.length < this.planes(c)) c.call = now + this.T.call;
  }

  /** a tick at now (s) with the players where they are (one point each) */
  update(now: number, players: readonly { x: number; z: number }[]) {
    const T = this.T;
    this.spawners.forEach((c, squad) => {
      // (a plane is not the spawner's ground: it goes on, and is let go, whether the spawner sleeps or not)
      c.planes = c.planes.filter((id) => {
        const s = this.w.plane(id);
        if (s === 'lost') { c.planesLost++; if (c.planeDue === Infinity) c.planeDue = now + T.refill; }
        return s === 'up';
      });
      if (now >= c.planeDue) { c.planesLost = 0; c.planeDue = Infinity; }
      while (now >= c.call && c.planes.length < this.planes(c)) {
        const id = this.w.fly(c.place.x, c.place.z);
        if (id === null) break;
        c.planes.push(id);
      }
      if (c.planes.length >= this.planes(c)) c.call = Infinity;
      const P = c.place, near = (r: number) => players.filter((p) => (p.x - P.x) ** 2 + (p.z - P.z) ** 2 <= r * r).length;
      const lost = c.npcs.filter((id) => !this.w.alive(id)).length;
      if (lost) {
        c.npcs = c.npcs.filter((id) => this.w.alive(id));
        c.strength! -= lost;
      }
      if (c.lookout !== null && !this.w.alive(c.lookout)) { c.lookout = null; c.lookoutLost = true; }
      // (a gun whose NPC is gone stays where it is, for a player to take)
      if (c.gun !== null && !this.w.manned(c.gun)) { c.gun = null; c.gunLost = true; }
      if ((lost || c.lookoutLost || c.gunLost) && c.due === Infinity) c.due = now + T.refill;
      if (!c.awake) {
        if (!near(T.wake)) return;
        c.awake = true;
      } else if (!near(T.sleep)) {
        for (const id of c.npcs) this.w.remove(id);
        if (c.lookout !== null) this.w.remove(c.lookout);
        if (c.gun !== null) this.w.stow(c.gun);
        c.npcs = [];
        c.lookout = null;
        c.gun = null;
        c.awake = false;
        return;
      }
      if (c.strength === null || now >= c.due) { c.strength = T.squad[Math.min(near(T.wake), T.squad.length) - 1] ?? 0; c.lookoutLost = false; c.gunLost = false; c.due = Infinity; }
      if (near(T.unseen)) return;
      // (alive the first of its posts, so one lost and slept over comes back as the guard)
      for (let i = c.npcs.length; i < c.strength; i++) {
        const d = this.duty(P, i), at = d.kind !== 'patrol' ? d : d.loop[0], id = this.w.man(at.x, at.z, d, squad);
        if (id === null) return;
        c.npcs.push(id);
      }
      // (their own places may lie well off the spawner's: none may watch them appear there either)
      const L = P.lookout, G = P.gun, unseen = (q: { x: number; z: number }) => !players.some((p) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 <= T.unseen ** 2);
      if (L && c.lookout === null && !c.lookoutLost && unseen(L)) c.lookout = this.w.man(L.x, L.z, { kind: 'lookout', ...L }, squad);
      if (G && c.gun === null && !c.gunLost && unseen(G)) c.gun = this.w.gun(G.x, G.z, G.h, squad);
    });
  }

  // the planes c may have up now: its place's less those lost
  private planes(c: Spawner) { return (c.place.planes ?? this.T.planes) - c.planesLost; }

  // the i-th post: a guard on the place, a patrol round its loop, then a second guard watching the other way beside
  // the first and a second patrol the other way round
  private duty(P: SpawnerPlace, i: number): Duty {
    const R = this.T.loop, side = (i >> 1) * 3;
    if (i % 2 === 0) return { kind: 'guard', x: P.x + Math.cos(P.h) * side, z: P.z - Math.sin(P.h) * side, h: P.h + (i >> 1) * Math.PI };
    const loop = P.patrol ? [...P.patrol] : [[R, R], [R, -R], [-R, -R], [-R, R]].map(([u, v]) => ({ x: P.x + u, z: P.z + v }));
    return { kind: 'patrol', loop: i > 1 ? loop.reverse() : loop };
  }
}
