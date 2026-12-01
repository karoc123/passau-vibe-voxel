import { DEG, melee } from '../melee';

/** bare hands: what the melee slot holds when nothing else is in it */
export const fists = melee({
  id: 'fists', name: 'Fists', rate: 2.2, points: 10, windup: 0.05, knock: 0.6,
  sweep: { reach: 1.6, arc: 25 * DEG, rays: 8, seconds: 0.25 },
});
