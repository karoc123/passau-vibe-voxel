import type { Help } from '../ui/help';
import type { Vector3 } from 'three';
import { clamp } from '../util';
import { type CarInput, PARK } from '../sim/contract/inputs';
import type { SimClient } from '../client/sim-client';
import { CRASH_MS, SINK_MS, type DriverSnapshot } from '../sim/contract/snapshot';
import type { Nav, Ride } from './nav';
import type { CraftContext, PlayerCraft } from './craft';
import { makeSignalButton } from '../touch/buttons';
import { TouchSticks } from '../touch/sticks';
import { LEVELS } from '../sim/tank';
import { VEHICLE_IDS, VEHICLES, vehicleOf } from '../sim/vehicles';
import type { VehicleId } from '../sim/contract/ids';
import { gameKey, gamepad, HeldKeys, inFocus, onFocusLoss, padAxis, PAUSED } from './input';
import { shake } from './chase-rig';
import { HoldButton, ModePanel } from './mode-panel';
import type { TileButton } from '../ui/garage';
import './drive.css';

// The drive mode sends the local player’s commands to the world sim's client (client/sim-client.ts; the sim's road physics). Here: the panel, the input, the
// camera's shake. A craft on the ride's camera (craft.ts): Nav follows the car taken and tells it when it is left (the
// car parks). Out of focus it holds still (input.ts). The road physics is the host's to load (host/sim-host.ts): a
// wheel refused while it loads is asked for again every RETRY_MS.
const RETRY_MS = 400;
// the cars offered in the menu's Debug alone, not in the Vehicles
const DEBUG_ONLY: readonly VehicleId[] = ['armouredCar'];

const KEYS: ReadonlySet<string> = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space']);
// the touch stick's steering: |x|^STEER_CURVE, so a small deflection steers gently and the full one locks
const STEER_CURVE = 1.7;

export class DriveMode implements PlayerCraft {
  readonly id = 'drive';
  readonly view = 'ride';
  get mouse() { return this.driving !== null || this.pending !== null; }
  private readonly nav: Nav;
  private readonly focus: Vector3;
  private readonly touch: TouchSticks;
  // on a touch screen: one stick on the left (up gas, down brake then reverse, sideways steer), the handbrake under the
  // right thumb (held), and a finger on the right side drags the view round (style.css #handbrake-button)
  private readonly handbrake = new HoldButton('handbrake-button', 'Hand<br>brake', 'Handbrake (hold)');
  private readonly keys = new HeldKeys(KEYS);
  private readonly signalButton = makeSignalButton(() => this.toggleSignal());
  private readonly panel: ModePanel;
  private readonly park: TileButton;
  private readonly tiles: TileButton[];
  // what the car taken becomes (a type of sim/vehicles.ts, its tile's), or as it is (boarded by E)
  private choice: VehicleId | undefined;
  private readonly speed: HTMLDivElement;
  private pending: Ride | null = null;
  private driving: Ride | null = null;
  // the wheel taken (its answer came back): from then on, no car of the player's means the car was lost. Not the tick
  // the claim was sent at: the server ticks on its own clock, and a snapshot of a later tick may still predate the claim
  private taken = false;
  // the wheel refused while the host's road physics loads: asked for again at this time (performance.now)
  private retryAt: number | null = null;
  private snapshot: DriverSnapshot | null = null;
  // the world sim's client, once it is there
  private world: SimClient | null = null;

  constructor({ nav, target, sim, host, canvas, offer, debug }: CraftContext) {
    this.nav = nav; this.focus = target;
    sim.then((world) => { this.world = world; }, () => {});
    // (the right side is the camera's: no stick, so a drive never steers from the right thumb; dragged, it looks round
    // and lifted, the view springs back behind, as the right button held with the mouse)
    this.touch = new TouchSticks(canvas, { camera: 'right', look: (dx, dy) => { nav.holdLook(true); nav.dragLook(dx, dy); }, lookEnd: () => nav.holdLook(false) });
    const P = this.panel = new ModePanel(host, 'drive', 'Drive a car', offer);
    this.park = P.button({ group: 'Road', name: '' }, () => { if (this.driving) this.nav.leaveCraft(); });
    this.tiles = VEHICLE_IDS.map((id) => {
      const tile = { group: 'Road', name: VEHICLES[id].name, id, paint: VEHICLES[id].paint } as const;
      return DEBUG_ONLY.includes(id) ? debug(tile, () => this.take(id)) : P.button(tile, () => this.take(id));
    });
    this.speed = P.line('speed');
    addEventListener('keydown', e => {
      if (!gameKey(e)) return;
      if (!this.driving) return;
      if (e.code === 'KeyB' && this.signalCar()) { if (!e.repeat) this.toggleSignal(); e.preventDefault(); return; }
      if (e.code === 'KeyT') { if (!e.repeat) this.reset(); e.preventDefault(); return; }
      if (e.code === 'KeyG') { if (!e.repeat) this.horn(); e.preventDefault(); return; }
      if (this.keys.press(e)) e.preventDefault();
    });
    onFocusLoss(() => this.touch.clear());
    this.draw();
  }

