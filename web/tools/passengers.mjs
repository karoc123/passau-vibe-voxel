// Riding along in another player's craft, through the real host (host/node.ts nodeHost, SimServer sessions, a client
// per player over a CloneLink, so commands cross as JSON) on a synthetic flat world: a player on foot beside a
// hovercraft another flies takes a passenger's seat; another page sees their body gone and them aboard; their input
// steers nothing; flown far off, their own page still has the craft where the host has it; out onto foot beside it;
// back in; the pilot gets out and the passenger stays aboard, the pilot's seat free for the next; a helicopter takes
// three passengers and refuses a fourth; the armoured car seats four (driver, turret, two more), not five, and drives
// on with them; a player without a body (orbit mode) is refused; the craft taken away puts its
// passengers on foot beside where it was, on the ground under it. What the players see of it (view/life.ts and
// view/avatars.ts drawing another page's street life, sim/seats.ts, three.js in Node, no renderer): a passenger sits
// in their seat in the cabin, legs forward, a place for the name over the head, following the craft as it is flown
// and not standing on foot beside it; three in the helicopter each in a seat of their own under its roof. Getting in
// (nav/board.ts): a craft with a free seat beside another's pilot is offered to ride along in, a full one not. The
// pilot's page draws the craft in every frame after getting out of it (view/crafts/crafts-view.ts). Over a link that
// holds each message 70 ms, the pilot's page (prediction on) keeps the passenger within 3 cm of their seat on the craft
// as it draws it, every frame of a flight, while the snapshot's craft lies metres off. A page beside a parked car sees
// its passenger and its driver through the side windows (a ray meets their figure first), from behind and ahead through
// its rear window and windscreen, an empty car stays closed; every type with a cabin the same; each at its boxes (seen
// from afar) and its finer look (seen from beside it); the driver's own page draws them in it from the chase
// view, not from their own eyes. Another page sees each craft's pilot through its glass (the drone has none); a
// passenger's page draws the pilot and the others, itself only from the chase view; from each seat's eyes no other
// figure is within the camera's near plane. From every seat of every vehicle (a craft's seats' eyes and guns, a car's first-person
// view and guns) the camera is in no solid part of its look and sees the world below the horizon past it.
// Out by key: X out of any vehicle (the helicopter, hovercraft and drone keep E for themselves), E where it is free.
// usage (in web/): node tools/passengers.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 76');

// (Boarding listens for its key on the window: none here)
globalThis.addEventListener ??= () => {};

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { craftOf } = await imp('src/sim/crafts/index.ts');
const GYROPLANE = craftOf('gyroplane').tuning.law, BOMBER = craftOf('bomberPlane').tuning.law;
const { STEP } = await imp('src/sim/road-net.ts');
const { DEFAULT_TUNING } = await imp('src/sim/tuning.ts');
const { fromBox } = await imp('src/sim/walk-bounds.ts');
const { craftBox } = await imp('src/sim/solids.ts');
const { SPAWN_HEIGHT } = await imp('src/sim/craft/craft-collision.ts');
const { StreetLife } = await imp('src/view/life.ts');
const { HIPS } = await imp('src/view/avatars.ts');
const { FIGURE_SCALE: FS } = await imp('src/sim/figure.ts');
// (the middle of a seated figure's head and its top over its hips)
const HEAD = 0.75 * FS, TOP = 0.97 * FS;
const { CraftsView } = await imp('src/view/crafts/crafts-view.ts');
const { Boarding } = await imp('src/nav/board.ts');
const { craftShow } = await imp('src/view/crafts/index.ts');
const { SEATS, plainSeat, placeOf } = await imp('src/sim/seats.ts');
const { seatEye, SEAT_NEAR } = await imp('src/sim/seat-spec.ts');
const seatPlace = (kind, type, index) => placeOf(SEATS[kind][type], { role: 'passenger', index });
const pilotPlace = (type) => placeOf(SEATS.craft[type], { role: 'pilot', index: 0 });
const { VEHICLES, VEHICLE_IDS } = await imp('src/sim/vehicles.ts');
const { WorldModel } = await imp('src/world/model.ts');
const { fetchGzip } = await imp('src/fetch.ts');
const { CRAFT_SCALE } = await imp('src/sim/craft/craft-motion.ts');
const BOARD = DEFAULT_TUNING.walk.board;

const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));

const G = 5;
// (a pond in a corner for the boat)
const pond = (x, z) => x >= 420 && z < 60;
const { dir, data } = await synthData({ size: [512, 256], ground: (x, z) => (pond(x, z) ? G - 1 : G), surface: (x, z) => (pond(x, z) ? 'water' : 'road'), boxes: [] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 30 }, data);
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const all = [], lives = [], views = [];
const add = (name) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  const p = { c, link, name };
  all.push(p);
  return p;
};
// where the pages' street life is seen from: far from what is checked (the vehicles' far looks), or beside it (their
// finer looks near the camera, view/near-cars.ts)
let viewer = { x: 0, z: 0 };
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const p of all) p.c.update(STEP);
    host.update(STEP);
    for (const p of all) p.link.deliver();
    for (const l of lives) l.update(STEP, 0, viewer);
    for (const [v, c] of views) v.update(c, STEP, 0, false);
    await settle();
  }
};
// a page's street life drawn as its frames go (in a scene of its own), and the crafts other players fly
const watch = (p) => {
  const scene = new THREE.Scene(), life = new StreetLife(scene, p.c), crafts = new THREE.Group();
  scene.add(crafts);
  lives.push(life);
  views.push([new CraftsView(crafts), p.c]);
  return { scene, life, crafts };
};
// what a ray from `from` to `to` meets first in page W's scene that is drawn and not glass seen through
const ray = new THREE.Raycaster(), eye = new THREE.PerspectiveCamera();
const firstSeen = (W, from, to) => {
  W.scene.updateMatrixWorld(true);
  // (a look's levels of detail as a renderer would pick them for an eye at from)
  eye.position.copy(from);
  eye.updateMatrixWorld(true);
  W.scene.traverse((o) => { if (o.isInstancedMesh) o.boundingSphere = null; if (o.isLOD) o.update(eye); });
  ray.set(from, to.clone().sub(from).normalize());
  ray.far = from.distanceTo(to) + 1;
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  return ray.intersectObject(W.scene, true).find((h) => shown(h.object) && !h.object.material.transparent)?.object ?? null;
};
// the levels a vehicle is drawn at (its finer look near the camera, its boxes further off), the far one last; at
// level, page W's street life seen from beside (x, z) or from far off, a few frames drawn so: what it draws a vehicle
// of type vt opened (a player in it) with, or null when not with that level's meshes
const LEVELS = ['near', 'far'];
const seenAt = async (level, W, vt, x, z) => {
  viewer = level === 'near' ? { x, z } : { x: 0, z: 0 };
  await tick(2);
  const M = W.life.M, V = level === 'near' ? M.near[vt]?.open : M.open[vt];
  return V && V.body.count > 0 ? `${level} meshes, ${V.body.count} drawn` : null;
};
// player name's figure as page W draws it, if it does
const shownFigure = (W, name) => {
  const f = W.life.avatars.figure(name);
  for (let o = f?.group; o; o = o.parent) if (!o.visible) return null;
  return f?.group.parent ? f : null;
};
const of = (f, o) => { for (let p = o; p; p = p.parent) if (p === f.group) return true; return false; };
// whether page W sees name's head from m metres off along its own figure's direction (x left, y up, z ahead), or what it
// meets first
const seesHead = (W, name, dir, m = 5) => {
  const f = shownFigure(W, name);
  if (!f) return 'not drawn';
  W.scene.updateMatrixWorld(true);
  const head = f.group.localToWorld(new THREE.Vector3(0, HIPS + HEAD, 0));
  const from = f.group.localToWorld(new THREE.Vector3(0, HIPS + HEAD, 0).addScaledVector(new THREE.Vector3(...dir).normalize(), m));
  const hit = firstSeen(W, from, head);
  return of(f, hit) ? null : `${hit?.name || hit?.type || 'nothing'} met first`;
};
// player name's figure as page W draws it, sitting: its hips and the top of its head in craft id's frame as W draws
// the craft (metres of its look: s its scale), its legs' angle, its name's place over the hips (m), on foot or not
const sitting = (W, p, name, id, s = 1) => {
  const f = W.life.avatars.figure(name), c = p.c.crafts().find((o) => o.id === id);
  if (!f || !c) return null;
  W.scene.updateMatrixWorld(true);
  const d = c.core.drawn(p.c.time.alpha), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-d.pitch, d.h, d.bank ?? d.roll, 'YXZ')).invert();
  const local = (v) => v.sub(new THREE.Vector3(d.x, d.y, d.z)).applyQuaternion(q).divideScalar(s);
  const hips = f.group.localToWorld(new THREE.Vector3(0, HIPS, 0)), label = f.label.getWorldPosition(new THREE.Vector3());
  return { hips: local(hips.clone()), top: local(f.group.localToWorld(new THREE.Vector3(0, HIPS + TOP, 0))), legs: f.legs[0].rotation.x,
    label: label.y - hips.y, onFoot: W.life.avatarsDrawn().some((a) => a.player === name) };
};
// in the hovercraft's cabin (its look: 4.2 m across, from 2.6 m aft to 4 m forward of the origin, the roof at 2.6 m),
// the head in its window band (1.3 to 2.05 m up), the legs forward, a name's place over the head
const inCabin = (t) => !!t && Math.abs(t.hips.x) < 2 && t.hips.z > -2.6 && t.hips.z < 4 && t.hips.y > 0.5 && t.top.y < 2.6
  && t.top.y - 0.4 > 1.3 && t.top.y - 0.15 < 2.05 && t.legs < -1 && t.label > TOP && !t.onFoot;
