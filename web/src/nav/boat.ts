import type { Help } from '../ui/help';
import * as THREE from 'three';
import type { Meta } from '../core/meta';
import { clamp } from '../util';
import { findSpawn, NO_BOAT_INPUT, type BoatDrawn } from '../sim/craft/boat-motion';
import type { BoatInput } from '../sim/contract/inputs';
import type { CraftFamilies, CraftType } from '../sim/contract/ids';
import { CRAFT_TYPES, craftOf } from '../sim/crafts';
import { craftLook, craftShow } from '../view/crafts';
import type { CraftLook } from '../view/crafts/craft-look';
import type { Nav } from './nav';
import { CraftLink, lookTouch, type CraftContext, type CraftEnv, type CraftSpot, type PlayerCraft } from './craft';
import type { CraftView } from '../client/sim-client';
import { TouchSticks } from '../touch/sticks';
import { gameKey, gamepad, HeldKeys, inFocus, onFocusLoss, padAxis, PAUSED } from './input';
import { ChaseRig, clearShare, follow, followAngle, shake } from './chase-rig';
import { HoldButton, ModePanel } from './mode-panel';
import type { TileButton } from '../ui/garage';
import { downstream, nearestRiver } from '../sim/river';
import './boat.css';

// The boat mode: a speedboat of the player's own on the rivers, driven like the car (W/S throttle and reverse, A/D
// steer, Space drift, C to its gun, T unstick, Esc exit; the same touch stick and handbrake button; the gamepad as the car's). Put
// down on the water nearest the map's focus, facing downstream. The boat is a craft of the world sim's (CraftLink: its
// core, sim/craft/boat-motion.ts BoatCore, stepped on the world's clock with its collision), the local player in its
// pilot's seat; Here: the panel, the input, the chase camera. Out of
// focus its input is hands off (input.ts), as the car's. Left, the boat stays afloat where it is (board: back in).

const KEYS: ReadonlySet<string> = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space']);
const STEER_CURVE = 1.7; // the touch stick's steering: |x|^STEER_CURVE (as the car's)
const SPAWN_REACH = 48; // m round the river point nearest the focus searched for a spot the hull fits
const GIVE_UP_MS = 8000;
// the chase camera: behind and over the boat, looking at a point ahead of it, at least past behind its stern (a long
// hull's stern as far clear as a speedboat's); closer and lower behind a paddled one, so the paddler fills the picture
// and the banks it creeps along stay in it
const CHASE = { motor: { back: 9.5, past: 6.3, up: 3.4, ahead: 8 }, paddled: { back: 5.6, past: 0, up: 2.5, ahead: 5 } };
const INTRO_MS = 900;

type Phase = 'off' | 'finding' | 'on';
// every craft of the boat family, one button each (the first the default)
type Watercraft = { [K in CraftType]: CraftFamilies[K] extends 'boat' ? K : never }[CraftType];
const WATERCRAFT = CRAFT_TYPES.filter((t): t is Watercraft => craftOf(t).family === 'boat');
const name = (type: Watercraft) => craftShow(type).name;
// (a gun on one: its gunner's seat a press of C away)
const GUN = Object.fromEntries(WATERCRAFT.map((t) => [t, craftOf(t).seats.some((q) => q.mount)])) as Record<Watercraft, boolean>;
// (paddled: its controls' seat says so; the help speaks of paddling and of being carried over)
const PADDLED = Object.fromEntries(WATERCRAFT.map((t) => [t, !!craftOf(t).seats[0]?.place?.paddle])) as Record<Watercraft, boolean>;

export class BoatMode implements PlayerCraft {
  readonly id = 'boat';
  readonly view = 'own';
  readonly boards = WATERCRAFT;
  private readonly nav: Nav;
  private readonly target: THREE.Vector3;
  private readonly meta: Meta;
  private readonly env: CraftEnv;
  // the boat in the world sim while the player is in it (its client, its own collision)
  private readonly link: CraftLink<Watercraft>;
  private readonly models: Record<Watercraft, CraftLook<Watercraft>>;
  private readonly touch: TouchSticks;
  private readonly drift = new HoldButton('boat-drift-button', 'Drift', 'Drift (hold)');
  private readonly keys = new HeldKeys(KEYS);
  private readonly panel: ModePanel;
  private readonly actions: Record<Watercraft, TileButton>;
  private readonly speed: HTMLDivElement;
  private readonly rig: ChaseRig;
  private phase: Phase = 'off';
  private start: { x: number; z: number; h: number; t0: number } | null = null;
  private camYaw = 0;
  private camY = 0;
  private shakeUntil = 0;
  private shakeA = 0;
  private readonly look = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();

