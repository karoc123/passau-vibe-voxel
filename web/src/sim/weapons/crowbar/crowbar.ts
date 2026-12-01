import { DEG, melee } from '../melee';

/** the crowbar: quick and quiet, a narrow cut */
export const crowbar = melee({
  id: 'crowbar', name: 'Crowbar', rate: 2, points: 28, windup: 0.065, knock: 0.9,
  sweep: { reach: 2.1, arc: 35 * DEG, rays: 14, seconds: 0.3 },
});
