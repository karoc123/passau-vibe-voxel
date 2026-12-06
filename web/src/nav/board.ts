import type { CraftView } from '../client/sim-client';
import { START_REACH, type CommandResult } from '../sim/contract/commands';
import type { CraftType, EntityRef, Role, Seat } from '../sim/contract/ids';
import { SEATS, seatsAfter, vehicleSeats } from '../sim/seats';
import { carShape, craftBox } from '../sim/solids';
import { vehicleOf } from '../sim/vehicles';
import { craftShow } from '../view/crafts';
import { fromBox, type Box } from '../sim/walk-bounds';
import type { Picked } from '../view/life';
import { aloft, type PlayerCraft } from './craft';
import { CRAFT_TYPES, craftOf } from '../sim/crafts';
import type { PassengerMode } from './passenger';
import { HEALTH } from '../sim/health';
import { HOSE, hoseEnd } from '../sim/hose';
import { weaponById } from '../sim/weapons';
import { gameKey } from './input';
import type { Nav } from './nav';

// On foot, getting into what is within reach: a car of the street (moving or not: the host goes by its reach, a step
// more than offered here), a craft left in the world, or a free seat beside another player at the wheel or the
// controls (riding along: passenger.ts). The seat is asked of the host from foot first (it checks the reach from where it has the
// walker, and that the seat is free); only once it is taken does the vehicle's shell take over, asking again for the
// seat it now holds (a no-op). E is the one key for what is within reach (owner 2026-12-02): on foot it takes the
// weapon offered or gets in, whichever is nearer; in any vehicle it gets out onto foot beside it (Nav.getOut; out of
// an aircraft high up: under a paraglider), so no vehicle's own keys have E. Beside another player down, E held
// revives them before anything else (the host times it and brings them back: sim/health.ts revive). Beside the
// transmitter not yet started E starts it (sim/transmitter.ts); in its area the button tells how far it has sent. Beside
// where a fire engine's hose leaves it E pulls the hose into the hands, and puts it back there; held further off, E lets
// go of it when there is nothing else to do (sim/hose.ts). Under the paraglider E folds it away; X
// only opens one in the air on foot (a jump, a fall, on the hook's line), or out of a suit worn in the air (the
// wingsuit: E and the button too, the one thing to do up there).
// C changes seats in any vehicle with more than one, to the next free one in its seats' order (sim/seats.ts: the
// controls, then each gun, then the plain seats, round again), so one player alone can man the controls and a gun; on
// a touch screen a button does (touch/buttons.ts), shown only while there is a seat to change to. The host picks the
// seat (changeSeat); the shell of the seat's role takes over here.

// m from its sides: a step inside the host's Tuning.walk.board, so a walk the host has not yet taken is no refusal
const REACH = 3;
// a player down is offered for a revive a step inside the host's reach, as REACH is; the transmitter too
const REVIVE_REACH = HEALTH.revive.reach - 0.5, START_TRANSMITTER = START_REACH - 0.5, HOSE_REACH = HOSE.reach - 0.5;
// the host's ticks seen without the answer to a seat asked for after which it is given up (a new session lost it):
// counted in the host's ticks as the page sees them, not in the page's time, as a page or host slowed down gets its
// answer late but still gets it; given up by the clock (3 s), a seat the host gave 5.7 s on was never taken up, the
// player seated on the host and on foot on the page
const ANSWER_TICKS = 90;
// (a new session's ticks may start anew, below the one asked at)
const unanswered = (tick: number, at: number) => tick < at || tick - at > ANSWER_TICKS;
// (one is got into only where the host placed it, before its flight)
const NOT_BOARDED = 'paraglider';
// what is worn or stood on, not sat in (a suit in the air opens the paraglider), by its type; what getting on and
// off it is called, by what is worn
const worn = (type: string | undefined) => (CRAFT_TYPES as readonly string[]).includes(type ?? '') ? craftOf(type as CraftType).worn : undefined;
const WORN = { pack: ['put on', 'take off'], suit: ['put on', 'take off'], board: ['step on', 'step off'] } as const;
const cap = (s: string, up: boolean) => up ? s[0].toUpperCase() + s.slice(1) : s;
/** what a craft is called on the buttons and in the status line, the same for every type: its shown name */
export const craftLabel = (type: CraftType) => craftShow(type).name.toLowerCase();
/** the keys: E for what is within reach, X the paraglider opened */
export type BoardKey = 'KeyE' | 'KeyX';

