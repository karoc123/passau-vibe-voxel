// A walker whose scream, while it sees a player, wakes the zombies round it: killed first, or the street comes.
import { zombie } from '../zombie';

export const SCREAMER = zombie({ kind: 'screamer', name: 'Screamer', toughness: [60, 1, 1, 1, 0, 7], speed: 2.1, blow: 20, windup: 0.42, pause: 1.1,
  scream: { radius: 75, pause: 8 } });
