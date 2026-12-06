import { bulletView } from '../bullet-view';
import { boxModel } from '../weapon-view';

// (a mount's gun is drawn by its vehicle's look and never held: the model the bullet view asks for is a bare barrel)
const barrel = () => boxModel([[0x1a1b1e, [0, 0, 0.3], [0.05, 0.05, 0.6]]]);
export const heavyMgView = () => bulletView('hmg', barrel, [0, 0, 0.6]);
export const autocannonView = () => bulletView('autocannon', barrel, [0, 0, 0.6]);
