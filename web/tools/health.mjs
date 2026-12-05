// Health and damage through the real host (host/node.ts nodeHost, SimServer sessions, a client per player over a
// CloneLink, so commands cross as JSON and snapshots as clones) on a synthetic flat world: an MG hit lowers a player's
// health and a helicopter's (its pilot takes a share), and the pages see it; quiet ticks send no health at all; two
// grenades wreck the helicopter (its pilot hurt, not killed; the pilot's climb no more taken; its seat refused once
// left); a player shot to 0 is down (a crawl), then back at full health where they crawled to, told by the event, or
// sooner at low health by another holding E beside them for long enough, one down in a vehicle put out beside it
// first; a fall of 20 m on foot hurts, one of 2 m does not;
// a fire and the poison cloud harm those in them; MG and rifle hits leave the armoured car whole, a launcher's hit
// takes from it. The pages see the wreck as one (CraftView.wreck) and draw
// it so (view/crafts/wreck.ts): charred, its rotors still, smoke over it, one draw call more for any number of wrecks.
// usage (in web/): node tools/health.mjs; prints PASS lines, or FAIL and exit 1
import { cpuMs, imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 37');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { craftBox } = await imp('src/sim/solids.ts');
const { SPAWN_HEIGHT } = await imp('src/sim/craft/craft-collision.ts');
const { EYE } = await imp('src/sim/figure.ts');
const { HEALTH } = await imp('src/sim/health.ts');
const THREE = await import('three');
const { craftLook, wreckSmoke } = await imp('checks/wreck-checks.ts');
const { CRAFT_TYPES, makeCore } = await imp('src/sim/crafts/index.ts');
const { DEFAULT_TUNING } = await imp('src/sim/tuning.ts');
const { WRECK_COL } = await imp('src/sim/contract/agents.ts');
const { FIRE_POINTS } = await imp('src/sim/fires.ts');
const { FireView } = await imp('src/view/fire-view.ts');
const { CLOUD_POINTS } = await imp('src/sim/poison.ts');
const { PoisonView } = await imp('src/view/poison-view.ts');
const { StreetLife } = await imp('src/view/life.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { Arms } = await imp('src/nav/arms.ts');

const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));

const G = 5;
const { dir, data } = await synthData({ size: [384, 256], ground: () => G, boxes: [] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false } }, data), sim = host.sim;
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const all = [];
// (the health each snapshot carried, by player)
const add = (name) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  const p = { c, link, name, health: [] }, take = link.onSnapshot;
  link.onSnapshot = (s) => { if (s.health) p.health.push(...s.health); take(s); };
  all.push(p);
  return p;
};
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) { for (const p of all) p.c.update(STEP); host.update(STEP); for (const p of all) p.link.deliver(); await settle(); }
};
const walk = (p, x, z, y = G) => {
  p.c.send({ kind: 'view', view: { focus: { x, z } } });
  p.c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y, z, h: 0, moving: false } } });
};
const hp = (c, life) => c.health(life)?.hp ?? null;
// a shot of p's weapon at the point (x, y, z) from where the host has p's eyes (a grenade aimed a little over:
// its arc drops)
const fireAt = (p, weapon, x, y, z, lob = 0) => {
  const w = sim.players.get(p.name).walk.pose, dx = x - w.x, dz = z - w.z, d = Math.hypot(dx, dz);
  // (the weapon taken out of the orbit menu when not in hand: the request goes before the shot)
  if (sim.players.get(p.name).kit?.held.primary !== weapon) p.c.send({ kind: 'request', request: { kind: 'arm', weapon } });
  p.c.send({ kind: 'fire', slot: 1, h: Math.atan2(dx, dz), pitch: Math.atan2(y - w.y - EYE, d) + lob });
};

const A = add('a'), B = add('b'), P = add('p');
walk(A, 100, 100); walk(B, 110, 100);
P.c.send({ kind: 'view', view: { focus: { x: 140, z: 100 } } });
P.c.send({ kind: 'request', request: { kind: 'craft', type: 'helicopter', spot: { x: 140, y: G + SPAWN_HEIGHT.helicopter, z: 100, h: 0 } } });
await tick(20);
const heli = [...sim.crafts.values()][0], craft = `craft:${heli?.id}`;
check([A, B].every((p) => p.c.seat()?.role === 'walker') && P.c.seat()?.role === 'pilot', 'two players on foot, one piloting a helicopter');

