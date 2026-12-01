// The menu's Debug for the enemies on foot: the crowd round the players (on, its rate, the chance of a horde; the
// page's ?zombies= and ?horde= start it) and a few of a kind put down ahead.
import type { PlayerCommand } from '../sim/contract/commands';
import type { EnemyKind } from '../sim/contract/ids';
import { CROWD, ENEMIES } from '../sim/enemies';
import { el } from '../util';
import { Slider } from './controls';

/** the controls in box; send: a command to the host; walking: whether the player is on foot; toast: a short note.
 * Its connected: the host has the session (the page's ?zombies= asked of it then) */
export function makeEnemyMenu(box: HTMLElement, send: (cmd: PlayerCommand) => void, walking: () => boolean, toast: (s: string) => void) {
  const qs = new URLSearchParams(location.search), asked = +(qs.get('zombies') ?? 0);
  let on = asked > 0, rate = on ? Math.min(30, Math.max(0.5, asked)) : 1, horde = qs.get('horde') !== null ? Math.min(1, Math.max(0, +qs.get('horde')!)) : 0.15;
  const apply = () => send({ kind: 'request', request: { kind: 'crowd', rate: on ? rate : 0, horde } });
  const check = el('label', 'menu-check', '<input type="checkbox"> Zombies round the players', box).querySelector('input')!;
  check.checked = on;
  check.addEventListener('change', () => { on = check.checked; apply(); toast(on ? `Zombies on (${rate}x)` : 'Zombies off'); });
  new Slider(box, { min: 0.5, max: 30, step: 0.5, marks: { 'Zombie rate': 1 }, near: 0.3, log: true, show: (v) => `${+v.toFixed(2)}x`,
    onInput: (v) => { rate = v; if (on) apply(); } }).set(rate);
  new Slider(box, { min: 0, max: 1, step: 0.05, marks: { 'Horde chance': 0.15 }, near: 0.05, log: false, show: (v) => `${Math.round(v * 100)}%`,
    onInput: (v) => { horde = v; if (on) apply(); } }).set(horde);
  const label = el('label', 'menu-check', 'Zombies here ', box), pick = document.createElement('select');
  pick.append(new Option('…', ''), ...CROWD.map((k) => new Option(ENEMIES[k].name, k)));
  label.append(pick);
  pick.addEventListener('change', () => {
    const kind = pick.value as EnemyKind;
    pick.value = '';
    if (!kind) return;
    if (!walking()) { toast('Zombies are put down on foot only'); return; }
    send({ kind: 'request', request: { kind: 'enemy', enemy: kind, count: 3 } });
    toast(`Three ${ENEMIES[kind].name.toLowerCase()}s put down ahead`);
  });
  return { connected() { if (on) apply(); } };
}
