import { el } from '../util';
import { bearing, type Incoming } from '../client/incoming';

// ms an arc stays: a hit's long enough to turn towards it, a near miss's short (a burst keeps it lit)
const HIT_MS = 2500, NEAR_MS = 900;
// arcs at once: one per shooter, the oldest given up
const ARCS = 6;

interface Arc { e: HTMLElement; by: string; from: { x: number; z: number }; at: number; hit: boolean }

// px between the screen's edge (inside the safe area) and an arc's outer side
const EDGE = 4;

/** where the player is fired on from: an arc hugging the screen's edge where a line from the middle towards each
 * shooter meets it, red for a hit, pale and thin for a shot passing close; it moves with the view and fades. (On a
 * ring round the middle it lay where the player looks; at the edge it is out of the aim's way, drawn over the HUD) */
export function makeIncomingHud() {
  const box = el('div', '');
  box.id = 'incoming';
  const arcs: Arc[] = [];
  for (let i = 0; i < ARCS; i++) arcs.push({ e: el('i', '', '', box), by: '', from: { x: 0, z: 0 }, at: -1e9, hit: false });
  const ms = (a: Arc) => (a.hit ? HIT_MS : NEAR_MS);
  return {
    /** fire i met or passed the player at now (ms) */
    add(i: Incoming, now: number) {
      let a = arcs.find((a) => a.by === i.by && now - a.at < ms(a));
      // (a near miss does not pale the arc of a hit still shown: it only follows the shooter)
      if (a?.hit && !i.hit) { a.from = i.from; return; }
      a ??= arcs.reduce((o, a) => (a.at < o.at ? a : o));
      Object.assign(a, { by: i.by, from: i.from, at: now, hit: i.hit });
      a.e.classList.toggle('hit', i.hit);
      // (who it is of: tools/layout.mjs finds a shooter's arc by it)
      a.e.dataset.by = i.by;
    },
    /** drawn for a view at eye looking along heading h, at now (ms) */
    show(eye: { x: number; z: number }, h: number, now: number) {
      const w = box.clientWidth / 2, ht = box.clientHeight / 2;
      for (const a of arcs) {
        const k = Math.max(0, 1 - (now - a.at) / ms(a)), o = k > 0 ? Math.min(1, 2 * k).toFixed(2) : '0';
        if (a.e.style.opacity !== o) a.e.style.opacity = o;
        if (k <= 0) continue;
        // (the arc is its circle's top, hung from where the line from the middle leaves the box, the circle inside)
        const b = bearing(a.from, eye, h), sx = Math.sin(b), sy = -Math.cos(b);
        const r = Math.min((w - EDGE) / Math.max(Math.abs(sx), 1e-6), (ht - EDGE) / Math.max(Math.abs(sy), 1e-6));
        a.e.style.transform = `translate(${(w + sx * r).toFixed(1)}px, ${(ht + sy * r).toFixed(1)}px) rotate(${b.toFixed(3)}rad) translate(-50%, 0)`;
      }
    },
  };
}