// what a page on foot at pose is offered to get into (nav/board.ts), as its button says
const offer = (p, pose) => {
  const b = new Boarding({ sim: p.c, life: null, onFoot: true, mapPose: () => pose, feet: pose, arms: { offer: () => null } }, () => [], () => {}, () => ({}));
  b.update();
  return b.label(false);
};
const walk = (p, x, z, h = 0) => {
  p.c.send({ kind: 'view', view: { focus: { x, z } } });
  p.c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h, moving: false } } });
};
const avatarOf = (c, name) => c.traffic.avatars.find((a) => a.player === name);
const seatOf = (p) => p.c.seat();
const aboard = (p, id) => { const s = seatOf(p); return s?.role === 'passenger' && s.entity.kind === 'craft' && s.entity.id === id; };
const board = async (p, id, role = 'passenger') => {
  p.c.results('enterSeat');
  p.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id }, role });
  await tick(2);
  return p.c.results('enterSeat');
};
const craft = (id) => host.sim.crafts.get(id);
const boxOf = (id) => craftBox(craft(id).type, craft(id).core.pose);
// a spot d m off a craft's side (side 1 or -1), along m along it
const beside = (id, side, d, along = 0) => {
  const b = craftBox(craft(id).type, craft(id).core.pose), c = Math.cos(b.h), s = Math.sin(b.h), a = side * (b.r + d);
  return { x: b.x + a * c + along * s, z: b.z - a * s + along * c };
};
const spawn = async (p, type, x, z, h, y = G + SPAWN_HEIGHT[type], extra = {}) => {
  walk(p, x - 15, z);
  await tick(3);
  p.c.send({ kind: 'request', request: { kind: 'craft', type, spot: { x, y, z, h, ...extra } } });
  await tick(30);
  return p.c.craftOf();
};

// the hovercraft: A flies, B rides along, C watches
{
  const A = add('A'), B = add('B'), C = add('C'), W = watch(C);
  const hover = await spawn(A, 'hovercraft', 100, 100, Math.PI / 2);
  check(hover?.type === 'hovercraft', 'a hovercraft made, its maker its pilot');
  const id = hover.id;
  let s = beside(id, 1, 1);
  walk(B, s.x, s.z);
  s = beside(id, -1, 4);
  walk(C, s.x, s.z);
  await tick(3);
  check(seatOf(B)?.role === 'walker' && !!avatarOf(C.c, 'B'), 'a player on foot beside it, seen by another page');
  const sb = beside(id, 1, 1), sbOffer = offer(B, { x: sb.x, y: G, z: sb.z, h: 0 });
  check(sbOffer === 'Ride along in hovercraft', `beside it another flies, a seat in it offered (${sbOffer})`);

  let r = await board(B, id, 'pilot');
  check(r.length === 1 && !r[0].ok && r[0].reason === 'taken', `its pilot's seat refused as taken (${JSON.stringify(r)})`);
  r = await board(B, id);
  check(r.some((x) => x.ok) && aboard(B, id), `a passenger's seat taken beside it (${JSON.stringify(r)})`);
  await tick(2);
  check(!avatarOf(C.c, 'B') && C.c.passengers().some(([k, c, p]) => k === 'craft' && c === id && p === 'B'),
    'another page sees the body gone and the player aboard');
  const seen = sitting(W, C, 'B', id);
  check(inCabin(seen), `another page draws the passenger sitting in the cabin, the head in its windows, the legs forward, a name over them (${JSON.stringify(seen)})`);

  const p0 = { ...craft(id).core.pose };
  for (let i = 0; i < 45; i++) {
    B.c.send({ kind: 'seatInput', role: 'pilot', input: { drive: 1, turn: 1, lift: 0, side: 0 } });
    await tick(1);
  }
  const p1 = craft(id).core.pose;
  check(Math.hypot(p1.x - p0.x, p1.z - p0.z) < 0.5 && aboard(B, id), `the passenger's input steers nothing (moved ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)} m)`);

  let away = 0, followed = 0;
  for (let i = 0; i < 150; i++) {
    A.c.send({ kind: 'seatInput', role: 'pilot', input: { drive: 1, turn: 0, lift: 0, side: 0 } });
    // (C keeps it in view, walking along)
    const q = craft(id).core.pose;
    C.c.send({ kind: 'view', view: { focus: { x: q.x, z: q.z } } });
    await tick(1);
    if (inCabin(sitting(W, C, 'B', id))) followed++; else away++;
  }
  check(away === 0 && followed === 150, `the passenger sits in it in every frame as it is flown off (${followed} in, ${away} not)`);
  A.c.send({ kind: 'seatInput', role: 'pilot', input: { drive: -1, turn: 0, lift: 0, side: 0 } });
  await tick(60);
  A.c.send({ kind: 'seatInput', role: 'pilot', input: { drive: 0, turn: 0, lift: 0, side: 0 } });
  await tick(60);
  const p2 = craft(id).core.pose, mine = B.c.crafts().find((c) => c.id === id)?.core.pose;
  const gone = Math.hypot(p2.x - p0.x, p2.z - p0.z), off = mine ? Math.hypot(mine.x - p2.x, mine.z - p2.z) : Infinity;
  check(gone > 50 && aboard(B, id) && off < 1, `flown ${gone.toFixed(0)} m by its pilot, the passenger aboard, their page has it where the host has it (${off.toFixed(2)} m off)`);

  s = beside(id, -1, 3);
  walk(C, s.x, s.z);
  await tick(3);
  B.c.send({ kind: 'leaveSeat', pose: { x: p2.x + 50, y: p2.y, z: p2.z, h: 0, moving: false } });
  await tick(2);
  let a = avatarOf(C.c, 'B'), d = a ? fromBox(a.pose, boxOf(id)) : Infinity;
  check(seatOf(B)?.role === 'walker' && d <= BOARD + 0.01, `out on foot beside it (${d.toFixed(2)} m from its side), not where the page asked`);
  check(craft(id).pilot === 'A', 'its pilot still at the controls');

  r = await board(B, id);
  check(aboard(B, id), `back aboard (${JSON.stringify(r)})`);
  // (A's page: while its shell flies the craft the shell draws it; out of it, from the same frame on, the crafts view)
  const shown = new THREE.Group(), view = new CraftsView(shown), drawn = () => shown.children.some((g) => g.visible);
  view.update(A.c, STEP, 0, true);
  const byShell = !drawn();
  A.c.send({ kind: 'leaveSeat' });
  let gap = 0;
  for (let i = 0; i < 30; i++) {
    view.update(A.c, STEP, 0, false);
    if (!drawn()) gap++;
    await tick(1);
  }
  check(byShell && gap === 0, `the pilot's page draws the craft in every frame after getting out (${gap} frames not; left to the shell while flying ${byShell})`);
  check(craft(id)?.pilot === null && aboard(B, id), 'the pilot out, the passenger stays aboard');
  s = beside(id, -1, 1);
  walk(A, s.x, s.z);
  await tick(3);
  r = await board(A, id, 'pilot');
  check(craft(id).pilot === 'A' && aboard(B, id), `the pilot's seat free for the next (${JSON.stringify(r)})`);

  // a second passenger, then the craft taken away under both
  r = await board(C, id);
  check(aboard(C, id), `a second passenger aboard (${JSON.stringify(r)})`);
  const b = boxOf(id);
  host.sim.removeCraft(id);
  await tick(3);
  const out = ['B', 'C'].map((n) => avatarOf(A.c, n));
  const ds = out.map((x) => (x ? fromBox(x.pose, b) : Infinity));
  check(seatOf(B)?.role === 'walker' && seatOf(C)?.role === 'walker' && ds.every((x) => x <= BOARD + 0.01) && out.every((x) => Math.abs(x.pose.y - G) < 0.6),
    `taken away: its passengers on foot beside where it was, on the ground (${ds.map((x) => x.toFixed(2))} m)`);
}

