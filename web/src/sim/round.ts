// The round, decided here and nowhere else (the host's): the lobby's ticks and choices, the countdown, the drop, the
// mission's phases (sim/mission.ts) and its tracker, the clock, win or loss, the result and the world's reset. WorldSim feeds it who is there and where, and carries out
// what it returns. No three.js, no DOM (tools/core-deps.mjs).
import type { PlayerId } from './contract/ids';
import { COUNTDOWN_S, DIFFICULTIES, MISSIONS, type Goal, type MissionId, type RoundAsk, type RoundState } from './contract/round';
import { MISSION_GROUND, type Mission, type MissionDo, type MissionIf } from './mission';
import { STEP } from './road-net';

/** s the result is shown before the world is reset */
export const RESULT_S = 10;

/** what WorldSim is to do: the players dropped (each at a spot of their own), a late joiner dropped near the team,
 * what a mission's phase does on entering it, the world reset whole */
export type RoundAct = { kind: 'drop'; players: PlayerId[] } | { kind: 'late'; player: PlayerId } | { kind: 'do'; act: MissionDo } | { kind: 'reset' };

/** what the round sees each tick: the tick, the players there (connected, not held away), who is in the zone, who is
 * down; of the mission's own things: its fires lit, burning and whether water is on one, its fire engines put down,
 * whole, and where those are */
export interface RoundSees {
  tick: number; present: readonly PlayerId[]; inside: ReadonlySet<PlayerId>; down: (p: PlayerId) => boolean;
  fires: { lit: number; burning: number; sprayed: boolean };
  engines: { put: number; whole: readonly { x: number; z: number }[] };
}

const LOBBY: RoundState = { phase: 'lobby', mission: 'extract', difficulty: 'normal', ready: [], team: [], ends: 0, step: 0, goals: [] };
// m the places a goal points at are rounded to (an engine driven moves its mark, and the round goes out, a few times a
// second at most)
const MARK_M = 10;
const ticks = (s: number) => Math.round(s / STEP);

export class Round {
  /** the round as the players are sent it */
  state: Readonly<RoundState> = LOBBY;
  /** the missions' ground (a tool's synthetic world puts its own) */
  readonly missions: Record<MissionId, Mission> = { ...MISSION_GROUND };
  // who the countdown started with: another set of players there or ready starts it again
  private counted = '';
  // the phase's start (tick) and its ticks with one of the team in the zone
  private since = 0;
  private held = 0;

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
        this.set({ ...S, phase: 'live', ready: [], team, ends: I.tick + ticks(this.mission.secs), step: 0 });
        return [{ kind: 'drop', players: [...team] }, ...this.enter(0, I.tick)];
      }
      case 'live': {
        if (!I.present.length) { this.set(lobbyAfter(S)); return [{ kind: 'reset' }]; }
        const out: RoundAct[] = [];
        let team = S.team;
        for (const p of I.present) if (!team.includes(p)) { team = [...team, p]; out.push({ kind: 'late', player: p }); }
        if (team !== S.team) this.set({ ...S, team });
        const phases = this.mission.phases;
        if (I.present.some((p) => I.inside.has(p))) this.held++;
        let why: RoundState['why'] | null = null;
        if (phases[S.step].lose?.some((c) => this.holds(c, I))) why = 'engines';
        else if (phases[S.step].until.every((c) => this.holds(c, I))) {
          if (S.step + 1 >= phases.length) why = 'extracted';
          else { this.set({ ...this.state, step: S.step + 1 }); out.push(...this.enter(S.step + 1, I.tick)); }
        }
        why ??= I.tick >= S.ends ? 'time' : I.present.every(I.down) ? 'down' : null;
        if (why) this.set({ ...this.state, phase: 'result', won: why === 'extracted', why, ends: I.tick + ticks(RESULT_S) });
        this.track(I);
        return out;
      }
      case 'result':
        if (I.tick < S.ends) return [];
        this.set(lobbyAfter(S));
        return [{ kind: 'reset' }];
    }
  }

  private set(s: RoundState) { this.state = s; }

  // phase k entered at tick: its clocks from nought, what it does
  private enter(k: number, tick: number): RoundAct[] {
    this.since = tick;
    this.held = 0;
    return this.mission.phases[k].enter.map((act) => ({ kind: 'do', act }));
  }

  // whether c holds in this tick
  private holds(c: MissionIf, I: RoundSees): boolean {
    switch (c.kind) {
      case 'after': return I.tick - this.since >= ticks(c.s);
      case 'sprayed': return I.fires.sprayed;
      case 'firesOut': return I.fires.lit > 0 && I.fires.burning === 0;
      case 'reached': return I.present.some((p) => I.inside.has(p));
      case 'hold': return this.held >= ticks(c.s);
      case 'allIn': return I.present.every((p) => I.inside.has(p));
      case 'enginesLost': return I.engines.put > 0 && !I.engines.whole.length;
    }
  }

  // the tracker's lines for the phase under way, the state replaced only when one changed (whole seconds, marks
  // rounded)
  private track(I: RoundSees) {
    const S = this.state, ph = this.mission.phases[S.step], mark = (p: { x: number; z: number }) => ({ x: Math.round(p.x / MARK_M) * MARK_M, z: Math.round(p.z / MARK_M) * MARK_M });
    const clock = ph.until.find((c) => c.kind === 'after' || c.kind === 'hold');
    const goals = ph.goals.map((g): Goal => {
      const out: Goal = { text: g.text };
      if (g.count === 'fires') Object.assign(out, { n: I.fires.lit - I.fires.burning, of: I.fires.lit, done: I.fires.lit > 0 && !I.fires.burning });
      if (g.count === 'engines') Object.assign(out, { n: I.engines.whole.length, of: I.engines.put });
      if (g.clock && clock && 's' in clock) out.left = Math.max(0, Math.ceil(clock.s - (clock.kind === 'hold' ? this.held : I.tick - this.since) * STEP));
      if (g.at === 'engines') { if (I.engines.whole.length) out.at = I.engines.whole.map(mark); } else if (g.at) out.at = [mark(g.at)];
      return out;
    });
    if (JSON.stringify(goals) !== JSON.stringify(S.goals)) this.set({ ...S, goals });
  }
}

// the lobby again, the choices kept
const lobbyAfter = (S: RoundState): RoundState => ({ ...LOBBY, mission: S.mission, difficulty: S.difficulty });
