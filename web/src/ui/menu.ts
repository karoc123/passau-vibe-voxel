import { cleanName, NAME_MAX } from '../sim/player-name';
import { el } from '../util';

// The player's own settings (not the graphics: settings.ts), the Esc menu that holds them and the sections given it
// (the graphics, the day and the weather, ...), and the start menu.

/** the frame-rate caps offered (0: none, the display's own rate) */
const FPS_CAPS = [30, 60, 0] as const;
const PREFS_KEY = 'passau.player';
const START_KEY = 'passau.start';

export interface Prefs {
  /** the name the others see ('' none: their id on the map) */
  name: string;
  /** frames drawn per second at most (0: no cap) */
  fps: number;
}

/** what was set before (localStorage), else the defaults: 30 frames on a phone (its battery), 60 elsewhere */
export function loadPrefs(phone: boolean): Prefs {
  const p: Prefs = { name: '', fps: phone ? 30 : 60 };
  try {
    const s = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
    p.name = cleanName(s.name);
    if ((FPS_CAPS as readonly number[]).includes(s.fps as number)) p.fps = s.fps!;
  } catch { /* storage blocked or spoilt: the defaults */ }
  return p;
}

function savePrefs(p: Prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* not remembered */ }
}

// the name field and the cap's choice, both menus'; changed: a setting changed (already saved)
function settingsFields(p: Prefs, parent: HTMLElement, changed: (p: Prefs) => void) {
  const box = el('div', 'menu-settings', `<label>Name <input type="text" name="name" maxlength="${NAME_MAX * 2}"
    autocomplete="nickname" spellcheck="false" placeholder="optional, shown to the others"></label>
    <label>Frame rate <select name="fps">${FPS_CAPS.map((f) => `<option value="${f}">${f ? `${f} fps` : 'unlimited'}</option>`).join('')}</select></label>`, parent);
  const name = box.querySelector('input')!, fps = box.querySelector('select')!;
  const show = () => { name.value = p.name; fps.value = String(p.fps); };
  show();
  name.addEventListener('change', () => { p.name = cleanName(name.value); name.value = p.name; savePrefs(p); changed(p); });
  fps.addEventListener('change', () => { p.fps = Number(fps.value); savePrefs(p); changed(p); });
  return show;
}

// ------------------------------------------------------------------ full screen
type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const fsDoc = document as FsDoc, fsRoot = document.documentElement as FsEl;
// (Safari before 16.4 and iPadOS: the webkit names; the iPhone's Safari has neither for a page, only for a video)
const fsAble = () => !!(fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen) && (document.fullscreenEnabled ?? fsDoc.webkitFullscreenEnabled ?? false);
const fullscreen = () => !!(document.fullscreenElement ?? fsDoc.webkitFullscreenElement);
function toggleFullscreen() {
  try {
    if (fullscreen()) void (document.exitFullscreen?.() ?? fsDoc.webkitExitFullscreen?.());
    else if (fsRoot.requestFullscreen) void fsRoot.requestFullscreen().catch(() => {});
    else fsRoot.webkitRequestFullscreen?.();
  } catch { /* refused (not in a gesture): nothing changes */ }
}

// ------------------------------------------------------------------ the Esc menu
export interface MenuActions {
  /** the menu opened (paused: the game's keys off, the mouse let go) or closed */
  paused(on: boolean): void;
  /** Resume pressed (not Esc): mouse, the click that may take the mouse again */
  resumed(mouse: boolean): void;
  /** the entry Back to orbit mode is offered (not already in it) */
  canOrbit(): boolean;
  toOrbit(): void;
  /** a setting changed */
  changed(p: Prefs): void;
}

/** where a section goes: play (under a heading in the first tab, no tab of its own), or a tab among the game's (after
 * Play), the sandbox's (what is granted for trying things out, under its own heading) or the last ones */
type Part = 'play' | 'game' | 'sandbox' | 'last';

/** the menu Esc and the ☰ button open: Resume and a tab for each section beside (a wide screen) or over (a phone) the
 * one section shown, so no section lies screens below another. The first tab, Play, has the entries that close the
 * menu and run (entry), the player's settings and the sections given for it; the other tabs are given (section) */
