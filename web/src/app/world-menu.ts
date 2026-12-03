// The menu's Debug for what a control puts down in the world: the zone, a supply drop, the transmitter, a fire, an air
// strike, the poison cloud. Two tiles of three: on a small phone the Debug section is one scroll at most.
import type { SimClient } from '../client/sim-client';
import type { ControlRequest } from '../sim/contract/commands';
import { STRIKE_R, WARN_S } from '../sim/air-strike';
import { el } from '../util';

// the zone a few houses wide, green as a way out; the poison cloud's radius (m)
const ZONE_R = 30, ZONE_COLOR = 0x3ad17a, POISON_R = 15;
// m ahead of the player on foot (not in it) a transmitter or a fire is put down, an air strike's circle is called
// (its rim a few metres off); elsewhere at the map's focus
const TRANSMITTER_AHEAD = 3, FIRE_AHEAD = 4, STRIKE_AHEAD = STRIKE_R + 8;

/** the controls in box; sim: the session's client (null: none yet); nav: where the player is or the map's focus, and
 * whether on foot; toast: a short note. Its shown: the labels of those put down or cleared as the host holds them
 * (the menu opening) */
export function makeWorldMenu(box: HTMLElement, sim: () => SimClient | null, nav: { mapPose(): { x: number; z: number; h: number }; readonly onFoot: boolean },
  toast: (s: string) => void) {
  const send = (request: ControlRequest) => sim()?.send({ kind: 'request', request });
  const button = (tile: HTMLElement, label: string, click: (s: SimClient) => void) => {
    const b = el('button', 'menu-entry', label, tile);
    b.type = 'button';
    b.addEventListener('click', () => { const s = sim(); if (s) click(s); });
    return b;
  };
  // a point k m ahead of the player on foot, else the map's focus
  const ahead = (k: number) => { const p = nav.mapPose(), d = nav.onFoot ? k : 0; return { x: p.x + Math.sin(p.h) * d, z: p.z + Math.cos(p.h) * d }; };
  // one button that puts a thing down or clears it, its label as the host holds it (held) when the menu opens
  const toggle = (tile: HTMLElement, labels: [put: string, clear: string], held: (s: SimClient) => boolean, click: (put: boolean) => void) => {
    const b = button(tile, '', (s) => { const put = !held(s); click(put); show(put); });
    const show = (on: boolean) => { b.textContent = on ? labels[1] : labels[0]; };
    show(false);
    return () => { const s = sim(); show(!!s && held(s)); };
  };

  const first = el('div', 'menu-pair', '', box);
  const zone = toggle(first, ['Zone here', 'Clear the zone'], (s) => !!s.held('zone'), (put) => {
    const p = nav.mapPose();
    send({ kind: 'zone', zone: put ? { x: p.x, z: p.z, r: ZONE_R, color: ZONE_COLOR } : null });
    toast(put ? `Zone put down here, ${ZONE_R} m round` : 'Zone cleared');
  });
  // (its plane from out of sight, the crate down ~35 s after)
  button(first, 'Supply drop', () => {
    const p = nav.mapPose();
    send({ kind: 'supplyDrop', x: p.x, z: p.z });
    toast('Supply plane called: a crate comes down here');
  });
  const transmitter = toggle(first, ['Transmitter', 'No transmitter'], (s) => !!s.held('transmitter'), (put) => {
    send({ kind: 'transmitter', at: put ? ahead(TRANSMITTER_AHEAD) : null });
    toast(put ? 'Transmitter put down: E starts it, it sends while someone stays near, and it draws the zombies' : 'Transmitter cleared');
  });

  const second = el('div', 'menu-pair', '', box);
  button(second, 'Fire here', () => {
    send({ kind: 'light', ...ahead(FIRE_AHEAD) });
    toast('Fire lit: the fire engine\'s water cannon puts it out');
  });
  button(second, 'Air strike', () => {
    send({ kind: 'strike', ...ahead(STRIKE_AHEAD) });
    toast(`Air strike called: the bombs fall in the red ring in ${WARN_S} s`);
  });
  const poison = toggle(second, ['Poison here', 'Clear poison'], (s) => !!s.held('poison'), (put) => {
    const p = nav.mapPose();
    send({ kind: 'poison', cloud: put ? { x: p.x, z: p.z, r: POISON_R } : null });
    toast(put ? `Poison cloud put down here, ${POISON_R} m round: health drains slowly in it` : 'Poison cloud cleared');
  });

  return { shown() { zone(); transmitter(); poison(); } };
}