  constructor(ctx: CraftContext) {
    const { nav, camera, target, meta, host, canvas, env } = ctx;
    this.nav = nav; this.target = target; this.meta = meta; this.env = env;
    this.link = new CraftLink<Watercraft>(ctx, WATERCRAFT[0]);
    this.models = Object.fromEntries(WATERCRAFT.map((t) => [t, craftLook(t)])) as Record<Watercraft, CraftLook<Watercraft>>;
    for (const model of Object.values(this.models)) nav.actors.add(model.group);
    this.rig = new ChaseRig(camera, (p, d) => this.link.col?.sweep(p, d) ?? null);
    this.touch = new TouchSticks(canvas, lookTouch(nav));
    const P = this.panel = new ModePanel(host, 'boat', 'Drive a boat', ctx.offer);
    this.actions = Object.fromEntries(WATERCRAFT.map((t) => [t, P.button({ group: 'Water', name: name(t), id: t }, () => this.toggle(t))])) as Record<Watercraft, TileButton>;
    this.speed = P.line('speed');
    addEventListener('keydown', (e) => {
      if (this.phase === 'off' || !gameKey(e)) return;
      if (e.code === 'KeyT') { if (!e.repeat) this.reset(); }
      else if (!this.keys.press(e)) return;
      e.preventDefault();
    });
    onFocusLoss(() => this.touch.clear());
    this.draw();
  }

  private get craft() { return this.phase === 'on' ? this.link.craft : null; }

  get mouse() { return this.phase === 'on'; }
  get pose() { return this.craft?.core.pose ?? null; }
  get mapPose() { return this.pose; }

  // the panel's button: into the boat (from the map or a ride), or out of it
  private toggle(type: Watercraft) {
    if (this.phase !== 'off') this.nav.flyUp();
    else this.enter(undefined, type);
  }

  // into the boat at (x, z) heading h (tools), else on the water nearest the map's focus, facing downstream
  enter(at?: CraftSpot, type: Watercraft = WATERCRAFT[0]) {
    if (this.phase !== 'off' || !this.link.sim || !this.nav.enterCraft(this)) return false;
    this.link.open(type);
    this.start = at ? { x: at.x, z: at.z, h: at.h, t0: performance.now() } : null;
    this.phase = 'finding';
    this.panel.silence();
    this.draw();
    return true;
  }

  // into a boat left in the world, or from its gun (from: the gunner's shell)
  board(craft: CraftView, from?: PlayerCraft) {
    if (!(WATERCRAFT as readonly CraftType[]).includes(craft.type)) return false;
    if (this.phase !== 'off' || !this.link.sim || !this.nav.enterCraft(this, from)) return false;
    this.link.open(craft.type as Watercraft);
    this.link.board(craft.id);
    this.panel.silence();
    this.go(craft.core.pose.h, craft.core.pose.y);
    return true;
  }

  // (before the sim's update, main.ts: the input sent, what happened to it; the frame it is put down it is not in yet)
  update(_dt: number) {
    if (this.phase === 'finding') this.find();
    if (this.phase === 'on' && this.link.refused()) { this.panel.say('Someone else took that boat.', 2500); this.nav.flyUp(); }
    if (this.phase === 'on') {
      for (const ok of this.link.resets()) if (ok) this.panel.say('Back on open water', 900);
      this.link.input(inFocus() ? this.input() : NO_BOAT_INPUT);
    }
    const c = this.phase === 'on' ? this.link.frame() : null;
    if (c) {
      for (const e of this.link.events()) {
        if (e.kind === 'carried') { this.panel.say(e.rise > 0.5 ? 'Carried up over the weir' : e.rise < -0.5 ? 'Carried down past the weir' : 'Carried over', 1500); continue; }
        this.panel.say(e.speed > 5 ? 'Crash!' : 'Bump!', 600);
        this.shakeUntil = performance.now() + 450;
        this.shakeA = clamp(e.speed / 20, 0.08, 0.5);
      }
    }
    this.draw();
  }

  // (after the sim's update: the hull and the camera where the boat is drawn this frame)
  place(dt: number) {
    const c = this.phase === 'on' ? this.craft : null;
    if (!c) return;
    const d = c.core.drawn(this.link.alpha);
    this.models[this.link.type].draw(c, { dt, alpha: this.link.alpha, night: this.env.night(), now: performance.now() });
    this.chase(d, dt);
  }

  private find() {
    const now = performance.now(), col = this.link.col!;
    if (!this.start) {
      const river = this.env.river();
      if (!river) return;
      const f = this.target, at = nearestRiver(river, f.x, f.z) ?? { x: f.x, z: f.z };
      const eck = this.meta.views?.eck?.target;
      this.start = { ...at, h: downstream(river, at.x, at.z, eck && { x: eck[0], z: eck[2] }), t0: now };
    }
    const s = this.start, here = new THREE.Vector3(s.x, 0, s.z);
    col.prefetch(here, new THREE.Vector3());
    // (the 3 x 3 nodes round it in: what the search reaches)
    const N = this.meta.tiles.N;
    const ready = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every(([i, j]) => {
      const x = clamp(s.x + i * N, 0, this.meta.W - 1), z = clamp(s.z + j * N, 0, this.meta.D - 1);
      return col.surface(x, z) !== null;
    });
    if (!ready) {
      if (now - s.t0 > GIVE_UP_MS) { this.panel.say('No water found near here.', 2500); this.nav.flyUp(); }
      return;
    }
    const at = findSpawn(col, s.x, s.z, s.h, SPAWN_REACH, this.link.sim!.tuning.crafts[this.link.type].law);
    if (!at) { this.panel.say('No open water near here.', 2500); this.nav.flyUp(); return; }
    this.link.spawn(at);
    this.go(at.h, at.y);
  }

