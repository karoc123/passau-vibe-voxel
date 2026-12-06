import { SPEEDBOAT, SpeedboatLook } from '../speedboat-hull';
import type { CraftShow, GunLook } from '../craft-look';

// the MG on the pedestal ahead of the gunner's seat, its barrel over the windscreen and under their eyes
// (sim/crafts/boat): a cradle on the post, the receiver with its spade grips and ammunition can, the jacketed barrel
// with its flash hider at the muzzle
const OLIVE = 0x4a5035, DARK = 0x23262b, STEEL = 0xc5ccd2;
const PINTLE: GunLook = {
  seat: 0, pivot: { x: 0.45, y: 1.3, z: 0.3 }, trunnion: { x: 0, y: 0.3, z: 0 }, muzzle: { x: 0, y: 0, z: 1.05 },
  build(part, turn, lift, rod) {
    part(turn, STEEL, [0.08, 0.26, 0.08], 0, 0.13, 0);
    for (const x of [-0.075, 0.075]) part(turn, DARK, [0.02, 0.16, 0.14], x, 0.3, 0);
    part(lift, DARK, [0.12, 0.14, 0.5], 0, 0, 0.05);
    part(lift, OLIVE, [0.14, 0.12, 0.18], -0.165, -0.04, 0);
    for (const x of [-0.045, 0.045]) part(lift, DARK, [0.03, 0.13, 0.03], x, -0.02, -0.23);
    part(lift, DARK, [0.02, 0.06, 0.02], 0, 0.1, 0.88);
    rod(lift, DARK, 0.025, 0, 0, 0.3, 1.0);
    rod(lift, 0x3a3e44, 0.042, 0, 0, 0.3, 0.62);
    rod(lift, DARK, 0.04, 0, 0, 0.95, 1.05);
  },
};

export const show: CraftShow<'boat'> = {
  look: () => new SpeedboatLook('boat', SPEEDBOAT),
  guns: [PINTLE],
  name: 'Boat',
  icon: 'boat',
};