export function makeMenu(prefs: Prefs, a: MenuActions) {
  const box = el('div', 'menu', '');
  box.id = 'menu';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Menu');
  const card = el('div', 'menu-card tabbed', '', box);
  const rail = el('div', 'menu-rail', '', card), body = el('div', 'menu-body', '', card);
  rail.setAttribute('role', 'tablist');
  // what an open menu shows anew: the entries' labels, which of them are offered
  const fresh: (() => void)[] = [];
  const button = (label: string | (() => string), run: (e: MouseEvent) => void, into: HTMLElement, shown?: () => boolean) => {
    const b = el('button', 'menu-entry', typeof label === 'string' ? label : '', into);
    b.type = 'button';
    b.addEventListener('click', run);
    if (typeof label !== 'string') fresh.push(() => { b.textContent = label(); });
    if (shown) fresh.push(() => { b.hidden = !shown(); });
    return b;
  };
  const resume = button('Resume', (e) => { close(); a.resumed(e.detail > 0 && !(e instanceof PointerEvent && e.pointerType !== 'mouse')); }, rail);
  resume.classList.add('resume');

  const tabs: { tab: HTMLButtonElement; panel: HTMLElement }[] = [];
  const pick = (tab: HTMLElement) => {
    for (const t of tabs) {
      t.tab.setAttribute('aria-selected', String(t.tab === tab));
      t.panel.hidden = t.tab !== tab;
    }
    body.scrollTop = 0;
  };
  /** a tab in the rail (into) and its panel: a mark beside its title */
  const tab = (title: string, into: HTMLElement) => {
    const t = el('button', 'menu-tab', `${title} <span class="mark"></span>`, into), panel = el('div', 'menu-panel', '', body);
    t.type = 'button';
    t.setAttribute('role', 'tab');
    panel.setAttribute('role', 'tabpanel');
    panel.hidden = tabs.length > 0;
    t.setAttribute('aria-selected', String(!tabs.length));
    t.addEventListener('click', () => pick(t));
    tabs.push({ tab: t, panel });
    return { panel, mark: t.querySelector<HTMLElement>('.mark')! };
  };
  const play = tab('Play', rail).panel;
  play.classList.add('menu-play');
  const parts = {} as Record<Exclude<Part, 'play'>, HTMLElement>;
  const part = (p: keyof typeof parts) => { parts[p] = el('div', `menu-part ${p}`, '', rail); };
  part('game');
  el('h3', 'menu-head', 'Sandbox', rail);
  part('sandbox');
  part('last');

  const actions = el('div', 'menu-section tiles', '', play), quick = el('div', 'menu-part', '', actions);
  /** a section: its body, and a mark beside its title */
  const section = (title: string, where: Part = 'game') => {
    if (where === 'play') {
      const b = el('div', 'menu-block wide', `<h3 class="menu-head">${title} <span class="mark"></span></h3>`, play);
      return { box: el('div', 'menu-section', '', b), mark: b.querySelector<HTMLElement>('.mark')! };
    }
    const t = tab(title, parts[where]);
    return { box: el('div', 'menu-section', '', t.panel), mark: t.mark };
  };
  /** an entry of Play that closes the menu and runs; label: fixed, or what it says when the menu opens; shown: offered
   * or not */
  const entry = (label: string | (() => string), run: () => void, shown?: () => boolean) => button(label, () => { close(); run(); }, quick, shown);
  button('Back to orbit mode', () => { close(); a.toOrbit(); }, actions, a.canOrbit);
  const fs = button('', () => { toggleFullscreen(); }, actions);
  button('Start menu', () => { location.assign(startUrl()); }, actions);
  const fsNote = el('div', 'menu-note', 'Full screen: not offered by this browser (on an iPhone, Safari has none for a page).', actions);
  const player = el('div', 'menu-block', '<h3 class="menu-head">Player</h3>', play);
  const showSettings = settingsFields(prefs, player, a.changed);

  const burger = el('button', '', '<span aria-hidden="true">☰</span>');
  burger.id = 'menu-button';
  burger.type = 'button';
  burger.setAttribute('aria-label', 'Menu');
  burger.addEventListener('click', () => (isOpen() ? close() : open()));

  const showFs = () => { fs.textContent = fullscreen() ? 'Leave full screen' : 'Full screen'; };
  document.addEventListener('fullscreenchange', showFs);
  document.addEventListener('webkitfullscreenchange', showFs);
  let openedAt = -Infinity;
  const isOpen = () => !box.hidden;
  function open() {
    if (isOpen()) return;
    openedAt = performance.now();
    for (const f of fresh) f();
    fs.hidden = !fsAble();
    fsNote.hidden = !fs.hidden;
    showFs();
    showSettings();
    box.hidden = false;
    // (at Play, from its top: whichever tab it closed on, the entries are what it opens for)
    pick(tabs[0].tab);
    if (document.pointerLockElement) document.exitPointerLock();
    a.paused(true);
    resume.focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen()) return;
    box.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
    a.paused(false);
  }
  // (bubbling: an open overlay closes first and stops the key, fullmap.ts; a field's Esc is the field's)
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.getElementById('start-menu')) return;
    const t = e.target as Element | null;
    if (!isOpen() && t?.closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    // (the browser's Esc that ended the mouse's lock opened it; the same key seen a moment after must not close it)
    if (!isOpen()) open(); else if (performance.now() - openedAt > 300) close();
  });
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  return { open, close, isOpen, section, entry, el: box };
}

