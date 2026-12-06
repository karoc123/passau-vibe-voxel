import { sprayView } from '../spray-view';
import type { WeaponView } from '../weapon-view';
import { extinguisherModel, HORN } from './extinguisher-model';

// a white cloud of powder widening from the horn
export const extinguisherView = (): WeaponView => sprayView('extinguisher', 'extinguisher',
  { stream: 0xf2f2ee, opacity: 0.55, r0: 0.04, r1: 0.45, splash: 0xffffff }, { muzzle: HORN, flash: 'spray' }, { model: extinguisherModel });
