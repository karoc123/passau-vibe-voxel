import { gameKey } from '../nav/input';
import { coarsePointer, el } from '../util';

/** a box on the screen the map's labels keep clear of */
export interface Rect { x0: number; x1: number; y0: number; y1: number }

/** what a situation's help says: id for the CSS and the tools, title over it (none: ''), keys as 'key what · key what',
 * the most needed first (the strip shows the first STRIP of them), touch what the thumbs do */
export interface Help { id: string; title?: string; keys: string; touch: string }

export const MAP_HELP: Help = { id: 'map',
  keys: 'Drag: move · Right button drag: turn and tilt · Wheel: zoom · W/A/S/D move · Click a person or a car: follow it · / search · F: into the nearest empty craft',
  touch: 'One finger drags the map, two turn and zoom it. Tap a person or a car to follow it.' };
export const WALK_HELP: Help = { id: 'walk',
  keys: 'W/S walk · A/D step sideways · Mouse: look · Shift run (on the ground) · Space jump · Left button: attack · Right button: scope (sniper and semi-automatic rifle) · Q grappling hook (walls and vehicles) · E take the weapon offered, get in · 1/2/3: weapon slots · R reload · B bandage · C (or Ctrl held) crouch · X in the air: open the paraglider',
  touch: 'Left thumb: drag to walk, far to run. Right thumb: drag to look, tap to fire, hold to keep firing. Tap the weapon\'s name for the next one. The hook buttons over the thumbs: grappling hook. ⤓ over Jump: crouch. In the air, Open paraglider.' };
const WHO: Record<string, string> = { person: 'Following a pedestrian', car: 'Following a car', bus: 'Following a bus', moto: 'Following a motorbike', bicycle: 'Following a bicycle', quad: 'Following a quad' };
/** following what: the ride's label (person, car, bus, moto) */
export const rideHelp = (what: string): Help => ({ id: 'ride', title: WHO[what] ?? '',
  keys: 'Drag: look around · W/A/S/D: off again, over the map', touch: 'Drag to look around.' });

/** h in a vehicle with another seat free: the seat switch (nav/board.ts) told once for every vehicle, before the way out */
export function withSeatSwitch(h: Help): Help {
  // (asked every frame: the last one kept)
  if (switched?.of === h.keys) return switched.help;
  const keys = h.keys.split(' · '), out = keys.findIndex((k) => /^E (get )?out/.test(k));
  keys.splice(out < 0 ? keys.length : out, 0, 'C: change seat');
  switched = { of: h.keys, help: { ...h, keys: keys.join(' · '), touch: `${h.touch} Change seat goes to the next free seat.` } };
  return switched.help;
}
let switched: { of: string; help: Help } | null = null;

/** h at the controls of any vehicle: the one look round (nav/craft.ts mouseTurns) told once for every vehicle, before
 *  the way out */
export function withLookRound(h: Help): Help {
  if (looked?.of === h.keys) return looked.help;
  const keys = h.keys.split(' · '), out = keys.findIndex((k) => /^E (get )?out/.test(k));
  keys.splice(out < 0 ? keys.length : out, 0, 'Right button held: look round');
  looked = { of: h.keys, help: { ...h, keys: keys.join(' · ') } };
  return looked.help;
}
let looked: { of: string; help: Help } | null = null;

// The keys are read by their place on the keyboard (KeyboardEvent.code), so a help's {KeyZ} is named by the letter
// printed there (Y on a German keyboard). Until the layout is known, or without the Keyboard API (Firefox, Safari),
// the US letter.
const printed = new Map<string, string>();
(navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.()
  .then((m) => m.forEach((v, k) => printed.set(k, v.toUpperCase()))).catch(() => { /* the US letters */ });
const printedKeys = (keys: string) => keys.replace(/\{Key(\w)\}/g, (_, l: string) => printed.get(`Key${l}`) ?? l);

// the keys every situation has, after its own
const EVERYWHERE = 'M minimap · , full map · N labels · Esc menu';
// how many of a situation's keys the strip shows, and for how long it shows at first (H brings it back)
const STRIP = 5, STRIP_MS = 180e3;
const STRIP_KEY = 'passau.helpStrip';

/** the one help: on a desktop a strip of the situation's first keys at the bottom left, for the first minutes (H: all
 * of them, and the strip again); in the menu's section (box) the situation's whole help, the keys or the thumbs'.
 * current: the situation now */
export function makeHelp(box: HTMLElement, current: () => Help) {
  const touch = coarsePointer();
  const strip = el('div', '');
  strip.id = 'help';
  const inMenu = el('div', 'menu-help', '', box);
  const toggle = el('label', 'menu-check', '<input type="checkbox"> Show the key strip at first (H: all keys)', box);
  const check = toggle.querySelector('input')!;
  toggle.hidden = touch;
  let on = true;
  try { on = localStorage.getItem(STRIP_KEY) !== '0'; } catch { /* storage blocked: shown */ }
  check.checked = on;
  // all: every key listed (H); since: when the strip was last brought up
  let all = false, since = performance.now(), shown = '';
  check.addEventListener('change', () => {
    on = check.checked;
    since = performance.now();
    try { localStorage.setItem(STRIP_KEY, on ? '1' : '0'); } catch { /* not remembered */ }
  });
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyH' || !gameKey(e) || e.repeat) return;
    all = !all;
    since = performance.now();
    e.preventDefault();
  });
  let rects: Rect[] = [];
  const measure = () => { const r = strip.getBoundingClientRect(); rects = r.width ? [{ x0: r.left - 6, x1: r.right + 6, y0: r.top - 6, y1: r.bottom + 6 }] : []; };
  new ResizeObserver(measure).observe(strip);
  addEventListener('resize', measure);
  const cells = (keys: string[]) => keys.map((k) => `<span>${k}</span>`).join('');
  return {
    /** each frame: the situation's help where it shows */
    update(now: number) {
      const h = current(), text = printedKeys(h.keys), brief = !all && on && now - since < STRIP_MS, key = `${h.id}|${h.title}|${text}|${all}|${brief}`;
      if (key === shown) return;
      shown = key;
      const keys = text.split(' · '), title = h.title ? `<b>${h.title}</b>` : '';
      strip.dataset.situation = inMenu.dataset.situation = h.id;
      strip.hidden = touch || !(all || brief);
      strip.className = all ? 'all' : '';
      strip.innerHTML = title + (all ? cells([...keys, ...EVERYWHERE.split(' · '), 'H: hide the keys']) : cells([...keys.slice(0, STRIP), 'Esc menu', 'H: all keys']));
      inMenu.innerHTML = title + (touch ? `<span>${h.touch}</span>` : cells([...keys, ...EVERYWHERE.split(' · ')]));
    },
    get rects() { return rects; },
  };
}
