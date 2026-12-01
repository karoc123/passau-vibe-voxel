// The menu's Debug for the enemies on foot: the crowd round the players (its rate, 0 none, and the chance of a horde;
// the page's ?zombies= and ?horde= start it) and a few of a kind put down ahead. As few rows as can be: on a small
// phone the Debug section is one scroll at most.
import type { PlayerCommand } from '../sim/contract/commands';
import type { EnemyKind } from '../sim/contract/ids';
import { ENEMY_LOOKS } from '../view/enemies';
import { el } from '../util';
import { Slider } from './controls';

/** the controls in box; send: a command to the host; walking: whether the player is on foot; toast: a short note.
 * Its connected: the host has the session (the page's ?zombies= asked of it then) */
export function makeEnemyMenu(box: HTMLElement, send: (cmd: PlayerCommand) => void, walking: () => boolean, toast: (s: string) => void) {
  const qs = new URLSearchParams(location.search);
  let rate = Math.min(30, Math.max(0, +(qs.get('zombies') ?? 0) || 0)), horde = qs.get('horde') !== null ? Math.min(1, Math.max(0, +qs.get('horde')!)) : 0.15;
  const apply = () => send({ kind: 'request', request: { kind: 'crowd', rate, horde } });
  new Slider(box, { min: 0, max: 30, step: 0.5, shift: 0.5, marks: { 'No zombies': 0, 'Zombies, the usual': 1 }, near: 0.2, log: true,
    show: (v) => (v ? `Zombies ${+v.toFixed(2)}x` : 'Zombies'), onInput: (v) => { rate = v; apply(); } }).set(rate);
  new Slider(box, { min: 0, max: 1, step: 0.05, marks: { 'Horde chance': 0.15 }, near: 0.05, log: false, show: (v) => `${Math.round(v * 100)}%`,
    onInput: (v) => { horde = v; if (rate > 0) apply(); } }).set(horde);
  const label = el('label', 'menu-check', 'Zombies here ', box), pick = document.createElement('select');
  // (the kinds put down anywhere: the crowd's)
  const crowd = (Object.keys(ENEMY_LOOKS) as EnemyKind[]).filter((k) => ENEMY_LOOKS[k].crowd);
  pick.append(new Option('…', ''), ...crowd.map((k) => new Option(ENEMY_LOOKS[k].name, k)));
  label.append(pick);
  pick.addEventListener('change', () => {
    const kind = pick.value as EnemyKind;
    pick.value = '';
    if (!kind) return;
    if (!walking()) { toast('Zombies are put down on foot only'); return; }
    send({ kind: 'request', request: { kind: 'enemy', enemy: kind, count: 3 } });
    toast(`Three ${ENEMY_LOOKS[kind].name.toLowerCase()}s put down ahead`);
  });
  return { connected() { if (rate > 0) apply(); } };
}
