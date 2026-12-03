import { el } from '../util';
import type { KitWire } from '../sim/contract/snapshot';
import { weaponIn } from '../sim/weapons';
import type { Rounds } from '../nav/arms';

const NOTHING: KitWire['held'] = [null, null, null];

/** on foot: the crosshair (looking through a scope: its ring), the three slots (the one in hand marked, with its rounds), the bandages carried (one being
 * put on: filling up), being injured and crouching; next: a
 * tap on them (a touch screen shows the one in hand alone and has no other switch) */
export function makeArmsHud(next: () => void) {
  const box = el('div', '');
  box.id = 'arms';
  el('div', 'crosshair', '', box);
  el('div', 'scope', '', box);
  const slots = el('div', 'slots', '', box);
  const cells = [1, 2, 3].map(() => el('span', '', '', slots));
  const bandages = el('span', 'bandages', '', slots);
  const injured = el('span', 'injured', 'Injured', slots), low = el('span', 'crouch', 'Crouching', slots);
  slots.addEventListener('click', next);
  // (the host says only that a bandage is being put on: its time counted here from when that was first seen)
  let shown = '', wrapFrom = 0;
  return {
    set(kit: KitWire | null, slot: number, rounds: Rounds | null, crouching = false, scoped = false) {
      box.classList.toggle('scoped', scoped);
      const held = kit?.held ?? NOTHING;
      const texts = cells.map((_, i) => {
        const w = weaponIn(held, i + 1), label = `${i + 1} ${w?.name ?? '–'}`;
        if (i + 1 !== slot || !rounds) return label;
        return `${label} · ${rounds.reloading ? 'Reloading…' : `${rounds.left}/${rounds.reserve < 0 ? '∞' : rounds.reserve}`}`;
      });
      const wrap = kit?.bandaging ? 'B Bandaging…' : kit?.bandages ? `B Bandage ×${kit.bandages}` : '';
      const takes = kit?.bandaging ?? 0;
      if (!takes) wrapFrom = 0;
      else if (!wrapFrom) wrapFrom = performance.now();
      const done = takes ? Math.min(100, Math.round((performance.now() - wrapFrom) / (takes * 10))) : 0;
      const key = `${slot}|${texts.join('|')}|${wrap}|${done}|${kit?.injured}|${crouching}`;
      if (key === shown) return;
      shown = key;
      cells.forEach((cell, i) => {
        cell.classList.toggle('on', i + 1 === slot);
        if (cell.textContent !== texts[i]) cell.textContent = texts[i];
      });
      bandages.textContent = wrap;
      bandages.hidden = !wrap;
      bandages.style.setProperty('--done', `${done}%`);
      injured.hidden = !kit?.injured;
      low.hidden = !crouching;
    },
  };
}
