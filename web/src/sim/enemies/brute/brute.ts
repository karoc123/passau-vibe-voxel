// Big and slow: takes many hits, a blast less, a car at speed hardly (no running it over), and strikes hard.
import { zombie } from '../zombie';

export const BRUTE = zombie({ kind: 'brute', name: 'Brute', toughness: [280, 1, 0.8, 0.25, 0, 18], speed: 1.75, blow: 35, windup: 0.52, pause: 1.5 });
