// Climbs walls up to its target: no roof is safe from it.
import { zombie } from '../zombie';

export const CLIMBER = zombie({ kind: 'climber', name: 'Climber', toughness: [65, 1, 1, 1, 0, 7], speed: 2.8, blow: 20, windup: 0.42, pause: 1.1, climb: true });
