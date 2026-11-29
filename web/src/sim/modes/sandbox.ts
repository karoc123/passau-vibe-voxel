// The sandbox: the viewer's behaviour as a mode. Every request granted as
// asked (a craft made where the client's shell found a spot, the player its pilot; put down again, reset, dropped; a
// car reset; the player put on foot where their walk is; the world's time of day set: the hour bar), every seat may be taken, edits to the world's voxels only
// when the host was started with them (?dig=1); its enemy camps. No three.js, no DOM (tools/core-deps.mjs).
import type { ModeRequest } from '../contract/commands';
import type { PlayerId } from '../contract/ids';
import type { GameMode, ModeWorld } from '../mode';
import type { CampPlace } from '../camps';

// The owner chose the places (one for now, not spread over the map). Veste Oberhaus: its inner courtyard, ~30 x 40 m
// open and level at 94 m, walled round; the guard watches the old town. Its lookout: the edge of a level top at 109 m
// at the west end, ~115 m off, chosen from the voxels: of rays to a helicopter 60 m over the ground 150 and 250 m off
// all round, ~80 % clear, and all over the old town and the rivers (from the courtyard: 4 %).
const CAMPS: readonly CampPlace[] = [{ name: 'Veste Oberhaus', x: 8474.5, z: 2385.5, h: -0.76, lookout: { x: 8358.5, z: 2380.5, h: -0.76 } }];

/** edits: the world's voxels may be edited (?dig=1); camps: the enemy camps (without: the sandbox's own; none: []) */
export function sandbox(opts: { edits?: boolean; camps?: readonly CampPlace[] } = {}): GameMode {
  const edits = !!opts.edits;
  return {
    id: 'sandbox',
    camps: opts.camps ?? CAMPS,
    mayEnter: () => true,
    mayEdit: () => edits,
    request(w: ModeWorld, player: PlayerId, r: ModeRequest) {
      switch (r.kind) {
        case 'craft': {
          try {
            const c = w.addCraft(r.type);
            const ok = w.sit(player, { entity: { kind: 'craft', id: c.id }, role: 'pilot', index: 0 });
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
      }
    },
  };
}