// an MG hit on B
fireAt(A, 'mg', 110, G + 1.2, 100);
await tick(3);
check(sim.lives.hp('player:b') === 90 && hp(B.c, 'player:b') === 90 && hp(A.c, 'player:b') === 90,
  `an MG hit takes 10 off B on the host, B's page and A's (${sim.lives.hp('player:b')}, ${hp(B.c, 'player:b')}, ${hp(A.c, 'player:b')})`);

// an MG hit on the helicopter: half of it taken, a share passed to its pilot
let box = craftBox('helicopter', heli.core.pose);
fireAt(A, 'mg', box.x, box.y + box.ht / 2, box.z);
await tick(3);
const H = HEALTH.craft.helicopter, pilotTook = 10 * H.take.bullet * H.through;
const seen = (p) => p.c.crafts().find((c) => c.id === heli.id);
check(seen(A).wreck === false && seen(P).wreck === false, 'a hurt helicopter is no wreck on the pages');
check(hp(A.c, craft) === H.max - 10 * H.take.bullet && hp(P.c, 'player:p') === Math.ceil(100 - pilotTook),
  `an MG hit on the helicopter: ${hp(A.c, craft)}/${H.max} on A's page, its pilot ${hp(P.c, 'player:p')} on theirs`);

// nothing changes: no health sent
await tick(10);
for (const p of all) p.health.length = 0;
await tick(30);
check(all.every((p) => p.health.length === 0), `30 quiet ticks send no health (${all.map((p) => p.health.length)})`);

// two grenades at the helicopter from 9 m: wrecked, its pilot hurt, not killed
walk(A, 140 - 9 - box.r, 100);
await tick(5);
for (let i = 0; i < 2; i++) {
  box = craftBox('helicopter', heli.core.pose);
  fireAt(A, 'launcher', box.x, box.y + box.ht / 2, box.z, 0.02);
  await tick(60);
}
const y0 = heli.core.pose.y;
check(sim.wrecked({ kind: 'craft', id: heli.id }) && hp(A.c, craft) === 0 && hp(P.c, craft) === 0, `two grenades wreck the helicopter (${hp(A.c, craft)} on A's page)`);
check(seen(A).wreck === true && seen(P).wreck === true, 'both pages see the helicopter a wreck');
const pilotHp = hp(P.c, 'player:p');
check(pilotHp > 0 && pilotHp < 100 && !sim.isDown('p'), `its pilot is hurt, not killed (${pilotHp})`);
const wreckFire = [...sim.fires.all.values()].find((f) => f.on?.kind === 'craft' && f.on.id === heli.id);
check(wreckFire && Math.hypot(wreckFire.x - heli.core.pose.x, wreckFire.z - heli.core.pose.z) < 0.01
  && [A, P].every((p) => p.c.held('fires').some((w) => w[4] === craft)), 'the wreck burns: a fire on it, both pages hold it');
for (let i = 0; i < 30; i++) { P.c.send({ kind: 'seatInput', role: 'pilot', input: { turn: 0, drive: 0, lift: 1, side: 0 } }); await tick(); }
check(heli.core.pose.y <= y0 + 0.01, `the wreck's pilot's climb is not taken (${y0.toFixed(2)} -> ${heli.core.pose.y.toFixed(2)})`);
P.c.send({ kind: 'leaveSeat', pose: { x: 140, y: G, z: 104, h: 0, moving: false } });
await tick(3);
P.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: heli.id }, role: 'pilot' });
await tick(3);
const r = P.c.results('enterSeat');
check(P.c.seat()?.role === 'walker' && r.length === 1 && !r[0].ok, `out of the wreck, its pilot's seat is refused (${JSON.stringify(r)})`);

