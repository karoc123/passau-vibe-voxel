import './touch.css';

// (touch.css shows them on a touch screen only, but Get in/out; there is no Fire button: the right thumb's taps and
// holds on the view fire, foot.ts)
function button(id: string, cls = '') {
  const b = Object.assign(document.createElement('button'), { id, type: 'button', className: cls });
  document.body.append(b);
  return b;
}

function roundButton(id: string, cls: string, glyph: string, label: string) {
  const b = button(id, cls);
  b.innerHTML = `<span aria-hidden="true">${glyph}</span>`;
  b.setAttribute('aria-label', label);
  return b;
}

/** Jump (Space), over the right thumb's look area */
export function makeJumpButton(jump: () => void) {
  const b = roundButton('jump-button', '', '⤒', 'Jump');
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });
  b.addEventListener('click', (e) => { if (e.detail === 0) jump(); }); // (the keyboard)
  return b;
}

/** the grappling hook (the right mouse button's; under the paraglider too), once over each thumb: fired by the one
 *  that is free, while the other walks or looks */
export function makeHookButtons(hook: () => void) {
  for (const id of ['hook-button', 'hook-button-left']) {
    const line = roundButton(id, 'hook-touch', '⚓', 'Grappling hook');
    // (pointerdown, not click: the hook goes where the view points now, not where it has turned to by the release)
    line.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); hook(); });
    line.addEventListener('click', (e) => { if (e.detail === 0) hook(); }); // (the keyboard)
  }
}

/** a button by the right thumb shown only while there is something for it to do (on a touch screen: touch.css) */
function situational(id: string, glyph: string, label: string, press: () => void) {
  const b = roundButton(id, 'thumb-touch', glyph, label);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); press(); });
  b.addEventListener('click', (e) => { if (e.detail === 0) press(); }); // (the keyboard)
  return {
    show(on: boolean, pressed?: boolean) {
      b.classList.toggle('on', on);
      if (pressed !== undefined && b.getAttribute('aria-pressed') !== String(pressed)) b.setAttribute('aria-pressed', String(pressed));
    },
  };
}

/** riding along: the seat's view or the chase view (V) */
export const makeViewButton = (press: () => void) => situational('view-button', '👁', 'Seat or chase view', press);

export const makeSignalButton = (press: () => void) => situational('signal-button', '◈', 'Blue lights and siren', press);

/** in a vehicle with more than one seat: to its next free seat (the C key's, nav/board.ts changeSeat); shown on a
 *  touch screen only while there is a seat to change to */
export function makeSeatButton(press: () => void) {
  const b = button('seat-button');
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); press(); });
  let shown: string | null = null;
  return {
    /** what it says; null: hidden */
    show(label: string | null) {
      if (label === shown) return;
      shown = label;
      b.classList.toggle('on', !!label);
      if (label) b.textContent = label;
    },
  };
}

/** near a vehicle on foot, or in one: get in or out; in the air on foot or under the paraglider: open it, fold it
 *  away (the E and X keys', as a button to tap or click; nav/board.ts) */
export function makeBoardButton(press: () => void) {
  const b = button('board-button');
  b.hidden = true;
  // (pointerdown, not click: on foot a touch elsewhere is a stick, and the press must not wait for its release)
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); press(); });
  b.addEventListener('click', (e) => { if (e.detail === 0) press(); }); // (the keyboard)
  let shown: string | null = null;
  return {
    /** what it says (given whether there is a keyboard to name E on); null: hidden */
    set(label: (key: boolean) => string | null) {
      const t = label(!matchMedia('(pointer: coarse)').matches);
      if (t === shown) return;
      shown = t;
      b.hidden = t === null;
      if (t !== null) b.textContent = t;
    },
  };
}

/** on foot: the weapon in hand reloaded (R), a bandage put on (B), shown only while each would do something */
export const makeReloadButton = (press: () => void) => situational('reload-button', '↻', 'Reload', press);
export const makeBandageButton = (press: () => void) => situational('bandage-button', '✚', 'Put on a bandage', press);
/** on foot: crouching on or off (C), pressed while crouching */
export const makeCrouchButton = (press: () => void) => situational('crouch-button', '⤓', 'Crouch', press);

/** on foot near a weapon whose slot holds another: it taken, the one in hand put down (G); what it says, null: hidden */
export function makeTakeButton(press: () => void) {
  const b = button('take-button');
  b.hidden = true;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); press(); });
  let shown: string | null = null;
  return {
    set(label: string | null) {
      if (label === shown) return;
      shown = label;
      b.hidden = label === null;
      if (label !== null) b.textContent = label;
    },
  };
}
