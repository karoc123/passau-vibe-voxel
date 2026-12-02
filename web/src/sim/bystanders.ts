// The others a hunting enemy (a zombie) goes for besides the players: the people of the crowd and the enemies that do
// not hunt (a camp's guards). The people near one run from it. The crowd is put in cells once a tick, when first
// asked: each zombie looking for one would otherwise pass over every person. No three.js, no DOM (tools/core-deps.mjs).
import { CellHash } from '../core/cell-hash';
import type { Person } from './contract/agents';
import { ENEMIES } from './enemies';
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
  private readonly found = { life: null as (Life & { kind: 'npc' | 'person' }) | null, at: { x: 0, y: 0, z: 0 } };

  constructor(private readonly traffic: () => Traffic, private readonly npcs: Npcs) {}

  /** a tick begins: the crowd has moved, and a share of the hunters scare the people near them */
  tick() {
    this.stale = true;
    const k = this.tickNo++ % SLICE;
    for (const n of this.npcs.all.values()) {
      if (n.dead !== null || !n.kind || !ENEMIES[n.kind].hunts || n.id % SLICE !== k) continue;
      const { x, z } = n.pose, T = this.traffic();
      this.place().near(x, z, FRIGHT, (q) => T.scare(q.p, x, z));
    }
  }

  /** the nearest within r m of (x, z): its life and its chest (shared: copy it), or null */
  nearest(x: number, z: number, r: number) {
    const F = this.found;
    let bd = r * r;
    F.life = null;
    this.place().near(x, z, r, (q) => {
      const d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d <= bd) { bd = d; F.life = { kind: 'person', id: q.p.id }; F.at.x = q.x; F.at.y = q.y + CHEST; F.at.z = q.z; }
    });
    this.npcs.near(x, z, r, (n) => {
      if (!n.kind || ENEMIES[n.kind].hunts) return;
      const p = n.pose, d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d <= bd) { bd = d; F.life = { kind: 'npc', id: n.id }; F.at.x = p.x; F.at.y = p.y + CHEST; F.at.z = p.z; }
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