// B shot to 0: down; crawling (its walk taken at a crawl, no faster); back on its own at full health after the time
// down, where it crawled to. Down again: A holding E beside B, let go early, leaves B down; held 3 s, B is back at low
// health
walk(A, 100, 100);
await tick(10);
const bPose = () => sim.players.get('b').walk.pose;
const shootDown = async () => {
  for (let i = 0; i < 30 && !sim.isDown('b'); i++) { fireAt(A, 'mg', bPose().x, G + 1.2, bPose().z); await tick(4); }
  return sim.tick;
};
// (B with the MG in hand; what A's page draws of it: B's figure and the gun in its hand, if any)
B.c.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
await tick(3);
B.c.send({ kind: 'seatInput', role: 'walker', input: { ...bPose(), arm: 'mg' } });
const scene = new THREE.Scene(), lifeA = new StreetLife(scene, A.c), gunsA = new WeaponsView(scene, A.c), armsB = new Arms();
armsB.update(0, B.c, 0, 0, new THREE.PerspectiveCamera());
armsB.select(1);
const gunOfB = () => {
  for (let i = 0; i < 3; i++) lifeA.update(STEP, 0, { x: 0, z: 0 });
  gunsA.update(STEP, lifeA.avatarsDrawn(), { x: 0, y: 0, z: 0 }, false);
  return { drawn: !!lifeA.avatarsDrawn().find((a) => a.player === 'b'), gun: gunsA.carried.get('b')?.obj.parent ? 'drawn' : null, own: armsB.weapon?.id ?? null };
};
await tick(3);
const standing = gunOfB();
let downAt = await shootDown();
check(sim.isDown('b') && hp(B.c, 'player:b') === 0 && hp(A.c, 'player:b') === 0, `B shot to 0 is down, on both pages (${hp(B.c, 'player:b')})`);
await tick(3);
const lying = gunOfB(), told = B.c.kit()?.down;
check(standing.drawn && standing.gun && standing.own === 'mg' && lying.drawn && !lying.gun && lying.own === null,
  `down, B holds no weapon: none in B's figure's hand on A's page (standing: ${standing.gun ?? 'none'}, down: ${lying.gun ?? 'none'}), none in B's own hand (standing: ${standing.own}, down: ${lying.own})`);
check(told && told[1] === HEALTH.downMs / 1000 && told[0] <= told[1] && told[0] >= told[1] - 2 && !A.c.kit()?.down,
  `B's page is told the crawl's time left (${JSON.stringify(told)} s), A's none`);
// (B's page asks for v m/s along x for s seconds; how far the host has B go)
const crawl = async (v, s) => {
  const p0 = { ...bPose() };
  for (let i = 1; i <= Math.round(s / STEP); i++) { B.c.send({ kind: 'seatInput', role: 'walker', input: { ...p0, x: p0.x + v * i * STEP, moving: true } }); await tick(); }
  return bPose().x - p0.x;
};
const C = sim.tuning.walk.crawl, slow = await crawl(C.speed, 1), rush = await crawl(6, 1), most = C.speed + C.slack / STEP;
check(Math.abs(slow - C.speed) < 0.05 && rush <= most + 0.01 && rush < 3,
  `B down crawls: ${slow.toFixed(2)} m in 1 s at a crawl taken, ${rush.toFixed(2)} of 6 m asked at a run (at most ${most.toFixed(2)})`);
const crawled = { ...bPose() }, downTicks = Math.ceil(HEALTH.downMs / 1000 / STEP);
await tick(downAt + downTicks - 30 - sim.tick);
const stillDown = sim.isDown('b'), since = sim.tick, stillLeft = B.c.kit()?.down;
await tick(32);
const back = B.c.eventsSince(since).find((e) => e.kind === 'back' && e.player === 'b');
check(stillDown && !sim.isDown('b') && hp(B.c, 'player:b') === null && hp(A.c, 'player:b') === null,
  `B, left alone, is down for ${HEALTH.downMs / 1000} s (still down 1 s before: ${stillDown}), then back at full health, on both pages`);