// the helicopter: one passenger, not two; one without a body is refused
{
  const P = add('P'), riders = ['R1', 'R2'].map(add), O = add('O'), W = watch(O), W1 = watch(riders[0]);
  const heli = await spawn(P, 'helicopter', 350, 120, 0);
  check(heli?.type === 'helicopter', 'a helicopter made');
  const id = heli.id;
  riders.forEach((p, i) => { const s = beside(id, i % 2 ? -1 : 1, 1, i < 2 ? -1 : 1); walk(p, s.x, s.z); });
  O.c.send({ kind: 'view', view: { focus: { x: 350, z: 120 } } });
  await tick(3);
  const spot = (i) => { const s = beside(id, i % 2 ? -1 : 1, 1, i < 2 ? -1 : 1); return { x: s.x, y: G, z: s.z, h: 0 }; };
  const before = offer(riders[1], spot(1));
  const answers = [];
  for (const p of riders) answers.push(await board(p, id));
  const ok = riders.filter((p) => aboard(p, id)).length, last = answers[1];
  check(ok === 1 && last.length === 1 && !last[0].ok && last[0].reason === 'taken' && seatOf(riders[1])?.role === 'walker',
    `one passenger aboard, the second refused as taken (${JSON.stringify(last)})`);
  const full = offer(riders[1], spot(1));
  check(before === 'Ride along in helicopter' && full === null, `beside it the seat offered while one is free (${before}), not once it is full (${full})`);
  await tick(2);
  const S = CRAFT_SCALE.helicopter, three = riders.slice(0, 1).map((p) => sitting(W, O, p.name, id, S));
  // (inside its body: 1.5 m across, 1.35 m aft and 1.25 m forward of the origin, the roof 0.875 m up, before the scale)
  const inside = three.every((t) => t && Math.abs(t.hips.x) < 0.75 && t.hips.z > -1.35 && t.hips.z < 1.25 && t.top.y < 0.875 && t.legs < -1 && !t.onFoot);
  const apart = three.every((t, i) => three.every((u, j) => i === j || (t && u && t.hips.distanceTo(u.hips) > 0.35)));
  check(inside && apart, `another page draws the passenger sitting in its cabin under its roof (hips, head's top: ${three.map((t) => t && `${[t.hips.x, t.hips.y, t.hips.z].map((v) => v.toFixed(2))} ${t.top.y.toFixed(2)}`).join('; ')})`);
  // a passenger's own page: the pilot at the front; themself too while the camera follows the craft, not from their
  // own seat's eyes
  const others = ['P'].map((n) => [n, sitting(W1, riders[0], n, id, S)]);
  const chased = !!shownFigure(W1, 'R1');
  W1.life.ownEyes = true;
  await tick(1);
  const fromSeat = { own: !!shownFigure(W1, 'R1'), others: ['P'].filter((n) => shownFigure(W1, n)).length };
  W1.life.ownEyes = false;
  const pilot = pilotPlace('helicopter'), atWheel = others[0][1]?.hips.distanceTo(new THREE.Vector3(pilot.x, pilot.y, pilot.z).divideScalar(S));
  check(others.every(([, t]) => t && !t.onFoot) && atWheel < 0.05 && chased && !fromSeat.own && fromSeat.others === 1,
    `a passenger's page draws the pilot at the controls (${atWheel?.toFixed(2)} m off its seat); itself in the chase view (${chased}), not from its seat's eyes (${fromSeat.own ? 'drawn' : 'not drawn'}, the pilot ${fromSeat.others ? 'drawn' : 'not drawn'})`);
  // the seat view's eyes (nav/passenger.ts): no one else's figure within the camera's near plane of them
  W.scene.updateMatrixWorld(true);
  const c = O.c.crafts().find((o) => o.id === id), dr = c.core.drawn(O.c.time.alpha);
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-dr.pitch, dr.h, dr.bank, 'YXZ'));
  const near = O.c.passengers().filter(([k, cid]) => k === 'craft' && cid === id).map(([, , who, i]) => {
    const e = seatEye(seatPlace('craft', 'helicopter', i)), eye = new THREE.Vector3(e.x, e.y, e.z).applyQuaternion(turn).add(new THREE.Vector3(dr.x, dr.y, dr.z));
    let d = Infinity;
    for (const n of ['P', 'R1']) {
      if (n === who) continue;
      W.life.avatars.figure(n)?.group.traverse((m) => { if (m.isMesh) d = Math.min(d, new THREE.Box3().setFromObject(m).distanceToPoint(eye)); });
    }
    return d;
  });
  check(near.length === 1 && near.every((d) => d > SEAT_NEAR), `from each seat's eyes no other figure nearer than the near plane (${near.map((d) => d.toFixed(2))} m; ${SEAT_NEAR} m)`);
  const r = await board(O, id);
  check(r.length === 1 && !r[0].ok && seatOf(O) === null, `a player without a body (orbit mode) refused (${JSON.stringify(r)})`);
}

