import { DEG, melee } from '../melee';

/** the knife: the quickest blade and the shortest, nearly silent; a stab when sprinted into */
export const knife = melee({
  id: 'knife', name: 'Knife', rate: 3, points: 19, windup: 0.03, knock: 0.25, noise: 2,
  sweep: { reach: 1.6, arc: 32 * DEG, rays: 12 },
  dash: { reach: 2.0, arc: 10 * DEG, rays: 6 },
});