check(back && Math.hypot(back.to.x - crawled.x, back.to.z - crawled.z) < 0.5, `B's page is told B is back where it crawled to (${JSON.stringify(back?.to)})`);
check(stillLeft && stillLeft[0] <= 2 && !B.c.kit()?.down && armsB.weapon?.id === 'mg', `the crawl's time runs down with it (${JSON.stringify(stillLeft)} s 1 s before), gone once back, the MG in hand again`);

downAt = await shootDown();
walk(A, bPose().x - 1.5, bPose().z);
await tick(3);
A.c.send({ kind: 'revive', held: true });
await tick(Math.round(1.5 / STEP));
A.c.send({ kind: 'revive', held: false });
await tick(Math.round(2 / STEP));
const early = sim.isDown('b') && hp(B.c, 'player:b') === 0;
const lay = { ...bPose() }, held = sim.tick, due = held + Math.round(HEALTH.revive.ms / 1000 / STEP);
A.c.send({ kind: 'revive', held: true });
let upAt = 0;
for (let i = 0; i < 4 / STEP && !upAt; i++) { await tick(); if (!sim.isDown('b')) upAt = sim.tick; }
await tick(3);
const up = B.c.eventsSince(held).find((e) => e.kind === 'back' && e.player === 'b');
check(early, 'A holding E beside B for 1.5 s and letting go leaves B down');
check(upAt && Math.abs(upAt - due) <= 2 && upAt - downAt < downTicks && hp(B.c, 'player:b') === HEALTH.revive.hp && hp(A.c, 'player:b') === HEALTH.revive.hp
  && up && Math.hypot(up.to.x - lay.x, up.to.z - lay.z) < 0.5,
  `A holding E beside B for ${HEALTH.revive.ms / 1000} s brings B back (after ${((upAt - held) * STEP).toFixed(2)} s) where B lay, at ${hp(B.c, 'player:b')} on B's page and ${hp(A.c, 'player:b')} on A's`);

// B down at a helicopter's controls with P beside on its passenger's seat: put out beside it on the ground, down as on
// foot (A's E held 3 s brings B back at 25), P kept in its seat, the controls left free; one down at the controls of
// one 30 m up put on the ground under it
{
  const toFoot = async (p, x, z) => { if (p.c.seat()?.role !== 'walker') { p.c.send({ kind: 'leaveSeat' }); await tick(2); } walk(p, x, z); await tick(3); };
  const fly = async (y) => {
    sim.lives.heal('player:b');
    await toFoot(B, 60, 140);
    B.c.send({ kind: 'request', request: { kind: 'craft', type: 'helicopter', spot: { x: 60, y, z: 140, h: 0 } } });
    await tick(5);
    return sim.crafts.get(sim.seat('b')?.entity.id);
  };
  const h2 = await fly(G + SPAWN_HEIGHT.helicopter), hb = craftBox('helicopter', h2.core.pose);
  await toFoot(P, 60 + hb.r + 1, 140);
  P.c.send({ kind: 'enterSeat', entity: { kind: 'craft', id: h2.id }, role: 'passenger' });
  await tick(3);
  const since = sim.tick;
  // (the points of any harm that reaches one in a seat: a share of a hit on the vehicle, a blast, a fire)
  sim.hurt({ kind: 'player', id: 'b' }, 'bullet', 1000);
  await tick(3);
  const w = bPose(), out = B.c.eventsSince(since).find((e) => e.kind === 'back' && e.player === 'b'), off = Math.hypot(w.x - hb.x, w.z - hb.z);
  const kept = P.c.seat()?.role === 'passenger' && P.c.seat()?.entity.id === h2.id;
  walk(A, w.x + 1.5, w.z);
  await tick(3);
  const upAt = sim.tick;
  A.c.send({ kind: 'revive', held: true });
  await tick(Math.round(HEALTH.revive.ms / 1000 / STEP) + 3);
  A.c.send({ kind: 'revive', held: false });
  check(out && B.c.seat()?.role === 'walker' && off > hb.r && off < hb.l + 3 && Math.abs(w.y - G) < 0.3 && kept && h2.pilot === null
    && !sim.isDown('b') && hp(B.c, 'player:b') === HEALTH.revive.hp && B.c.eventsSince(upAt).some((e) => e.kind === 'back' && e.player === 'b'),
    `B down at a helicopter's controls is put out on foot ${off.toFixed(1)} m from its middle (told: ${!!out}), the controls free, P kept on its seat (${kept}), and A's E held ${HEALTH.revive.ms / 1000} s brings B back at ${hp(B.c, 'player:b')}`);
  await toFoot(P, 40, 140);
  const h3 = await fly(G + 30), y3 = h3?.core.pose.y ?? NaN;
  sim.hurt({ kind: 'player', id: 'b' }, 'bullet', 1000);
  await tick(3);
  const w3 = bPose();
  check(y3 > G + 20 && sim.isDown('b') && B.c.seat()?.role === 'walker' && Math.abs(w3.y - G) < 0.3 && Math.hypot(w3.x - h3.core.pose.x, w3.z - h3.core.pose.z) < 8,
    `B down at the controls of a helicopter ${(y3 - G).toFixed(0)} m up is put on the ground under it (feet at ${(w3.y - G).toFixed(2)}), down`);
  await tick(Math.ceil(HEALTH.downMs / 1000 / STEP) + 2);
}

