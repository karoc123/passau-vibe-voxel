// What may be turned from outside the sim: by the orbit menu through a player's request today, by a round's game
// master later. Controls, not rules: whatever is in the world may be used by whoever is there. No three.js, no DOM
// (tools/core-deps.mjs).
import type { ControlRequest, CraftSpot, EnemySpot } from './contract/commands';
import type { CraftId, CraftType, EnemyKind, PlayerId, Seat, WeaponId } from './contract/ids';
import type { Craft } from './craft/craft-core';
import type { WalkPose } from './contract/pose';
import type { Zone } from './contract/commands';
import { SEATS } from './seats';

/** the face of the world sim the controls turn (WorldSim's) */
export interface WorldControls {
  /** the craft the player pilots, or null */
  craftOf(player: PlayerId): Craft | null;
  /** a new craft of type, not yet put down (throws without a craft world) */
  addCraft(type: CraftType): Craft;
  /** craft id put down at spot */
  placeCraft(id: CraftId, spot: CraftSpot): void;
  /** craft id taken out of the world (its pilot leaves it first) */
  removeCraft(id: CraftId): void;
  /** the player into seat as enterSeat takes it (free, the one held left first); false: not */
  sit(player: PlayerId, seat: Seat): boolean;
  /** the player on foot: their avatar put down at pose, the player its walker (one held: put down there again);
   * false: not (the seat held could not be left) */
  walk(player: PlayerId, pose: WalkPose): boolean;
  /** the world's time of day (hour) and day of the year (without: kept), the same for every player */
  setTime(hour: number, day?: number): void;
  /** the player's car back on the road; false: they drive none */
  resetDriver(player: PlayerId): boolean;
  /** an NPC enemy put down a few metres ahead of the player on foot, a guard, a lookout or on a patrol round there
   * (false: the player is not on foot); pilot: an enemy plane called to where the player is (false: nowhere for it) */
  addNpc(player: PlayerId, duty: 'guard' | 'patrol' | 'lookout' | 'pilot'): boolean;
  /** count enemies of a kind put down in a cluster at `at` with no spawner (a guard: each at its own post there, facing
   * h), or without it a few metres ahead of the player on foot (false: not on foot, or no ground there) */
  addEnemies(player: PlayerId, kind: EnemyKind, count: number, at?: EnemySpot): boolean;
  /** the crowd of enemies round the players at rate (0: none), a group a horde at the chance horde (without: kept) */
  setCrowd(rate: number, horde?: number): void;
  /** weapon put in its slot of the player's kit to try it out, its rounds without end (false: no weapon carried) */
  arm(player: PlayerId, weapon: WeaponId): boolean;
  /** the zone put down, the one before gone (null: cleared) */
  setZone(zone: Zone | null): void;
  /** a fire lit on the floor at map x, z (false: none could be) */
  light(player: PlayerId, x: number, z: number): boolean;
  /** an air strike called on map x, z (false: none could be) */
  strike(x: number, z: number): boolean;
  /** a supply plane called over (x, z) (false: no ground known there, or too many under way) */
  supplyDrop(x: number, z: number): boolean;
  /** the poison cloud put down round map x, z with radius r on the floor there, the one before gone (null: cleared;
   * false: none could be) */
  poison(player: PlayerId, cloud: { x: number; z: number; r: number } | null): boolean;
  /** the transmitter put down at map x, z on the floor there, the one before gone (null: cleared; false: none could be) */
  transmitter(player: PlayerId, at: { x: number; z: number } | null): boolean;
}

/** a player's request turned on w: true, done; false, it could not be (no craft flown, not on foot, ...) */
export function control(w: WorldControls, player: PlayerId, r: ControlRequest): boolean {
  switch (r.kind) {
    case 'craft': {
      try {
        const c = w.addCraft(r.type);
        // (its first seat: the controls, or the gun of one that has none)
        const first = SEATS.craft[r.type][0], ok = w.sit(player, { entity: { kind: 'craft', id: c.id }, role: first.role, index: first.index });
        if (ok) w.placeCraft(c.id, r.spot); else w.removeCraft(c.id);
        return ok;
      } catch (e) { console.warn('craft', e); return false; }
    }
    case 'placeCraft': {
      const c = w.craftOf(player);
      if (c) w.placeCraft(c.id, r.spot);
      return !!c;
    }
    // (a wreck of any type stays where it is)
    case 'resetCraft': { const c = w.craftOf(player); return !!c?.placed && !c.core.tank.wrecked && !!c.core.unstick?.(c.collision); }
    case 'resetDriver': return w.resetDriver(player);
    case 'dropCraft': { const c = w.craftOf(player); if (c) w.removeCraft(c.id); return !!c; }
    case 'walk': return w.walk(player, r.pose);
    case 'setTime': w.setTime(r.hour, r.day); return true;
    case 'npc': return w.addNpc(player, r.duty);
    case 'enemy': return w.addEnemies(player, r.enemy, Math.max(1, Math.min(MOST, r.count ?? 1)), r.at);
    case 'crowd': w.setCrowd(Math.max(0, Math.min(MOST_RATE, r.rate)), r.horde === undefined ? undefined : Math.max(0, Math.min(1, r.horde))); return true;
    case 'arm': return w.arm(player, r.weapon);
    case 'zone': {
      const z = r.zone;
      if (!z) { w.setZone(null); return true; }
      if (![z.x, z.z, z.r, z.color].every(Number.isFinite)) return false;
      w.setZone({ x: z.x, z: z.z, r: Math.max(LEAST_ZONE_R, Math.min(MOST_ZONE_R, z.r)), color: Math.trunc(z.color) & 0xffffff });
      return true;
    }
    case 'light': return Number.isFinite(r.x) && Number.isFinite(r.z) && w.light(player, r.x, r.z);
    case 'strike': return Number.isFinite(r.x) && Number.isFinite(r.z) && w.strike(r.x, r.z);
    case 'supplyDrop': return Number.isFinite(r.x) && Number.isFinite(r.z) && w.supplyDrop(r.x, r.z);
    case 'poison': {
      const c = r.cloud;
      if (c && ![c.x, c.z, c.r].every(Number.isFinite)) return false;
      return w.poison(player, c && { x: c.x, z: c.z, r: Math.max(LEAST_ZONE_R, Math.min(MOST_ZONE_R, c.r)) });
    }
    case 'transmitter': {
      const a = r.at;
      if (a && ![a.x, a.z].every(Number.isFinite)) return false;
      return w.transmitter(player, a && { x: a.x, z: a.z });
    }
  }
}

// enemies a request puts down at most; the crowd's rate at most (a page's word bounded: the host's cost)
const MOST = 30, MOST_RATE = 30;
// a zone's radius (m): one a player can step into, at most a district (its ring drawn round it, its players checked)
const LEAST_ZONE_R = 3, MOST_ZONE_R = 500;
