import { el } from '../util';
import type { KitWire } from '../sim/contract/snapshot';
import { weaponIn } from '../sim/weapons';
import type { Rounds } from '../nav/arms';

const NOTHING: KitWire['held'] = [null, null, null];

/** on foot: the crosshair (looking through a scope: its ring; down, none, and the crawl's time left draining), the three slots (the one in hand marked, with its rounds), the bandages carried (one being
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
  const crawl = el('div', 'crawl', '<span class="t"></span><span class="bar"><i></i></span>', box);
  const crawlText = crawl.querySelector('.t') as HTMLElement, crawlFill = crawl.querySelector('i') as HTMLElement;
  // (the host says the whole s left, once a second: drained here between)
  let downSeen: [number, number] | null = null;
  const showDown = (down: KitWire['down']) => {
    box.classList.toggle('down', !!down);
    if (!down) { downSeen = null; return; }
    const [left, of] = down, now = performance.now();
    if (downSeen?.[0] !== left) downSeen = [left, now];
    const t = Math.max(0, left - Math.min(1, (now - downSeen[1]) / 1000));
    const text = `Down · ${left} s left · another player beside you can bring you back`;
    if (crawlText.textContent !== text) crawlText.textContent = text;
    crawlFill.style.width = `${(100 * t / of).toFixed(1)}%`;
  };
  // (the host says only that a bandage is being put on: its time counted here from when that was first seen)
  let shown = '', wrapFrom = 0;
  return {
    set(kit: KitWire | null, slot: number, rounds: Rounds | null, crouching = false, scoped = false) {
      box.classList.toggle('scoped', scoped);
      showDown(kit?.down);
      const held = kit?.held ?? NOTHING;
      const texts = cells.map((_, i) => {
        const w = weaponIn(held, i + 1), label = `${i + 1} ${w?.name ?? '–'}`;
        if (i + 1 !== slot || !rounds) return label;
        // (one carrying no reserve, gone when spent: what is left in it alone)
        const reserve = rounds.reserve < 0 ? '/∞' : w?.magazine?.carry === 0 ? '' : `/${rounds.reserve}`;
        return `${label} · ${rounds.reloading ? 'Reloading…' : `${rounds.left}${reserve}`}`;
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