// (whole again for the falls)
sim.lives.heal('player:b');

// falls on foot: 2 m nothing, 20 m hurts
const fallFrom = async (p, x, h) => {
  walk(p, x, 100, G + h);
  await tick(3);
  let y = G + h, v = 0;
  while (y > G) {
    v += 9.81 * STEP; y = Math.max(G, y - v * STEP);
    p.c.send({ kind: 'seatInput', role: 'walker', input: { x, y, z: 100, h: 0, moving: false } });
    await tick();
  }
  await tick(10);
};
await fallFrom(B, 60, 2);
check(sim.lives.hp('player:b') === undefined, 'a 2 m drop on foot does not hurt');
await fallFrom(B, 60, 20);
const fell = hp(B.c, 'player:b'), want = 100 - (Math.sqrt(2 * 9.81 * 20) - HEALTH.player.safe) * HEALTH.perMs;
check(fell !== null && Math.abs(fell - want) < 6, `a 20 m fall on foot hurts (${fell}, ~${Math.round(want)})`);

// a fire lit by A's request where B stands: B in it loses FIRE_POINTS a second, A 3 m off nothing
sim.lives.heal('player:b');
walk(A, 60, 103);
await tick(3);
A.c.send({ kind: 'request', request: { kind: 'light', x: 60, z: 100 } });
await tick(1);
const burnt = sim.tick;
await tick(Math.round(2 / STEP));
const took = 100 - (sim.lives.hp('player:b') ?? 100), wantBurn = 2 * FIRE_POINTS * HEALTH.player.take.fire;
check(Math.abs(took - wantBurn) <= FIRE_POINTS / 2 && sim.lives.hp('player:a') === undefined && hp(B.c, 'player:b') === 100 - took,
  `standing in a fire for ${((sim.tick - burnt) * STEP).toFixed(1)} s takes ${took.toFixed(1)} (~${wantBurn}), one 3 m off nothing`);

// the poison cloud put down by A's request round B (off the fire), A outside it: B loses CLOUD_POINTS a second, A
// nothing; both pages hold it and draw it over its floor; cleared, the pages drop it and B loses no more
{
  sim.lives.heal('player:b');
  walk(B, 80, 100);
  await tick(3);
  A.c.send({ kind: 'request', request: { kind: 'poison', cloud: { x: 81, z: 100, r: 4 } } });
  await tick(1);
  const gassed = sim.tick;
  await tick(Math.round(4 / STEP));
  const lost = 100 - (sim.lives.hp('player:b') ?? 100), wantGas = Math.floor((sim.tick - gassed) * STEP + 1) * CLOUD_POINTS;
  const cloudView = new PoisonView(new THREE.Scene(), A.c);
  cloudView.update(0);
  const held = [A, B].map((p) => p.c.held('poison')), m = cloudView.mesh;
  check(Math.abs(lost - wantGas) <= CLOUD_POINTS && sim.lives.hp('player:a') === undefined && hp(B.c, 'player:b') === 100 - lost
    && held.every((c) => c?.x === 81 && c.r === 4 && c.y === G) && m.visible && m.position.x === 81 && m.position.y === G && m.scale.x === 4,
    `in the poison cloud for ${((sim.tick - gassed) * STEP).toFixed(1)} s one loses ${lost} (~${wantGas}), one outside nothing; both pages hold it (${JSON.stringify(held[1])}), drawn over its floor`);
  A.c.send({ kind: 'request', request: { kind: 'poison', cloud: null } });
  await tick(2);
  const left = sim.lives.hp('player:b');
  await tick(Math.round(2 / STEP));
  cloudView.update(0);
  check([A, B].every((p) => p.c.held('poison') === null) && !m.visible && sim.lives.hp('player:b') === left,
    `cleared: the pages hold no cloud, none drawn, no more lost (${100 - left})`);
}

