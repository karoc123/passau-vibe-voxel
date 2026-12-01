import { el } from '../util';
import type { KitWire } from '../sim/contract/snapshot';
import { weaponIn } from '../sim/weapons';
import type { Rounds } from '../nav/arms';
import type { Weapon } from '../sim/weapons/weapon';

const NOTHING: KitWire['held'] = [null, null, null];

/** on foot: the crosshair, the three slots (the one in hand marked, with its rounds), the bandages carried, being
 * injured and crouching; next: a
 * tap on them (a touch screen shows the one in hand alone and has no other switch) */
export function makeArmsHud(next: () => void) {
  const box = el('div', '');
  box.id = 'arms';
  el('div', 'crosshair', '', box);
  const slots = el('div', 'slots', '', box);
  const cells = [1, 2, 3].map(() => el('span', '', '', slots));
  const bandages = el('span', 'bandages', '', slots), offer = el('span', 'offer', '', slots);
  const injured = el('span', 'injured', 'Injured', slots), low = el('span', 'crouch', 'Crouching', slots);
  slots.addEventListener('click', next);
  let shown = '';
  return {
    set(kit: KitWire | null, slot: number, rounds: Rounds | null, offered: Weapon | null = null, crouching = false) {
      const held = kit?.held ?? NOTHING;
      const texts = cells.map((_, i) => {
        const w = weaponIn(held, i + 1), label = `${i + 1} ${w?.name ?? '–'}`;
        if (i + 1 !== slot || !rounds) return label;
        return `${label} · ${rounds.reloading ? 'Reloading…' : `${rounds.left}/${rounds.reserve < 0 ? '∞' : rounds.reserve}`}`;
      });
      const wrap = kit?.bandaging ? 'B Bandaging…' : kit?.bandages ? `B Bandage ×${kit.bandages}` : '';
      const take = offered ? `G take ${offered.name}` : '';
      const key = `${slot}|${texts.join('|')}|${wrap}|${take}|${kit?.injured}|${crouching}`;
      if (key === shown) return;
      shown = key;
      cells.forEach((cell, i) => {
        cell.classList.toggle('on', i + 1 === slot);
        if (cell.textContent !== texts[i]) cell.textContent = texts[i];
      });
      bandages.textContent = wrap;
      bandages.hidden = !wrap;
      offer.textContent = take;
      offer.hidden = !take;
      injured.hidden = !kit?.injured;
      low.hidden = !crouching;
    },
  };
}