// ------------------------------------------------------------------ the start menu
/** the page's URL without its choice of host (the start menu shows again) */
function startUrl() {
  const u = new URL(location.href);
  u.searchParams.delete('server');
  u.searchParams.delete('play');
  return u.href;
}

/** the start menu is skipped: a host named (?server=, bare: this machine's) or ?play (alone: the tools, a link) */
export const skipStart = (qs: URLSearchParams) => qs.has('server') || qs.has('play');

/** the server offered first: the one `./voxel start` built the page for (its host's port, VITE_HOST_PORT, on the
 * machine the page came from), else the last one chosen, else this machine's default; and whether it is chosen
 * (else alone) */
export function preselect(defaultPort: number): { server: string; chosen: boolean } {
  const port = import.meta.env.VITE_HOST_PORT as string | undefined;
  if (port) return { server: `ws://${location.hostname}:${port}`, chosen: true };
  try {
    const s = JSON.parse(localStorage.getItem(START_KEY) ?? 'null') as { server?: unknown; chosen?: unknown } | null;
    if (s && typeof s.server === 'string' && s.server) return { server: s.server, chosen: s.chosen === true };
  } catch { /* storage blocked: the default */ }
  return { server: `ws://${location.hostname}:${defaultPort}`, chosen: false };
}

/** the start menu over the city loading behind it: resolves to the server chosen, or null (alone); the name and the
 * frame cap may be set there too */
export function startMenu(prefs: Prefs, first: { server: string; chosen: boolean }, changed: (p: Prefs) => void): Promise<string | null> {
  const box = el('div', 'menu start-menu', '');
  box.id = 'start-menu';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Start');
  const card = el('div', 'menu-card', '<h2>Passau in voxels</h2>', box);
  const alone = el('button', 'menu-entry', 'Play alone', card);
  alone.type = 'button';
  const online = el('button', 'menu-entry', 'Play on the server', card);
  online.type = 'button';
  const addr = el('input', 'menu-addr', '', card);
  addr.type = 'text';
  addr.name = 'server';
  addr.spellcheck = false;
  addr.value = first.server;
  addr.setAttribute('aria-label', 'Server address');
  settingsFields(prefs, el('div', '', '', card), changed);
  const pick = first.chosen ? online : alone;
  pick.classList.add('preselected');
  pick.dataset.preselected = '1';
  pick.focus({ preventScroll: true });
  return new Promise((done) => {
    const go = (server: string | null) => {
      try { localStorage.setItem(START_KEY, JSON.stringify({ server: server ?? addr.value.trim(), chosen: server !== null })); } catch { /* not remembered */ }
      box.remove();
      done(server);
    };
    alone.addEventListener('click', () => go(null));
    online.addEventListener('click', () => { const s = addr.value.trim(); if (s) go(/^wss?:\/\//.test(s) ? s : `ws://${s}`); });
    addr.addEventListener('keydown', (e) => { if (e.key === 'Enter') online.click(); });
  });
}
