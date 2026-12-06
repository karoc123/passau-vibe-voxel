// Zombies, the enemies of the crowd (sim/enemies/: their packages, the shared mind, the host's side in foes.ts; their
// walk in sim/npcs.ts and sim/way.ts) through a real host in Node on a synthetic world: three put down ahead of a
// player notice them, walk round a wall to them by the shared flow field, draw back their blow (warning, on the page
// too) and strike: the player's health drops; one stepped away from in its windup misses. A crowd round a player keeps
// apart (none on another's spot); the crowd's rate puts zombies down on the footways out of the player's sight and
// none near, takes them away when the player is far, none at rate 0. A sprinter outruns a walker; a bomber near the
// player lights its fuse, warns and bursts (the player hurt, a crater); a screamer that sees the player wakes those
// round it; a climber climbs a wall to the player on its top. A blow is read on the page as incoming from the
// striker; a crouching player is not seen from 30 m, a standing one is; struck under half its health a player is
// injured till a bandage is done. A bat's blow lands after its windup and knocks the walker
// back; the page draws the bat drawn back and swung through, the eyes shaken, the walker flashing and bleeding. A
// player, a guard and every crowd kind hit by any event that names a body jolt away from the blow and back.
// Decoys: a burning flare, a horn and a parked car's alarm draw the walkers within their reach and none past it; so
// does the transmitter while it sends, and it sends only while a player is near it. 300
// of them cost the host under a few ms a tick.
// usage (in web/): node tools/zombies.mjs; prints PASS lines, or FAIL and exit 1
import { cpuMs, imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 25');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const THREE = await import('three');
const { StreetLife } = await imp('src/view/life.ts');
const { Avatars } = await imp('src/view/avatars.ts');
const { ENEMY_LOOKS } = await imp('src/view/enemies/index.ts');
const { frameLoop } = await imp('src/app/frame.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { incoming, bodyHits } = await imp('src/client/incoming.ts');
const { HIT_MS } = await imp('src/view/figure-frame.ts');
const { VEHICLES } = await imp('src/sim/vehicles.ts');
const { EYE } = await imp('src/sim/figure.ts');
const { TRANSMIT_LURE, TRANSMIT_S } = await imp('src/sim/transmitter.ts');
const { TransmitterView } = await imp('src/view/transmitter-view.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const settle = () => new Promise((r) => setImmediate(r));

// flat ground at G; a wall along z 100 (x 80..120) between the player and the zombies; a block 6 m high (x 200..210,
// z 200..210) for the climber; a long footway along z 300
const G = 5, FOOT = 300;
const boxes = [
  { x0: 80, x1: 120, z0: 100, z1: 101, y0: G, y1: G + 4, mat: 'wall' },
  { x0: 200, x1: 210, z0: 200, z1: 210, y0: G, y1: G + 6, mat: 'wall' },
];
const { dir, data } = await synthData({ size: [512, 384], ground: () => G, surface: () => 'earth', boxes });
data.traffic.peds = [{ p: [[20, FOOT, G], [500, FOOT, G]], a: 0, b: 1, w: 2 }];
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, spawners: [], interest: 400 }, data), sim = host.sim, N = sim.npcs;
const all = [];
const add = (name) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), { roads: [], peds: data.traffic.peds, ctrls: [] }, null, host.hello);
  const p = { c, link, name };
  all.push(p);
  return p;
};
const tick = async (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    for (const p of all) p.c.update(STEP);
    host.update(STEP);
    for (const p of all) p.link.deliver();
    await settle();
    if (each?.() === true) return i;
  }
  return n;
};
const walk = (p, x, z, h = 0, y = G) => {
  p.c.send({ kind: 'view', view: { focus: { x, z } } });
  p.c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y, z, h, moving: false } } });
};
const hp = (name) => sim.lives.hp(`player:${name}`) ?? 100;
const zombies = (kind) => [...N.all.values()].filter((n) => n.kind === kind && n.dead === null);
const clearAll = () => { for (const [id, n] of N.all) if (n.kind !== 'guard') N.all.delete(id); };
// (healed as one come back: whole, no injury, not down: a down lasts longer than the scenes between)
const heal = (name) => { sim.lives.heal(`player:${name}`); sim.lives.down.delete(name); sim.kitOf(sim.players.get(name)).injured = false; };

const A = add('a');
walk(A, 100.5, 90.5, Math.PI);
await tick(40);

