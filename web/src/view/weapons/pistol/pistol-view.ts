import { bulletView } from '../bullet-view';
import { PISTOL_MUZZLE, pistolModel } from './pistol-model';

export const pistolView = () => bulletView('pistol', pistolModel, PISTOL_MUZZLE, 1.5);
