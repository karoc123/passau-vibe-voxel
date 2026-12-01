import { trace, type Weapon } from '../weapon';

// far enough for a street, a square and a lookout's fire at a helicopter over the roofs (its sight is as long);
// further, a tracer is a dot nobody can aim with and read as flying on for ever (owner 2026-11-30, at 300)
const RANGE = 250;

/** the machine gun: a ray, ten a second, that breaks nothing */
export const mg: Weapon = {
  id: 'mg', kit: 'primary', magazine: { size: 30, reload: 2.2, carry: 150 }, name: 'MG', rate: 10, kick: { pitch: 0.011, yaw: 0.008 }, range: RANGE, damage: { kind: 'bullet', points: 10 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
