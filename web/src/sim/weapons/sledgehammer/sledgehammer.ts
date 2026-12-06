import { DEG, melee } from '../melee';

/** the sledgehammer: raised long and brought down, the hardest blow carried, throwing what it hits metres back */
export const sledgehammer = melee({
  id: 'sledgehammer', name: 'Sledgehammer', rate: 0.75, points: 80, windup: 0.32, knock: 4, noise: 8,
  sweep: { reach: 2.4, arc: 34 * DEG, rays: 14 },
});
