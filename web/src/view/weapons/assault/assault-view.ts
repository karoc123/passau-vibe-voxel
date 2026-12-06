import { bulletView } from '../bullet-view';
import { ASSAULT_MUZZLE, assaultModel } from './assault-model';

export const assaultView = () => bulletView('assault', assaultModel, ASSAULT_MUZZLE, 1.2);