// the pilot's own page over a slow link (its craft run ahead of the host: client/predict.ts): who rides along sits in
// their seat on the craft as it is drawn there, in every frame, never left behind where the snapshot has it
{
  const LAG = 0.07, F = STEP / 2;
  let t = 0;
  // a link to a session holding each message LAG s each way on the tool's clock t
  const lagged = (session) => {
    const up = [], down = [];
    let greeted = false;
    return {
      onHello() {}, onSnapshot() {},
      send(commands) { up.push([t + LAG, JSON.parse(JSON.stringify(commands))]); },
      close() { session.leave(); },
      pass() {
        while (up.length && up[0][0] <= t + 1e-9) for (const c of up.shift()[1]) session.send(c);
        while (down.length && down[0][0] <= t + 1e-9) this.onSnapshot(down.shift()[1]);
      },
      deliver() {
        if (!greeted) { greeted = true; this.onHello(session.hello); }
        down.push([t + LAG, structuredClone(session.snapshot())]);
      },
    };
  };
  const link = lagged(host.connect('P2')), world = { meta: data.meta, model: new WorldModel({ N: data.meta.tiles.N, load: (p) => fetchGzip(`data/${p}`) }), now: () => performance.now() };
  const P = { c: new MirrorSimClient(link, traffic(), null, host.hello, null, world), link, name: 'P2' };
  const scene = new THREE.Scene(), life = new StreetLife(scene, P.c), Q = add('Q');
  // a frame of P's page (a host tick every other one), then who rides along as P's page draws them on its craft
  let n = 0;
  const frame = async (input) => {
    t += F;
    if (n++ % 2 === 0) {
      for (const p of all) p.c.update(STEP);
      link.pass();
      host.update(STEP);
      for (const p of all) p.link.deliver();
      link.deliver();
    }
    link.pass();
    if (input && P.c.craftOf()) P.c.send({ kind: 'seatInput', role: 'pilot', input });
    P.c.update(F);
    life.update(F, 0, { x: 100, z: 200 });
    await settle();
  };
  P.c.send({ kind: 'view', view: { focus: { x: 100, z: 200 } } });
  P.c.send({ kind: 'request', request: { kind: 'walk', pose: { x: 90, y: G, z: 200, h: 0, moving: false } } });
  for (let i = 0; i < 10; i++) await frame();
  P.c.send({ kind: 'request', request: { kind: 'craft', type: 'hovercraft', spot: { x: 100, y: G + SPAWN_HEIGHT.hovercraft, z: 200, h: Math.PI / 2 } } });
  for (let i = 0; i < 600 && !P.c.craftOf(); i++) { await frame(); await new Promise((r) => setTimeout(r, 1)); }
  const id = P.c.craftOf()?.id;
  const s = id !== undefined && beside(id, 1, 1);
  if (s) walk(Q, s.x, s.z);
  for (let i = 0; i < 10; i++) await frame();
  Q.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id }, role: 'passenger' });
  for (let i = 0; i < 20; i++) await frame();
  check(aboard(Q, id) && P.c.craftOf()?.core !== P.c.craftOf(true)?.core, `the pilot's page runs its craft ahead over a link of ${LAG * 2000} ms round trip, a passenger aboard`);
  let worst = 0, apart = 0, seen = 0;
  const go = { drive: 1, turn: 0, lift: 0, side: 0 }, turn = { drive: 1, turn: 1, lift: 0, side: 0 };
  for (let i = 0; i < 300; i++) {
    await frame(i < 120 ? go : i < 200 ? turn : i < 240 ? go : { drive: 0, turn: 0, lift: 0, side: 0 });
    const f = life.avatars.figure('Q'), c = P.c.craftOf(), sent = P.c.craftOf(true), seat = P.c.passengers().find(([, , p]) => p === 'Q');
    if (!f || !c || !seat) { worst = Infinity; continue; }
    scene.updateMatrixWorld(true);
    const d = c.core.drawn(P.c.ownAlpha), e = sent.core.drawn(P.c.time.alpha), place = seatPlace('craft', c.type, seat[3]);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-d.pitch, d.h, d.bank ?? d.roll, 'YXZ')).invert();
    const hips = f.group.localToWorld(new THREE.Vector3(0, HIPS, 0)).sub(new THREE.Vector3(d.x, d.y, d.z)).applyQuaternion(q);
    worst = Math.max(worst, hips.distanceTo(new THREE.Vector3(place.x, place.y, place.z)));
    apart = Math.max(apart, Math.hypot(d.x - e.x, d.z - e.z));
    seen++;
  }
  check(seen === 300 && worst < 0.03 && apart > 0.5,
    `on the pilot's page the passenger sits in their seat on the craft as drawn in every frame (${seen} frames, at most ${(worst * 100).toFixed(1)} cm off; the snapshot's craft up to ${apart.toFixed(2)} m from it)`);
  link.close();
}

// a car another player drives with a passenger: a page beside it sees both through its side windows; a car nobody
// sits in keeps its solid cabin
{
  const X = 300, Z = 200, H = Math.PI / 2;
  const parked = (id, x) => ({ kind: 'car', id, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1, len: 4.6, bus: false,
    col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null, geo: { px: 0, py: 0, cx: x, cy: Z, z: G, fx: 0, fy: 1 },
    detachedPose: { x, y: G, z: Z, h: H, pitch: 0, roll: 0 } });
  const car = parked(9001, X), empty = parked(9002, X + 12);
  host.sim.traffic.detachedCars.push(car, empty);
  const D = add('D'), E = add('E'), V = add('V'), W = watch(V), WD = watch(D);
  walk(D, X, Z - 1.6);
  walk(E, X, Z + 1.6);
  walk(V, X + 6, Z - 8);
  await tick(5);
  await host.sim.loadPhysics({ x: X, z: Z });
  D.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: car.id }, role: 'driver' });
  await tick(5);
  E.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: car.id }, role: 'passenger' });
  await tick(10);
  check(seatOf(D)?.role === 'driver' && seatOf(E)?.role === 'passenger', `one at the wheel of a parked car, another beside them (${JSON.stringify([seatOf(D), seatOf(E)])})`);
  const side = new THREE.Vector3(Math.cos(H), 0, -Math.sin(H));
  for (const level of LEVELS) {
    const how = await seenAt(level, W, 'car', X, Z);
    const d = W.life.drawn('car', car.id);
    const looks = [['E', -1, 'the passenger'], ['D', 1, 'the driver']].map(([name, s, who]) => {
      const f = W.life.avatars.figure(name);
      if (!f || !d) return `${who}: not drawn`;
      const head = f.group.localToWorld(new THREE.Vector3(0, HIPS + HEAD, 0)), hit = firstSeen(W, head.clone().addScaledVector(side, 4 * s), head);
      return of(f, hit) ? null : `${who}: ${hit?.type ?? 'nothing'} met first`;
    });
    check(how && looks.every((l) => l === null), `a page beside the car (${level} look) sees the passenger and the driver through its side windows (${how ?? 'not drawn at that level'}; ${looks.filter(Boolean).join('; ') || 'both'})`);
    const at = new THREE.Vector3(X + 12, G + 1.3, Z), hit = firstSeen(W, at.clone().addScaledVector(side, -4), at);
    check(hit?.isInstancedMesh && !hit.material.transparent, `a car nobody sits in keeps its solid cabin (${level} look; a ray at its windows meets ${hit?.type ?? 'nothing'})`);
    // from behind, through the rear window; from ahead, through the windscreen
    const ends = [['V', 'E', [0, 0, -1]], ['V', 'D', [0, 0, 1]]].map(([, who, dir]) => [who, dir[2] < 0 ? 'behind' : 'ahead', seesHead(W, who, dir, 6)]);
    check(ends.every(([, , l]) => l === null), `a page sees who sits in the car (${level} look) from behind and from ahead, through its rear window and windscreen (${JSON.stringify(ends)})`);
  }
  // the driver's own page: themself in the car from the chase view behind it; from the driver's eyes no own figure,
  // the passenger still beside them
  const chase = seesHead(WD, 'D', [0, 0.1, -1], 8);
  WD.life.ownEyes = true;
  await tick(2);
  const eyes = { own: !!shownFigure(WD, 'D'), passenger: seesHead(WD, 'E', [-1, 0, 0], 4) };
  WD.life.ownEyes = false;
  check(chase === null && !eyes.own && eyes.passenger === null,
    `the driver's own page draws them in the car seen from behind (${chase ?? 'seen'}), not from their own eyes (${eyes.own ? 'drawn' : 'not drawn'}), the passenger there either way (${eyes.passenger ?? 'seen'})`);
}

// These cabins must keep their occupants visible at each level they are drawn at, including when a player uses the
// menu to change the type: every type whose seats are all seats in its cabin (not a gun's mount, not a saddle sat astride)
// has a place here.
const CABIN_AT = { van: [340], camper: [380], offroad: [420, 'car'], city: [455, 'car'], classic: [484, 'car'], police: [483, 'car', 162],
  electric: [445, 'car', 162], tractor: [406, 'car', 162], ape: [369, 'car', 162], coupe: [330, 'car', 162], pickup: [296, 'car', 162],
  bus: [240, 'bus', 230] };