// three walkers put down behind the wall: round it to A, the blow drawn back (warning, seen on the page), then struck
A.c.send({ kind: 'request', request: { kind: 'enemy', enemy: 'walker', count: 3 } });
await tick(2);
for (const n of zombies('walker')) { n.body.pos.x = 100 + (n.id % 3); n.body.pos.z = 112; n.body.fallAt({ x: n.body.pos.x, y: G, z: 112 }, { x: 0, y: 0, z: 0 }, 0); }
let warned = null, warnedOnPage = false, struck = null;
const t0 = sim.tick, h0 = hp('a');
// (A shouts: a shot heard round the wall, the zombies come to look)
sim.foes.heard({ x: 100.5, y: G + 1.5, z: 90.5 });
await tick(30 * 30, () => {
  const W = zombies('walker');
  if (warned === null && W.some((n) => n.warn)) warned = sim.tick;
  if (A.c.traffic.avatars?.some((a) => a.pose.enemy === 'walker' && a.pose.warn)) warnedOnPage = true;
  if (hp('a') < h0) { struck = sim.tick; return true; }
});
const round = zombies('walker').every((n) => n.searches <= 6);
check(struck !== null && warned !== null && warned < struck && (struck - warned) * STEP >= 0.3 && warnedOnPage && round,
  `three walkers round the wall reach A in ${((struck ?? 0) - t0) * STEP} s, draw back their blow ${(((struck ?? 0) - (warned ?? 0)) * STEP).toFixed(2)} s before it lands (the page sees it: ${warnedOnPage}); health ${hp('a')} of ${h0}`);

// one stepped away from in its windup misses
// (the blow read on A's page as incoming, from the walker's side: the screen's rim shows where it came from)
const blow = A.c.eventsSince(t0).find((e) => e.kind === 'impact' && e.entity.kind === 'avatar');
const read = blow && incoming(blow, { player: 'a', body: A.c.seat()?.entity ?? null, at: { x: 100.5, y: G + 1.4, z: 90.5 } });
const striker = read && zombies('walker').some((n) => Math.hypot(n.pose.x - read.from.x, n.pose.z - read.from.z) < 1);
check(!!read?.hit && striker, `A's page reads the walker's blow as a hit from where the walker stands (${read?.by})`);

clearAll(); heal('a');
await tick(2);
walk(A, 300.5, 100.5);
await tick(5);
const one = sim.addEnemy({ x: 300.5, y: G, z: 102 }, 'walker'), z1 = N.all.get(one);
await tick(60, () => z1.brain.blowAt >= 0);
const drawn = z1.brain.blowAt >= 0;
walk(A, 300.5, 92.5);
await tick(30);
check(drawn && z1.brain.blowAt < 0 && hp('a') === 100, `stepped away from its windup, its blow misses (health ${hp('a')})`);

// a crowd round A keeps apart
clearAll();
for (let i = 0; i < 24; i++) sim.addEnemy({ x: 300 + (i % 6) * 0.2, y: G, z: 130 + Math.floor(i / 6) * 0.2 }, 'walker');
walk(A, 300.5, 60.5);
await tick(30 * 8);
let closest = Infinity;
const crowd = zombies('walker');
for (const a of crowd) for (const b of crowd) if (a !== b && Math.abs(a.body.feet - b.body.feet) < 1) closest = Math.min(closest, Math.hypot(a.body.pos.x - b.body.pos.x, a.body.pos.z - b.body.pos.z));
check(closest > 0.35, `24 walkers put down on one spot keep apart (the closest two ${closest.toFixed(2)} m)`);

// the crowd's rate: on the footway, out of A's way; taken away far; none at rate 0
clearAll(); heal('a');
walk(A, 260.5, FOOT + 3);
A.c.send({ kind: 'request', request: { kind: 'crowd', rate: 3, horde: 0 } });
await tick(30 * 12);
const made = [...N.all.values()].filter((n) => n.kind && n.kind !== 'guard' && n.dead === null);
const onWay = made.every((n) => Math.abs(n.pose.z - FOOT) < 16), d = made.map((n) => Math.hypot(n.pose.x - 260.5, n.pose.z - FOOT));
check(made.length >= 4 && onWay && sim.foes.count === made.length, `at rate 3 ${made.length} zombies are put down along the footway ${Math.min(...d).toFixed(0)}..${Math.max(...d).toFixed(0)} m from A`);
A.c.send({ kind: 'request', request: { kind: 'crowd', rate: 0 } });
await tick(30 * 3);
check(sim.foes.count === 0 && ![...N.all.values()].some((n) => n.kind && n.kind !== 'guard' && n.dead === null), 'at rate 0 the crowd is taken away and no more come');

