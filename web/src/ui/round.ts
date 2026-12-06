import type { SimClient } from '../client/sim-client';
import { DIFFICULTIES, MISSIONS, type RoundState } from '../sim/contract/round';
import { STEP } from '../sim/road-net';
import { el } from '../util';

// The round on the page: the lobby in the Esc menu (who is ready, the mission and difficulty, the Ready button) and a
// line at the top of the screen (how many are ready, the countdown, the goal and the clock, the result). The host
// decides all of it (sim/round.ts); this only shows the state it sends and passes on the player's word.

const WHY = { extracted: 'Everyone extracted', time: 'Time is up', down: 'Everyone is down' } as const;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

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
  const hud = el('div', '', '<div class="big"></div><div class="small"></div>');
  hud.id = 'round';
  hud.setAttribute('aria-live', 'polite');
  const big = hud.querySelector<HTMLElement>('.big')!, small = hud.querySelector<HTMLElement>('.small')!;
  const touch = matchMedia('(pointer: coarse)');
  // (a touch or small screen has no free top middle: the line goes under the vehicle's status, in the bar's flow)
  const narrow = matchMedia('(pointer: coarse), (max-width: 600px), (max-height: 500px)');

  const send = (a: object) => sim()?.send({ kind: 'round', ...a });
  mission.addEventListener('change', () => send({ mission: mission.value }));
  level.addEventListener('change', () => send({ difficulty: level.value }));
  ready.addEventListener('click', () => { const S = sim(); if (S) send({ ready: !S.held('round')?.ready.includes(S.player ?? '') }); });

  let shown: RoundState | null = null, names = '', text = '';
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
  const say = (b: string, s: string, kind: string) => {
    const t = `${kind}|${b}|${s}`;
    if (t === text) return;
    text = t;
    big.textContent = b;
    small.textContent = s;
    hud.className = kind;
    hud.hidden = !b && !s;
  };

  return {
    /** each frame: the line at the top, and the lobby when anything in it changed */
    update() {
      const home = narrow.matches ? document.getElementById('bar') ?? document.body : document.body;
      if (hud.parentElement !== home) home.appendChild(hud);
      const S = sim(), R = S?.held('round');
      if (!S || !R) { say('', '', ''); return; }
      const n = R.team.map((p) => S.nameOf(p)).join();
      if (R !== shown || n !== names) { shown = R; names = n; lobby(S, R); }
      const left = Math.max(0, (R.ends - S.tick) * STEP);
      switch (R.phase) {
        case 'lobby': say('', `${R.ready.length}/${R.team.length} ready · ${touch.matches ? '☰' : 'Esc'} › Round`, 'lobby'); break;
        case 'countdown': say(`Drop in ${Math.ceil(left)}`, MISSIONS[R.mission], 'countdown'); break;
        case 'live': {
          const z = S.held('zone'), p = at(), d = z ? Math.max(0, Math.hypot(z.x - p.x, z.z - p.z) - z.r) : 0;
          say(clock(left), z && d > 0 ? `${MISSIONS[R.mission]} · ${d < 1000 ? `${Math.round(d / 10) * 10}\u00a0m` : `${(d / 1000).toFixed(1)}\u00a0km`}`
            : z ? 'In the zone: wait for the others' : MISSIONS[R.mission], left < 60 ? 'live late' : 'live');
          break;
        }
        case 'result': say(R.won ? 'Round won' : 'Round lost', `${WHY[R.why ?? 'time']} · the world resets in ${Math.ceil(left)} s`, R.won ? 'result won' : 'result lost'); break;
      }
    },
  };
}