const cabins = VEHICLE_IDS.filter((id) => id !== 'car' && !VEHICLES[id].astride && !SEATS.car[id].some((s) => s.mount));
check(cabins.every((id) => CABIN_AT[id]), `every type with a cabin is checked for its occupants seen (${cabins.filter((id) => !CABIN_AT[id]).join(', ') || 'all'})`);
for (const [id, vt, X, type = vt, Z = 200] of cabins.filter((vt) => CABIN_AT[vt]).map((vt, i) => [9040 + i, vt, ...CABIN_AT[vt]])) {
  const H = Math.PI / 2, choice = type !== vt ? vt : undefined;
  const car = { kind: 'car', id, vt: type, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1, len: VEHICLES[type].len, bus: false,
    col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null, geo: { px: 0, py: 0, cx: X, cy: Z, z: G, fx: 0, fy: 1 },
    detachedPose: { x: X, y: G, z: Z, h: H, pitch: 0, roll: 0 } };
  host.sim.traffic.detachedCars.push(car);
  const [d, e] = [`D-${vt}`, `E-${vt}`], D = add(d), E = add(e), V = add(`V-${vt}`), W = watch(V);
  walk(D, X, Z - 1.6);
  walk(E, X, Z + 1.6);
  walk(V, X + 6, Z - 8);
  await tick(5);
  await host.sim.loadPhysics({ x: X, z: Z });
  D.c.send({ kind: 'enterSeat', entity: { kind: 'car', id }, role: 'driver', ...(choice && { choice }) });
  await tick(5);
  E.c.send({ kind: 'enterSeat', entity: { kind: 'car', id }, role: 'passenger' });
  await tick(10);
  const selected = V.c.traffic.detachedCars.find((c) => c.id === id)?.vt === vt;
  if (SEATS.car[vt].length === 1) {
    for (const level of LEVELS) {
      const how = await seenAt(level, W, vt, X, Z), head = seesHead(W, d, [1, 0, 0], 4);
      check(how && selected && seatOf(D)?.role === 'driver' && seatOf(E)?.role === 'walker' && head === null,
        `the ${VEHICLES[vt].name} (${level} look) selectable from the driver's seat appears on another page with its driver visible and no spare seat (${how ?? 'not drawn at that level'}; ${head ?? 'seen'})`);
    }
    continue;
  }
  for (const level of LEVELS) {
    const how = await seenAt(level, W, vt, X, Z);
    const seen = { level: how ? null : 'not drawn at that level', type: selected ? null : 'wrong vehicle type',
      seated: seatOf(D)?.role === 'driver' && seatOf(E)?.role === 'passenger' ? null : 'not seated',
      side: [seesHead(W, e, [-1, 0, 0], 4), seesHead(W, d, [1, 0, 0], 4)].find(Boolean) ?? null,
      behind: seesHead(W, e, [0, 0, -1], 9), ahead: seesHead(W, d, [0, 0, 1], 9) };
    check(Object.values(seen).every((l) => l === null), `a page sees who sits in a ${vt} (${level} look) through its side windows, from behind through its rear window and from ahead through its windscreen (${JSON.stringify(seen)})`);
  }
  if (vt === 'electric') {
    const input = (gas) => D.c.send({ kind: 'seatInput', role: 'driver', input: { gas, brake: 0, steer: 0, handbrake: false } });
    input(1);
    await tick(18);
    const speed = D.c.driver()?.kmh;
    input(0);
    await tick(10);
    check(speed > 12 && D.c.driver()?.kmh < speed && D.c.driver()?.body?.fuel !== undefined
      && V.c.traffic.detachedCars.find((c) => c.id === id)?.brake === 1,
      'the electric driver sees charge and slows on lift-off while the other page sees its brake lights');
  }
  if (VEHICLES[vt].signal) {
    const light = () => W.life.signals.group.getObjectByName('signal-lamp');
    const signal = () => V.c.traffic.detachedCars.find((c) => c.id === id)?.signal;
    const toggle = () => D.c.send({ kind: 'signal', car: id });
    E.c.send({ kind: 'signal', car: id });
    D.c.send({ kind: 'signal', car: id - 1 });
    await tick(4);
    check(!signal() && !light(), 'the passenger and the wrong car command leave the police signal off');
    toggle();
    await tick(5);
    const start = light()?.position.clone();
    await tick(5);
    const siren = W.life.signals.loops[0];
    check(signal() && !!start && light()?.position.distanceTo(start) > 0.6 && siren?.key === `car${id}` && Math.abs(siren.at.x - X) < 1,
      `a spectator sees the blue lights alternate on the ${VEHICLES[vt].name} and hears its siren from the car`);
    toggle();
    await tick(5);
    check(signal() === false && !light() && !W.life.signals.loops.length, 'switching off removes the blue lights and the siren for the other page');
    toggle();
    await tick(5);
    D.c.send({ kind: 'changeSeat' });
    await tick(5);
    check(seatOf(D)?.role === 'passenger' && signal() === false && !light(), 'leaving the wheel stops the signal even while the former driver remains a passenger');
  }

}

// the armoured car (taken as the menu's Vehicles take it: a parked car's wheel with the type chosen) seats four: its
// driver, the turret's gunner, two more; a fifth refused; it drives on with all four aboard
{
  const id = 9030, X = 380, Z = 100, ref = { kind: 'car', id };
  host.sim.traffic.detachedCars.push({ kind: 'car', id, vt: 'car', e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1, len: VEHICLES.car.len, bus: false,
    col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null, geo: { px: 0, py: 0, cx: X, cy: Z, z: G, fx: 0, fy: 1 },
    detachedPose: { x: X, y: G, z: Z, h: 0, pitch: 0, roll: 0 } });
  const crew = ['AD', 'AG', 'AP', 'AQ', 'AR'].map((n, i) => { const p = add(n); walk(p, X + (i % 2 ? -2 : 2), Z - 2 + i); return p; });
  await tick(5);
  await host.sim.loadPhysics({ x: X, z: Z });
  crew[0].c.send({ kind: 'enterSeat', entity: ref, role: 'driver', choice: 'armouredCar' });
  await tick(6);
  for (const p of crew.slice(1)) { p.c.send({ kind: 'enterSeat', entity: ref, role: 'passenger' }); await tick(4); }
  await tick(4);
  const held = crew.map((p) => { const q = seatOf(p); return q ? `${q.role} ${q.index}` : 'none'; });
  const vt = crew[4].c.traffic.detachedCars.find((c) => c.id === id)?.vt;
  const z0 = host.sim.traffic.detachedCars.find((c) => c.id === id)?.detachedPose?.z ?? Z;
  for (let i = 0; i < 40; i++) { crew[0].c.send({ kind: 'seatInput', role: 'driver', input: { gas: 1, brake: 0, steer: 0, handbrake: false } }); await tick(1); }
  const moved = (host.sim.traffic.detachedCars.find((c) => c.id === id)?.detachedPose?.z ?? Z) - z0;
  const aboard = crew.slice(0, 4).every((p) => seatOf(p)?.entity.id === id);
  check(vt === 'armouredCar' && JSON.stringify(held) === JSON.stringify(['driver 0', 'passenger 0', 'passenger 1', 'passenger 2', 'walker 0']) && moved > 3 && aboard,
    `four players board the armoured car (the driver, the turret's gunner, two more), a fifth refused, and it drives on with them (${vt}: ${held.join(', ')}; ${moved.toFixed(1)} m in 2 s)`);
  crew[0].c.send({ kind: 'seatInput', role: 'driver', input: { gas: 0, brake: 1, steer: 0, handbrake: true } });
  for (const p of crew) p.c.send({ kind: 'leaveSeat' });
  await tick(3);
}

