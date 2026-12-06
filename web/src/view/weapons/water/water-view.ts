import { sprayView } from '../spray-view';
import type { WeaponView } from '../weapon-view';

export const waterView = (): WeaponView => sprayView('water', 'water',
  { stream: 0xb9edff, opacity: 0.77, r0: 0.05, r1: 0.096, splash: 0xdef7ff }, { muzzle: [0, 0, 0], flash: 'spray' });
