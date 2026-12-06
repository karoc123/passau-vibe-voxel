import { bulletView } from '../bullet-view';
import { REVOLVER_MUZZLE, revolverModel } from './revolver-model';

export const revolverView = () => bulletView('revolver', revolverModel, REVOLVER_MUZZLE, 2.2);