// the crafts' pilots seen by another page through the glass round them: the helicopter's front glass, the hovercraft's
// wheelhouse, the boat's, the floatplane's, the jet's and the combat plane's cockpits, the Zille's open stern, the
// paraglider's harness; none in a drone
{
  const V = add('PV'), W = watch(V), seen = [];
  const flights = [
    ['helicopter', 60, 220, G + SPAWN_HEIGHT.helicopter, 0, [[0, 0, 1]]],
    ['hovercraft', 120, 220, G + SPAWN_HEIGHT.hovercraft, 0, [[0, 0, 1], [1, 0, 0]]],
    ['boat', 470, 30, G - 1, 0, [[1, 0.3, 0]]],
    ['zille', 492, 26, G - 1, 0, [[1, 0.3, 0]]],
    ['gyroplane', 170, 190, G + 20, 0, [[1, 0.3, 0]]],
    ['floatplane', 200, 230, G + 20, 0, [[1, 0, 0]]],
    ['jet', 260, 230, G + 20, 0, [[1, 0.3, 0]]],
    ['fighter', 380, 230, G + 20, 0, [[1, 0.3, 0], [0, 1, 0]]],
    ['gunship', 440, 225, G + SPAWN_HEIGHT.gunship, 0, [[1, 0, 0], [0, 0, 1]]],
    ['paraglider', 320, 230, G + 60, 0, [[0, 0, 1]]],
  ];
  for (const [type, x, z, y, h, dirs] of flights) {
    const P = add(`F${seen.length}`);
    walk(P, x - 15, z);
    await tick(3);
    P.c.send({ kind: 'request', request: { kind: 'craft', type, spot: { x, y, z, h } } });
    V.c.send({ kind: 'view', view: { focus: { x, z } } });
    await tick(30);
    const c = P.c.craftOf();
    if (c) { const q = c.core.pose; V.c.send({ kind: 'view', view: { focus: { x: q.x, z: q.z } } }); }
    await tick(3);
    seen.push([type, c ? dirs.map((d) => seesHead(W, P.name, d)).find((l) => l === null) ?? seesHead(W, P.name, dirs[0]) : 'no craft']);
    if (c) host.sim.removeCraft(c.id);
  }
  check(seen.every(([, l]) => l === null) && pilotPlace('drone') === null,
    `another page sees each craft's pilot through its glass, none in a drone (${seen.map(([t, l]) => `${t}: ${l ?? 'seen'}`).join('; ')})`);
}

// The single rider banks with the hull on another page while their pilot seat remains the only seat.
{
  const P = add('Ski rider'), V = add('Ski observer'), W = watch(V);
  const c = await spawn(P, 'jetski', 452, 24, Math.PI / 2, G - 1);
  const at = pilotPlace('jetski');
  V.c.send({ kind: 'view', view: { focus: { x: 457, z: 24 } } });
  P.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: 1, steer: 0, drift: false } });
  await tick(28);
  P.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: 1, steer: 1, drift: false } });
  await tick(24);
  const remote = V.c.crafts().find((o) => o.id === c?.id), roll = remote?.core.drawn(V.c.time.alpha).roll ?? 0;
  const rider = c && sitting(W, V, P.name, c.id), figure = shownFigure(W, P.name);
  const gap = rider?.hips.distanceTo(new THREE.Vector3(at.x, at.y, at.z)) ?? Infinity;
  const hull = W.crafts.children.find((o) => o.visible && figure && o.position.distanceTo(figure.group.position) < 0.8);
  const bankGap = figure && hull ? figure.group.quaternion.angleTo(hull.quaternion) : Infinity;
  P.c.send({ kind: 'changeSeat' });
  await tick(3);
  const stayed = P.c.results('changeSeat').some((r) => !r.ok);
  check(remote?.type === 'jetski' && seatOf(P)?.role === 'pilot' && stayed && SEATS.craft.jetski.length === 1 &&
    roll > 0.27 && gap < 0.03 && bankGap < 0.01 && !rider?.onFoot && seesHead(W, P.name, [1, 0.3, 0]) === null,
  `the jet ski's single rider stays visible on its saddle as it banks (roll ${roll.toFixed(2)}, hips ${gap.toFixed(3)} m off, hull angle differs by ${bankGap.toFixed(3)} rad)`);
  if (c) host.sim.removeCraft(c.id);
}

// A kayak's paddler holds a paddle, at rest too, that strokes as the kayak goes, on their own page and on another's.
{
  const P = add('Paddler'), V = add('Paddle observer'), W = watch(V), O = watch(P);
  const c = await spawn(P, 'kayak', 470, 30, Math.PI / 2, G - 1);
  V.c.send({ kind: 'view', view: { focus: { x: 475, z: 30 } } });
  await tick(10);
  const blade = (W) => { const f = W.life.avatars.figure(P.name); return f?.paddle?.visible ? f.paddle.rotation.z : null; };
  const still = [blade(W), blade(O)];
  const sweep = [[], []];
  P.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: 1, steer: 0, drift: false } });
  for (let i = 0; i < 90; i++) { await tick(1); sweep[0].push(blade(W)); sweep[1].push(blade(O)); }
  const span = (a) => a.some((v) => v === null) ? 0 : Math.max(...a) - Math.min(...a);
  check(c?.type === 'kayak' && still.every((v) => v !== null) && span(sweep[0]) > 0.6 && span(sweep[1]) > 0.6,
    `a kayak's paddler holds a paddle (${still.map((v) => v === null ? 'none' : 'held').join(', ')}) that strokes as it goes, on another page (rolls ${span(sweep[0]).toFixed(2)} rad) and their own (${span(sweep[1]).toFixed(2)} rad)`);
  if (c) host.sim.removeCraft(c.id);
}

// Two players ride the exposed tandem seats of the gyroplane as it rolls off the ground.
{
  const P = add('Gyro pilot'), R = add('Gyro passenger'), V = add('Gyro observer'), W = watch(V);
  const c = await spawn(P, 'gyroplane', 45, 180, Math.PI / 2, G + GYROPLANE.GEAR.height, { ground: true });
  const started = c?.core.flight.state === 'ground';
  if (c) {
    const near = beside(c.id, 1, 0.7);
    walk(R, near.x, near.z);
    await tick(3);
    await board(R, c.id);
  }
  V.c.send({ kind: 'view', view: { focus: { x: 95, z: 180 } } });
  P.c.send({ kind: 'seatInput', role: 'pilot', input: { throttle: 1, pitch: 0.7, turn: 0 } });
  await tick(125);
  const flying = !!c && craft(c.id)?.core.flight.aloft;
  const pilot = shownFigure(W, P.name), passenger = shownFigure(W, R.name);
  const between = pilot && passenger ? pilot.group.position.distanceTo(passenger.group.position) : 0;
  check(started && flying && aboard(R, c.id) && between > 0.8 && between < 1 &&
    seesHead(W, P.name, [1, 0, 0]) === null && seesHead(W, R.name, [1, 0, 0]) === null,
  `a player boards the rear gyroplane seat and both occupants are visible in flight (${between.toFixed(2)} m apart)`);
  if (c) host.sim.removeCraft(c.id);
}

// every craft type, as its seats' table has them: each passenger's seat a place of its own in its look, within its box,
// and a pilot's place in every craft flown from inside it (a type added without them would seat its riders on top of
// each other, or fly with nobody at the controls)
{
  const bad = [];
  for (const [type, seats] of Object.entries(SEATS.craft)) {
    const box = craftBox(type, { x: 0, y: 0, z: 0, h: 0 }), places = [];
    for (const q of seats) {
      if (q.role === 'pilot') { if (type !== 'drone' && !pilotPlace(type)) bad.push(`${type}: no pilot's place`); continue; }
      const pl = seatPlace('craft', type, q.index);
      if (!pl) { bad.push(`${type} ${q.index}: no place`); continue; }
      if (places.some((o) => Math.hypot(o.x - pl.x, o.z - pl.z) < 0.4)) bad.push(`${type} ${q.index}: on another's place`);
      if (Math.abs(pl.x) > box.r + 0.05 || pl.z < box.z - box.l || pl.z > box.z + box.l) bad.push(`${type} ${q.index}: outside its box`);
      places.push(pl);
    }
  }
  check(bad.length === 0, `every craft type's passengers each have a seat of their own in its look, its pilot a place at the controls (${bad.join('; ') || 'all'})`);
}

