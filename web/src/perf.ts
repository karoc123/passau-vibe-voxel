import type { HostStats } from './sim/contract/worker';
import type { Rect } from './ui/help';
import { $, el } from './util';

// frames per second, triangles drawn, and the round trip to a host on the network: a line in the menu's Debug (line),
// and on the screen unless switched off there (kept: SHOWN_KEY; the owner wants them in play: 2026-11-29): on a
// desktop at the top right; on a touch screen the rate and the ping alone under ☰ (style.css)
const SHOWN_KEY = 'passau.perf';
const DETAIL_KEY = 'passau.perf.detail';

export interface PerfDetail {
  simMs: number;
  renderMs: number;
  uiMs: number;
  calls: number;
  /** the NPCs drawn */
  npcs: number;
  host?: HostStats | null;
  rxKbps?: number;
  rxNpcs?: number;
}

// (what the touch screen's narrow read-out leaves out)
const more = (s: string) => `<span class="more">${s}</span>`;
export class Perf {
  rects: Rect[] = [];
  private readonly box = el('div', '', '<div class="fps"></div><div class="detail" hidden></div>');
  private readonly fpsBox = $('.fps', this.box);
  private readonly detailBox = $('.detail', this.box);
  private n = 0;
  private t0 = 0;
  private detailOn = false;
  /** the frames a second last shown (0: none yet) */
  fps = 0;
  /** the round trip to the host, ms (null: none measured yet); null itself: no host, the page's own worker;
   * undefined: not known yet (the start menu) */
  ping: (() => number | null) | null | undefined;
  /** optional detailed profiler breakdown, sampled every ~500 ms when enabled */
  detail: (() => PerfDetail) | undefined;

  constructor(private readonly line: HTMLElement, toggle: HTMLInputElement, detailToggle: HTMLInputElement) {
    this.box.id = 'perf';
    let on = true;
    try {
      const kept = localStorage.getItem(SHOWN_KEY); if (kept !== null) on = kept === '1';
      this.detailOn = localStorage.getItem(DETAIL_KEY) === '1';
    } catch { /* storage blocked: as at first */ }
    const show = () => { toggle.checked = on; this.box.hidden = !on; };
    const showDetail = () => { detailToggle.checked = this.detailOn; this.detailBox.hidden = !this.detailOn; };
    show();
    showDetail();
    toggle.addEventListener('change', () => {
      on = toggle.checked;
      show();
      try { localStorage.setItem(SHOWN_KEY, on ? '1' : '0'); } catch { /* not remembered */ }
    });
    detailToggle.addEventListener('change', () => {
      this.detailOn = detailToggle.checked;
      showDetail();
      try { localStorage.setItem(DETAIL_KEY, this.detailOn ? '1' : '0'); } catch { /* not remembered */ }
    });
    const measure = () => { const r = this.box.getBoundingClientRect(); this.rects = [{ x0: r.left - 6, x1: r.right + 6, y0: r.top - 6, y1: r.bottom + 6 }]; };
    new ResizeObserver(measure).observe(this.box);
    addEventListener('resize', measure);
  }

  // triangles: everything drawn in the last frame, shadow maps included
  frame(now: number, hidden: boolean, triangles: number) {
    if (hidden) { this.n = 0; this.t0 = now; return; }
    this.n++;
    if (now - this.t0 < 500) return;
    if (this.t0) {
      this.fps = Math.round((this.n * 1000) / (now - this.t0));
      const ping = this.ping?.();
      this.fpsBox.innerHTML = `${this.fps} fps<span class="mark tris">${(triangles / 1e6).toFixed(1)} M triangles</span>`
        + (this.ping === undefined ? '' : `<span class="mark ping">${this.ping === null ? `alone${more(', no ping')}` : `${ping == null ? '–' : Math.round(ping)} ms${more(' ping')}`}</span>`);
      this.line.innerHTML = this.fpsBox.innerHTML;
      if (this.detailOn && this.detail) {
        const d = this.detail();
        const rows = [
          `cli  sim ${d.simMs.toFixed(1)}  ren ${d.renderMs.toFixed(1)}  ui ${d.uiMs.toFixed(1)} ms  calls ${d.calls}  npcs ${d.npcs}`,
        ];
        if (d.rxKbps !== undefined) rows.push(`net  rx ${d.rxKbps} kbps  npcs ${d.rxNpcs ?? 0}`);
        if (d.host) {
          const h = d.host;
          rows.push(`srv  tick ${h.tick.toFixed(1)} (max ${h.max.toFixed(1)})  npcs ${h.npcs.toFixed(1)}  traf ${h.traffic.toFixed(1)}  snap ${h.snap.toFixed(1)} ms  tx ${h.kbps} kbps  npcs ${h.actors}`);
        }
        this.detailBox.textContent = rows.join('\n');
      }
    }
    this.n = 0;
    this.t0 = now;
  }
}
