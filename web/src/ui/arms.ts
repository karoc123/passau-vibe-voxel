import { el } from '../util';
import { FOOT_WEAPONS } from '../sim/weapons';

/** on foot: the crosshair and the slots, the one in hand marked; next: a tap on them (a touch screen shows the one in
 * hand alone and has no other switch) */
export function makeArmsHud(next: () => void) {
  const box = el('div', '');
  box.id = 'arms';
  el('div', 'crosshair', '', box);
  const slots = el('div', 'slots', '', box);
  const cells = FOOT_WEAPONS.map((weapon) => {
    const label = `${weapon.slot} ${weapon.name}`;
    return { weapon, label, cell: el('span', '', label, slots) };
  });
  slots.addEventListener('click', next);
  let shown = 0, shownRounds: number | null = null;
  return {
    set(slot: number, rounds: number | null) {
      if (slot === shown && rounds === shownRounds) return;
      shown = slot;
      shownRounds = rounds;
      for (const { weapon, label, cell } of cells) {
        const on = weapon.slot === slot;
        cell.classList.toggle('on', on);
        const text = on && rounds !== null && weapon.magazine
          ? `${label} · ${rounds === 0 ? 'Reloading…' : `${rounds}/${weapon.magazine.size}`}` : label;
        if (cell.textContent !== text) cell.textContent = text;
      }
    },
  };
}
