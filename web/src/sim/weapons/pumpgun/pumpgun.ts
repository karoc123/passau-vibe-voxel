import { pelletFan, volley } from '../volley';
import type { Weapon } from '../weapon';

export const PUMP_CYCLE = 0.90;
export const PUMP_RANGE = 45;
const SPREAD = 0.054;

/** The host and the view build the same pellet fan, including its central ray. */
export const pumpDirections = pelletFan(SPREAD, 8);

export const pumpgun: Weapon = {
  id: 'pumpgun',
  kit: 'primary',
  magazine: { size: 6, reload: 2.6, carry: 30 },
  name: 'Pumpgun',
  rate: 1 / PUMP_CYCLE, kick: { pitch: 0.05, yaw: 0.012 },
  cycle: true,
  range: PUMP_RANGE,
  damage: { kind: 'bullet', points: 90 },
  fire: (world, from, dir) => volley(world, from, dir, pumpDirections, SPREAD, PUMP_RANGE, { near: 4, far: 31, kept: 0.18 }),
};
