import type { Help } from '../ui/help';
import * as THREE from 'three';
import type { Meta } from '../core/meta';
import { clamp, el } from '../util';
import type { Nav } from './nav';
import { CraftLink, lookTouch, type CraftContext, type CraftEnv, type CraftSpot, type PlayerCraft } from './craft';
import type { CraftView } from '../client/sim-client';
import { planeNose, type PlaneCore, type PlaneDrawn } from '../sim/craft/plane-core';
import { collisionWorld, findRunwayStart, startsOnGround, type PlaneConfig } from '../sim/craft/plane-flight';
import type { CraftFamilies, CraftType } from '../sim/contract/ids';
import { CRAFT_TYPES, craftOf } from '../sim/crafts';
import { mountOf, mountPoint, SEATS } from '../sim/seats';
import type { Mount } from '../sim/seat-spec';
import { REACH, weaponById } from '../sim/weapons';
import { aimPoint } from './gunner';
import type { PlaneInput } from '../sim/contract/inputs';
import { craftLook, craftShow } from '../view/crafts';
import type { CraftHelp, CraftLook, PlaneChase } from '../view/crafts/craft-look';
import { TouchSticks } from '../touch/sticks';
import { gameKey, gamepad, HeldKeys, inFocus, onFocusLoss, padAxis, PAUSED } from './input';
import { ChaseRig, clearShare, follow, followAngle, shake } from './chase-rig';
import { ModePanel } from './mode-panel';
import type { TileButton } from '../ui/garage';
import { nearestRiver, waterTop } from '../sim/river';
import './plane.css';

// The plane mode: the glue round the world sim's plane (CraftLink of the plane family: its core,
// sim/craft/plane-core.ts round plane-flight.ts, stepped on the world's clock with its collision; the local player its
// pilot): the panel, the input (keyboard, touch, gamepad), the chase camera, the model, the crash's tint and shake. A
// button for each aircraft of the family: in the air where the camera is (one whose takeoff roll is short, on its
// wheels on the ground under the view), the first also afloat on the river nearest the view. An aerobatic one's stick rolls and pitches it and the
// chase camera rolls with it through loops; one with a gun fixed in its nose is aimed by flying it (the gunsight's
// dot where the nose points at the gun's range; the left mouse button, the gamepad's A or the touch button fires).
// Entered from orbit only.
//
// Keys: A/D turn, W/S nose down/up (flight convention; "Invert pitch" swaps), Space or R throttle up, Shift or F down
// (held, gradual; as the helicopters' Space climbs and Shift descends; not Ctrl: Ctrl+W would close the tab), T back to the last safe point, Esc exit (nav.ts). Touch: the
// left thumb is a stick (sideways turn, up nose down), the throttle a slider on the right that stays where it is left,
// Gamepad (standard mapping): left stick turn and pitch, RT/LT (or the right stick up/down)
// move the throttle. Out of focus its input is hands off: the stick let go, the lever where it is (input.ts).

const KEYS: ReadonlySet<string> = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ShiftLeft', 'ShiftRight', 'KeyR', 'KeyF', 'Space']);
const THROTTLE_RATE = 0.5; // /s the lever moves while a key is held (0 to full in 2 s)
const INVERT_KEY = 'plane-invert-v1';
const ENTER_MS = 600;
const CRASH_TINT_MS = 1200;
const Z = new THREE.Vector3(0, 0, 1);

// the aircraft: every craft of the plane family, its flight's numbers (plane-flight.ts, the same on a server) and what
// only the viewer needs (its look's package)
type AircraftId = { [K in CraftType]: CraftFamilies[K] extends 'plane' ? K : never }[CraftType];
type Look = CraftLook<AircraftId>;
interface Aircraft { id: AircraftId; cfg: PlaneConfig; name: string; model: () => Look; chase: PlaneChase; help: CraftHelp }
const PLANES = CRAFT_TYPES.filter((t): t is AircraftId => craftOf(t).family === 'plane');
const AIRCRAFT = Object.fromEntries(PLANES.map((id): [AircraftId, Aircraft] => {
  const show = craftShow(id);
  return [id, { id, cfg: craftOf(id).tuning.law, name: show.name, model: () => craftLook(id), chase: show.chase, help: show.help }];
})) as Record<AircraftId, Aircraft>;
// the first in the panel: in the air where the camera is, or afloat on the river nearest the view
const FIRST = PLANES[0];
// started from the menu in the air where the camera is, not on the ground under the view: too long a run to lift off
// (owner 2026-12-04)
const AIR_START: readonly AircraftId[] = ['bomberPlane'];

