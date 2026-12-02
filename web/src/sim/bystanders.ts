// The others an enemy goes for besides the players: the people of the crowd and the NPCs, of a side hostile to its own
// (a zombie: the people and a spawner's guards; a guard: the zombies). The people near a zombie run from it. The crowd is
// put in cells once a tick, when first asked: each zombie looking for one would otherwise pass over every person. No
// three.js, no DOM (tools/core-deps.mjs).
import { CellHash } from '../core/cell-hash';
import type { Vec3 } from '../core/vec';
import type { Person } from './contract/agents';
import { ENEMIES } from './enemies';
import { hostile, type Side } from './enemies/enemy';
import { CHEST } from './figure';
import type { Life } from './health';
import type { Npcs } from './npcs';
import { pt } from './path';
import type { Traffic } from './traffic';

// m round a hunter the people run from it; every SLICE-th tick each hunter scares (a person runs for seconds)
const FRIGHT = 6, SLICE = 6;
// m a cell of the crowd's
const CELL = 16;

interface Placed { p: Person; x: number; y: number; z: number }

export class Bystanders {
  private readonly cells = new CellHash<Placed>(CELL);
  private placed: Placed[] = [];
  private stale = true;
  private tickNo = 0;
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly found = { life: null as (Life & { kind: 'npc' | 'person' }) | null, at: { x: 0, y: 0, z: 0 } };

  constructor(private readonly traffic: () => Traffic, private readonly npcs: Npcs) {}

  /** a tick begins: the crowd has moved, and a share of the enemies hostile to the people scare those near them */
  tick() {
    this.stale = true;
    const k = this.tickNo++ % SLICE;
    for (const n of this.npcs.all.values()) {
      if (n.dead !== null || !n.kind || !hostile(ENEMIES[n.kind].side, 'humans') || n.id % SLICE !== k) continue;
      const { x, z } = n.pose, T = this.traffic();
      this.place().near(x, z, FRIGHT, (q) => T.scare(q.p, x, z));
    }
  }

  /** the nearest within r m of (x, z) on a side hostile to side, and seen (sees: asked only of one nearer than the
   * best yet; none: any): its life and its chest (shared: copy it), or null */
  nearest(x: number, z: number, r: number, side: Side, sees?: (at: Vec3) => boolean) {
    const F = this.found, at = this.at;
    let bd = r * r;
    F.life = null;
    const take = (kind: 'npc' | 'person', id: number, px: number, py: number, pz: number) => {
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d > bd) return;
      at.x = px; at.y = py + CHEST; at.z = pz;
      if (sees && !sees(at)) return;
      bd = d; F.life = { kind, id }; F.at.x = at.x; F.at.y = at.y; F.at.z = at.z;
    };
    if (hostile(side, 'humans')) this.place().near(x, z, r, (q) => take('person', q.p.id, q.x, q.y, q.z));
    this.npcs.near(x, z, r, (n) => {
      if (n.kind && hostile(side, ENEMIES[n.kind].side)) take('npc', n.id, n.pose.x, n.pose.y, n.pose.z);
    });
    return F.life ? F : null;
  }

  // the crowd in cells, as it is this tick
  private place() {
    if (!this.stale) return this.cells;
    this.stale = false;
    const T = this.traffic(), C = this.cells, q = pt();
    C.clear();
    let i = 0;
    for (const list of [T.people, T.riders]) for (const p of list) {
      // (personPoint: x, z on the map as x, y; the height as z)
      T.personPoint(p, 0, q);
      const o = this.placed[i] ??= { p, x: 0, y: 0, z: 0 };
      o.p = p; o.x = q.x; o.y = q.z; o.z = q.y;
      C.add(o, o.x, o.z, 0);
      i++;
    }
    this.placed.length = Math.min(this.placed.length, i);
    return C;
  }
}