// the wreck as A's page draws it: charred, its rotors still, a smoke column over it; the same look given a whole craft
// again drawn as it was
{
  const look = craftLook('helicopter'), inner = look.look, c = seen(A), frame = { dt: 0.1, alpha: 1, night: 0, now: 0 };
  const paints = () => { const out = []; look.group.traverse((o) => { if (o.isMesh) out.push(o.material); }); return out; };
  const hexes = (ms) => ms.map((m) => m.color.getHex());
  // (a vertex-coloured model's paint is its colours times the material's: a dark one)
  const char = new THREE.Color(WRECK_COL).getHex();
  const charred = (m) => m.blending === THREE.AdditiveBlending || m.color.getHex() === char || (m.vertexColors && Math.max(m.color.r, m.color.g, m.color.b) < 0.05);
  // (with a pilot at the controls: a whole one's rotor turns then, on the ground too)
  look.draw({ ...c, pilot: 'p', wreck: false }, frame);
  const before = paints(), spun = inner.rotor.rotation.y;
  look.draw({ ...c, pilot: 'p', wreck: false }, frame);
  const turning = inner.rotor.rotation.y !== spun;
  look.draw({ ...c, pilot: 'p' }, frame);
  const r0 = inner.rotor.rotation.y;
  look.draw({ ...c, pilot: 'p' }, frame);
  // (its fire drawn where the wreck is, on A's page)
  const fires = new FireView(new THREE.Scene(), A.c), m = new THREE.Matrix4(), flame = new THREE.Vector3();
  fires.update(0.016, { x: 0, y: 0, z: 0 }, 0);
  const onWreck = [];
  for (let i = 0; i < fires.flames.count; i++) { fires.flames.getMatrixAt(i, m); flame.setFromMatrixPosition(m); onWreck.push(Math.hypot(flame.x - c.core.pose.x, flame.z - c.core.pose.z) < 2); }
  wreckSmoke.update(0.016, { x: 0, y: 0, z: 0 });
  const after = paints();
  check(turning && inner.rotor.rotation.y === r0, `a wreck's rotor stands (it turned before: ${turning})`);
  check(after.every(charred), `the wreck is drawn charred (${new Set(hexes(after)).size} paint, ${after.length} parts)`);
  check(wreckSmoke.mesh.count > 0 && wreckSmoke.mesh.visible, `smoke rises over it (${wreckSmoke.mesh.count} puffs)`);
  // (the fire B stood in burns too: one fire's flames on the wreck, a glow under each)
  const each = fires.flames.count / A.c.held('fires').length;
  check(A.c.held('fires').length === 2 && onWreck.filter(Boolean).length === each && fires.patches.count === 2,
    `its fire's flames drawn on it (${onWreck.filter(Boolean).length} of ${onWreck.length}: ${each} a fire), a glow under each fire`);
  look.draw({ ...c, wreck: false }, frame);
  wreckSmoke.update(0.016, { x: 0, y: 0, z: 0 });
  check(hexes(paints()).join() === hexes(before).join() && wreckSmoke.mesh.count === 0, 'the look given a whole craft again: its paint back, no smoke');
  // every craft's wreck charred and smoking
  const types = CRAFT_TYPES, bad = [];
  for (const type of types) {
    const l = craftLook(type), core = makeCore(type, DEFAULT_TUNING.crafts), lit = [];
    l.draw({ id: 500, type, pilot: null, placed: true, wreck: true, core }, frame);
    wreckSmoke.update(0.016, { x: 0, y: 0, z: 0 });
    l.group.traverse((o) => { if (o.isMesh && !charred(o.material)) lit.push(o.material.color.getHexString()); });
    if (lit.length || !wreckSmoke.mesh.count) bad.push(`${type}: ${lit.length} not charred, ${wreckSmoke.mesh.count} puffs`);
  }
  check(!bad.length, `every craft's wreck charred and smoking (${types.join(', ')}) ${bad.join('; ')}`);
  // the cost: 10 wrecked helicopters and 10 whole ones, the draw calls (meshes drawn) and the CPU time a frame
  const scene = new THREE.Scene(), looks = Array.from({ length: 10 }, () => craftLook('helicopter'));
  for (const l of looks) scene.add(l.group);
  scene.add(wreckSmoke.mesh);
  const calls = () => { let n = 0; scene.traverseVisible((o) => { if (o.isMesh && (!o.isInstancedMesh || o.count > 0)) n++; }); return n; };
  const run = (wreck) => {
    const t0 = cpuMs();
    for (let f = 0; f < 200; f++) {
      looks.forEach((l, i) => l.draw({ ...c, id: 1000 + i, wreck }, frame));
      wreckSmoke.update(0.016, { x: 0, y: 0, z: 0 });
    }
    return [calls(), (cpuMs() - t0) / 200];
  };
  run(true); run(false);
  const [whole, wholeMs] = run(false), [wrecks, wrecksMs] = run(true);
  check(wrecks === whole + 1, `10 wrecks in view: ${wrecks} draw calls, ${whole} whole (the smoke one more); CPU ${wrecksMs.toFixed(3)} ms a frame, ${wholeMs.toFixed(3)} whole`);
}

