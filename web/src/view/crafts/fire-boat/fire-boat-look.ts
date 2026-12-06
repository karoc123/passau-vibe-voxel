import { SpeedboatLook, type Livery } from '../speedboat-hull';
import type { CraftShow, GunLook } from '../craft-look';

// The speedboat in a fire service's red over a dark bottom, white bands along it, a pair of blue lights on the
// windscreen's frame; the water cannon on the gun post to port.
const FIRE: Livery = { topside: 0xb8262a, bottom: 0x24272b, boot: 0xf4f3ef, cove: 0xf4f3ef,
  beacons: [[0.6, 1.42, 0.78], [-0.6, 1.42, 0.78]] };

// the monitor on its post (sim/crafts/fire-boat): a swivel on the post, the riser's elbow up to the trunnion, the
// barrel tapering to its nozzle, a handle to lay it by
const RED = 0xc8202a, BRASS = 0xb08d3c, STEEL = 0xc5ccd2, DARK = 0x23262b;
const MONITOR: GunLook = {
  seat: 0, pivot: { x: 0.45, y: 1.3, z: 0.3 }, trunnion: { x: 0, y: 0.28, z: 0 }, muzzle: { x: 0, y: 0, z: 0.95 },
  build(part, turn, lift, rod) {
    part(turn, STEEL, [0.16, 0.06, 0.16], 0, 0.03, 0);
    part(turn, RED, [0.11, 0.24, 0.11], 0, 0.15, 0);
    for (const x of [-0.08, 0.08]) part(turn, RED, [0.03, 0.12, 0.1], x, 0.28, 0);
    part(lift, RED, [0.13, 0.13, 0.16], 0, 0, 0);
    rod(lift, RED, 0.055, 0, 0, 0.05, 0.62);
    rod(lift, BRASS, 0.04, 0, 0, 0.62, 0.86);
    rod(lift, BRASS, 0.028, 0, 0, 0.86, 0.95);
    part(lift, DARK, [0.03, 0.03, 0.28], 0, 0.08, -0.2);
    part(lift, DARK, [0.03, 0.1, 0.03], 0, 0.04, -0.33);
  },
};

export const show: CraftShow<'fireBoat'> = {
  look: () => new SpeedboatLook('fireBoat', FIRE),
  guns: [MONITOR],
  name: 'Fire boat',
  icon: 'boat',
};