  update() {
    if (this.pending) this.prepare(this.pending);
    if (this.driving && this.world) {
      // (the wheel refused: the car gone, or another player's; or the car lost after it was taken. Refused while the
      // road physics loads: asked for again; its load failed: told)
      const results = this.world.results('enterSeat', 'driver'), now = performance.now();
      const refused = results.find((r) => !r.ok && r.reason !== 'loading');
      if (!refused && results.some((r) => !r.ok)) this.retryAt = now + RETRY_MS;
      if (results.some((r) => r.ok)) this.taken = true;
      if (this.retryAt !== null && now >= this.retryAt) this.claim(this.world, this.driving);
      this.snapshot = this.world.driver();
      if (refused?.reason === 'failed') this.panel.say('Road physics could not load', 1800);
      if (refused || (!this.snapshot && this.taken)) this.nav.leaveCraft();
      else if (this.retryAt === null) {
        const focused = inFocus();
        this.world.send({ kind: 'seatInput', role: 'driver', input: focused ? this.input() : PARK });
        for (const note of this.world.driverNotes()) this.panel.say(note.text, note.ms);
        if (this.snapshot) {
          this.shakeCamera(this.snapshot, now);
          const p = this.snapshot.pose;
          this.nav.life?.clearFallen(p.x, p.z, 35);
        }
      }
    }
    this.draw();
  }

  // the camera shaken by a crash and dipped by a splash
  private shakeCamera(snapshot: DriverSnapshot, now: number) {
    const offset = this.nav.rideCamera.shake.set(0, 0, 0);
    const crash = snapshot.crashMs / CRASH_MS;
    if (crash > 0) shake(offset, 0.45 * crash * crash, now);
    const sink = snapshot.sinkMs / SINK_MS;
    if (sink > 0) offset.y -= 1.6 * Math.sin(Math.min(1, (1 - sink) * 4) * Math.PI / 2);
  }

  readonly help: Help = { id: 'drive', keys: 'W/S accelerate and brake/reverse · A/D steer · Space handbrake · B blue lights and siren · G horn · T back on the road · Right button held: look round · E get out',
    touch: 'Left thumb: drag up for gas, down to brake/reverse, sideways to steer. Drag on the right to look round. Hold the right button for the handbrake. In the police car or the fire engine, tap the light above it for the blue lights and siren. The menu\'s Back to a safe spot puts the car back on the road.' };

  reset() { if (this.driving) this.world?.send({ kind: 'request', request: { kind: 'resetDriver' } }); }

  // the wheel taken with the car as it is (E beside it, the tools)
  enter() { return this.take(); }

  // take the wheel of the car followed, else of the one nearest the focus (once the client is there: prepare); it
  // becomes choice
  private take(choice?: VehicleId) {
    if (this.driving || this.nav.craftView) return false;
    this.choice = choice;
    if (this.nav.ride?.ref.kind !== 'car') {
      const life = this.nav.life;
      if (!life?.group.visible) return false;
      const car = life.nearest('car', this.focus, null) ?? life.first('car');
      if (car) this.nav.startRide(car);
    }
    if (this.nav.ride?.ref.kind !== 'car') return false;
    this.pending = this.nav.ride;
    // (at once where it can: a seat switch to the wheel takes over from the passenger's shell within its key press,
    // so no frame has the car without a shell and the mouse is kept)
    if (this.world) this.prepare(this.pending);
    return true;
  }

  // takes the wheel once the client is there
  private prepare(ride: Ride) {
    const life = this.nav.life, car = ride.ref;
    if (!life || ride !== this.nav.ride || car.kind !== 'car') { this.pending = null; return; }
    const world = this.world;
    if (!world) return;
    if (!life.pose(car)) { this.pending = null; return; }
    this.pending = null;
    // (Nav first: whatever it leaves for this sends its leaveSeat before the takeWheel; an old answer dropped)
    this.nav.enterCraft(this);
    world.results('enterSeat', 'driver');
    this.claim(world, ride);
    this.driving = ride;
    this.touch.setActive(true);
    this.keys.clear();
    this.panel.silence();
  }

