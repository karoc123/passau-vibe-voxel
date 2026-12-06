// The round, decided here and nowhere else (the host's): the lobby's ticks and choices, the countdown, the drop, the
// clock, win or loss, the result and the world's reset. WorldSim feeds it who is there and where, and carries out
// what it returns. No three.js, no DOM (tools/core-deps.mjs).
import type { PlayerId } from './contract/ids';
import type { Zone } from './contract/commands';
import { COUNTDOWN_S, DIFFICULTIES, MISSIONS, type MissionId, type RoundAsk, type RoundState } from './contract/round';
import { STEP } from './road-net';

/** a mission's ground: the team drops scattered within spread m of drop, each at least apart m from the others (owner
 * Q77: within about a kilometre, to find each other); the extraction zone; s on the clock */
export interface Mission { drop: { x: number; z: number }; spread: number; apart: number; zone: Zone; secs: number }

// The placeholder: dropped round the old town, out to the Kleiner Exerzierplatz (open, a helicopter's place)
const MISSION_GROUND: Record<MissionId, Mission> = {
  extract: { drop: { x: 8150, z: 2780 }, spread: 450, apart: 250, zone: { x: 7440, z: 3120, r: 30, color: 0x4fd18b }, secs: 20 * 60 },
};

/** s the result is shown before the world is reset */
export const RESULT_S = 10;

/** what WorldSim is to do: the players dropped (each at a spot of their own), a late joiner dropped near the team,
 * the world reset whole */
export type RoundAct = { kind: 'drop'; players: PlayerId[] } | { kind: 'late'; player: PlayerId } | { kind: 'reset' };

/** what the round sees each tick: the tick, the players there (connected, not held away), who is in the zone, who is down */
export interface RoundSees { tick: number; present: readonly PlayerId[]; inside: ReadonlySet<PlayerId>; down: (p: PlayerId) => boolean }

const LOBBY: RoundState = { phase: 'lobby', mission: 'extract', difficulty: 'normal', ready: [], team: [], ends: 0 };
const ticks = (s: number) => Math.round(s / STEP);

export class Round {
  /** the round as the players are sent it */
  state: Readonly<RoundState> = LOBBY;
  /** the missions' ground (a tool's synthetic world puts its own) */
  readonly missions: Record<MissionId, Mission> = { ...MISSION_GROUND };
  // who the countdown started with: another set of players there or ready starts it again
  private counted = '';

  /** the mission chosen */
  get mission(): Mission { return this.missions[this.state.mission]; }

  /** a player's word to the lobby: refused (false) outside the lobby and the countdown, or naming what is not offered */
  ask(player: PlayerId, a: RoundAsk): boolean {
    const S = this.state;
    if (S.phase !== 'lobby' && S.phase !== 'countdown') return false;
    if (a.mission !== undefined && !(a.mission in MISSIONS)) return false;
    if (a.difficulty !== undefined && !DIFFICULTIES.includes(a.difficulty)) return false;
    const change = (a.mission !== undefined && a.mission !== S.mission) || (a.difficulty !== undefined && a.difficulty !== S.difficulty);
    // (a change clears every tick, the changer's too: everyone agrees to what is now chosen)
    let ready = change ? [] : S.ready.filter((p) => p !== player);
    if (a.ready && !change) ready = [...ready, player];
    this.set({ ...S, mission: a.mission ?? S.mission, difficulty: a.difficulty ?? S.difficulty, ready });
    return true;
  }

  /** the tick: what WorldSim is to do now, in order */
  update(I: RoundSees): RoundAct[] {
    const S = this.state, here = new Set(I.present);
    switch (S.phase) {
      case 'lobby': case 'countdown': {
        const ready = S.ready.filter((p) => here.has(p)), all = I.present.length > 0 && I.present.every((p) => ready.includes(p));
        const key = `${[...I.present].sort()}|${[...ready].sort()}`, team = S.team.join() === I.present.join() ? S.team : [...I.present];
        if (!all) { if (S.phase !== 'lobby' || ready.length !== S.ready.length || team !== S.team) this.set({ ...S, phase: 'lobby', ready, team, ends: 0 }); return []; }
        if (S.phase === 'lobby' || key !== this.counted) {
          this.counted = key;
          this.set({ ...S, phase: 'countdown', ready, team, ends: I.tick + ticks(COUNTDOWN_S) });
          return [];
        }
        if (I.tick < S.ends) return [];
        this.set({ ...S, phase: 'live', ready: [], team, ends: I.tick + ticks(this.mission.secs) });
        return [{ kind: 'drop', players: [...team] }];
      }
      case 'live': {
        if (!I.present.length) { this.set(lobbyAfter(S)); return [{ kind: 'reset' }]; }
        const out: RoundAct[] = [];
        let team = S.team;
        for (const p of I.present) if (!team.includes(p)) { team = [...team, p]; out.push({ kind: 'late', player: p }); }
        if (team !== S.team) this.set({ ...S, team });
        const why = I.present.every((p) => I.inside.has(p)) ? 'extracted' : I.tick >= S.ends ? 'time' : I.present.every(I.down) ? 'down' : null;
        if (why) this.set({ ...this.state, phase: 'result', won: why === 'extracted', why, ends: I.tick + ticks(RESULT_S) });
        return out;
      }
      case 'result':
        if (I.tick < S.ends) return [];
        this.set(lobbyAfter(S));
        return [{ kind: 'reset' }];
    }
  }

  private set(s: RoundState) { this.state = s; }
}

// the lobby again, the choices kept
const lobbyAfter = (S: RoundState): RoundState => ({ ...LOBBY, mission: S.mission, difficulty: S.difficulty });