// a sprinter outruns a walker
clearAll(); heal('a');
walk(A, 400.5, 60.5);
await tick(3);
const sp = N.all.get(sim.addEnemy({ x: 400.5, y: G, z: 95 }, 'sprinter')), wk = N.all.get(sim.addEnemy({ x: 402.5, y: G, z: 95 }, 'walker'));
await tick(30 * 3);
check(95 - sp.pose.z > 1.6 * (95 - wk.pose.z) && 95 - wk.pose.z > 2, `in 3 s a sprinter comes ${(95 - sp.pose.z).toFixed(1)} m, a walker ${(95 - wk.pose.z).toFixed(1)} m`);

// a bomber near A: its fuse lit (it warns), it bursts: A hurt, a crater
clearAll(); heal('a');
const since = sim.tick;
const bm = N.all.get(sim.addEnemy({ x: 400.5, y: G, z: 64 }, 'bomber'));
let fuse = false;
await tick(30 * 4, () => { if (bm.warn && bm.dead === null) fuse = true; return bm.dead !== null; });
await tick(2);
const blasts = A.c.eventsSince(since).filter((e) => e.kind === 'blast');
check(fuse && bm.dead !== null && hp('a') < 100 && blasts.length === 1, `a bomber near A lights its fuse and bursts: health ${hp('a').toFixed(0)}, ${blasts.length} blast on the page`);

// a screamer that sees A wakes the walkers round it (out of A's sight, behind the wall)
clearAll(); heal('a');
walk(A, 100.5, 70.5, Math.PI);
await tick(3);
const sc = N.all.get(sim.addEnemy({ x: 100.5, y: G, z: 90 }, 'screamer'));
const deaf = [0, 1, 2].map((i) => N.all.get(sim.addEnemy({ x: 96 + i * 4, y: G, z: 140 }, 'walker')));
await tick(30 * 2);
check(sc.brain.state === 'chase' && deaf.every((n) => n.brain.target === 'a' || n.brain.state === 'chase' || n.brain.state === 'search'),
  `a screamer that sees A wakes the walkers 50 m behind the wall (${deaf.map((n) => n.brain.state)})`);

// a climber climbs the block A stands on
clearAll(); heal('a');
// (A near the edge: seen from the street)
walk(A, 205.5, 208.5, 0, G + 6);
await tick(10);
const cl = N.all.get(sim.addEnemy({ x: 205.5, y: G, z: 222 }, 'climber'));
let up = false;
// (the host's searches have a time budget a tick: a loaded machine gets there later, not elsewhere)
await tick(30 * 30, () => { if (cl.body.feet > G + 5.5 && Math.abs(cl.pose.x - 205) < 6 && Math.abs(cl.pose.z - 205) < 6) { up = true; return true; } });
check(up, `a climber climbs the 6 m block to A (its feet ${cl.body.feet.toFixed(1)} m)`);

// a bat's blow, drawn back, lands its windup later and knocks the walker back, its own blow lost
// a walker 30 m off, A in its sight: crouching, not noticed; standing, at once. Struck under half its health A is
// injured (the page told), a bandage done heals it
clearAll(); heal('a');
const stand = (crouch) => A.c.send({ kind: 'seatInput', role: 'walker', input: { x: 300.5, y: G, z: 60.5, h: 0, moving: false, ...(crouch && { crouch: true }) } });
walk(A, 300.5, 60.5, 0);
await tick(5);
const lw = N.all.get(sim.addEnemy({ x: 300.5, y: G, z: 90.5 }, 'walker'));
stand(true);
await tick(30 * 4, () => { stand(true); });
const unseen = lw.brain.target === null;
stand(false);
let noticed = null;
await tick(30 * 2, () => { stand(false); if (lw.brain.target === 'a') { noticed = sim.tick; return true; } });
check(unseen && noticed !== null, `a walker 30 m off does not see A crouching in 4 s, sees A standing (${noticed !== null ? 'noticed' : 'not noticed'})`);
let injured = false;
await tick(30 * 30, () => { stand(false); if (A.c.kit()?.injured) { injured = true; return true; } });
const injuredAt = hp('a');
clearAll();
sim.kitOf(sim.players.get('a')).bandages = 1;
A.c.send({ kind: 'bandage' });
await tick(Math.ceil(3.2 / STEP), () => stand(false));
check(injured && injuredAt < 50 && !A.c.kit()?.injured, `struck to ${injuredAt} A is injured (on the page), a bandage done heals it (${A.c.kit()?.injured ? 'still injured' : 'healed'})`);