  // on board, heading h, the water at y
  private go(h: number, y: number) {
    this.camYaw = h;
    this.camY = y;
    this.phase = 'on';
    this.touch.setActive(true);
    this.keys.clear();
    this.rig.begin(INTRO_MS);
  }

  leave() {
    this.link.close();
    this.phase = 'off';
    this.models[this.link.type].hide();
    this.touch.setActive(false);
    this.keys.clear();
    this.drift.release();
    this.rig.end();
  }

  get help(): Help {
    const type = this.link.type, gun = GUN[type] ? ' · C: to the gun' : '';
    if (PADDLED[type]) return { id: type, keys: 'W/S paddle forward and back · A/D steer, on the spot too · Space sweep · paddle on into a weir or a bank to be carried over · T unstick · E get out',
      touch: "Left thumb: drag up to paddle, down to back-paddle, sideways to steer. Drag on the right to look round. Hold the right button for a sweep stroke. Keep paddling into a weir or a bank to be carried over to the water beyond." };
    return { id: type, keys: `W/S throttle and reverse · A/D steer · Space drift${gun} · T unstick · E get out`,
      touch: "Left thumb: drag up for throttle, down to reverse, sideways to steer. Drag on the right to look round. Hold the right button to drift. The menu's Back to a safe spot puts you back on open water." };
  }

  reset() {
    if (this.phase === 'on') this.link.reset();
  }

  private input(): BoatInput {
    const pressed = (...codes: string[]) => this.keys.any(...codes);
    const pad = gamepad(), stick = padAxis(pad?.axes[0]);
    const left = this.touch.axes('left');
    const pedal = left ? clamp(left.y, -1, 1) : 0;
    const sx = left ? clamp(left.x, -1, 1) : 0;
    const gas = Math.max(pressed('KeyW', 'ArrowUp'), pad?.buttons[7]?.value ?? 0, pedal);
    const back = Math.max(pressed('KeyS', 'ArrowDown'), pad?.buttons[6]?.value ?? 0, -pedal);
    return {
      throttle: clamp(gas - back, -1, 1),
      steer: clamp(pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft') + stick + Math.sign(sx) * Math.abs(sx) ** STEER_CURVE, -1, 1),
      drift: this.keys.has('Space') || !!pad?.buttons[0]?.pressed || this.drift.held,
    };
  }

  // behind the boat along a heading that follows its own with a lag (a turn shows it a little from the side), over the
  // water; pulled in where the collision meets something between the boat and the camera
  private chase(d: BoatDrawn, dt: number) {
    const m = this.craft!.core.motion, now = performance.now();
    this.camYaw = followAngle(this.camYaw, d.h, 3.2, dt);
    this.camY += (m.y - this.camY) * follow(3, dt);
    const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw), base = this.camY;
    const { back: BACK, past: PAST, up: UP, ahead: AHEAD } = PADDLED[this.link.type] ? CHASE.paddled : CHASE.motor;
    const eye = new THREE.Vector3(d.x, base + 1.6, d.z);
    const back = Math.max(BACK, m.cfg.length / 2 + PAST);
    const off = new THREE.Vector3(-fx * back, UP - 1.6, -fz * back);
    const pos = this.pos.copy(eye).addScaledVector(off, clearShare(this.link.col!.sweep(eye, off), off, 0.25, 0.4));
    if (now < this.shakeUntil) shake(pos, this.shakeA * (this.shakeUntil - now) / 450, now);
    const at = new THREE.Vector3(d.x + Math.sin(d.h) * AHEAD, base + 1.2, d.z + Math.cos(d.h) * AHEAD);
    const cam = this.rig.place(pos, this.rig.look(pos, at), 60 + 8 * clamp(Math.abs(m.speed) / m.cfg.vmax, 0, 1), dt, eye);
    // (the shadow fit and the fog read the target: as the ride's)
    this.target.copy(cam.position).addScaledVector(cam.getWorldDirection(this.look), 10);
  }

  private draw() {
    const on = this.phase === 'on', active = this.phase !== 'off', P = this.panel, note = P.saying;
    P.active = active;
    for (const type of WATERCRAFT) {
      const action = this.actions[type], here = active && this.link.type === type;
      action.el.hidden = active && !here;
      action.el.disabled = !here && (!this.nav.canStartCraft || !this.link.sim);
      ModePanel.text(action.name, here ? `Exit ${name(type).toLowerCase()}` : name(type));
    }
    P.details.hidden = !active && !note;
    this.speed.hidden = !on;
    ModePanel.text(P.status, this.phase === 'finding' ? 'Looking for water…' : on && !inFocus() ? PAUSED :
      on && this.craft?.core.motion.waiting ? 'Loading collision tiles…' : note);
    if (on && this.craft) ModePanel.text(this.speed, Math.round(Math.abs(this.craft.core.motion.kmh)) + ' km/h');
  }
}
