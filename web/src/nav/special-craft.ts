import type { Help } from '../ui/help';
import * as THREE from 'three';
import { clamp } from '../core/num';
import { el } from '../util';
import type { Mount } from '../sim/seat-spec';
import { ChaseRig, clearShare, followAngle } from './chase-rig';
import { aloft, CraftLink, lookTouch, type CraftContext, type CraftSpot, type PlayerCraft } from './craft';
import type { CraftView } from '../client/sim-client';
import { canopyFits, craftWorld, SPAWN_HEIGHT } from '../sim/craft/craft-collision';
import { GLIDER_HEIGHT, hoverAircraft, liftControl, type CraftKind } from '../sim/craft/craft-motion';
import { CRAFT_TYPES, craftOf } from '../sim/crafts';
import { craftLook, craftShow } from '../view/crafts';
import type { CraftInput } from '../sim/contract/inputs';
import { NO_CRAFT_INPUT } from '../sim/craft/special-core';
import type { Bucket } from '../sim/craft/bucket';
import type { Vec3 } from '../core/vec';
import { gameKey, gamepad, HeldKeys, inFocus, onFocusLoss, padAxis, PAUSED } from './input';
import { ModePanel } from './mode-panel';
import type { TileButton } from '../ui/garage';
import { TouchSticks } from '../touch/sticks';
import './special-craft.css';
import { HOOK, hookAim, holdAt, type HookHold } from '../sim/hook';

// The helicopters, the hovercraft and the paraglider: crafts of the world sim's (CraftLink: their core,
// sim/craft/special-core.ts, stepped on the world's clock with its collision), the local player in the pilot's seat.
// Here: the panel, the input, the chase camera. Out of focus the input is hands off (input.ts). Left, the
// helicopter and the hovercraft stay in the world (board: back in); the paraglider, once landed or left, goes. A
// paraglider the host placed on high ground is boarded as they are: the host launches it over its drop.

const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyZ', 'KeyV', 'KeyG']);
const DOWN = 10;
// ms the touch Jump holds Space down for (one step on the feet is enough for the jump)
const JUMP_MS = 150;
// the skateboard's tricks as its motion numbers them, as the status names them
const TRICKS = ['', 'Grind', 'Slide', 'Manual'];

class SpecialCraft implements PlayerCraft {
  readonly view = 'own';
  readonly boards: readonly CraftKind[];
  private readonly panel: ModePanel;
  private readonly action: TileButton;
  private readonly telemetry: HTMLDivElement;
  // the skateboard's trick under way and since when (ms): its seconds counted up beside the speed
  private trick = { kind: 0, since: 0 };
  private readonly model;
  private readonly rig: ChaseRig;
  private readonly touch: TouchSticks;
  // the craft in the world sim while the player is in it (its client, its own collision)
  protected readonly link: CraftLink<CraftKind>;
  private readonly keys = new HeldKeys(KEYS);
  // the pilot's own mount (the fire helicopter's bucket release), its trigger held (the left button's, the touch
  // button's; G), the touch button
  private readonly gun: Mount | null;
  private trigger = false;
  private readonly pos = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  protected get on() { return this.phase === 'on'; }
  private phase: 'off' | 'finding' | 'on' | 'landing' = 'off';
  private start: (CraftSpot & { deadline: number }) | null = null;
  private camYaw = 0;
  // until when (performance.now) the touch Jump holds the lift up, and in how many more inputs sent at the least (a
  // slow frame let a moment's press fall between two)
  private jumpUntil = 0;
  private jumpSends = 0;
  /** the point the grappling hook holds (the paraglider's), sent with the input while the wing is reeled there */
  protected hook: { x: number; y: number; z: number } | null = null;
  /** the vehicle that point is on and where (null: the voxels): the point follows it */
  protected hold: HookHold | null = null;