clearAll(); heal('a');
walk(A, 300.5, 60.5, 0);
A.c.send({ kind: 'request', request: { kind: 'arm', weapon: 'bat' } });
await tick(5);
const kb = N.all.get(sim.addEnemy({ x: 300.5, y: G, z: 61.9 }, 'walker'));
await tick(30, () => kb.brain.blowAt >= 0);
// (the page's drawing: its own swing from the pull, the bat in its hand; the walker as A's page draws it)
const scene = new THREE.Scene(), life = new StreetLife(scene, A.c), weapons = new WeaponsView(scene, A.c);
const bat = weapons.views.get('bat'), held = bat.model(), pivot = held.children[0], eye = new THREE.PerspectiveCamera();
eye.position.set(300.5, G + 1.6, 60.5); eye.lookAt(300.5, G + 1.4, 62);
const draw = () => {
  life.update(STEP, 0, { x: 300.5, z: 60.5 }, eye);
  life.avatars.drawCrowd(eye);
  weapons.update(STEP, [], eye.position, false);
  bat.pose('a', held, true);
};
draw();
const rest = pivot.rotation.y, before = { ...kb.body.pos }, pulled = sim.tick;
A.c.send({ kind: 'fire', slot: 2, h: 0, pitch: -0.1 });
weapons.fired('bat', eye);
let landed = null, back = 0, through = -Infinity, punched = 0, flashed = false;
await tick(12, () => {
  draw();
  if (landed === null) back = Math.min(back, pivot.rotation.y - rest);
  else through = Math.max(through, pivot.rotation.y - rest);
  punched = Math.max(punched, weapons.punch);
  flashed ||= [...life.avatars.drawnBy.values()].some((d) => performance.now() - d.hitAt < HIT_MS) && life.avatars.blood.mesh.count > 0;
  const e = A.c.eventsSince(pulled).find((q) => q.kind === 'swing' && q.player === 'a');
  if (e && landed === null) landed = e.tick;
});
const pushed = Math.hypot(kb.body.pos.x - before.x, kb.body.pos.z - before.z);
check(landed !== null && (landed - pulled) * STEP >= 0.06 && pushed > 1 && kb.body.pos.z > before.z && kb.brain.blowAt < 0 && hp('a') === 100,
  `a bat's blow lands ${(((landed ?? pulled) - pulled) * STEP).toFixed(2)} s after the pull and knocks the walker ${pushed.toFixed(2)} m back, its own blow lost (health ${hp('a')})`);
check(back < -0.5 && through > 1 && punched > 0.05 && flashed,
  `the page draws the bat drawn back (${back.toFixed(2)} rad) at the pull and swung through (${through.toFixed(2)} rad) as it lands; the hit shakes the eyes (${punched.toFixed(3)} m), the walker flashes and bleeds (${flashed})`);

// A sharp turn keeps the whole visible crowd and the nearby shadows, and a hit can still find a figure off screen.
const view = new Avatars(), cam = new THREE.OrthographicCamera(-10, 10, 5, -5, 0.1, 600);
const kinds = Object.keys(ENEMY_LOOKS).filter((kind) => ENEMY_LOOKS[kind].crowd);
const postures = [{}, { down: true }, { swim: true }, { warn: true }];
const crowdViews = [];
for (const z of [70, -70, -12]) for (const enemy of kinds) for (const posture of postures) {
  const id = crowdViews.length;
  // The feet are past the right or left plane, but the body crosses it.
  const pose = { x: Math.abs(z) > 30 ? 10.02 : 0, y: G, z, h: 0, moving: false, enemy, ...posture };
  crowdViews.push({ id, player: `npc${id}`, pose, prev: pose });
}
const rowSize = kinds.length * postures.length;
const poseCrowd = () => view.update(crowdViews, null, new Set(), 0, STEP, (av, _a, out) => Object.assign(out, av.pose));
cam.position.set(0, G + 1.6, 0);
const crowdPart = (shadow) => view.crowd.group.children.find((o) => o.castShadow === shadow);
const crowdZ = (shadow) => {
  const part = crowdPart(shadow), m = new THREE.Matrix4();
  return Array.from({ length: part?.count ?? 0 }, (_, i) => { part.getMatrixAt(i, m); return m.elements[14]; });
};
const noop = () => {};
let lookZ = 70;
const frame = frameLoop({
  input: noop, sim: noop, poses: poseCrowd, cameras: () => cam.lookAt(0, G + 1.6, lookZ),
  cameraReaders: () => view.drawCrowd(cam), render: noop,
}, 0);
cam.lookAt(0, G + 1.6, -70);
frame(16);
const front = crowdZ(false), shadow = crowdZ(true);
view.struck(crowdViews[rowSize + 2].id, cam.position);
lookZ = -70;
frame(32);
const backView = crowdZ(false);
const firstShirt = crowdPart(false).instanceColor.array.slice(0, 3);
check(front.length === rowSize && front.every((z) => z > 65) && shadow.length === rowSize && shadow.every((z) => z < 0)
  && backView.length === rowSize && backView.every((z) => z < -65) && view.blood.mesh.count > 0,
  'every crowd kind and posture is drawn at the edge on the first frame in view, with nearby shadows and off-screen hits kept');