// The seat switch (nav/board.ts changeSeat, the host's changeSeat), the one mechanism for every vehicle type with more
// than one seat (sim/seats.ts SEATS: every car and craft type, so one added is tried here): a player alone at the
// controls goes round its seats with a job (the controls, each gun) and one plain seat (one is as good as another) back to the controls, the button saying Change seat each time,
// the rider's shell taking over on the way off the controls and the controls' shell on the way back; with a second
// player in the seat after the controls, that seat is passed over (a two-seater: no seat offered, the first stays)
{
  const order = (seats) => seats.map((q) => `${q.role} ${q.index}`), held = (p) => { const q = seatOf(p); return q ? `${q.role} ${q.index}` : 'none'; };
  const bad = [], tried = [];
  let n = 0;
  const vehicles = [...Object.entries(SEATS.car).map(([type, seats]) => ['car', type, seats]), ...Object.entries(SEATS.craft).map(([type, seats]) => ['craft', type, seats])]
    .filter(([, , seats]) => seats.length > 1);
  for (const [kind, type, seats] of vehicles) {
    const S = add(`S${n}`), T = add(`T${n}`), X = 40 + 14 * n, Z = 160, H = Math.PI / 2;
    n++;
    let id, beside2;
    if (kind === 'car') {
      id = 9100 + n;
      host.sim.traffic.detachedCars.push({ kind: 'car', id, vt: type, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1, len: VEHICLES[type].len, bus: type === 'bus',
        col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null, geo: { px: 0, py: 0, cx: X, cy: Z, z: G, fx: 0, fy: 1 },
        detachedPose: { x: X, y: G, z: Z, h: H, pitch: 0, roll: 0 } });
      walk(S, X, Z - 1.6);
      await tick(5);
      await host.sim.loadPhysics({ x: X, z: Z });
      S.c.send({ kind: 'enterSeat', entity: { kind: 'car', id }, role: 'driver' });
      await tick(6);
      beside2 = { x: X, z: Z + 1.6 };
    } else {
      const starts = {
        boat: [470, 30, 0, G - 1],
        fireBoat: [440, 40, 0, G - 1],
        zille: [492, 26, 0, G - 1],
        gyroplane: [X, Z, 0, G + GYROPLANE.GEAR.height, { ground: true }],
        // (out of the row: its wings are wider than the others' spacing)
        bomberPlane: [X, Z + 40, 0, G + BOMBER.GEAR.height, { ground: true }],
      };
      const c = await spawn(S, type, ...(starts[type] ?? [X, Z, 0]));
      id = c?.id;
      if (c) beside2 = beside(id, 1, 0.5);
    }
    const ref = { kind, id };
    if (held(S) !== order(seats)[0]) { bad.push(`${type}: not at its controls (${held(S)})`); continue; }
    const took = { rider: 0, controls: 0 };
    const controls = { id: kind === 'car' ? 'drive' : type, boards: kind === 'car' ? [] : [type], enter: () => { took.controls++; nav.craft = controls; return true; }, board: () => { took.controls++; nav.craft = controls; return true; } };
    const rider = { id: 'passenger', ride: () => { took.rider++; nav.craft = rider; return true; } };
    const nav = { sim: S.c, craft: controls, onFoot: false, ride: { label: 'car' } };
    const b = new Boarding(nav, () => [controls], () => {}, () => rider);
    // one press of C (or the button), until the host has answered and the page's shell has followed
    const press = async () => {
      const label = b.seatLabel(), was = held(S);
      if (!b.changeSeat()) return { label, to: null };
      for (let i = 0; i < 12 && held(S) === was; i++) { await tick(1); b.update(); }
      b.update();
      return { label, to: held(S) };
    };
    const went = [], labels = new Set();
    // the round alone: every seat with a job (the controls, each gun) and one plain seat, the others as good as it
    const plain = seats.find(plainSeat);
    const round = order(seats.filter((q) => q !== seats[0] && (!plainSeat(q) || q === plain))).concat(order(seats)[0]);
    for (let k = 0; k < round.length; k++) { const r = await press(); went.push(r.to); labels.add(r.label); }
    if (JSON.stringify(went) !== JSON.stringify(round)) bad.push(`${type}: alone went ${went.join(', ')}, not ${round.join(', ')}`);
    if (labels.size !== 1 || !labels.has('Change seat')) bad.push(`${type}: the button said ${[...labels].join(' / ')}`);
    if (took.rider !== 1 || took.controls !== 1 || nav.craft !== controls) bad.push(`${type}: the shells took over ${took.rider} time(s) off the controls, ${took.controls} back`);
    // a second player in the seat after the controls
    walk(T, beside2.x, beside2.z);
    await tick(5);
    // beside a craft another flies, its button names it as the menu does (never its type's code name)
    const said = kind === 'craft' ? offer(T, { x: beside2.x, y: G, z: beside2.z, h: 0 }) : null;
    if (kind === 'craft' && said !== `Ride along in ${craftShow(type).name.toLowerCase()}`) bad.push(`${type}: beside it the button said ${said}`);
    T.c.send({ kind: 'enterSeat', entity: ref, role: 'passenger', index: 0 });
    await tick(8);
    if (held(T) !== 'passenger 0') { bad.push(`${type}: the second player not aboard (${held(T)})`); continue; }
    const r = await press(), want = seats.length > 2 ? order(seats)[2] : null;
    if (r.to !== want || (want === null) !== (r.label === null) || held(S) !== (want ?? order(seats)[0]) || held(T) !== 'passenger 0')
      bad.push(`${type}: with the next seat taken went to ${r.to} (${r.label}), not ${want}; the other in ${held(T)}`);
    // and round again: never into the other's seat, back at the controls after the seats left
    const rest = [];
    for (let k = 0; k < seats.length && want && held(S) !== order(seats)[0]; k++) rest.push((await press()).to);
    if (want && (rest.includes('passenger 0') || rest[rest.length - 1] !== order(seats)[0])) bad.push(`${type}: round with one seat taken: ${rest.join(', ')}`);
    tried.push(`${type} ${seats.length}`);
    S.c.send({ kind: 'leaveSeat' }); T.c.send({ kind: 'leaveSeat' });
    await tick(3);
    if (kind === 'craft') host.sim.removeCraft(id);
  }
  check(bad.length === 0 && tried.length === vehicles.length && tried.length >= 11,
    `Change seat goes round the seats with a job and one plain seat of every vehicle type with more than one and back to its controls, a seat another player holds passed over; beside a craft another flies, the seat offered under the name the menu shows (${bad.join('; ') || tried.join(', ')})`);
}

// E is the one key for what is within reach (nav/board.ts): out of every vehicle, the button saying so; on foot the
// weapon offered taken when it is nearer than the vehicle, else into the vehicle
{
  const keys = (id) => {
    let outs = 0;
    const b = new Boarding({ sim: null, onFoot: false, craft: { id }, seatCraft: () => null, craftView: true, mode: 'craft', getOut: () => ++outs > 0 }, () => [], () => {}, () => null);
    return { label: b.label(true), e: b.press('KeyE'), outs };
  };
  const shown = ['helicopter', 'hovercraft', 'fpv', 'drive'].map((id) => ({ id, ...keys(id) }));
  check(shown.every((k) => k.e && k.outs === 1 && k.label === 'E: get out'),
    `E gets out of the helicopter, the hovercraft, the drone and a car, the button saying so (${JSON.stringify(shown)})`);
  const afoot = (weaponAt, carAt) => {
    let took = 0, asked = 0;
    const sim = { results: () => [], held: () => null, kit: () => null, hoses: () => [], traffic: { detachedCars: [] }, send: (m) => { if (m.kind === 'enterSeat') asked++; } };
    const nav = { sim, onFoot: true, feet: { x: 0, z: 0 }, mapPose: () => ({ x: 0, y: 0, z: 0, h: 0 }), arms: { offer: () => ({ weapon: { name: 'Katana' }, dist: weaponAt }), take: () => { took++; } } };
    const b = new Boarding(nav, () => [], () => {}, () => null);
    b.target = { ref: { kind: 'car', id: 1 }, role: 'driver', label: 'car', dist: carAt };
    return { label: b.label(true), e: b.press('KeyE'), took, asked };
  };
  const near = afoot(1, 2), far = afoot(1.5, 0.5);
  check(near.label === 'E: take Katana' && near.took === 1 && near.asked === 0 && far.label === 'E: get in car' && far.took === 0 && far.asked === 1,
    `on foot E takes a weapon offered nearer than a car and gets into a car nearer than the weapon, the button saying which (${JSON.stringify({ near, far })})`);
}