// the armoured car: armour (its toughness' take, sim/health.ts): MG and rifle hits leave its health whole, a launcher's
// blast takes from it
{
  const id = 9500, X = 260, Z = 200, life = `car:${id}`;
  sim.traffic.detachedCars.push({ kind: 'car', id, vt: 'armouredCar', e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1, len: 5.8, bus: false,
    col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null, geo: { px: 0, py: 0, cx: X, cy: Z, z: G, fx: 0, fy: 1 },
    detachedPose: { x: X, y: G, z: Z, h: 0, pitch: 0, roll: 0 } });
  const S = add('s');
  walk(S, X - 25, Z);
  await tick(10);
  const t0 = sim.tick;
  for (const weapon of ['mg', 'mg', 'mg', 'mg', 'mg', 'sniper', 'sniper']) { fireAt(S, weapon, X, G + 1.4, Z); await tick(40); }
  const hits = sim.eventsSince(t0).filter((e) => (e.kind === 'shot' || e.kind === 'projectileEnd') && e.player === 's' && e.hit?.kind === 'car' && e.hit.id === id).length;
  check(hits === 7 && sim.lives.hp(life) === undefined && hp(S.c, life) === null,
    `MG and rifle hits on the armoured car leave its health whole (${hits} of 7 hit; ${sim.lives.hp(life) ?? 'full'} on the host, ${hp(S.c, life) ?? 'full'} on the page)`);
  walk(S, X - 12, Z);
  await tick(5);
  fireAt(S, 'launcher', X, G + 1.4, Z, 0.02);
  await tick(60);
  const max = HEALTH.car.armouredCar.max, left = sim.lives.hp(life);
  check(left !== undefined && left < max && left > 0 && hp(S.c, life) === Math.ceil(left) && !sim.wrecked({ kind: 'car', id }),
    `a launcher's hit takes from it (${Math.round(left)}/${max} on the host, ${hp(S.c, life)} on the page), no wreck yet`);
}

host.dispose();
if (fail.length) { for (const f of fail) console.log(`FAIL ${f}`); process.exit(1); }
console.log('PASS health');