  constructor(protected readonly ctx: CraftContext, readonly id: CraftKind) {
    const { canvas, host, camera, nav } = ctx, cfg = craftShow(id);
    this.link = new CraftLink(ctx, id);
    this.boards = [id];
    this.model = craftLook(id);
    nav.actors.add(this.model.group);
    this.rig = new ChaseRig(camera, (p, d) => this.link.col?.sweep(p, d) ?? null);
    // (a hover aircraft and the jetpack fly by both thumbs: no side left for the camera's)
    this.touch = new TouchSticks(canvas, liftControl(id) ? {} : lookTouch(nav));
    this.panel = new ModePanel(host, id, cfg.name, ctx.offer);
    this.panel.el.classList.add('special-craft');
    this.action = this.panel.button({ group: cfg.group ?? 'Air', name: cfg.name, id }, () => {
      if (this.phase === 'off') this.enter();
      else nav.flyUp();
    });
    this.gun = craftOf(id).seats.find((s) => s.role === 'pilot')?.mount ?? null;
    if (this.gun) {
      const b = el('button', 'thumb-touch', 'Drop');
      b.id = 'drop-button';
      canvas.addEventListener('mousedown', (e) => { if (this.phase === 'on' && e.button === 0) this.trigger = true; });
      addEventListener('mouseup', (e) => { if (e.button === 0) this.trigger = false; });
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.trigger = true; });
      for (const end of ['pointerup', 'pointercancel'] as const) b.addEventListener(end, () => { this.trigger = false; });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.telemetry = this.panel.line('telemetry');
    this.telemetry.classList.add('craft-telemetry');
    addEventListener('keydown', (e) => {
      if (this.phase === 'on' && gameKey(e) && this.keys.press(e)) e.preventDefault();
    });
    onFocusLoss(() => { this.touch.clear(); this.trigger = false; });
    this.draw();
  }

  get help(): Help {
    const [keys, touch] = craftShow(this.id).help;
    return { id: this.id, keys, touch: liftControl(this.id) ? touch : `${touch} Drag on the right to look round.` };
  }

  enter(at?: CraftSpot) {
    if (this.id === 'paraglider' || this.phase !== 'off' || !this.link.sim || !this.ctx.nav.enterCraft(this)) return false;
    this.link.open();
    const { target, camera, meta } = this.ctx, look = camera.getWorldDirection(this.look);
    const spot = at ?? { x: target.x, z: target.z, h: Math.atan2(look.x, look.z) };
    this.start = { ...spot, x: clamp(spot.x, 5, meta.W - 5), z: clamp(spot.z, 5, meta.D - 5), deadline: performance.now() + 6500 };
    this.phase = 'finding';
    this.panel.silence();
    this.draw();
    return true;
  }

  // The one way a wing opens in the air: its craft made at the spot with that speed, the player its pilot, out of
  // the craft `from` (left flying on at `beside`) or, without one, out of a fall on foot. false: not now
  protected openAt(at: Required<CraftSpot> & { speed: number }, from?: PlayerCraft, beside?: { x: number; z: number }) {
    const nav = this.ctx.nav;
    if (this.phase !== 'off' || !this.link.sim) return false;
    // (not where the canopy would be in a wall or a roof: opened there it hung, held on every side. Falling, X opens
    // it once clear; out of an aircraft the player falls from beside it)
    if (!canopyFits(this.link.open(), at, beside) || !(from ? nav.enterCraft(this, from) : nav.openCanopy(this))) { this.link.close(); return false; }
    this.link.spawn(at);
    this.activate(at.h);
    return true;
  }

  leave() {
    // (a suit worn out of the air is stowed as the paraglider opens: Nav.getOut)
    const stow = this.id === 'paraglider' || (craftOf(this.id).worn === 'suit' && !!this.craft && aloft(this.craft));
    this.phase = 'off';
    this.hook = null;
    this.ctx.nav.hookLine.show(null);
    this.start = null;
    this.model.hide();
    this.trigger = false;
    this.touch.setActive(false);
    this.keys.clear();
    this.rig.end();
    this.link.close(stow);
  }

  // into one left in the world, or from a seat of its own (from: that seat's shell)
  board(craft: CraftView, from?: PlayerCraft) {
    if (!this.boards.includes(craft.type as CraftKind) || this.phase !== 'off' || !this.link.sim || !this.ctx.nav.enterCraft(this, from)) return false;
    this.link.open();
    this.link.board(craft.id);
    this.activate(craft.core.pose.h);
    return true;
  }

  // the wing folded away in the air: a free fall on foot from where it was, its velocity kept. false: not on it
  protected foldAway() {
    const c = this.phase === 'on' ? this.craft : null;
    if (!c) return false;
    const { p, velocity: v, heading } = c.core.motion;
    if (!this.ctx.nav.fall(new THREE.Vector3(p.x, p.y - craftShow(this.id).chase.drop, p.z), new THREE.Vector3(v.x, v.y, v.z), heading)) return false;
    this.panel.say('Falling: X opens the paraglider again.', 3000);
    return true;
  }

  /** the touch Jump: Space for a moment (a suit's jump off its feet; nothing else here jumps) */
  jump() { if (this.on) { this.jumpUntil = performance.now() + JUMP_MS; this.jumpSends = 2; } }

  private get craft() { return this.phase === 'on' || this.phase === 'landing' ? this.link.craft : null; }

  get mouse() { return this.phase === 'on'; }

  // (before the sim's update, main.ts: the input sent, what happened to it; the frame it is put down it is not in yet)
  update(_dt: number) {
    if (this.phase === 'finding') this.findStart();
    if (this.phase === 'on' && this.link.refused()) {
      this.panel.say(`Someone else took that ${craftShow(this.id).name.toLowerCase()}.`, 2500);
      this.ctx.nav.flyUp();
    }
    if (this.phase === 'on') {
      // (the line let go once the wing is there, or stopped at what is between; on a vehicle the point is where
      // the vehicle is now, let go once it is out of sight or of the line's reach)
      const m = this.hook && this.craft?.core, to = m ? m.motion.p : null;
      if (to && this.hold) this.hook = holdAt(this.ctx.nav.life?.solids(to, HOOK.range + HOOK.slack) ?? [], this.hold)?.anchor ?? null;
      const l = to && this.hook ? Math.hypot(this.hook.x - to.x, this.hook.y - to.y, this.hook.z - to.z) : 0;
      if (to && (l < HOOK.near || l > HOOK.range + HOOK.slack || m!.result === 'blocked')) this.hook = null;
      this.link.input(inFocus() ? this.input() : NO_CRAFT_INPUT);
      this.link.frame();
      // landed on the ground or on the water: on foot there, in the water swimming (owner 2026-11-28)
      for (const _ of this.link.events()) { this.landOnFoot(); break; }
    }
    this.draw();
  }

  // (after the sim's update: the model and the camera where the craft is drawn this frame)
  place(dt: number) {
    if (this.phase === 'on' && this.craft) this.render(dt);
  }

  private findStart() {
    const s = this.start!, collision = this.link.col!, world = craftWorld(this.id, collision);
    collision.prefetch({ x: s.x, y: 0, z: s.z }, { x: 0, y: 0, z: 0 });
    let waiting = false;
    for (const radius of [0, 5, 10, 18, 30, 45, 65]) {
      for (let i = 0; i < (radius ? 12 : 1); i++) {
        const a = i * Math.PI / 6;
        const x = s.x + Math.sin(a) * radius, z = s.z + Math.cos(a) * radius;
        if (x < 5 || z < 5 || x >= collision.width - 5 || z >= collision.depth - 5) continue;
        const surface = world.surface(x, z);
        if (!surface) { waiting = true; continue; }
        if ((liftControl(this.id) || craftOf(this.id).worn) && surface.water) continue;
        const y = surface.height + SPAWN_HEIGHT[this.id];
        const clear = world.sweep({ x, y, z }, { x: 0, y: 1, z: 0 }, s.h, s.h);
        if (clear === 'loading') { waiting = true; continue; }
        if (!clear.hit) { this.link.spawn({ x, y, z, h: s.h, speed: 0 }); this.activate(s.h); return; }
      }
    }
    if (!waiting || performance.now() >= s.deadline) {
      this.panel.say(waiting ? 'Collision tiles did not load. Try again.' : 'No clear starting spot near the view.', 4000);
      this.ctx.nav.flyUp();
    }
  }

  get mapPose() {
    return this.craft?.core.pose ?? null;
  }

  // in (its craft spawned or boarded), heading h
  private activate(heading: number) {
    this.start = null;
    this.phase = 'on';
    this.hook = null;
    this.camYaw = heading;
    this.panel.silence();
    this.rig.begin(450);
    this.keys.clear();
    this.touch.setActive(true);
    this.draw();
  }

  private landOnFoot() {
    const { p, heading } = this.craft!.core.motion;
    this.phase = 'landing';
    this.touch.setActive(false);
    const at = new THREE.Vector3(p.x, p.y - GLIDER_HEIGHT, p.z);
    const facing = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const nav = this.ctx.nav;
    const returnToMap = () => { if (this.phase === 'landing') nav.flyUp(); };
    void nav.setWalk({ at, exact: true, facing, ms: 500 }).then(returnToMap, returnToMap);
  }

  private input(): CraftInput {
    const { keys, touch } = this, pad = gamepad(), jumping = performance.now() < this.jumpUntil || this.jumpSends > 0;
    this.jumpSends = Math.max(0, this.jumpSends - 1);
    const left = touch.axes('left'), right = touch.axes('right');
    const line = this.id === 'paraglider' && this.ctx.nav.hookLine.sample(this.model.group.position, this.hook, this.hold);
    return {
      drive: clamp(keys.any('KeyW', 'ArrowUp') - keys.any('KeyS', 'ArrowDown') - padAxis(pad?.axes[1]) +
        (left?.y ?? 0), -1, 1),
      turn: clamp(keys.any('KeyD', 'ArrowRight') - keys.any('KeyA', 'ArrowLeft') + padAxis(pad?.axes[0]) +
        (left?.x ?? 0), -1, 1),
      lift: clamp(keys.any('Space') + (jumping ? 1 : 0) - keys.any('ShiftLeft', 'ShiftRight') + (pad?.buttons[7]?.value ?? 0) -
        (pad?.buttons[6]?.value ?? 0) - padAxis(pad?.axes[3]) + (right?.y ?? 0), -1, 1),
      side: clamp(keys.any('KeyV') - keys.any('KeyZ') + padAxis(pad?.axes[2]) +
        (right?.x ?? 0), -1, 1),
      ...(this.hook ? { hook: this.hook } : {}),
      ...(line && { line }),
    };
  }

  private render(dt: number) {
    const c = this.craft!, collision = this.link.col!, m = c.core.drawn(this.link.alpha), cfg = craftShow(this.id).chase, group = this.model.anchor ?? this.model.group;
    this.model.draw(c, { dt, alpha: this.link.alpha, night: this.ctx.env.night(), now: performance.now() });
    this.camYaw = followAngle(this.camYaw, m.h, 4, dt);
    this.offset.set(-Math.sin(this.camYaw) * cfg.back, cfg.up, -Math.cos(this.camYaw) * cfg.back);
    const eye = this.pos.copy(group.position);
    eye.y += cfg.look;
    eye.addScaledVector(this.offset, clearShare(collision.sweep(eye, this.offset), this.offset, 0.12, 0.25));
    this.look.copy(group.position);
    this.look.y += cfg.look;
    const cam = this.rig.place(eye, this.rig.look(eye, this.look), 58, dt, this.look);
    const line = this.ctx.nav.hookLine;
    line.show(this.hook || line.flying ? group.position : null, this.hook, dt);
    this.ctx.target.copy(cam.position).addScaledVector(cam.getWorldDirection(this.look), 10);
    this.drop(c, dt);
  }

  // the bucket let go while the trigger is held: from where it hangs, straight down (the host lets it go from where
  // it has the bucket)
  private drop(c: CraftView, dt: number) {
    const m = this.gun, core = c.core as { bucket?: Bucket | null; motion?: { p: Vec3; velocity: Vec3; heading: number } }, b = core.bucket;
    if (!m || !b || !core.motion) return;
    const { p, velocity, heading } = core.motion, from = { x: 0, y: 0, z: 0 };
    b.where(p, velocity, heading, from);
    const held = inFocus() && (this.trigger || this.keys.any('KeyG') > 0 || !!gamepad()?.buttons[0]?.pressed);
    this.ctx.nav.arms.update(dt, this.link.sim, heading, -Math.PI / 2, this.ctx.camera, held && b.load > 0,
      { weapon: m.weapon, from, to: () => ({ x: from.x, y: from.y - DOWN, z: from.z }) });
  }

  private draw() {
    const active = this.phase !== 'off', on = this.phase === 'on';
    this.panel.active = active;
    // (one shell for each craft type: only the one with the Drop says whether it is shown)
    if (this.gun) document.body.classList.toggle('craft-drop', on);
    this.panel.el.hidden = this.id === 'paraglider' && !active && !this.panel.saying;
    this.action.el.hidden = this.id === 'paraglider' && !active;
    this.action.el.disabled = !active && (!this.ctx.nav.canStartCraft || !this.link.sim);
    ModePanel.text(this.action.name, active ? `Exit ${craftShow(this.id).name.toLowerCase()}` : craftShow(this.id).name);
    this.panel.details.hidden = !active && !this.panel.saying;
    this.telemetry.hidden = !on;
    const core = this.craft?.core, result = core?.result;
    ModePanel.text(this.panel.status, this.phase === 'finding' ? 'Looking for a clear starting spot…' :
      this.phase === 'landing' ? 'Landing…' : on && !inFocus() ? PAUSED :
      on && result === 'loading' ? 'Loading collision tiles…' :
      on && result === 'blocked' ? 'Obstacle ahead' :
      on && hoverAircraft(this.id) && core?.motion.grounded ? (this.id === 'airship' ? 'On the ground: Space to take off' : 'On the skids: Space to take off') :
      on && craftOf(this.id).worn === 'suit' && core?.motion.grounded && !this.panel.saying ? 'On your feet: jump off an edge to fly' : this.panel.saying);
    if (!on || !core) return;
    const { p, speed, velocity, heading } = core.motion, b = (core as { bucket?: Bucket | null }).bucket;
    const board = this.id === 'skateboard', height = this.id === 'hovercraft' || board ? null : this.link.col?.surface(p.x, p.z)?.top;
    const kind = board ? core.motion.trick : 0, now = performance.now();
    if (kind !== this.trick.kind) this.trick = { kind, since: now };
    const at = { x: 0, y: 0, z: 0 }, dipped = !!b && (b.where(p, velocity, heading, at), b.dipped(at));
    ModePanel.text(this.telemetry, `${Math.round(speed * 3.6)} km/h` +
      (height == null ? '' : ` · ${Math.max(0, Math.round(p.y - height))} m above surface`) +
      (!kind ? '' : ` · ${TRICKS[kind]} ${((now - this.trick.since) / 1000).toFixed(1)} s`) +
      (!b ? '' : dipped && b.load < 1 ? ` · Filling the bucket… ${Math.round(b.load * 100)} %` : ` · Bucket ${Math.round(b.load * 100)} %`));
  }
}

