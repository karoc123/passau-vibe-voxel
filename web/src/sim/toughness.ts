import { frozen } from '../core/frozen';

export type DamageKind = 'bullet' | 'melee' | 'blast' | 'fire' | 'poison' | 'crash' | 'fall';

/** a type's health as data: max, a factor per damage kind, the share of a vehicle's damage that reaches each of those
 * in it (through), the speed (m/s) a crash or a landing is taken at without harm (safe) */
export interface Toughness {
  readonly max: number;
  readonly take: Readonly<Record<DamageKind, number>>;
  readonly through: number;
  readonly safe: number;
}

/** a toughness: its max, the factor bullets and blades take (bullet), blasts and fires, crashes and falls, the share passed
 * to those in it, its safe speed. Poison is taken whole by every type: no armour keeps a gas out */
export const tough = (max: number, bullet: number, blast: number, crash: number, through: number, safe: number): Toughness =>
  frozen({ max, take: frozen({ bullet, melee: bullet, blast, fire: blast, poison: 1, crash, fall: crash }), through, safe });
