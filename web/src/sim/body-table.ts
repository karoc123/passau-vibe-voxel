// The bodies a shot, a blast or a crush meets, put on a map grid once and asked by place: asking every car and person
// for its pose on every trace cost each shot a pass over the whole traffic (~75 us), each grenade that a tick it flew.
// No three.js, no DOM.
import { CellHash } from '../core/cell-hash';
import type { Person } from './contract/agents';
import type { CraftType, EntityRef } from './contract/ids';
import type { Pose } from './contract/pose';
import { BODY_HEAD, BODY_R, RIDER_TOP } from './figure';
import type { Npc, Npcs } from './npcs';
import type { CarPose } from './road-net';
import { carShape, craftBox } from './solids';
import type { Traffic } from './traffic';
import type { Car } from './types';
import { reachOf, type Body, type MapBox } from './weapons/weapon';

/** car c as a shot meets it (at: written with its pose) */
export function carBody(T: Traffic, c: Car, at: CarPose): Body {
  const d = c.detachedPose;
  if (d) Object.assign(at, d); else T.carPose(c, c.s, c.off, at);
  const s = carShape(c);
  return { entity: { kind: 'car', id: c.id }, x: at.x, y: at.y, z: at.z, h: at.h, r: s.hx, l: s.hz, ht: s.top };
}

/** person p (on foot or on a bike) as a shot meets them */
export function personBody(T: Traffic, p: Person): Body {
  // (personPoint: x, z on the map as x, y; the height as z)
  const q = T.personPoint(p, 0, { x: 0, y: 0, z: 0 });
  return { entity: { kind: 'person', id: p.id }, x: q.x, y: q.z, z: q.y, h: 0, r: BODY_R, l: p.bike ? 0.9 : BODY_R, ht: p.bike ? RIDER_TOP : BODY_HEAD };
}

/** a body on foot (a player's or an NPC's: both avatars) standing at w */
export function footBody(id: number, w: { x: number; y: number; z: number; h: number }): Body {
  return { entity: { kind: 'avatar', id }, x: w.x, y: w.y, z: w.z, h: w.h, r: BODY_R, l: BODY_R, ht: BODY_HEAD };
}

/** craft id of a type standing on pose p, as a shot meets it */
export function craftBody(id: number, type: CraftType, p: Pose): Body {
  return { entity: { kind: 'craft', id }, ...craftBox(type, p) };
}

// a cell about a car's length: a body over a few cells, a ray of 100 m over a dozen or two
const CELL = 8;
// how far an NPC may stand from where the table put it: a tick's step and a knock or two (the cars and the crowd move
// only in the traffic's tick, after which the table is made again)
const ASTRAY = 3;

/** The traffic's cars and crowd and the NPCs alive, put where they are on the map when first asked for after the
 * traffic's tick or a body came or went; asked, each body's pose as it is then. The few players' bodies and crafts are
 * asked every time. Each query hands its bodies in the order of the lists (cars, people, players, NPCs, crafts): a ray
 * from inside two boxes stops at the first */
export class BodyTable {
  private readonly grid = new CellHash<number>(CELL);
  private readonly rows: (Car | Person | Npc)[] = [];
  // rows [0, people): cars, [people, npcs): the crowd, [npcs, rows.length): NPCs
  private people = 0;
  private npcs = 0;
  private made: number[] = [];
  private readonly picked: number[] = [];
  private readonly at: CarPose = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  private readonly pt = { x: 0, y: 0, z: 0 };

  /** few: the players' bodies on foot, then the crafts, each to fn */
  constructor(private readonly T: Traffic, private readonly N: Npcs, private readonly few: { players(fn: (b: Body) => void): void; crafts(fn: (b: Body) => void): void }) {}

  /** each body but own whose reach (reachOf) may meet the segment (ax, az)-(bx, bz) on the map, to fn */
  along(own: EntityRef, ax: number, az: number, bx: number, bz: number, fn: (b: Body) => void) {
    this.fresh();
    const p = this.picked;
    p.length = 0;
    this.grid.along(ax, az, bx, bz, (i) => { p.push(i); });
    this.hand(own, null, fn);
  }

