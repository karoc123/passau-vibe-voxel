import type { Vec3 } from '../core/vec';
import type { WeaponEvent } from './weapons/weapon-view';

// The game has no sound yet. The views already report what would be heard, so one that sounds replaces the silent
// one here without any view changing.

/** a sound held while its source lasts (a siren, a horn, a car alarm), by a key stable across frames */
export interface Loop { key: string; sound: 'siren' | 'horn' | 'alarm'; at: Vec3 }

export interface Sound {
  /** the frame's held sounds, heard from listener: one missing since the last frame has stopped */
  frame(listener: Vec3, loops: readonly Loop[]): void;
  /** a weapon's event, heard once where it happened */
  weapon(e: WeaponEvent): void;
  /** everything stopped (the page hidden or left) */
  quiet(): void;
}

export const sound: Sound = { frame() {}, weapon() {}, quiet() {} };