  // the wheel of ride's car asked for (the host warms the terrain round it; refused while its road physics loads)
  private claim(world: SimClient, ride: Ride) {
    world.send({ kind: 'enterSeat', entity: { kind: 'car', id: ride.ref.id }, role: 'driver', choice: this.choice });
    this.taken = false;
    this.retryAt = null;
  }

  // left (Park, the map, a walk, another ride or craft): the car parks where it is
  leave() {
    if (!this.driving) return;
    // (moved to a passenger's seat of it already: the seat switch, which a leaveSeat would undo)
    if (this.world?.seat()?.role !== 'passenger') this.world?.send({ kind: 'leaveSeat', pose: this.nav.stepOut ?? undefined });
    this.nav.rideCamera.shake.set(0, 0, 0);
    this.driving = null;
    this.taken = false;
    this.retryAt = null;
    this.snapshot = null;
    this.keys.clear();
    this.handbrake.release();
    this.signalButton.show(false, false);
    this.touch.setActive(false);
  }

  // the car driven, if it has a signal to switch
  private signalCar() {
    const ref = this.driving?.ref, seat = this.world?.seat(), car = ref && this.nav.life?.agent(ref);
    return seat?.role === 'driver' && seat.entity.id === ref?.id && car?.kind === 'car' && vehicleOf(car).signal ? car : null;
  }

  private toggleSignal() {
    const car = this.signalCar();
    if (car && inFocus()) this.world?.send({ kind: 'signal', car: car.id });
  }

  private horn() {
    const ref = this.driving?.ref, seat = this.world?.seat();
    if (ref && seat?.role === 'driver' && seat.entity.id === ref.id && inFocus()) this.world?.send({ kind: 'horn', car: ref.id });
  }

  private input(): CarInput {
    const pressed = (...codes: string[]) => this.keys.any(...codes);
    const pad = gamepad(), stick = padAxis(pad?.axes[0]);
    // the one touch stick: up gas, down brake (below ~0.8 m/s reverse, car.ts), sideways steer on a curve
    const left = this.touch.axes('left');
    const pedal = left ? clamp(left.y, -1, 1) : 0;
    const sx = left ? clamp(left.x, -1, 1) : 0;
    const steering = Math.sign(sx) * Math.abs(sx) ** STEER_CURVE;
    const handbrake = this.handbrake.held;
    return {
      gas: Math.max(pressed('KeyW', 'ArrowUp'), pad?.buttons[7]?.value ?? 0, pedal),
      brake: Math.max(pressed('KeyS', 'ArrowDown'), pad?.buttons[6]?.value ?? 0, -pedal),
      steer: clamp(pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft') + stick + steering, -1, 1),
      handbrake: this.keys.has('Space') || !!pad?.buttons[0]?.pressed || handbrake,
    };
  }

  private draw() {
    const active = this.driving, following = this.nav.ride?.ref.kind === 'car', P = this.panel;
    const life = this.nav.life, driven = active && life?.agent(active.ref);
    P.active = !!(active || this.pending);
    this.park.el.hidden = !active;
    ModePanel.text(this.park.name, `Park ${driven && driven.kind === 'car' ? vehicleOf(driven).name.toLowerCase() : 'car'}`);
    const none = !life?.group.visible || (!following && !life.first('car'));
    for (const t of this.tiles) { t.el.hidden = !!active || !!this.pending; t.el.disabled = none; }
    P.details.hidden = !active && !this.pending;
    this.speed.hidden = !active;
    P.status.hidden = !this.pending && !active;
    ModePanel.text(P.status, this.pending ? 'Loading…' : active && this.retryAt !== null ? 'Loading road physics…' :
      active && (!this.snapshot || this.snapshot.waiting) ? 'Loading road collision tiles…' :
      active && !inFocus() ? PAUSED : P.saying);
    const signalled = this.signalCar();
    this.signalButton.show(!!signalled && inFocus(), !!signalled?.signal);
    if (active) {
      const kmh = Math.round(Math.abs(this.snapshot?.kmh ?? 0));
      const signal = signalled ? ` · Siren ${signalled.signal ? 'on' : 'off'}` : '';
      const fuel = this.snapshot?.body?.fuel;
      const charge = driven?.kind === 'car' && vehicleOf(driven).build.tune?.regen && fuel !== undefined ? ` · Charge ${Math.round(100 * fuel / LEVELS)}%` : '';
      ModePanel.text(this.speed, `${kmh} km/h${signal}${charge}`);
    }
  }
}