// Turning into a large crowd can fill the far batch for the first time.
const hordeSize = 530;
for (let i = 0; i < hordeSize; i++) {
  const id = crowdViews.length, pose = { x: i % 16 - 8, y: G, z: -55 - Math.floor(i / 16), h: 0, moving: false, enemy: 'walker' };
  crowdViews.push({ id, player: `npc${id}`, pose, prev: pose });
}
lookZ = 70;
frame(48);
const beforeTurn = crowdZ(false).length;
lookZ = -70;
frame(64);
const horde = crowdZ(false);
check(beforeTurn === rowSize && horde.length === rowSize + hordeSize && horde.every((z) => z <= -55)
  && firstShirt.every((v, i) => v === crowdPart(false).instanceColor.array[i]),
  `turning towards a horde draws all ${rowSize + hordeSize} visible figures on the first frame (drawn ${horde.length})`);

// Every body that can be hit (another player, a guard, each crowd kind) flinches on every page, from each event that
// names a body hit (client/incoming.ts bodyHits) and from any side: its upper body thrown away from the blow within
// 100 ms, back in its own stance (a crowd kind leans forward) by 300 ms, never towards the blow.
{
  const realNow = performance.now.bind(performance);
  let now = 1e6;
  performance.now = () => now;
  const bodies = [{ player: 'p1' }, { player: 'npc1', enemy: 'guard' }, ...kinds.map((enemy, i) => ({ player: `npc${i + 2}`, enemy }))];
  const at = { x: 0, y: G, z: 8 }, eye = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  eye.position.set(0, G + 1.6, 0); eye.lookAt(0, G + 1, 8);
  const blows = {
    shot: (b, from) => ({ kind: 'shot', weapon: 'mg', player: 'x', at: from, to: { ...at, y: G + 1.2 }, hit: b }),
    projectileEnd: (b, from) => ({ kind: 'projectileEnd', weapon: 'crossbow', player: 'x', projectile: 1, at: { ...at, y: G + 1.2 }, from, hit: b }),
    swing: (b, from) => ({ kind: 'swing', weapon: 'bat', player: 'x', at: from, style: 'sweep', hits: [b] }),
    volley: (b, from) => ({ kind: 'volley', weapon: 'pumpgun', player: 'x', at: from, h: 0, pitch: 0, stops: [], hits: [b] }),
    impact: (b, from) => ({ kind: 'impact', entity: b, by: { kind: 'avatar', id: 99 }, speed: 10, at: from }),
  };
  const bad = [];
  let side = 0, worstPeak = Infinity, worstLate = 0;
  for (const [kind, blow] of Object.entries(blows)) for (const body of bodies) {
    const v = new Avatars(), pose = { ...at, h: 0.4, moving: false, enemy: body.enemy }, av = [{ id: 7, player: body.player, pose, prev: pose }];
    // the way the body leans: its torso's up, along the way the blow went (rad)
    const tilt = (away) => {
      v.update(av, null, new Set(), 0, STEP, (a, _a, out) => Object.assign(out, a.pose));
      v.drawCrowd(eye);
      const up = new THREE.Vector3();
      if (body.enemy && ENEMY_LOOKS[body.enemy].crowd) {
        const m = new THREE.Matrix4();
        v.crowd.group.children.find((o) => o.castShadow && o.count > 0)?.getMatrixAt(0, m);
        up.setFromMatrixColumn(m, 1);
      } else {
        const f = v.figure(body.player).body;
        f.updateWorldMatrix(true, false);
        up.setFromMatrixColumn(f.matrixWorld, 1);
      }
      up.normalize();
      return Math.asin(Math.max(-1, Math.min(1, up.x * away.x + up.z * away.z)));
    };
    const a = side++ * Math.PI / 2 + 0.3, from = { x: at.x + 6 * Math.sin(a), y: G + 1.5, z: at.z + 6 * Math.cos(a) };
    const away = { x: -Math.sin(a), z: -Math.cos(a) }, e = { tick: 1, ...blow({ kind: 'avatar', id: 7 }, from) };
    const still = tilt(away), hits = bodyHits(e);
    for (const h of hits) if (h.hit.kind === 'avatar') v.struck(h.hit.id, h.from, h.to);
    let peak = 0, peakAt = 0, toward = 0, late = 0;
    for (let ms = 0; ms <= 400; ms += 10) {
      now += 10;
      const t = tilt(away) - still;
      if (t > peak) { peak = t; peakAt = ms + 10; }
      toward = Math.min(toward, t);
      if (ms + 10 >= 300) late = Math.max(late, Math.abs(t));
    }
    worstPeak = Math.min(worstPeak, peak); worstLate = Math.max(worstLate, late);
    if (hits.length !== 1 || peak < 0.25 || peakAt > 100 || toward < -0.01 || late > 0.01)
      bad.push(`${body.enemy ?? 'player'} by ${kind}: ${hits.length} hit, ${peak.toFixed(2)} rad at ${peakAt} ms, ${late.toFixed(3)} after 300 ms, ${toward.toFixed(2)} towards`);
  }
  performance.now = realNow;
  check(!bad.length, `a player, a guard and every crowd kind (${kinds.join(', ')}) jolt away from a hit by each of ${Object.keys(blows).join(', ')} (${worstPeak.toFixed(2)} rad at least, within 100 ms) and are back in their stance by 300 ms (${worstLate.toFixed(3)} rad at most)${bad.length ? `\n  ${bad.join('\n  ')}` : ''}`);
}