/** what is within reach: its entity, the seat's role, what to call it, how far (m), and what its shell takes over from */
/** astride: sat on rather than in (the catalog's astride: a motorbike, a bicycle, a quad) */
export interface Target { ref: EntityRef; role: Role; label: string; dist: number; picked?: Picked; craft?: CraftView; astride?: boolean }

export class Boarding {
  /** what E gets into now (on foot), or null */
  target: Target | null = null;
  // the seat asked for and when (the host's tick as last seen): its answer awaited
  private pending: { t: Target; at: number } | null = null;
  // the seat switch asked for: the seat it was asked from and when (as pending's)
  private changing: { from: Seat; at: number } | null = null;
  // the player down E revives now (on foot), and the one E is held for
  private downed: { player: string; label: string } | null = null;
  private reviving: { player: string; label: string } | null = null;

  constructor(private readonly nav: Nav, private readonly shells: () => readonly PlayerCraft[], private readonly say: (s: string) => void,
    private readonly passenger: () => PassengerMode | null) {
    // (before the shells' own: one switched on by E must not see the same E)
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyC' && gameKey(e) && !e.repeat && this.changeSeat()) { e.preventDefault(); return; }
      if ((e.code !== 'KeyE' && e.code !== 'KeyX') || !gameKey(e) || e.repeat || !this.press(e.code)) return;
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true });
    addEventListener('keyup', (e) => { if (e.code === 'KeyE') this.release(); });
    // (a keyup missed while the window was away)
    addEventListener('blur', () => this.release());
  }

  /** what the button says, or null: hidden. key: on a keyboard */
  label(key: boolean) {
    const t = this.target, gun = !!t?.craft && SEATS.craft[t.craft.type][0].role === 'passenger', along = t?.role === 'passenger';
    const nav = this.nav, E = key ? 'E: ' : '';
    // (down: a crawl, nothing within reach taken)
    if (nav.onFoot && nav.held) return null;
    if (nav.onFoot) {
      if (this.reviving) return `Reviving ${this.reviving.label}…`;
      if (this.downed) return `${E}${key ? 'hold to revive' : 'Hold to revive'} ${this.downed.label}`;
      const w = this.offered();
      if (w) return `${E}${key ? 'take' : 'Take'} ${w.weapon.name}${w.rounds ? ` · ${w.rounds.left}/${w.rounds.reserve}` : ''}`;
      const h = this.hoseHere();
      if (h) return `${E}${key ? h.held ? 'put' : 'pull' : h.held ? 'Put' : 'Pull'} the hose${h.held ? ' back' : ''}`;
      if (this.transmitterHere()) return `${E}${key ? 'start' : 'Start'} the transmitter`;
      const on = worn(t?.craft?.type);
      if (on && !along) return `${E}${cap(WORN[on][0], !key)} ${t!.label}`;
      if (!t && this.holdsHose()) return `${E}${key ? 'let' : 'Let'} go of the hose`;
      return t ? `${E}${gun ? (key ? 'take' : 'Take') + ' the' : along ? (key ? 'ride' : 'Ride') + ' along in' : (key ? 'get' : 'Get') + (t.astride ? ' on' : ' in')} ${t.label}` : this.pending ? 'Getting in…'
        : nav.canOpen ? (key ? 'X: open paraglider' : 'Open paraglider') : this.sending();
    }
    if (nav.craft && nav.craft === nav.wing) return `${E}${key ? 'fold' : 'Fold'} paraglider`;
    const wearing = nav.craft?.boards?.find((k) => worn(k)), off = worn(wearing);
    if (wearing && off && this.canGetOut()) return this.suitAloft() ? (key ? 'X: open paraglider' : 'Open paraglider') : `${E}${cap(WORN[off][1], !key)} ${craftLabel(wearing)}`;
    return this.canGetOut() ? `${E}${key ? 'get' : 'Get'} out` : null;
  }

  /** a key or (none) the button: in (on foot: E), or out; false: neither */
  press(key?: BoardKey) {
    const nav = this.nav, sim = nav.sim;
    if (!nav.onFoot) {
      const suit = this.suitAloft(), out = (key !== 'KeyX' || suit) && this.canGetOut() && nav.getOut();
      if (suit && !out) this.say('No room for the paraglider here');
      return out;
    }
    if (nav.held) return false;
    const t = this.target;
    if (key !== 'KeyX' && this.downed && sim) {
      sim.send({ kind: 'revive', held: true });
      this.reviving = this.downed;
      return true;
    }
    if (key !== 'KeyX' && this.offered()) { nav.arms.take(); return true; }
    if (key !== 'KeyX' && this.hoseHere() && sim) { this.hose(); return true; }
    if (key !== 'KeyX' && this.transmitterHere() && sim) { sim.send({ kind: 'transmit' }); return true; }
    if (key === 'KeyE' && !t && this.holdsHose()) { this.hose(); return true; }
    // (the button gets in where there is something to get into, as E)
    if (key === 'KeyX' || (!key && !t)) return nav.openWing();
    if (!t || !sim || this.pending) return false;
    sim.results('enterSeat', t.role);
    sim.send({ kind: 'enterSeat', entity: t.ref, role: t.role });
    this.pending = { t, at: sim.tick };
    this.target = null;
    return true;
  }

  /** E (or the button) let go: a revive held undone, unless the host has brought them back already */
  release() {
    if (!this.reviving) return;
    this.nav.sim?.send({ kind: 'revive', held: false });
    this.reviving = null;
  }

  /** every frame before Nav's update (main.ts): the answer to the seat asked for, and what is within reach */
  update() {
    const nav = this.nav, sim = nav.sim, P = this.pending;
    if (P && sim) {
      const r = sim.results('enterSeat', P.t.role);
      if (r.length) { this.pending = null; this.answered(P.t, r); }
      else if (unanswered(sim.tick, P.at)) this.pending = null;
    }
    const C = this.changing;
    if (C && sim) {
      const r = sim.results('changeSeat');
      if (r.length) { this.changing = null; this.changed(C.from, r[r.length - 1]); }
      else if (unanswered(sim.tick, C.at)) this.changing = null;
    }
    this.target = nav.onFoot && !this.pending ? this.find() : null;
    this.downed = nav.onFoot && !nav.held ? this.findDown() : null;
    // (back, or out of reach: the host has dropped the revive)
    if (this.reviving && this.downed?.player !== this.reviving.player) this.reviving = null;
  }

  // the player down nearest within REVIVE_REACH on foot (their health at 0, as the host tells it), or null
  private findDown() {
    const nav = this.nav, sim = nav.sim, me = nav.mapPose();
    if (!sim) return null;
    let best: { player: string; label: string } | null = null, bd = REVIVE_REACH;
    for (const { player, pose } of nav.life?.avatarsDrawn() ?? []) {
      if (player === sim.player || sim.health(`player:${player}`)?.hp !== 0 || Math.abs(pose.y - me.y) > REVIVE_REACH) continue;
      const d = Math.hypot(pose.x - me.x, pose.z - me.z);
      if (d <= bd) { best = { player, label: sim.nameOf(player) || player }; bd = d; }
    }
    return best;
  }

  /** what the seat switch's button says, or null: hidden (in no vehicle, or no other seat of it free) */
  seatLabel() { return this.freeSeat() ? 'Change seat' : null; }

  /** to the next free seat of the vehicle the player is in (C, the seat switch's button); false: in none, or no other
   * seat free. The host picks the seat; the shell of the seat taken takes over (changed) */
  changeSeat() {
    const sim = this.nav.sim, from = this.freeSeat() && sim?.seat();
    if (!sim || !from) return false;
    sim.results('changeSeat');
    sim.send({ kind: 'changeSeat' });
    this.changing = { from, at: sim.tick };
    return true;
  }

  // whether the snapshot shows another seat of the vehicle the player sits in free (the host decides: changeSeat)
  private freeSeat() {
    const nav = this.nav, sim = nav.sim, s = sim?.seat(), e = s?.entity;
    if (!sim || !s || !e || (e.kind !== 'car' && e.kind !== 'craft') || this.changing || !nav.craft) return false;
    const car = e.kind === 'car' ? sim.traffic.roadVehicles().find((q) => q.id === e.id) : null, c = e.kind === 'craft' ? sim.crafts().find((q) => q.id === e.id) : null;
    const type = car ? vehicleOf(car).id : c?.type;
    if (!type) return false;
    const taken = new Set(sim.passengers().filter(([kind, id]) => kind === e.kind && id === e.id).map(([, , , i]) => i));
    const controls = c ? c.pilot !== null : sim.drivers().some(([id]) => id === e.id);
    return seatsAfter(vehicleSeats(e.kind, type), s).some((q) => q.role === 'passenger' ? !taken.has(q.index) : !controls);
  }

  // whether the hose of a vehicle is in the player's hands
  private holdsHose() { return this.nav.sim?.kit()?.held[2] === 'hose'; }

  // the hose E pulls or puts back: where it leaves a vehicle standing apart from the traffic within reach on foot, the
  // nearest (held: the one held, its end within reach), nearer than what E would get into; null: none
  private hoseHere(): { held: boolean } | null {
    const nav = this.nav, sim = nav.sim, me = nav.mapPose(), held = this.holdsHose();
    if (!sim) return null;
    const mine = held ? sim.hoses().find(([p]) => p === sim.player)?.[1] : undefined, taken = new Set(sim.hoses().map(([, car]) => car));
    const apart = new Set(sim.traffic.detachedCars.map((c) => c.id));
    for (const { pose, agent, picked } of nav.life?.near('car', me, 20) ?? []) {
      const id = picked.ref.id;
      if (agent.kind !== 'car' || (held ? id !== mine : taken.has(id) || !apart.has(id))) continue;
      const e = hoseEnd(agent, pose), d = e ? Math.hypot(e.x - me.x, e.z - me.z) : Infinity;
      if (d <= HOSE_REACH && Math.abs(e!.y - me.y) < 2.5 && (held || d <= (this.target?.dist ?? Infinity) + 1)) return { held };
    }
    return null;
  }

  // the hose pulled, or the one held put back (the host decides which); the hand on it as it comes
  private hose() {
    const nav = this.nav, w = weaponById('hose');
    if (!this.holdsHose() && w) nav.arms.expect(w, 3);
    nav.sim?.send({ kind: 'hose' });
  }

  // the transmitter E starts: one not yet started within reach on foot
  private transmitterHere() {
    const t = this.nav.sim?.held('transmitter'), me = t && this.nav.mapPose();
    return !!me && !t.started && Math.hypot(t.x - me.x, t.z - me.z) <= START_TRANSMITTER && Math.abs(t.y - me.y) <= START_TRANSMITTER;
  }

  // how far the transmitter has sent, while the player is in its area once it is started; null: not
  private sending() {
    const t = this.nav.sim?.held('transmitter'), me = t?.started && this.nav.mapPose();
    if (!me || Math.hypot(t.x - me.x, t.z - me.z) > t.r) return null;
    return t.done >= 100 ? 'Transmission sent' : `Transmitting… ${t.done} %`;
  }

  // in a suit worn in the air (the wingsuit's flight): out of it is under the paraglider (Nav.getOut)
  private suitAloft() {
    const c = this.nav.seatCraft();
    return !!c && craftOf(c.type).worn === 'suit' && aloft(c);
  }

  private canGetOut() {
    return !!this.nav.craft && (this.nav.craftView || this.nav.mode === 'ride');
  }

  // the weapon E takes: one offered nearer than what E would get into
  private offered() {
    const o = this.nav.arms.offer(this.nav.feet);
    return o && o.dist <= (this.target?.dist ?? Infinity) ? o : null;
  }

  // the seat taken: the vehicle's shell takes over (Nav off foot without leaving the body: the host moved the player
  // already). Not taken: said why, still on foot
  private answered(t: Target, r: CommandResult[]) {
    const nav = this.nav, no = r.find((x) => !x.ok);
    if (!r.some((x) => x.ok)) {
      this.say(no?.reason === 'taken' ? (t.role === 'passenger' ? `No free seat in that ${t.label}` : `Someone is in that ${t.label}`) : no?.reason === 'far' ? `Too far from the ${t.label}`
        : no?.reason === 'loading' ? 'Road physics still loading' : `Cannot get into that ${t.label}`);
      return;
    }
    if (!nav.onFoot) return;
    nav.tookSeat();
    if (t.role === 'passenger') {
      if (t.picked) nav.startRide(t.picked);
      if (!this.passenger()?.ride(t.ref as Target['ref'] & { kind: 'car' | 'craft' }, t.craft?.type ?? 'car', t.label)) nav.flyUp();
    } else if (t.picked) {
      nav.startRide(t.picked);
      this.shells().find((s) => s.id === 'drive')?.enter();
    } else if (t.craft) {
      const c = nav.sim?.crafts().find((q) => q.id === t.craft!.id);
      const shell = c && this.shells().find((s) => s.boards?.includes(c.type));
      if (c && shell) shell.board?.(c);
    }
  }

  // the seat switch answered: the shell of the role now held takes over from the one now on, which leaves no seat
  // (the host moved the player already); from one passenger's seat to another the rider's shell stays on and finds
  // the new seat's gun
  private changed(was: Seat, r: CommandResult) {
    const nav = this.nav, from = nav.craft, e = was.entity;
    if (!r.ok || !from) { if (!r.ok) this.say('No other seat is free'); return; }
    if (r.role === was.role || (e.kind !== 'car' && e.kind !== 'craft')) return;
    const c = e.kind === 'craft' ? nav.sim?.crafts().find((q) => q.id === e.id) : null;
    if (r.role === 'passenger') this.passenger()?.ride({ kind: e.kind, id: e.id }, c?.type ?? 'car', c ? craftLabel(c.type) : nav.ride?.label ?? 'car', from);
    else if (c) this.shells().find((s) => s.boards?.includes(c.type))?.board?.(c, from);
    else this.shells().find((s) => s.id === 'drive')?.enter();
  }

  // the nearest within reach, the one looked at first
  private find(): Target | null {
    const nav = this.nav, sim = nav.sim, life = nav.life, me = nav.mapPose();
    if (!sim) return null;
    let best: Target | null = null, bs = Infinity;
    const consider = (box: Box, t: Omit<Target, 'dist'>) => {
      const d = fromBox(me, box);
      if (d > REACH || Math.abs(me.y - box.y) > REACH) return;
      const look = Math.atan2(box.x - me.x, box.z - me.z) - me.h, s = d + 2 * (1 - Math.cos(look));
      if (s < bs) { bs = s; best = { ...t, dist: d }; }
    };
    const driven = new Map(sim.drivers()), aboard = new Map<string, number>();
    for (const [kind, id] of sim.passengers()) aboard.set(`${kind} ${id}`, (aboard.get(`${kind} ${id}`) ?? 0) + 1);
    // (a seat beside another player only while one is free: the snapshot says who holds them, so a full one is not
    // offered to be refused; the host still decides)
    const free = (kind: 'car' | 'craft', id: number, seats: readonly { role: string }[]) =>
      seats.filter((s) => s.role === 'passenger').length > (aboard.get(`${kind} ${id}`) ?? 0);
    for (const { picked, pose, agent } of life?.near('car', me, 20) ?? []) {
      if (agent.kind !== 'car') continue;
      const id = picked.ref.id, by = driven.get(id);
      // (a car another player drives: beside them)
      if (by === sim.player || (by && !free('car', id, SEATS.car[vehicleOf(agent).id]))) continue;
      const shape = carShape(agent);
      consider({ ...pose, r: shape.hx, l: shape.hz }, { ref: { kind: 'car', id }, role: by ? 'passenger' : 'driver', label: picked.label, picked, astride: !!vehicleOf(agent).astride });
    }
    for (const c of sim.crafts()) {
      const p = c.core.pose, seats = SEATS.craft[c.type], along = (c.pilot !== null && c.pilot !== sim.player) || seats[0].role === 'passenger';
      if (c.type === NOT_BOARDED && (c.pilot !== null || (c.core as { ended?: boolean }).ended)) continue;
      // (one another flies: beside them; one with no controls, the gun's: at it)
      if (along ? !this.passenger() || !free('craft', c.id, seats) : c.pilot !== null || !this.shells().some((s) => s.boards?.includes(c.type))) continue;
      consider(craftBox(c.type, p), { ref: { kind: 'craft', id: c.id }, role: along ? 'passenger' : 'pilot', label: craftLabel(c.type), craft: c });
    }
    return best;
  }
}