/** a shell of each special craft flown from a panel of its own (the paraglider is the walker's wing: ParagliderMode) */
export const SPECIAL_MODES = CRAFT_TYPES.filter((t): t is CraftKind => craftOf(t).family === 'special' && t !== 'paraglider')
  .map((id) => class extends SpecialCraft { constructor(ctx: CraftContext) { super(ctx, id); } });

export class ParagliderMode extends SpecialCraft {
  constructor(ctx: CraftContext) {
    super(ctx, 'paraglider');
    addEventListener('keydown', (e) => { if (e.code === 'KeyQ' && gameKey(e) && !e.repeat) this.hookShot(); });
  }

  // Q, the touch button: the hook fired along the middle of the view from beside the pilot (the camera is behind them:
  // what stands between the two is not aimed at) at a voxel or a vehicle within the line's range of the pilot; with
  // the line out it lets go; at nothing the line flies out and comes back
  hookShot() {
    if (!this.on) return;
    const nav = this.ctx.nav, c = this.link.craft, w = nav.world;
    if (this.hook || !c || !w) { this.hook = null; return; }
    const cam = this.ctx.camera, d = cam.getWorldDirection(new THREE.Vector3()), p = c.core.motion.p;
    const from = cam.position.clone().addScaledVector(d, Math.max(0, d.dot(new THREE.Vector3(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z))));
    const hit = hookAim(w, nav.life?.solids(p, HOOK.range) ?? [], from, d, HOOK.range + from.distanceTo(p as THREE.Vector3)), at = hit?.at;
    if (!at || Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) > HOOK.range) { nav.hookLine.cast(d); return; }
    this.hook = { x: at.x, y: at.y, z: at.z };
    this.hold = hit.hold;
  }

  /** over the player at feet `at` (their middle that much higher), flying on heading h at speed m/s; from: the
   * aircraft got out of (it at `beside`: no wall between), else out of a fall on foot */
  open(at: { x: number; y: number; z: number; h: number; speed: number }, from?: PlayerCraft, beside?: { x: number; z: number }) {
    return this.openAt({ ...at, y: at.y + GLIDER_HEIGHT }, from, beside);
  }
  fold() { return this.foldAway(); }
}