const readInvert = () => { try { return localStorage.getItem(INVERT_KEY) === '1'; } catch { return false; } };

export class PlaneMode implements PlayerCraft {
  readonly id = 'plane';
  readonly view = 'own';
  readonly boards = PLANES;
  private readonly nav: Nav;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly target: THREE.Vector3;
  private readonly meta: Meta;
  private readonly env: CraftEnv;
  private type: Aircraft = AIRCRAFT.floatplane;
  // per aircraft (made when first flown): its model
  private readonly made = new Map<Aircraft, Look>();
  private model!: Look;
  // the plane in the world sim while the player flies it (its client, its own collision)
  private readonly link: CraftLink<AircraftId>;
  // the chase camera to be set from the plane once the sim has put it down
  private aim = false;
  private readonly touch: TouchSticks;
  private readonly keys = new HeldKeys(KEYS);
  private readonly panel: ModePanel;
  private readonly enterButton: TileButton;
  private readonly enterWater: TileButton;
  // (the other aircraft's)
  private readonly enterOthers: TileButton[];
  // the combat plane's gun: its mount, the trigger held (the mouse's, the touch button's), the gunsight's dot and the
  // touch button
  private gun: Mount | null = null;
  /** flying: the mouse taken (Nav); with a gun its left button fires */
  get mouse() { return this.phase === 'flying'; }
  private trigger = false;
  private readonly sight = el('div', 'plane-sight');
  private readonly fireButton = el('button', 'plane-fire', 'Fire');
  private readonly telemetry: HTMLDivElement;
  private readonly invertBox: HTMLInputElement;
  private readonly rig: ChaseRig;
  private readonly tint = el('div', 'fpv-impact-tint plane-tint');
  private readonly slider = el('div', '', '<div class="fill"></div><div class="knob"></div><span class="val"></span>');
  private throttle = 0.6;
  private invert = readInvert();
  private phase: 'off' | 'loading' | 'flying' = 'off';
  private start: { x: number; z: number; y: number; heading: number; water: boolean; ground: boolean; at: number } | null = null;
  private crashAt = -1e9;
  private readonly cam = { yaw: 0, pitch: 0, fwd: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) };
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly v4 = new THREE.Vector3();
  private readonly pivot = new THREE.Vector3();
  private readonly bank = new THREE.Quaternion();
  private nextPanel = 0;

  constructor(ctx: CraftContext) {
    const { nav, camera, target, meta, host, canvas, env, offer } = ctx;
    this.nav = nav; this.camera = camera; this.target = target; this.meta = meta; this.env = env;
    this.link = new CraftLink<AircraftId>(ctx, FIRST);
    const P = this.panel = new ModePanel(host, 'plane', 'Plane', offer);
    const first = AIRCRAFT[FIRST];
    this.enterButton = P.button({ group: 'Air', name: first.name, id: FIRST }, () => this.toggle(false, first));
    this.enterWater = P.button({ group: 'Air', name: `${first.name} on the river`, id: FIRST }, () => this.toggle(true, first));
    this.enterOthers = PLANES.slice(1).map((id) => P.button({ group: 'Air', name: AIRCRAFT[id].name, id }, () => this.toggle(false, AIRCRAFT[id], AIR_START.includes(id))));
    this.telemetry = P.line('telemetry');
    this.rig = new ChaseRig(camera, (p, d) => this.link.col?.sweep(p, d) ?? null);
    this.use(first);
    const label = el('label', 'plane-invert', '<input type="checkbox"> Invert pitch', P.details);
    this.invertBox = label.querySelector('input')!;
    this.invertBox.checked = this.invert;
    this.invertBox.addEventListener('change', () => {
      this.invert = this.invertBox.checked;
      try { localStorage.setItem(INVERT_KEY, this.invert ? '1' : '0'); } catch { /* not remembered */ }
      this.invertBox.blur();
    });
    this.tint.setAttribute('aria-hidden', 'true');
    this.sight.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('mousedown', (e) => { if (this.gun && this.phase === 'flying' && e.button === 0) this.trigger = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.trigger = false; });
    const fb = this.fireButton;
    fb.addEventListener('pointerdown', (e) => { e.preventDefault(); fb.setPointerCapture(e.pointerId); this.trigger = true; });
    for (const end of ['pointerup', 'pointercancel'] as const) fb.addEventListener(end, () => { this.trigger = false; });
    fb.addEventListener('contextmenu', (e) => e.preventDefault());
    // the throttle slider (touch): where the finger is on it, the lever is; it stays when let go
    const sl = this.slider;
    sl.id = 'plane-throttle';
    sl.setAttribute('role', 'slider');
    sl.setAttribute('aria-label', 'Throttle');
    const setFrom = (e: PointerEvent) => {
      const r = sl.getBoundingClientRect();
      this.throttle = clamp((r.bottom - 12 - e.clientY) / (r.height - 24), 0, 1);
    };
    sl.addEventListener('pointerdown', (e) => { e.preventDefault(); sl.setPointerCapture(e.pointerId); setFrom(e); });
    sl.addEventListener('pointermove', (e) => { if (sl.hasPointerCapture(e.pointerId)) setFrom(e); });
    sl.addEventListener('contextmenu', (e) => e.preventDefault());
    this.touch = new TouchSticks(canvas, lookTouch(nav));
    addEventListener('keydown', (e) => {
      if (this.phase === 'off' || !gameKey(e)) return;
      if (e.code === 'KeyT') { if (!e.repeat) this.reset(); }
      else if (!this.keys.press(e)) return;
      e.preventDefault();
    });
    onFocusLoss(() => { this.touch.clear(); this.trigger = false; });
    this.draw();
  }

  // the aircraft flown from now on (not while one flies)
  private use(type: Aircraft) {
    let m = this.made.get(type);
    if (!m) {
      m = type.model();
      this.nav.actors.add(m.group);
      this.made.set(type, m);
    }
    this.type = type;
    this.model = m;
    this.gun = mountOf(SEATS.craft[type.id], { role: 'pilot', index: 0 });
    this.trigger = false;
  }

  get help(): Help { const [keys, touch] = this.type.help; return { id: this.type.id, keys, touch: `${touch} Drag on the right to look round.` }; }

  // ------------------------------------------------------------------ entering and leaving
  // into the floatplane at a spot (tools), else in the air where the camera is
  enter(at?: CraftSpot) {
    if (this.phase !== 'off') return false;
    if (at) return this.startAt(at);
    this.toggle(false, AIRCRAFT.floatplane);
    return this.phase !== 'off';
  }

  // the panel's buttons: in (on the river nearest the view, or in the air where the camera is; one on wheels on the
  // ground under the view unless air), or out
  private toggle(water: boolean, type: Aircraft, air = false) {
    if (this.phase !== 'off') { this.nav.flyUp(); return; }
    const pos = this.camera.position, look = this.target.clone().sub(pos);
    let x = pos.x, z = pos.z, heading = Math.atan2(look.x, look.z);
    // (one on wheels starts on the ground under the view)
    if (startsOnGround(type.cfg) && !air) ({ x, z } = this.target);
    if (water) {
      const r = nearestRiver(this.env.river() ?? [], this.target.x, this.target.z);
      if (!r) { this.panel.say('No river near the view', 2500); return; }
      ({ x, z } = r);
    }
    this.startAt({ x, z, y: pos.y, h: heading, water, air, type: type.id });
  }

  private startAt(s: { x: number; y?: number; z: number; h?: number; water?: boolean; air?: boolean; type?: AircraftId }) {
    if (this.phase === 'off') {
      if (!this.link.sim || !this.nav.enterCraft(this)) return false;
      const id = s.type ?? FIRST;
      this.use(AIRCRAFT[id]);
      this.link.open(id);
      this.rig.begin(ENTER_MS);
    }
    // (clear of the map's wall: ~5 s of flight at the start's speed)
    const c = this.type.cfg, ground = startsOnGround(c) && !s.air, m = c.EDGE + (ground ? 5 : Math.max(230, 5 * c.RESPAWN_SPEED));
    this.start = { x: clamp(s.x, m, this.meta.W - m), z: clamp(s.z, m, this.meta.D - m), y: s.y ?? 200, heading: s.h ?? 0, water: !!s.water && c.WATER_SPEED > 0, ground, at: performance.now() };
    if (s.water) { this.start.x = s.x; this.start.z = s.z; }
    this.phase = 'loading';
    this.keys.clear();
    this.touch.setActive(true);
    this.panel.silence();
    this.draw();
    return true;
  }

  // once the start's collision tiles are in: in the air, clear over the highest column round it; on the water, at the
  // open water nearest the river cell, facing along the longest open stretch
  private prepare() {
    const s = this.start!, col = this.link.col!;
    col.prefetch(this.v3.set(s.x, 0, s.z), this.v4.set(0, 0, 0));
    if (s.water) {
      const found = this.openWater(s.x, s.z);
      if (found === null) return;
      if (!found) { this.panel.say('No open water here: starting in the air', 3000); s.water = false; return; }
      this.link.put({ x: found.x, y: found.water + this.type.cfg.FLOAT_H, z: found.z, h: found.heading, water: true });
      this.throttle = 0;
    } else if (s.ground) {
      const t = this.link.sim!.tuning.crafts[this.type.id].law;
      const found = findRunwayStart(collisionWorld(col, this.meta.H), s.x, s.z, s.heading, t);
      if (found === null && performance.now() - s.at < 8000) return;
      if (!found) { this.panel.say('No clear ground near the view', 2500); this.nav.flyUp(); return; }
      this.link.put({ x: found.x, y: found.y, z: found.z, h: found.heading, ground: true });
      this.throttle = 0;
    } else {
      let top = 0;
      for (const dx of [-60, 0, 60]) for (const dz of [-60, 0, 60]) {
        const su = col.surface(s.x + dx, s.z + dz);
        if (!su) return;
        top = Math.max(top, su.top);
      }
      const c = this.type.cfg;
      this.link.put({ x: s.x, y: clamp(s.y, top + c.RESPAWN_AGL, top + 300), z: s.z, h: s.heading, speed: c.RESPAWN_SPEED });
      this.throttle = c.RESPAWN_THROTTLE;
    }
    // (the engine put at the lever by the core: idle afloat, RESPAWN_THROTTLE in the air; the camera set from the plane
    // the first frame it is in: fly)
    this.aim = true;
    this.phase = 'flying';
  }

  // the plane, once the sim has put it down
  private get craft() { return this.phase === 'flying' ? this.link.craft : null; }

  get mapPose() {
    return this.craft?.core.pose ?? null;
  }

  // into a plane left in the world (afloat, landed, or gliding down with its lever back)
  board(craft: CraftView, from?: PlayerCraft) {
    const type = craft.type;
    if (this.phase !== 'off' || !(PLANES as readonly CraftType[]).includes(type) || !this.link.sim || !this.nav.enterCraft(this, from)) return false;
    this.use(AIRCRAFT[type as AircraftId]);
    this.link.open(type as AircraftId);
    this.link.board(craft.id);
    this.rig.begin(ENTER_MS);
    // (the lever where the engine is)
    this.throttle = (craft.core as PlaneCore).flight.engine;
    this.aim = true;
    this.phase = 'flying';
    this.keys.clear();
    this.touch.setActive(true);
    this.panel.silence();
    this.draw();
    return true;
  }

  // open water within ~100 m of (x, z): the water column with the longest straight water run through it (8
  // directions, up to 300 m); null: tiles not in yet; false: none
  private openWater(x: number, z: number) {
    const col = this.link.col!;
    let best: { x: number; z: number; water: number; heading: number; run: number } | null = null;
    for (let r = 0; r <= 100; r += 20) for (let a = 0; a < (r ? 12 : 1); a++) {
      const px = x + r * Math.cos(a * Math.PI / 6), pz = z + r * Math.sin(a * Math.PI / 6);
      const w = waterTop(col, px, pz);
      if (w === null) return null;
      if (w < 0) continue;
      for (let k = 0; k < 8; k++) {
        const h = k * Math.PI / 4, sx = Math.sin(h), sz = Math.cos(h);
        let run = 0;
        for (; run < 300; run += 6) { const q = waterTop(col, px + sx * run, pz + sz * run); if (q === null || q < 0) break; }
        // (the side to side room as well: a long narrow channel is no runway)
        let side = 0;
        for (; side < 60; side += 6) { const q = waterTop(col, px + sz * side, pz - sx * side), q2 = waterTop(col, px - sz * side, pz + sx * side); if (q === null || q < 0 || q2 === null || q2 < 0) break; }
        const score = run + 2 * side;
        if (!best || score > best.run) best = { x: px, z: pz, water: w, heading: h, run: score };
      }
    }
    return best;
  }

  reset() {
    if (this.phase !== 'flying') return;
    this.link.reset();
  }

  leave() {
    this.link.close();
    this.phase = 'off';
    this.start = null;
    this.keys.clear();
    this.touch.setActive(false);
    this.model.hide();
    this.rig.end();
    this.trigger = false;
  }

  // ------------------------------------------------------------------ every frame
  update(dt: number) {
    const active = this.phase !== 'off';
    if (active) {
      if (this.phase === 'loading') this.prepare();
      if (this.phase === 'flying') this.fly(dt);
    }
    const now = performance.now();
    if (now >= this.nextPanel) { this.nextPanel = now + 100; this.draw(); }
    const k = (now - this.crashAt) / CRASH_TINT_MS;
    this.tint.style.opacity = active && k < 1 ? String(0.7 * (1 - k)) : '0';
    document.body.classList.toggle('plane-gun', active && !!this.gun);
    if (!active || !this.gun) this.sight.style.visibility = 'hidden';
  }

  // (before the sim's update, main.ts: the input sent, what happened to it)
  private fly(dt: number) {
    const now = performance.now();
    if (this.link.refused()) { this.panel.say('Someone else took that plane.', 2500); this.nav.flyUp(); return; }
    this.link.input(inFocus() ? this.input(dt) : { turn: 0, pitch: 0, throttle: this.throttle });
    this.link.resets();
    const c = this.link.frame();
    if (!c) return;
    const core = c.core, f = core.flight;
    if (this.aim) {
      this.aim = false;
      this.cam.yaw = f.heading;
      this.cam.pitch = 0;
      f.attitude(this.cam.fwd, this.cam.up);
    }
    for (const e of this.link.events()) {
      if (e.type === 'crash') {
        this.crashAt = now;
        this.panel.say(e.what === 'water' ? `Splash! (${e.kmh} km/h)` : `Crash! (${e.what}, ${e.kmh} km/h)`, 4000);
      } else if (e.type === 'respawn') { this.throttle = e.throttle; }
      else if (e.type === 'skim') this.panel.say('Careful!', 1500);
      else if (e.type === 'touchdown') this.panel.say('On the water', 2000);
      else if (e.type === 'groundTouchdown') this.panel.say('On the ground', 2000);
      else if (e.type === 'takeoff') this.panel.say('Airborne', 1500);
      else if (e.type === 'bump') this.panel.say('Bump', 1200);
      else if (e.type === 'winch') this.panel.say('On the winch', 2000);
      // (the lever back with the cable: pushed up again at the stand, it hooks on again)
      else if (e.type === 'release') { this.throttle = 0; this.panel.say('Cable released: circle where the air rises', 3000); }
    }
  }

  // (after the sim's update: the model and the chase camera where the plane is drawn this frame)
  place(dt: number) {
    const c = this.phase === 'flying' ? this.link.craft : null;
    if (!c) return;
    const now = performance.now(), d = c.core.drawn(this.link.alpha);
    this.model.draw(c, { dt, alpha: this.link.alpha, night: this.env.night(), now });
    this.fwd.copy(d.fwd);
    this.up.copy(d.up);
    this.chase(d, dt, now);
    this.shoot(d, dt);
  }

  // the combat plane's gun: aimed where the nose points as drawn, the point the page sees there sent with each shot
  // (the host aims at it from the mount where it has the plane); the gunsight's dot on that line at the MG's range
  private shoot(d: PlaneDrawn, dt: number) {
    const m = this.gun, w = m && weaponById(m.weapon), sim = this.link.sim, nav = this.nav;
    if (!m || !w || !sim) return;
    const nose = planeNose(d), { h, pitch } = nose, f = d.fwd;
    const from = mountPoint(m, nose);
    const air = this.craft?.core.flight.state === 'air';
    nav.arms.update(dt, sim, h, pitch, this.camera, air && inFocus() && (this.trigger || !!gamepad()?.buttons[0]?.pressed),
      { weapon: w.id, from, to: () => aimPoint(sim, nav.world, from, f), flash: this.model.fired });
    const s = this.v4.set(from.x, from.y, from.z).addScaledVector(this.v3.set(f.x, f.y, f.z), REACH);
    this.camera.updateMatrixWorld();
    s.project(this.camera);
    const on = air && s.z < 1;
    this.sight.style.visibility = on ? 'visible' : 'hidden';
    if (on) this.sight.style.transform = `translate(${((s.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - s.y) / 2 * innerHeight).toFixed(1)}px)`;
  }

  private input(dt: number): PlaneInput {
    const has = (...codes: string[]) => this.keys.any(...codes) > 0;
    const pad = gamepad(), dz = padAxis;
    // the throttle lever: keys and triggers move it, the slider sets it (pointer handlers)
    let lever = (has('Space', 'KeyR') ? 1 : 0) - (has('ShiftLeft', 'ShiftRight', 'KeyF') ? 1 : 0);
    if (pad) lever += (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0) - dz(pad.axes[3]);
    this.throttle = clamp(this.throttle + clamp(lever, -1, 1) * THROTTLE_RATE * dt, 0, 1);
    // stick: flight convention, stick back (S, down, the touch stick pulled down, the pad's stick back) = nose up
    let turn = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0);
    let back = (has('KeyS', 'ArrowDown') ? 1 : 0) - (has('KeyW', 'ArrowUp') ? 1 : 0);
    const s = this.touch.axes('left');
    if (s) {
      const x = clamp(s.x, -1, 1), y = clamp(s.y, -1, 1);
      turn += Math.sign(x) * Math.abs(x) ** 1.5;
      back -= Math.sign(y) * Math.abs(y) ** 1.3;
    }
    if (pad) { turn += dz(pad.axes[0]); back += dz(pad.axes[1]); }
    const pitch = clamp(back, -1, 1) * (this.invert ? -1 : 1);
    return { turn: clamp(turn, -1, 1), pitch, throttle: this.throttle };
  }

  // the chase camera: behind and over the plane. The floatplane's along a heading and pitch that follow its own with a
  // lag, rolled by a quarter of its bank; the jet's along its nose and its up, both lagged (it rolls with the jet,
  // through loops and inverted). Kept clear of what the collision holds; the field of view by speed; shaken by a crash
  private chase(d: PlaneDrawn, dt: number, now: number) {
    const core = this.craft!.core, collision = this.link.col!, f = core.flight, c = this.cam, ch = this.type.chase, aero = this.type.cfg.AEROBATIC;
    let fwd: THREE.Vector3, off: THREE.Vector3;
    if (aero) {
      c.fwd.lerp(this.fwd, follow(ch.lag, dt)).normalize();
      c.up.lerp(this.up, follow(ch.rollLag, dt));
      c.up.addScaledVector(c.fwd, -c.up.dot(c.fwd)).normalize();
      c.yaw = Math.atan2(c.fwd.x, c.fwd.z);
      fwd = this.v3.copy(c.fwd);
      off = this.v4.copy(fwd).multiplyScalar(-ch.back).addScaledVector(c.up, ch.up);
    } else {
      c.yaw = followAngle(c.yaw, d.heading, ch.lag, dt);
      c.pitch += (d.gamma * 0.7 - c.pitch) * follow(ch.rollLag, dt);
      fwd = this.v3.set(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch));
      off = this.v4.copy(fwd).multiplyScalar(-ch.back);
      off.y += ch.up;
    }
    const hit = f.state !== 'crashed' ? collision.sweep(d.p, off) : 'loading';
    const want = off.multiplyScalar(clearShare(hit, off, 0.15, 0.5)).add(d.p);
    const look = fwd.multiplyScalar(ch.look).add(d.p);
    const crash = (now - this.crashAt) / CRASH_TINT_MS;
    if (crash < 1) shake(want, 0.8 * (1 - crash) ** 2, now);
    const up = this.camera.up.copy(aero ? c.up : THREE.Object3D.DEFAULT_UP);
    const q = this.rig.look(want, look, up);
    if (!aero) q.multiply(this.bank.setFromAxisAngle(Z, -d.bank * 0.25));
    // (from where the map camera was to the chase pose over the entry)
    this.rig.place(want, q, ch.fov(f.v), dt, this.pivot.set(d.p.x, d.p.y, d.p.z));
    // (the shadows' fit and the fog read the target: ahead of the plane)
    this.target.copy(d.p).addScaledVector(this.v3.set(Math.sin(c.yaw), 0, Math.cos(c.yaw)), aero ? 200 : 150);
  }

  // ------------------------------------------------------------------ the panel
  private draw() {
    const c = this.craft, f = c?.core.flight, active = this.phase !== 'off', on = active && this.phase === 'flying' && !!f, P = this.panel;
    P.active = active;
    P.details.hidden = !active;
    ModePanel.text(this.enterButton.name, active ? `Exit ${this.type.name.toLowerCase()}` : AIRCRAFT[FIRST].name);
    const canStart = this.nav.canStartCraft && !!this.link.sim;
    this.enterButton.el.disabled = !active && !canStart;
    this.enterWater.el.hidden = active;
    for (const b of this.enterOthers) { b.el.hidden = active; b.el.disabled = !canStart; }
    this.enterWater.el.disabled = !canStart || !this.env.river()?.length;
    const pct = Math.round(this.throttle * 100);
    (this.slider.querySelector('.fill') as HTMLElement).style.height = `${pct}%`;
    (this.slider.querySelector('.knob') as HTMLElement).style.bottom = `calc(${this.throttle} * (100% - 24px))`;
    this.slider.querySelector('.val')!.textContent = `${pct}%`;
    this.slider.setAttribute('aria-valuenow', String(pct));
    const msg = on && f!.state === 'crashed' ? P.last : P.saying ||
      (this.phase === 'loading' ? 'Loading collision tiles near the start…' :
      !on || !f ? '' :
      !inFocus() ? PAUSED :
      f.waiting ? 'Waiting for the next collision tile…' :
      f.stalled ? (f.cfg.THRUST ? 'Stall! Nose down or more throttle' : 'Stall! Nose down') :
      f.atEdge ? 'Map edge: turn back' :
      f.cfg.WINCH && f.state === 'ground' && f.v < 0.5 && !f.tow ? 'At the stand: hold Space to be winched up' : '');
    ModePanel.text(P.status, msg);
    if (!on || !f || !c) { this.telemetry.textContent = ''; return; }
    const su = this.link.col?.surface(f.p.x, f.p.z);
    const where = f.state === 'water' ? 'on the water' : f.state === 'ground' ? 'on the ground' : su ? `${Math.round(f.p.y - f.cfg.RADIUS - su.ground)} m AGL` : `${Math.round(f.p.y)} m`;
    const g = f.cfg.AEROBATIC && f.state === 'air' ? ` · ${f.load.toFixed(1)} g` : '';
    // (no engine: the climb or sink the variometer shows, the air's with the glide's, instead of the lever)
    const climb = f.v * Math.sin(f.gamma) + f.air;
    const lever = f.cfg.SOARS ? (f.tow ? ' · on the winch' : f.state === 'air' ? ` · ${climb >= 0 ? 'climb +' : 'sink '}${Math.abs(climb).toFixed(1)} m/s` : '') : ` · throttle ${pct}%`;
    ModePanel.text(this.telemetry, `${Math.round(f.v * 3.6)} km/h · ${where}${g}${lever}`);
  }
}