// From every seat of every vehicle the view out (nav/passenger.ts, nav/ride.ts): a craft's every seat's eyes
// (sim/seat-spec.ts seatEye; a gunner's at the mount, looking along its middle), a car's first-person view (every seat's:
// nav/ride.ts carEyes) and every car's mount, each with the craft's or the opened car's look round it (three.js in
// Node): looked ahead and to either side, the camera inside no solid part (a ray's first face met from behind); ahead,
// the view a seat starts with, the world below the horizon seen past the vehicle in at least AHEAD_OUT of it, and to
// its best side in at least SEE_OUT (the bomber's passengers had the hull's top under their eyes and its blister's
// roof over them, then, raised over the roof, the roof hid the ground ahead: 9 % seen, three quarters of the view the
// plane; the hovercraft's rows a window frame across the cabin before their eyes, the dashcam was inside the nose of
// the long cars)
{
  // (a camera within a solid meets faces from behind over most of its view; a few rays may meet a single face's back)
  const SEE_OUT = 0.3, AHEAD_OUT = 0.15, INSIDE = 0.2;
  const { craftLook } = await imp('src/view/crafts/index.ts');
  const { makeCore } = await imp('src/sim/crafts/index.ts');
  const { mountPoint } = await imp('src/sim/seats.ts');
  const { planeNose } = await imp('src/sim/craft/plane-core.ts');
  const { aimDir } = await imp('src/sim/weapons/weapon.ts');
  const { LifeMeshes } = await imp('src/view/meshes.ts');
  const { carEyes } = await imp('src/nav/ride.ts');
  const { VEHICLE_IDS } = await imp('src/sim/vehicles.ts');
  const UP = new THREE.Vector3(0, 1, 0), caster = new THREE.Raycaster(), cam = new THREE.PerspectiveCamera(70, 16 / 9, SEAT_NEAR, 1000);
  // (share of the view from eye along fwd whose first face is met from behind; share of its part below the horizon that
  // meets nothing; share of it that meets the vehicle)
  const view = (meshes, eye, fwd) => {
    cam.position.copy(eye);
    cam.lookAt(eye.clone().add(fwd));
    cam.updateMatrixWorld(true);
    let n = 0, inside = 0, low = 0, out = 0, hid = 0;
    for (let i = 0; i < 32; i++) for (let j = 0; j < 18; j++) {
      caster.setFromCamera(new THREE.Vector2((i + 0.5) / 16 - 1, (j + 0.5) / 9 - 1), cam);
      const h = caster.intersectObjects(meshes, false)[0], d = caster.ray.direction;
      n++;
      if (h) hid++;
      if (h && h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(d) > 0) inside++;
      if (d.y < 0) { low++; if (!h) out++; }
    }
    return { inside: inside / n, out: low ? out / low : 1, hid: hid / n };
  };
  // ahead along fwd and 90 degrees to either side (a seat's view is looked round); a gun's along its aim alone
  const judge = (meshes, eye, fwd, round) => {
    const looks = (round ? [0, Math.PI / 2, -Math.PI / 2] : [0]).map((a) => view(meshes, eye, fwd.clone().applyAxisAngle(UP, a)));
    return { inside: Math.max(...looks.map((l) => l.inside)), out: Math.max(...looks.map((l) => l.out)), ahead: looks[0] };
  };
  // the opaque meshes drawn (a look's level of detail as for an eye at eye), both sides of their faces met
  const opaque = (root, eye) => {
    cam.position.copy(eye);
    cam.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (o.isLOD) o.update(cam); });
    const meshes = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (let a = o; a; a = a.parent) if (!a.visible || a.name === 'figure') return;
      const ms = [o.material].flat();
      if (ms.every((m) => m.transparent)) return;
      for (const m of ms) m.side = THREE.DoubleSide;
      meshes.push(o);
    });
    return meshes;
  };
  const bad = [], seen = [];
  const pc = (v) => `${Math.round(100 * v)}%`;
  const verdict = (what, { inside, out, ahead }) => {
    seen.push(`${what} ${pc(out)}`);
    if (inside > INSIDE) bad.push(`${what}: the camera inside it (${pc(inside)} of the view)`);
    else if (ahead.out < AHEAD_OUT) bad.push(`${what}: ahead ${pc(ahead.out)} of the world below the horizon seen, ${pc(ahead.hid)} of the view its own vehicle`);
    else if (out < SEE_OUT) bad.push(`${what}: ${pc(out)} of the world below the horizon seen to its best side`);
  };
  for (const [type, seats] of Object.entries(SEATS.craft)) {
    const core = makeCore(type, DEFAULT_TUNING.crafts);
    core.reset({ x: 0, y: 60, z: 0, h: 0.3 });
    for (const q of seats) {
      if (!q.mount && !q.place) continue;
      const look = craftLook(type), root = new THREE.Scene();
      root.add(look.group);
      look.draw({ id: 1, type, pilot: null, placed: true, wreck: false, core }, { dt: STEP, alpha: 1, night: 0, now: 0, ...(q.mount && { mount: q.mount }) });
      const d = core.drawn(1), p = 'p' in d ? { x: d.p.x, y: d.p.y, z: d.p.z, h: d.heading, attitude: d } : { x: d.x, y: d.y, z: d.z, h: d.h };
      let eye, fwd;
      if (q.mount) {
        const e = mountPoint(q.mount, p.attitude ? planeNose({ p, fwd: p.attitude.fwd, up: p.attitude.up }) : p), a = aimDir(p.h + q.mount.yaw, Math.max(q.mount.pitch[0], Math.min(q.mount.pitch[1], 0)));
        eye = new THREE.Vector3(e.x, e.y, e.z);
        fwd = new THREE.Vector3(a.x, a.y, a.z);
      } else {
        const e = seatEye(q.place);
        if (p.attitude) {
          const { fwd: f, up } = p.attitude;
          eye = new THREE.Vector3().copy(f).multiplyScalar(e.z).addScaledVector(up, e.y).addScaledVector(new THREE.Vector3().crossVectors(up, f), e.x);
        } else eye = new THREE.Vector3(e.x, e.y, e.z).applyAxisAngle(UP, p.h);
        eye.add(new THREE.Vector3(p.x, p.y, p.z));
        fwd = new THREE.Vector3(Math.sin(p.h), 0, Math.cos(p.h));
      }
      verdict(`${type} ${q.role} ${q.index}`, judge(opaque(root, eye), eye, fwd, !q.mount));
    }
  }
  const M = new LifeMeshes(new THREE.Scene(), []), ahead = new THREE.Vector3(0, -0.04, 1).normalize();
  for (const id of VEHICLE_IDS) {
    const O = M.open[id], root = new THREE.Group();
    for (const m of [O.body, O.dark, O.head, O.tail, O.pane].filter(Boolean)) root.add(new THREE.Mesh(m.geometry, m.material.clone()));
    const e = carEyes(VEHICLES[id]), eye = new THREE.Vector3(0, e.up, e.ahead);
    verdict(`${id}'s eyes`, judge(opaque(root, eye), eye, ahead, true));
    for (const q of SEATS.car[id]) {
      if (!q.mount) continue;
      const m = mountPoint(q.mount, { x: 0, y: 0, z: 0, h: 0 }), a = aimDir(q.mount.yaw, Math.max(q.mount.pitch[0], Math.min(q.mount.pitch[1], 0)));
      verdict(`${id} ${q.role} ${q.index} at its ${q.mount.weapon}`, judge(opaque(root, new THREE.Vector3(m.x, m.y, m.z)), new THREE.Vector3(m.x, m.y, m.z), new THREE.Vector3(a.x, a.y, a.z), false));
    }
  }
  check(bad.length === 0 && seen.length > 40, `from every seat of every vehicle the camera is in no solid part and sees out past its vehicle, of the world below the horizon at least ${100 * AHEAD_OUT}% ahead and ${100 * SEE_OUT}% to its best side (${bad.join('; ') || `${seen.length} views`})`);
}

host.dispose();
if (fail.length) { for (const f of fail) console.log(`FAIL ${f}`); process.exit(1); }
console.log('PASS passengers');
