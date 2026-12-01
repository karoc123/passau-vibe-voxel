import { DEG, melee } from '../melee';

/** the katana: a wide cut, or a lunge at one body when sprinted into */
export const katana = melee({
  id: 'katana', name: 'Katana', rate: 1.65, points: 43, windup: 0.05, knock: 0.5,
  sweep: { reach: 2.25, arc: 63 * DEG, rays: 28, seconds: 0.36 },
  dash: { reach: 2.85, arc: 14 * DEG, rays: 8, seconds: 0.21 },
});
