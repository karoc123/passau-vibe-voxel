// Near a player it lights its fuse, warns (a glow), and bursts after a moment: time to run. The blast tears walls
// open, and it bursts when killed too.
import { zombie } from '../zombie';

export const BOMBER = zombie({ kind: 'bomber', name: 'Bomber', toughness: [50, 1, 1, 1, 0, 7], speed: 2.1, blow: 20, windup: 0.42, pause: 1.1,
  fuse: { s: 1.5, within: 3.5, points: 65, reach: 5, crater: 3.2 } });