  /** each body but own whose foot is in box (the players' and crafts' wherever they are), to fn */
  within(own: EntityRef, box: MapBox, fn: (b: Body) => void) {
    this.fresh();
    const p = this.picked;
    p.length = 0;
    this.grid.near((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + ASTRAY, (i) => { p.push(i); });
    this.hand(own, box, fn);
  }

  // (each made again when the traffic ticked or a list grew or shrank: a body come since would be missed, one gone hit)
  private fresh() {
    const T = this.T, now = [T.tickNumber, T.cars.length, T.detachedCars.length, T.people.length, T.riders.length, this.N.all.size];
    if (now.every((v, i) => v === this.made[i])) return;
    this.made = now;
    const G = this.grid, rows = this.rows, at = this.at, pt = this.pt;
    G.clear();
    rows.length = 0;
    for (const list of [T.cars, T.detachedCars]) for (const c of list) {
      const d = c.detachedPose;
      if (d) Object.assign(at, d); else T.carPose(c, c.s, c.off, at, true);
      const s = carShape(c);
      G.add(rows.length, at.x, at.z, reachOf({ r: s.hx, l: s.hz }) + SLACK);
      rows.push(c);
    }
    this.people = rows.length;
    for (const list of [T.people, T.riders]) for (const p of list) {
      T.personPoint(p, 0, pt, true);
      G.add(rows.length, pt.x, pt.y, reachOf({ r: BODY_R, l: p.bike ? 0.9 : BODY_R }) + SLACK);
      rows.push(p);
    }
    this.npcs = rows.length;
    for (const n of this.N.all.values()) {
      if (n.dead !== null) continue;
      G.add(rows.length, n.pose.x, n.pose.z, reachOf({ r: BODY_R, l: BODY_R }) + ASTRAY);
      rows.push(n);
    }
  }

  // the picked rows, and the players' bodies and crafts, in the lists' order; box: only those of the rows whose foot is
  // in it
  private hand(own: EntityRef, box: MapBox | null, fn: (b: Body) => void) {
    const p = this.picked.sort((a, b) => a - b), mine = (b: Body) => b.entity.kind === own.kind && b.entity.id === own.id;
    const out = (x: number, z: number) => !!box && (x < box[0] || z < box[1] || x > box[2] || z > box[3]);
    const T = this.T, at = this.at, pt = this.pt;
    let k = 0;
    for (; k < p.length && p[k] < this.npcs; k++) {
      const i = p[k];
      if (i < this.people) {
        const c = this.rows[i] as Car;
        if (own.kind === 'car' && own.id === c.id) continue;
        // (where it is on the map first: its height reads the ground's voxels)
        if (box) { const d = c.detachedPose; if (d ? out(d.x, d.z) : out(T.carPose(c, c.s, c.off, at, true).x, at.z)) continue; }
        fn(carBody(T, c, at));
      } else {
        const q = this.rows[i] as Person;
        if (own.kind === 'person' && own.id === q.id) continue;
        if (box && out(T.personPoint(q, 0, pt, true).x, pt.y)) continue;
        fn(personBody(T, q));
      }
    }
    this.few.players((b) => { if (!mine(b)) fn(b); });
    for (; k < p.length; k++) {
      const n = this.rows[p[k]] as Npc;
      // (a dead NPC is no body: shots and blasts pass over it)
      if (n.dead !== null || this.N.all.get(n.id) !== n || (own.kind === 'avatar' && own.id === n.id) || out(n.pose.x, n.pose.z)) continue;
      fn(footBody(n.id, n.pose));
    }
    this.few.crafts((b) => { if (!mine(b)) fn(b); });
  }
}

// (a ray's cells walked in floating point: one grazing a body's reach at a cell's corner may pass to the cell beside)
const SLACK = 0.1;
