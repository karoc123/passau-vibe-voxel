// Fast and frail: outruns a player on foot, falls to a few hits; its windup short.
import { zombie } from '../zombie';

export const SPRINTER = zombie({ kind: 'sprinter', name: 'Sprinter', toughness: [35, 1, 1, 1, 0, 6], speed: 4.4, blow: 14, windup: 0.3, pause: 0.8 });
