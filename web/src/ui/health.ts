import type { CraftType } from '../sim/contract/ids';
import { CRAFT_TYPES, craftOf } from '../sim/crafts';
import { el } from '../util';
import { craftShow } from '../view/crafts';

/** a health as the HUD shows it: points and max (null: full, or not known) */
type Shown = { hp: number; max: number } | null;

// what each bar is of, drawn (16 px, the text's colour): words beside the bars read poorly and took their room
const ICONS = {
  you: '<circle cx="8" cy="4.2" r="2.7"/><path d="M2.8 14.5c0-3.2 2.2-5.6 5.2-5.6s5.2 2.4 5.2 5.6z"/>',
  car: '<path d="M1 10.2V8.3c0-.6.4-1.1 1-1.2l2-.4 1.7-2.2c.2-.3.6-.5 1-.5h3.4c.5 0 .9.2 1.2.6L13 6.7l1.3.4c.4.2.7.6.7 1v2.1c0 .5-.4.9-.9.9h-.5a2.1 2.1 0 0 0-4 0H6.4a2.1 2.1 0 0 0-4 0h-.5c-.5 0-.9-.4-.9-.9zm5-3.6h5.3L10 5.2H7.1z"/><circle cx="4.4" cy="11.6" r="1.5"/><circle cx="11.6" cy="11.6" r="1.5"/>',
  boat: '<path d="M1 9.3h14l-2 3.7c-.2.3-.5.5-.9.5H3.9c-.4 0-.7-.2-.9-.5zM4.5 8.3V5.5h4.8l2.4 2.8zM6 4.5V2.5h1.2v2z"/>',
  plane: '<path d="M8 1c.6 0 1 .6 1 1.4V6l5.5 3v1.4L9 9.2v3.2l1.6 1.2v1L8 14l-2.6.6v-1L7 12.4V9.2l-5.5 1.2V9L7 6V2.4C7 1.6 7.4 1 8 1z"/>',
  helicopter: '<path d="M1.5 3h11.5v1H7.8v1.5h.9c1.6 0 2.9.9 3.4 2.2H15v1h-2.8c-.2 1.5-1.6 2.8-3.5 2.8H6c-1.7 0-3-1.3-3-3 0-1.6 1.2-2.8 2.8-3h.9V4H1.5zM4 13h7.5v1H4z"/>',
  gun: '<path d="M2 13.5h8v1.5H2zM5 13.5l1.2-4h2.4l1.2 4zM6.3 9.5l7.4-6.3.8.9-6.6 6.5z"/><path d="M7.2 9.5l7.3-4.4.5 1-6.9 4.3z"/>',
  heat: '<path d="M6.5 2.2a1.5 1.5 0 0 1 3 0v6.6a3.2 3.2 0 1 1-3 0zm1 1V9.4l-.4.2a2.2 2.2 0 1 0 1.8 0l-.4-.2V3.2z"/><circle cx="8" cy="11.6" r="1.4"/><path d="M11 3h3v1h-3zM11 5.5h2v1h-2z"/>',
  pack: '<path d="M4 3.5c0-.8.7-1.5 1.5-1.5h5c.8 0 1.5.7 1.5 1.5V11H4zM6 1h4v1H6zM4.5 11.5h2.6l-.4 1.5H4.9zM8.9 11.5h2.6l-.4 1.5H9.3z"/><path d="M5.2 13.6h1.4l-.7 2zM9.4 13.6h1.4l-.7 2z"/>',
  wing: '<path d="M8 1.5a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8zM6.6 5h2.8l5.6 3.2-.4 1L9.4 7.6 9 10.4l1.6 4.1h-1.2L8 11.2l-1.4 3.3H5.4L7 10.4l-.4-2.8-5.2 1.6-.4-1z"/>',
  board: '<path d="M1.5 6.5h13c.6 0 1 .4 1 1s-.4 1-1 1h-13c-.6 0-1-.4-1-1s.4-1 1-1z"/><circle cx="4" cy="10.6" r="1.4"/><circle cx="12" cy="10.6" r="1.4"/>',
  charge: '<path d="M9.6 1 3.5 9h3.6L5.8 15l6.7-8.6H8.7z"/>',
  fuel: '<path d="M3 2h5.2c.6 0 1 .4 1 1v3h1c.8 0 1.4.6 1.4 1.4v3.8a.7.7 0 0 0 1.4 0V6.3l-1.6-1.6.8-.8 1.9 1.9v5.4a1.8 1.8 0 0 1-3.6 0V7.4c0-.2-.1-.3-.3-.3h-1V14H2V3c0-.6.4-1 1-1zm.6 1.6v3h4v-3z"/>',
} as const;
type Icon = keyof typeof ICONS;
// the vehicle's bar: the icon of what kind it is (a craft's says, a car's is the car)
const isCraft = (type: string): type is CraftType => (CRAFT_TYPES as readonly string[]).includes(type);
const vehicleIcon = (type: string): Icon => isCraft(type) ? craftShow(type).icon : 'car';
// a tank that fills by itself at rest (the jetpack's) is a charge, not fuel
const charged = (type: string) => isCraft(type) && !!craftOf(type).tuning.tank?.refill;