// a vehicle at 90 km/h runs a walker over, a brute hardly (the car stood in for: a body and its speed)
clearAll(); heal('a');
const wk2 = N.all.get(sim.addEnemy({ x: 350.5, y: G, z: 150.5 }, 'walker')), br = N.all.get(sim.addEnemy({ x: 352.0, y: G, z: 150.5 }, 'brute'));
await tick(2);
const runOver = sim.runOver.bind(sim);
sim.runOver = () => { runOver(); sim.runInto({ entity: { kind: 'car', id: 999 }, x: 351.2, y: G, z: 150.5, h: 0, r: 1, l: 2.2, ht: 1.5 }, 25); };
await tick(1);
delete sim.runOver;
const brHp = sim.lives.hp(`npc:${br.id}`);
check(wk2.dead !== null && br.dead === null && brHp > 200, `a car at 90 km/h runs a walker over (${wk2.dead !== null ? 'dead' : 'alive'}), a brute hardly (${brHp?.toFixed(0)} of 280)`);

// down beside brutes, A goes to orbit: no body left there (not put back on foot when the down would be over, no more
// harm); back on foot from orbit whole (full health, not injured), the kit kept, also when it left hurt but standing
clearAll(); heal('a');
walk(A, 150.5, 150.5);
await tick(20);
for (let i = 0; i < 10; i++) sim.addEnemy({ x: 150.5 + i * 0.4, y: G, z: 153 }, 'brute');
await tick(60 * 30, () => sim.isDown('a'));
const downed = sim.isDown('a'), kitWas = JSON.stringify(sim.kitOf(sim.players.get('a')).held), orbitAt = sim.tick;
A.c.send({ kind: 'leaveSeat' });
let harmed = 0;
await tick(Math.ceil(sim.tuning.health.downMs / 1000 / STEP) + 60, () => { if (hp('a') < 100) harmed++; });
const putBack = !!sim.players.get('a')?.seat || A.c.eventsSince(orbitAt).some((e) => e.kind === 'back' && e.player === 'a');
walk(A, 150.5, 150.5);
await tick(2);
const kitNow = JSON.stringify(sim.kitOf(sim.players.get('a')).held), downBack = hp('a');
clearAll();
sim.lives.take({ kind: 'player', id: 'a' }, 100, 70); sim.kitOf(sim.players.get('a')).injured = true;
A.c.send({ kind: 'leaveSeat' }); await tick(2);
walk(A, 150.5, 150.5); await tick(2);
const hurtBack = hp('a'), hurtInjured = sim.kitOf(sim.players.get('a')).injured;
check(downed && !putBack && harmed === 0 && downBack === 100 && kitNow === kitWas && hurtBack === 100 && !hurtInjured,
  `down beside brutes, gone to orbit: ${putBack ? 'put back on foot' : 'left there'}, ${harmed} ticks harmed; back on foot from orbit at ${downBack}, the kit ${kitNow === kitWas ? 'kept' : 'changed'}; hurt to 30 and injured, back at ${hurtBack}${hurtInjured ? ' injured' : ''}`);

