import { bulletView } from '../bullet-view';
import { MG_MUZZLE, mgModel } from './mg-model';

export const mgView = () => bulletView('mg', mgModel, MG_MUZZLE);
