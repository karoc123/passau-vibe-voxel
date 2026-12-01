import { DEG, melee } from '../melee';

/** the bat: the widest sweep, light blows */
export const bat = melee({
  id: 'bat', name: 'Bat', rate: 1.8, points: 22, windup: 0.08, knock: 1.6,
  sweep: { reach: 2.3, arc: 75 * DEG, rays: 30, seconds: 0.38 },
});