// decoys: a flare burning where it came down draws the walkers within 60 m, a horn within 80 m, a parked car's alarm
// (a shot set it off) within 100 m for 30 s; a walker 8 m past each is told nothing. Each a walker r - 8 m off one
// side of it, one r + 8 m off the other, put down after what set it off (their own shot heard no further), A far off
// or out of their sight. Horn and alarm sound on A's page (view/sound.ts's loops)
clearAll(); heal('a');
const DX = 300, DZ = 190, flat = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const decoy = async (at, r) => {
  const near = N.all.get(sim.addEnemy({ x: at.x, y: G, z: at.z - (r - 8) }, 'walker')), far = N.all.get(sim.addEnemy({ x: at.x, y: G, z: at.z + r + 8 }, 'walker'));
  const was = [flat(near.pose, at), flat(far.pose, at)];
  await tick(30 * 8);
  const came = was[0] - flat(near.pose, at), went = near.brain.seen && flat(near.brain.seen, at) < 1.5;
  const told = far.brain.seen !== null || far.brain.state !== 'wander';
  clearAll();
  return { ok: came > 8 && went && !told, said: `the walker ${was[0].toFixed(0)} m off came ${came.toFixed(1)} m nearer in 8 s, the one ${was[1].toFixed(0)} m off ${told ? 'was told' : 'stayed'}` };
};
const noise = (id) => A.c.traffic.detachedCars.find((c) => c.id === id)?.noise;
const heardOnPage = (id, sound, at) => {
  eye.position.set(at.x, G + 1.6, at.z - 10); eye.lookAt(at.x, G + 1, at.z);
  life.update(STEP, 0, { x: at.x, z: at.z }, eye);
  return life.signals.loops.some((l) => l.key === `${sound}${id}` && l.sound === sound && flat(l.at, at) < 1);
};
// the flare: fired along +x, A away once it is down
walk(A, DX - 40, DZ);
A.c.send({ kind: 'request', request: { kind: 'arm', weapon: 'flare' } });
await tick(3);
let flareAt = null;
const shot = sim.tick;
A.c.send({ kind: 'fire', slot: 3, h: Math.PI / 2, pitch: 0.25 });
await tick(30 * 5, () => { flareAt = A.c.eventsSince(shot).find((e) => e.kind === 'projectileEnd' && e.weapon === 'flare' && e.hit)?.at ?? null; return !!flareAt; });
walk(A, 480, 40);
await tick(2);
const flared = flareAt ? await decoy(flareAt, 60) : { ok: false, said: 'no flare came down' };
check(flared.ok, `a burning flare draws the walkers within 60 m: ${flared.said}`);
// the horn: A at the wheel of a car
await sim.loadPhysics({ x: DX, z: DZ });
const hornCar = sim.traffic.parkAgain({ len: VEHICLES.car.len, bus: false, vt: 'car', col: '#808080' }, { x: DX, y: G, z: DZ, h: Math.PI / 2, pitch: 0, roll: 0 });
walk(A, DX, DZ + 2.5);
await tick(3);
A.c.send({ kind: 'enterSeat', entity: { kind: 'car', id: hornCar.id }, role: 'driver' });
await tick(30, () => A.c.seat()?.role === 'driver');
const hornAt = { x: hornCar.detachedPose.x, z: hornCar.detachedPose.z };
const hornNear = N.all.get(sim.addEnemy({ x: DX, y: G, z: DZ - 72 }, 'walker')), hornFar = N.all.get(sim.addEnemy({ x: DX, y: G, z: DZ + 88 }, 'walker'));
await tick(2);
A.c.send({ kind: 'horn', car: hornCar.id });
let honked = false;
await tick(8, () => { honked ||= noise(hornCar.id) === 'horn' && heardOnPage(hornCar.id, 'horn', hornAt); });
await tick(30 * 6);
const hornWent = hornNear.brain.seen && flat(hornNear.brain.seen, hornAt) < 1.5, hornTold = hornFar.brain.seen !== null || hornFar.brain.state !== 'wander';
check(honked && hornWent && 72 - flat(hornNear.pose, hornAt) > 8 && !hornTold && !noise(hornCar.id),
  `a horn sounds (on the page: ${honked}) and draws the walker 72 m off (${(72 - flat(hornNear.pose, hornAt)).toFixed(1)} m nearer in 6 s); the one 88 m off ${hornTold ? 'was told' : 'stayed'}`);
