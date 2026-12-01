import { DEG, melee } from '../melee';

/** the fire axe: slow and heavy, a short arc */
export const axe = melee({
  id: 'axe', name: 'Fire Axe', rate: 1.2, points: 48, windup: 0.1, knock: 1.2,
  sweep: { reach: 2.3, arc: 40 * DEG, rays: 16, seconds: 0.5 },
});
