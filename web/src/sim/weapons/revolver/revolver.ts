import { trace, type Weapon } from '../weapon';

const RANGE = 120;

export const revolver: Weapon = {
  id: 'revolver',
  kit: 'primary',
  name: 'Revolver',
  rate: 3, kick: { pitch: 0.03, yaw: 0.006 },
  magazine: { size: 6, reload: 1.8, carry: 36 },
  range: RANGE,
  damage: { kind: 'bullet', points: 36 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