A.c.send({ kind: 'leaveSeat', pose: { x: DX, y: G, z: DZ + 2.5, h: 0, moving: false } });
await tick(5);
clearAll(); heal('a');
// the alarm: a parked car shot at from 12 m
const alarmCar = sim.traffic.parkAgain({ len: VEHICLES.car.len, bus: false, vt: 'car', col: '#808080' }, { x: DX + 20, y: G, z: DZ, h: 0, pitch: 0, roll: 0 });
const alarmAt = { x: DX + 20, z: DZ };
walk(A, DX + 20, DZ - 12);
A.c.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
await tick(5);
A.c.send({ kind: 'fire', slot: 1, h: 0, pitch: Math.atan2(G + 0.8 - G - EYE, 12) });
await tick(3);
const ringing = noise(alarmCar.id) === 'alarm';
const alarmed = await decoy(alarmAt, 100);
const rang = heardOnPage(alarmCar.id, 'alarm', alarmAt);
await tick(30 * 23);
check(ringing && rang && alarmed.ok && !noise(alarmCar.id) && !heardOnPage(alarmCar.id, 'alarm', alarmAt),
  `a parked car shot at sounds its alarm (on the page ${rang}), over after 30 s, drawing the walkers within 100 m: ${alarmed.said}`);
clearAll(); heal('a');

// the transmitter (sim/transmitter.ts) put down by the host control: E from 20 m off starts nothing, beside it starts
// it; it sends while A is in its area, drawing the walkers within TRANSMIT_LURE m to it (one 8 m past it stays), and
// waits while A is away, sending again once A is back. A's page holds it as it stands and draws it there, its area's
// wall round it (view/transmitter-view.ts)
{
  const TX = { x: 400, z: 200 }, held = () => A.c.held('transmitter');
  walk(A, TX.x, TX.z - 20);
  await tick(3);
  A.c.send({ kind: 'request', request: { kind: 'transmitter', at: TX } });
  A.c.send({ kind: 'transmit' });
  await tick(3);
  const farStart = held()?.started;
  const near = N.all.get(sim.addEnemy({ x: TX.x, y: G, z: TX.z - (TRANSMIT_LURE - 8) }, 'walker')), far = N.all.get(sim.addEnemy({ x: TX.x, y: G, z: TX.z + TRANSMIT_LURE + 8 }, 'walker'));
  walk(A, TX.x, TX.z - 3);
  await tick(30 * 2);
  const quiet = near.brain.seen === null && near.brain.state === 'wander';
  A.c.send({ kind: 'transmit' });
  const was = flat(near.pose, TX);
  await tick(30 * 8);
  const t1 = held(), came = was - flat(near.pose, TX), went = near.brain.seen && flat(near.brain.seen, TX) < 1.5;
  const told = far.brain.seen !== null || far.brain.state !== 'wander';
  const view = new TransmitterView(new THREE.Scene(), A.c, () => null);
  view.update(0);
  const drawn = view.group.visible && view.group.position.x === TX.x && view.group.position.y === G && view.area.mesh.visible;
  check(farStart === false && quiet && t1?.started && t1.sending && t1.y === G && Math.abs(t1.done - Math.floor((8 / TRANSMIT_S) * 100)) <= 1 && came > 8 && went && !told && drawn,
    `the transmitter put down by the control, not started from 20 m off${quiet ? ', quiet' : ', NOT quiet'} till E beside it; sending for 8 s (${t1?.done} % on A's page, drawn there: ${drawn}), the walker ${was.toFixed(0)} m off came ${came.toFixed(1)} m nearer, the one ${TRANSMIT_LURE + 8} m off ${told ? 'was told' : 'stayed'}`);
  clearAll();
  walk(A, TX.x + 60, TX.z);
  await tick(5);
  const left = held();
  await tick(30 * 4);
  const away = held();
  walk(A, TX.x, TX.z - 3);
  await tick(30 * 3);
  const back = held();
  check(left && !left.sending && away === left && back?.sending && back.done > left.done,
    `everyone gone from its area it waits at ${left?.done} % (4 s later ${away?.done} %), back in it sends on (${back?.done} % 3 s later)`);
  A.c.send({ kind: 'request', request: { kind: 'transmitter', at: null } });
  await tick(3);
}
clearAll(); heal('a');

// the host's cost of 300 zombies after A (two thirds far)
clearAll(); heal('a');
walk(A, 256.5, 40.5);
for (let i = 0; i < 300; i++) sim.addEnemy({ x: 20 + (i % 30) * 15, y: G, z: 120 + Math.floor(i / 30) * 22 }, 'walker');
await tick(30);
const step = N.tick.bind(N), think = sim.foes.think.bind(sim.foes);
let ms = 0, ticks = 0;
N.tick = (...a) => { const t = cpuMs(); step(...a); ms += cpuMs() - t; };
sim.foes.think = (now) => { const t = cpuMs(); think(now); ms += cpuMs() - t; ticks++; };
await tick(90);
delete N.tick; delete sim.foes.think;
const per = ms / Math.max(1, ticks);
check(per < 6, `300 zombies cost the host ${per.toFixed(2)} ms a tick (minds and walk)`);

if (fail.length) process.exit(1);
process.exit(0);
