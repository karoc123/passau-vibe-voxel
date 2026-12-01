// The common zombie: slow, a hard blow, a slow windup. The crowd most of a horde is.
import { zombie } from '../zombie';

export const WALKER = zombie({ kind: 'walker', name: 'Walker', toughness: [80, 1, 1, 1, 0, 7], speed: 2.1, blow: 20, windup: 0.42, pause: 1.1 });