/** the player's own health and the vehicle's they are in, small, over the weapon slots, at a gun that runs hot its
 * heat; a hit to either flashes the crash tint (hit() is how hard, 0..1, for the camera's shake) */
export function makeHealthHud() {
  const box = el('div', '');
  box.id = 'health';
  const row = () => {
    const r = el('div', 'row', '<span class="name"></span><span class="bar"><i></i></span><span class="n"></span>', box);
    return { r, name: r.querySelector('.name') as HTMLElement, fill: r.querySelector('i') as HTMLElement, n: r.querySelector('.n') as HTMLElement, f: -1 };
  };
  // (said: what the icon stands for, for a screen reader and the gates)
  const mark = (R: ReturnType<typeof row>, icon: Icon, said: string) => {
    R.name.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[icon]}</svg>`;
    R.r.setAttribute('role', 'img');
    R.r.setAttribute('aria-label', said);
  };
  const me = row(), it = row(), fuel = row(), heat = row();
  mark(me, 'you', 'You');
  mark(fuel, 'fuel', 'Fuel');
  fuel.r.classList.add('fuel');
  mark(heat, 'heat', 'Gun heat');
  heat.r.classList.add('heat');
  const tint = el('div', '');
  tint.id = 'health-tint';
  let last: [number, number] = [1, 1], lastKey = '', hitAt = -1e9, hard = 0;
  const show = (R: ReturnType<typeof row>, h: Shown, warn = true) => {
    const f = h ? h.hp / h.max : 1;
    // (written only when it changes: the HUD is set every frame)
    if (f === R.f) return f;
    R.f = f;
    R.fill.style.width = `${Math.round(100 * f)}%`;
    if (warn) R.r.classList.toggle('low', f < 0.3);
    R.n.textContent = String(Math.round(100 * f));
    return f;
  };
  return {
    /** own: the player's health; vehicle: the one of what they are in (key: which, type: its kind; null: on foot);
     * tank: its fuel left (0..1; null: it has no tank, or they do not drive it); gun: the heat of the gun at their seat
     * (0..1) and whether it is stopped till it cools (null: no gun there that heats); now: ms */
    set(own: Shown, vehicle: { key: string; type: string; h: Shown } | null, tank: number | null, now: number,
      gun: { heat: number; hot: boolean } | null = null) {
      const a = show(me, own), b = vehicle ? show(it, vehicle.h) : 1;
      fuel.r.hidden = tank === null;
      // (no warning when low: the owner's call)
      if (tank !== null) show(fuel, { hp: tank, max: 1 }, false);
      heat.r.hidden = !gun;
      if (gun) { show(heat, { hp: gun.heat, max: 1 }, false); heat.r.classList.toggle('hot', gun.hot); }
      if ((vehicle?.key ?? '') !== lastKey) {
        lastKey = vehicle?.key ?? '';
        last[1] = b;
        if (vehicle) mark(it, vehicleIcon(vehicle.type), vehicle.type[0].toUpperCase() + vehicle.type.slice(1));
        if (vehicle && charged(vehicle.type)) mark(fuel, 'charge', 'Charge'); else mark(fuel, 'fuel', 'Fuel');
      }
      it.r.hidden = !vehicle;
      box.classList.toggle('down', !!own && own.hp === 0);
      // (a fall of either is a hit; a new vehicle is not)
      const lost = Math.max(last[0] - a, vehicle ? last[1] - b : 0);
      if (lost > 0.001) { hitAt = now; hard = Math.min(1, 0.3 + 4 * lost); }
      last = [a, vehicle ? b : 1];
      const k = Math.max(0, 1 - (now - hitAt) / HIT_MS);
      const o = String(0.7 * hard * k);
      if (tint.style.opacity !== o) tint.style.opacity = o;
      return hard * k * k;
    },
  };
}
// how long a hit's tint and shake last (ms)
const HIT_MS = 450;
