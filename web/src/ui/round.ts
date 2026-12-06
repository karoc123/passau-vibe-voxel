import type { SimClient } from '../client/sim-client';
import { DIFFICULTIES, type Goal, MISSIONS, type RoundState } from '../sim/contract/round';
import { STEP } from '../sim/road-net';
import { el } from '../util';
import type { Rect } from './help';

// The round on the page: the lobby in the Esc menu (who is ready, the mission and difficulty, the Ready button) and the
// quest tracker on the right (how many are ready, the countdown; the mission, its clock and the lines of the phase under
// way, each with its count, its clock and how far its place is; the result). The host decides all of it
// (sim/round.ts); this only shows the state it sends and passes on the player's word.

const WHY = { extracted: 'Everyone extracted', time: 'Time is up', down: 'Everyone is down', engines: 'Both fire engines lost' } as const;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const far = (d: number) => d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`;
// (nearer than this a line's place is where the player stands: no distance shown)
const HERE_M = 15;
type Box = { x0: number; x1: number; y1: number };


/** box: the menu's Round block; mark: beside its title; sim: the client once connected; at: where the player is (map m) */
export function makeRound(box: HTMLElement, mark: HTMLElement, sim: () => SimClient | null, at: () => { x: number; z: number }) {
  const opts = (o: readonly (readonly [string, string])[]) => o.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  const form = el('div', 'menu-settings round-lobby', `<div class="round-team"></div><button type="button" class="menu-entry round-ready"></button>
    <label>Mission <select name="mission">${opts(Object.entries(MISSIONS))}</select></label>
    <label>Difficulty <select name="difficulty">${opts(DIFFICULTIES.map((d) => [d, d[0].toUpperCase() + d.slice(1)]))}</select></label>
    <div class="menu-note round-note"></div>`, box);
  const team = form.querySelector<HTMLElement>('.round-team')!, ready = form.querySelector<HTMLButtonElement>('.round-ready')!;
  const mission = form.querySelector<HTMLSelectElement>('[name=mission]')!, level = form.querySelector<HTMLSelectElement>('[name=difficulty]')!;
  const note = form.querySelector<HTMLElement>('.round-note')!;
  const hud = el('div', '', '', document.body);
  hud.id = 'round';
  hud.setAttribute('aria-live', 'polite');
  const touch = matchMedia('(pointer: coarse)');

  const send = (a: object) => sim()?.send({ kind: 'round', ...a });
  mission.addEventListener('change', () => send({ mission: mission.value }));
  level.addEventListener('change', () => send({ difficulty: level.value }));
  ready.addEventListener('click', () => { const S = sim(); if (S) send({ ready: !S.held('round')?.ready.includes(S.player ?? '') }); });

  let shown: RoundState | null = null, names = '', text = '', below = -1;
  // a synthetic round shown in place of the host's (the layout gate and screenshots: window.__round.pin)
  let pinned: RoundState | null = null;
  const name = (S: SimClient, p: string) => esc(S.nameOf(p) || p) + (p === S.player ? ' (you)' : '');
  // the menu's block, anew when the state or a name changes (the selects set, not rebuilt: one open stays open)
  const lobby = (S: SimClient, R: RoundState) => {
    const open = R.phase === 'lobby' || R.phase === 'countdown', mine = R.ready.includes(S.player ?? '');
    team.innerHTML = R.team.map((p) => `<div class="${R.ready.includes(p) ? 'on' : ''}"><span class="tick">${R.ready.includes(p) ? '✓' : '·'}</span>${name(S, p)}</div>`).join('');
    mission.value = R.mission;
    level.value = R.difficulty;
    mission.disabled = level.disabled = ready.disabled = !open;
    ready.textContent = mine ? 'Not ready' : 'Ready';
    ready.classList.toggle('on', mine);
    note.textContent = open ? 'Starts 10 s after everyone is ready; a change clears every tick.'
      : 'A round is under way: the lobby is back when it ends.';
    mark.textContent = open ? `${R.ready.length}/${R.team.length}` : '';
  };
  const say = (html: string, kind: string) => {
    const t = `${kind}|${html}`;
    if (t === text) return;
    text = t;
    hud.innerHTML = html;
    hud.className = kind;
    hud.hidden = !html;
  };
  // a line: done struck through and ticked; its count, its clock, how far its nearest place is (less the zone's
  // radius when it points at the zone)
  const line = (g: Goal, zone: { x: number; z: number; r: number } | null) => {
    const p = at(), v: string[] = [];
    if (g.of !== undefined) v.push(`${g.n ?? 0}/${g.of}`);
    if (g.left !== undefined) v.push(clock(g.left));
    if (g.at?.length && !g.done) {
      let d = Infinity;
      for (const q of g.at) {
        const r = zone && Math.hypot(q.x - zone.x, q.z - zone.z) < 10 ? zone.r : 0;
        d = Math.min(d, Math.max(0, Math.hypot(q.x - p.x, q.z - p.z) - r));
      }
      if (d > HERE_M) v.push(far(d));
    }
    return `<li class="${g.done ? 'done' : ''}"><span class="tick">${g.done ? '✓' : '·'}</span><span class="text">${esc(g.text)}</span>${v.length ? `<span class="v">${v.join(' · ')}</span>` : ''}</li>`;
  };

  let rects: Rect[] = [];
  let markedR: RoundState | null | undefined, marked: readonly { x: number; z: number }[] = [];
  return {
    /** the places the lines not done point at, for the maps: another array when the round's state changed */
    marks() {
      const R = pinned ?? sim()?.held('round');
      if (R !== markedR) { markedR = R; marked = R?.phase === 'live' ? R.goals.flatMap((g) => g.done ? [] : g.at ?? []) : []; }
      return marked;
    },
    /** a synthetic round of the fire mission in that phase in place of the host's, its second step's three lines while
     * live (the longest); '' the host's again (the layout gate, screenshots) */
    pin(phase: RoundState['phase'] | '') {
      const S = sim();
      if (!phase || !S) { pinned = null; return; }
      // (the page may not reach into the sim's mission: these places only need to be near the player's)
      const p = at(), me = { x: p.x + 70, z: p.z }, far = { x: p.x - 790, z: p.z };
      const goals: Goal[] = [{ text: 'Take a fire engine to the Kapfinger-Turm', at: [me] }, { text: 'Fires out', n: 2, of: 7 },
        { text: 'Fire engines whole', n: 2, of: 2, at: [far] }];
      pinned = { phase, mission: 'fire', difficulty: 'normal', ready: [], team: [S.player ?? 'p'], step: 1, goals: phase === 'live' ? goals : [],
        ends: S.tick + Math.round((phase === 'live' ? 1400 : 8) / STEP), won: false, why: 'engines' };
    },
    /** each frame: the tracker, kept under each of above (the bar, the minimap where shown: their boxes) that shares its
     * column, and the lobby when anything in it changed */
    update(above: readonly Box[] = []) {
      const S = sim(), R = pinned ?? S?.held('round');
      if (!S || !R) { say('', ''); rects = []; return; }
      const n = R.team.map((p) => S.nameOf(p)).join();
      if (!pinned && (R !== shown || n !== names)) { shown = R; names = n; lobby(S, R); }
      const left = Math.max(0, (R.ends - S.tick) * STEP);
      const title = (t: string, c = '') => `<div class="head"><span class="title">${esc(t)}</span>${c ? `<span class="clock">${c}</span>` : ''}</div>`;
      switch (R.phase) {
        case 'lobby': say(title(`${R.ready.length}/${R.team.length} ready`, `${touch.matches ? '☰' : 'Esc'} › Round`), 'lobby'); break;
        case 'countdown': say(`${title(`Drop in ${Math.ceil(left)}`)}<div class="sub">${esc(MISSIONS[R.mission])}</div>`, 'countdown'); break;
        case 'live': {
          const z = S.held('zone');
          say(`${title(MISSIONS[R.mission], clock(left))}<ol>${R.goals.map((g) => line(g, z)).join('')}</ol>`, left < 60 ? 'live late' : 'live');
          break;
        }
        case 'result': say(`${title(R.won ? 'Round won' : 'Round lost')}<div class="sub">${WHY[R.why ?? 'time']} · the world resets in ${Math.ceil(left)} s</div>`,
          R.won ? 'result won' : 'result lost'); break;
      }
      // (the column is the stylesheet's; only how far down, under what is above it in that column)
      let b = 0;
      if (!hud.hidden) {
        const r = hud.getBoundingClientRect();
        for (const q of above) if (q.x0 < r.right && q.x1 > r.left) b = Math.max(b, Math.ceil(q.y1));
      }
      if (b !== below) { below = b; hud.style.setProperty('--round-below', `${b}px`); }
      const r = hud.hidden ? null : hud.getBoundingClientRect();
      rects = r?.width ? [{ x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }] : [];
    },
    /** where the tracker is on the screen (the labels keep clear of it) */
    get rects() { return rects; },
  };
}
