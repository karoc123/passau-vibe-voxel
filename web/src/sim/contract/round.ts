// A round as the players see it (sim/round.ts decides it, on the host): the lobby, the countdown, the round under
// way and its result. Part of the contract between the world sim and its clients: types and constants only.
import type { PlayerId } from './ids';

/** the missions to choose from in the lobby, by id: what the tracker calls each */
export const MISSIONS = { extract: 'Reach the extraction zone', fire: 'Fire at the Kapfinger-Turm' } as const;
export type MissionId = keyof typeof MISSIONS;

/** the lobby's difficulty levels, easiest first (chosen and shown; what they change comes with the recipes) */
export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type Difficulty = typeof DIFFICULTIES[number];

/** s from everyone ready to the drop */
export const COUNTDOWN_S = 10;

/** the round (replaced, never changed in place: the wire sends it when it is another object):
 *   phase       lobby (the free world, waiting), countdown (everyone ready), live (dropped, the clock running), result
 *               (won or lost, shown until the world is reset and the lobby is back)
 *   ready       the players ticked ready (lobby, countdown)
 *   team        the players there (lobby, countdown; the order they came in) or in the round (live, result)
 *   ends        the host's tick the countdown, the round or the result ends at (lobby: 0)
 *   step        the mission's phase under way (live, result; else 0)
 *   goals       the quest tracker's lines for that phase (lobby, countdown: none)
 *   won, why    the result's: extracted (the last phase done: everyone in the zone), time (the clock ran out), down
 *               (everyone down at once), engines (every fire engine of the mission wrecked or gone) */
export interface RoundState {
  phase: 'lobby' | 'countdown' | 'live' | 'result';
  mission: MissionId;
  difficulty: Difficulty;
  ready: readonly PlayerId[];
  team: readonly PlayerId[];
  ends: number;
  step: number;
  goals: readonly Goal[];
  won?: boolean;
  why?: 'extracted' | 'time' | 'down' | 'engines';
}

/** a line of the quest tracker: its words; a count (n of of); s left on its clock; done; the places it points at
 * (the map's marks; the tracker gives the distance to the nearest) */
export interface Goal { text: string; n?: number; of?: number; left?: number; done?: boolean; at?: readonly { x: number; z: number }[] }

/** a player's word to the lobby (the round command): ticked ready or not, another mission or difficulty (a change
 * clears every tick); taken in the lobby and the countdown only */
export interface RoundAsk { ready?: boolean; mission?: MissionId; difficulty?: Difficulty }
