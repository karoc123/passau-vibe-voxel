// Health and damage: one model for players, every vehicle kind and NPCs. The host's alone: a page is told the
// health its player sees (sim/server/snapshot.ts), never asked. No three.js, no DOM (tools/core-deps.mjs).
import { frozen } from '../core/frozen';
import type { CraftType, PlayerId, VehicleId } from './contract/ids';
import { byCraft } from './crafts';
import { tough, type Toughness } from './toughness';

/** what has health: a player wherever they are (on foot, at a wheel, along for the ride), a car, a craft, an NPC (by
 * its avatar's id), a person of the crowd */
export type Life = { kind: 'player'; id: PlayerId } | { kind: 'car' | 'craft'; id: number } | { kind: 'npc'; id: number } | { kind: 'person'; id: number };
export const lifeKey = (l: Life) => `${l.kind}:${l.id}`;

/** perMs: points per m/s a crash or a fall is past its safe speed; downMs: how long a player at 0 is down before they
 * are back on their own (a game mode may say otherwise); revive: how long another player on foot within reach (m of
 * the downed walker) holds E to bring them back sooner, and the health they are back at */
export interface HealthTuning {
  readonly player: Toughness;
  readonly npc: Toughness;
  readonly person: Toughness;
  readonly car: Readonly<Record<VehicleId, Toughness>>;
  readonly craft: Readonly<Record<CraftType, Toughness>>;
  readonly perMs: number;
  readonly downMs: number;
  readonly revive: { readonly ms: number; readonly reach: number; readonly hp: number };
}

// A player dies from ten MG hits or a grenade at their feet, and a fall from ~4 m is free (a jump off a wall is play).
// A car shrugs off bullets and passes little to those in it; a motorbike's rider and a paraglider's pilot sit in the
// open. A drone's pilot is not in it, and its bumps are its play (it bounces off and flies on): only weapons harm it.
// Crafts' safe speeds sit over what their own laws lose in a tick by flying (a helicopter set down on its skids, a
// jet's hardest turn: ~3 m/s), so only a hit counts. A safe speed is a bump's: a wall touched while parking or
// hovering along it, a kerb's landing, a car nudged, up to 35-40 km/h lost at once, cost nothing (owner 2026-11-30:
// at 25-29 km/h vehicles broke on contact). The paraglider's is over its trim speed (11 m/s): it has no brake to
// stand still with, so flying into a wall hands off is its bump.
export const HEALTH: HealthTuning = frozen({
  player: tough(100, 1, 1, 1, 0, 9),
  // (as tough as a player: ten MG hits, a grenade at its feet)
  npc: tough(100, 1, 1, 1, 0, 9),
  // (a passer-by: two of a walker's blows, four MG hits)
  person: tough(40, 1, 1, 1, 0, 9),
  car: frozen({
    car: tough(150, 0.4, 1, 1, 0.25, 11), city: tough(125, 0.4, 1, 1, 0.25, 11), coupe: tough(130, 0.4, 1, 1, 0.25, 11),
    classic: tough(145, 0.4, 1, 1, 0.25, 11), van: tough(180, 0.4, 1, 1, 0.25, 11),
    pickup: tough(180, 0.4, 1, 1, 0.25, 11), bus: tough(300, 0.3, 0.8, 0.8, 0.15, 11), moto: tough(60, 0.8, 1, 1, 0.8, 10),
    // (an open frame: nothing between its rider and a bullet, little to break in a crash; a little slower to do harm)
    bicycle: tough(40, 1, 1, 1, 0.9, 7), quad: tough(80, 0.75, 1, 1, 0.7, 10),
    fireEngine: tough(260, 0.33, 1, 1, 0.25, 11), tractor: tough(195, 0.5, 1, 1, 0.5, 11), ape: tough(100, 0.55, 1, 1, 0.4, 10),
    // (armour: bullets and blades do it no harm, and so none to those in it; a blast does, a little of it reaching them)
    armouredCar: tough(400, 0, 1, 0.6, 0.1, 13),
    police: tough(175, 0.4, 1, 1, 0.25, 11), electric: tough(165, 0.4, 1, 1, 0.25, 11), camper: tough(200, 0.4, 1, 1, 0.25, 11), offroad: tough(190, 0.4, 1, 1, 0.25, 11),
  }),
  craft: byCraft((c) => c.health),
  perMs: 5,
  // (long enough for a teammate to come over: back on one's own only when nobody does)
  downMs: 30000,
  revive: frozen({ ms: 3000, reach: 2.5, hp: 25 }),
});

/** the lives below their max (one at full health is not held), and the players down */
export class Lives {
  private readonly hurt = new Map<string, { life: Life; hp: number; max: number }>();
  /** the players down, by when (s of the sim's clock) they are back; Infinity: not on their own */
  readonly down = new Map<PlayerId, number>();

  /** life's health (key: lifeKey), undefined: full */
  hp(key: string) { return this.hurt.get(key)?.hp; }

  /** d points off life (max: its type's); its health before and after */
  take(life: Life, max: number, d: number) {
    const k = lifeKey(life), h = this.hurt.get(k), was = h?.hp ?? max, hp = Math.max(0, was - d);
    if (h) h.hp = hp; else this.hurt.set(k, { life, hp, max });
    return { was, hp };
  }

  /** d points back to life (key: lifeKey), up to its max */
  mend(key: string, d: number) {
    const h = this.hurt.get(key);
    if (!h) return;
    h.hp += d;
    if (h.hp >= h.max) this.hurt.delete(key);
  }

  /** life back to full health (or gone from the world) */
  heal(key: string) { this.hurt.delete(key); }

  /** the lives below their max */
  values() { return this.hurt.values(); }
}
