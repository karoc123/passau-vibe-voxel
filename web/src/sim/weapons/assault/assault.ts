import { trace, type Weapon } from '../weapon';

const RANGE = 200;

/** the assault rifle: the all-round primary. Slower than the MG and harder a shot, its kick a little more, its reach
 * a street shorter; a head hit counts half again */
export const assault: Weapon = {
  id: 'assault',
  kit: 'primary',
  name: 'Assault rifle',
  rate: 7, kick: { pitch: 0.016, yaw: 0.008 },
  magazine: { size: 30, reload: 2.0, carry: 120 },
  range: RANGE,
  damage: { kind: 'bullet', points: 15, head: 23 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
