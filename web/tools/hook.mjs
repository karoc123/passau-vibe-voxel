// The grappling hook, on a small synthetic world (no city data) through the real host (WorldSim, SimServer, a client
// per player over a CloneLink): on foot (the page's walk, nav/foot.ts, on the World the viewer builds) a hook at a
// wall reels the player there and they land standing, one under a roof's edge pulls them up onto the roof, one high on
// a wall leaves them hanging until a jump, one down from the roof lands them unhurt; beyond the range and at the sky
// the line flies out and comes back and the player stays; a point behind a thin wall never takes the body through it,
// at a slow frame rate either. A hook at a car driving past reels the player onto its roof, the line following it,
// and they ride on; one at a helicopter in the air puts them on it; a vehicle that outruns the line is let go. Under
// the paraglider (its core on the host, the pilot's input carrying the point) a hook reels the wing up and on, and
// let go it glides again; a point beyond the range does nothing; one on a helicopter flying off reels the wing after it.
// Every frame the body and the wing are out of the voxels, and the host takes every pose unclamped. A second page
// draws both kinds of hook and tracks a moving hold on its own rendering of the target.
// usage (in web/): node tools/hook.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink } from './lib.mjs';

const { makeWorld } = await imp('checks/world.ts');
const { worldOf } = await imp('checks/collision-checks.ts');
const { TileCache } = await imp('src/core/tile-cache.ts');
const { fetchGzip } = await imp('src/fetch.ts');
const { WorldSim } = await imp('src/sim/world-sim.ts');
const { SimServer } = await imp('src/sim/server/sim-server.ts');
const { sandbox } = await imp('src/sim/modes/sandbox.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { hello } = await imp('src/sim/hello.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { CraftLink } = await imp('src/nav/craft.ts');
const { Foot } = await imp('src/nav/foot.ts');
const { HEAD } = await imp('src/sim/walk.ts');
const { HOOK, hookAim, holdAt } = await imp('src/sim/hook.ts');
const { HookLine } = await imp('src/view/hook-line.ts');
const { StreetLife } = await imp('src/view/life.ts');
const { craftSolids } = await imp('src/sim/solids.ts');
const { CRAFT } = await imp('src/sim/craft/craft-motion.ts');
const { Glide } = await imp('src/nav/glide.ts');
const { MoveKeys } = await imp('src/nav/move-keys.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));

// flat ground at 10 m; a house 20 m high (x 100..110, z 60..70), a tower 80 m high (x 150..160, z 120..136), a wall
// 1 m thick and 6 m high (x 60..61, z 180..220)
const G = 10, ROOF = 30;
const tw = await makeWorld({
  size: [256, 256], ground: () => G,
  boxes: [
    { x0: 100, x1: 110, z0: 60, z1: 70, y0: G, y1: ROOF, mat: 'wall' },
    { x0: 150, x1: 160, z0: 120, z1: 136, y0: G, y1: 90, mat: 'wall' },
    { x0: 60, x1: 61, z0: 180, z1: 220, y0: G, y1: 16, mat: 'wall' },
  ],
});
const world = await worldOf(tw), meta = tw.meta;
const cache = new TileCache({ N: meta.tiles.N, load: (p) => fetchGzip(`data/tiles/${p}`) });
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const sim = new WorldSim(traffic(), { crafts: { meta, cache, now: () => performance.now() } });
const server = new SimServer(sim, sandbox(), null, { nodes: () => [], ready: async () => () => {} });
server.interest = 400;
const player = (name, x, z) => {
  const s = server.connect(name), link = sessionLink(s), c = new MirrorSimClient(new CloneLink(link), traffic(), null, hello(null));
  c.send({ kind: 'view', view: { focus: { x, z } } });
  return { c, link };
};
const A = player('a', 128, 100), B = player('b', 128, 110), all = [A, B];
const observer = new StreetLife(new THREE.Scene(), B.c);
const tick = (dt = STEP) => {
  for (const p of all) p.c.update(dt);
  server.update(dt);
  for (const p of all) p.link.deliver();
  observer.update(dt, 0, { x: 128, z: 110 });
};
const observedLine = () => observer.group.getObjectByName('hook-line');
const observedEnd = () => {
  const mesh = observedLine();
  return mesh && new THREE.Vector3(0, mesh.scale.y * 0.5, 0).applyQuaternion(mesh.quaternion).add(mesh.position);
};
tick();

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
// the vehicles about, as the page has them this frame (view/life.ts solids: each frame's its own objects)
let things = [];
const foot = new Foot(camera, { target: new THREE.Vector3() }, new MoveKeys(), new Glide(camera), () => world, () => things);

// A's frame as the page's (nav.ts update, walkBody): the walk, its pose to the host with the hook's point, the host's
// tick. Counted: a frame with the body in a voxel, a pose the host took otherwise than sent
let body = false, clamped = 0, inSolid = 0, fastest = 0;
const line = new HookLine();
const frame = () => {
  const y0 = foot.feet, x0 = foot.pos.x, z0 = foot.pos.z;
  foot.updateWalk(STEP, null);
  if (world.blocked(foot.pos.x, foot.pos.z, foot.feet + 0.05, foot.feet + HEAD)) inSolid++;
  fastest = Math.max(fastest, Math.hypot(foot.pos.x - x0, foot.feet - y0, foot.pos.z - z0) / STEP);
  line.show(foot.pos, foot.hook && foot.anchor, STEP);
  const drawn = line.sample(foot.pos, foot.hook && foot.anchor, foot.hookHold);
  const pose = { x: foot.pos.x, y: foot.feet, z: foot.pos.z, h: foot.yaw, moving: true, arm: 0, ...(foot.hook ? { hook: foot.hook } : {}), ...(drawn && { line: drawn }) };
  A.c.send(body ? { kind: 'seatInput', role: 'walker', input: pose } : { kind: 'request', request: { kind: 'walk', pose } });
  body = true;
  tick();
  const W = sim.players.get('a')?.walk?.pose;
  if (W && Math.hypot(W.x - pose.x, W.y - pose.y, W.z - pose.z) > 1e-6) clamped++;
};
const put = (x, y, z, yaw, pitch) => { foot.fallAt({ x, y, z }, { x: 0, y: 0, z: 0 }, yaw); foot.pitch = pitch; body = false; for (let i = 0; i < 5; i++) frame(); };
const run = (s, until = () => false) => { let i = 0; while (i < s / STEP && !until()) { frame(); i++; } return i * STEP; };
const hurt = () => { const h = A.c.health('player:a'); return h ? h.max - h.hp : 0; };
const seen = () => B.c.traffic.avatars.find((a) => a.player === 'a')?.pose;
const WEST = -Math.PI / 2;

// 1: 30 m east of the house, the hook at its wall at eye height
put(140, G, 65, WEST, 0);
foot.hookShot(world);
check(!!foot.hook && Math.abs(foot.anchor.x - 110) < 0.01, `a hook at a wall 30 m off holds (at x ${foot.anchor?.x.toFixed(1)})`);
run(0.2);
check(observedEnd()?.distanceTo(foot.anchor) < 0.01 && A.c.hooks().length === 0, 'B sees the wall anchor at the hit point, A keeps its own line');
let t = run(4, () => !foot.hook) + 0.2;
run(0.5);
check(!foot.hook && foot.pos.x < 111.5 && foot.pos.x > 110 && foot.feet === G && foot.vy === 0,
  `reeled to the wall in ${t.toFixed(2)} s and landed standing (x ${foot.pos.x.toFixed(2)}, feet ${foot.feet.toFixed(2)}, at most ${fastest.toFixed(0)} m/s)`);
check(Math.abs(seen()?.x - foot.pos.x) < 0.5, `B sees A at the wall (x ${seen()?.x.toFixed(1)})`);
check(!observedLine(), 'after A releases, B no longer sees a line');

// 2: a hook a metre under the roof's edge: up onto the roof
put(140, G, 65, WEST, Math.atan2(ROOF - 1 - foot.pos.y, 30));
foot.hookShot(world);
t = run(4, () => !foot.hook);
run(0.5);
check(!foot.hook && foot.feet === ROOF && foot.pos.x < 110 && foot.vy === 0, `a hook under the roof's edge: pulled up onto the roof in ${t.toFixed(2)} s (x ${foot.pos.x.toFixed(2)}, feet ${foot.feet.toFixed(2)})`);

// 3: from the roof down to the street 30 m off: landed, unhurt (the host counts no fall on the line)
foot.yaw = Math.PI / 2; foot.pitch = Math.atan2(G - foot.pos.y, 30);
for (let i = 0; i < 5; i++) frame();
foot.hookShot(world);
t = run(4, () => !foot.hook);
run(1);
check(!foot.hook && foot.feet === G && foot.pos.x > 125 && hurt() === 0, `a hook from the roof at the street: down in ${t.toFixed(2)} s, standing, unhurt (x ${foot.pos.x.toFixed(1)}, harm ${hurt()})`);

// 4: a hook half way up the wall: hanging there until a jump
put(140, G, 65, WEST, Math.atan2(20 - G - 1.6, 30));
foot.hookShot(world);
run(2.5);
const hungAt = foot.feet;
run(1);
check(!!foot.hook && hungAt > G + 5 && foot.feet === hungAt && foot.pos.x < 111.5, `a hook high on a wall: hanging at ${hungAt.toFixed(1)} m (the ground at ${G}), not falling`);
foot.jump();
run(3);
check(!foot.hook && foot.feet === G, 'a jump lets go: fallen to the street');

// 5: beyond the range, and at the sky: fired all the same, the line out to its range and back, the player not pulled
put(110 + HOOK.range + 5, G, 65, WEST, 0);
const far = foot.hookShot(world) && !foot.hook;
foot.pitch = 1.2;
const miss = foot.hookShot(world), x5 = foot.pos.x;
line.cast(miss ?? { x: 0, y: 1, z: 0 });
let reach = 0, upTo = 0, outFor = 0;
const remoteTips = [];
for (let i = 0; i < 3 / STEP; i++) {
  frame();
  const end = observedEnd();
  if (end) remoteTips.push(end.y);
  if (!line.mesh.visible) break;
  outFor += STEP;
  reach = Math.max(reach, line.mesh.scale.y);
  upTo = Math.max(upTo, line.mesh.position.y * 2 - foot.pos.y);
}
check(far && !!miss && !foot.hook && foot.pos.x === x5 && foot.feet === G, `a wall ${HOOK.range + 5} m off (the range: ${HOOK.range}) and the sky: fired, nothing held, the player stays`);
check(reach > HOOK.range - 6 && reach <= HOOK.range && upTo > G + 60 && outFor > 0.5 && outFor < 1.5 && !line.flying,
  `fired at the sky the line flies out ${reach.toFixed(0)} m (to ${upTo.toFixed(0)} m up) and is back after ${outFor.toFixed(2)} s`);

run(0.15);
const remotePeak = Math.max(...remoteTips);
check(remotePeak > G + 60 && remoteTips[0] < remotePeak && remoteTips.at(-1) < remotePeak && !observedLine(),
  'B sees a missed hook fly out, come back and disappear');

// 7: a car driving past 20 m off at 12 m/s (the page's solid thing; under the host's walk bound, so no pose is
// clamped): the hook at its side reels the player onto its roof, the line's end staying on the car, and they ride on
const CAR = { y: G, h: 0, hx: 0.95, hz: 2.3, top: 1.5, id: 'car1' };
const drive = (x, z0, v, t) => { things = [{ ...CAR, x, z: z0 + v * t }]; };
const aim = (to) => { const dx = to.x - foot.pos.x, dy = to.y - foot.pos.y, dz = to.z - foot.pos.z; foot.yaw = Math.atan2(dx, dz); foot.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
put(200, G, 100, 0, 0);
let ct = 0;
drive(220, 90, 12, ct);
aim({ x: 220, y: G + 0.8, z: 90 });
foot.hookShot(world);
const held7 = !!foot.hook, off7 = foot.anchor ? { x: foot.anchor.x - 220, z: foot.anchor.z - 90 } : null;
let lineOff = 0, remoteOff = 0, movingSeen = 0, reeled7 = 0;
// B renders the car ahead of the point in A's message, as can happen when their render clocks differ.
observer.solidsOf = (id) => things.filter((s) => s.id === id).map((s) => ({ ...s, z: s.z + 2 }));
while (foot.hook && reeled7 < 4) {
  ct += STEP; reeled7 += STEP;
  drive(220, 90, 12, ct);
  frame();
  const end = observedEnd();
  if (foot.hook && end) {
    movingSeen++;
    remoteOff = Math.max(remoteOff, Math.abs(end.z - foot.anchor.z - 2));
  }
  if (foot.hook) lineOff = Math.max(lineOff, Math.hypot(foot.anchor.x - 220 - off7.x, foot.anchor.z - (90 + 12 * ct) - off7.z));
}
check(movingSeen > 10 && remoteOff < 1e-6, 'B attaches the line to the car as drawn on B’s page');
observer.solidsOf = () => [];
const on7 = foot.roof()?.id, z7 = foot.pos.z - (90 + 12 * ct);
for (let i = 0; i < 1.5 / STEP; i++) { ct += STEP; drive(220, 90, 12, ct); frame(); }
const carZ = 90 + 12 * ct;
check(held7 && Math.abs(off7.x + CAR.hx) < 0.01 && lineOff < 1e-6 && reeled7 < 2 && on7 === 'car1',
  `a hook at a car driving past at 12 m/s holds its side, the line's end staying on it (${lineOff.toFixed(3)} m off), and reels the player onto its roof in ${reeled7.toFixed(2)} s`);
check(foot.roof()?.id === 'car1' && foot.feet === G + CAR.top && foot.vy === 0 && Math.abs(foot.pos.z - carZ - z7) < 0.05 && Math.abs(foot.pos.x - 220) < CAR.hx,
  `let go there they stand on it and ride along (${(12 * 1.5).toFixed(0)} m on, ${Math.abs(foot.pos.z - carZ - z7).toFixed(2)} m along its roof)`);

// 8: a helicopter hovering 30 m up: the hook at its cabin puts the player on it; one flying off low at 60 m/s
// outruns the line, which lets go beyond its reach
const heli = (x, y, z) => { things = craftSolids('helicopter', { x, y, z, h: 0 }, [], 'craft9'); };
put(200, G, 180, 0, 0);
heli(200, G + 30, 210);
aim({ x: things[0].x, y: things[0].y + things[0].top / 2, z: things[0].z });
foot.hookShot(world);
const held8 = !!foot.hook;
t = run(4, () => !foot.hook);
run(0.5);
check(held8 && foot.roof()?.id === 'craft9' && foot.feet === things[0].y + things[0].top && foot.vy === 0,
  `a hook at a helicopter hovering 30 m up: on its cabin in ${t.toFixed(2)} s (feet ${(foot.feet - G).toFixed(1)} m over the street)`);
put(200, G, 40, 0, 0);
heli(200, G + 4, 70);
aim({ x: things[0].x, y: things[0].y + things[0].top / 2, z: things[0].z });
foot.hookShot(world);
let gone = 0, most8 = 0;
for (; foot.hook && gone < 6; gone += STEP) { heli(200, G + 4, 70 + 60 * (gone + STEP)); frame(); if (foot.hook) most8 = Math.max(most8, Math.hypot(foot.hook.x - foot.pos.x, foot.hook.y - foot.feet, foot.hook.z - foot.pos.z)); }
things = [];
run(4);
check(gone > 0.5 && gone < 4 && most8 <= HOOK.range + HOOK.slack && !foot.hook && foot.feet === G && foot.vy === 0,
  `a helicopter flying off low at 60 m/s outruns the line: let go after ${gone.toFixed(2)} s, ${most8.toFixed(0)} m out at most, the player back on the street`);

// 6: a point behind a thin wall (an edit put the wall there, or a page lied): never through it, at 10 frames a second too
let through = 0;
for (const dt of [STEP, 0.1]) {
  put(70, G, 200, WEST, 0);
  foot.hookTo({ x: 40, y: G, z: 200 });
  for (let i = 0; i < 3 / dt; i++) {
    foot.move(dt, [], 6, () => null);
    if (world.blocked(foot.pos.x, foot.pos.z, foot.feet + 0.05, foot.feet + HEAD) || foot.pos.x < 61) through++;
  }
  body = false;
}
check(through === 0 && !foot.hook && foot.pos.x > 61 && foot.pos.x < 62.5, `a point behind a wall 1 m thick: stopped at the wall and let go (x ${foot.pos.x.toFixed(2)})`);
check(inSolid === 0 && clamped === 0, `on foot: no frame with the body in a voxel (${inSolid}), the host took every pose as sent (${clamped} clamped)`);

// ---------------------------------------------------------------- the paraglider
foot.fallAt({ x: 5, y: G, z: 5 }, { x: 0, y: 0, z: 0 }, 0);
const ctx = { sim: Promise.resolve(A.c), tiles: { meta, cache, now: () => performance.now() } };
const glider = new CraftLink(ctx, 'paraglider');
await null;
let wingIn = 0;
const fly = (hook, sample = hook && { at: hook }) => {
  glider.input({ drive: 0, turn: 0, lift: 0, side: 0, ...(hook ? { hook } : {}), ...(sample && { line: sample }) });
  tick();
  const p = glider.craft?.core.motion.p;
  if (p && world.blocked(p.x, p.z, p.y - 0.4, p.y + 0.4)) wingIn++;
};
const motion = () => glider.craft.core.motion;
// 50 m over the street, 70 m west of the tower, flying at it
glider.open();
glider.spawn({ x: 80, y: G + 50, z: 128, h: Math.PI / 2, speed: CRAFT.paraglider.trim });
for (let i = 0; i < 400 && !(glider.craft && motion().p.x > 82); i++) { fly(); await new Promise((r) => setTimeout(r, 2)); }
check(A.c.seat()?.role === 'pilot' && motion().p.x > 82, `A flies the paraglider (x ${glider.craft?.core.motion.p.x.toFixed(1)})`);

// a point 150 m up and away: beyond the range, the wing glides as it did
for (let i = 0; i < 30; i++) fly({ x: 150, y: G + 190, z: 128 });
check(motion().speed < CRAFT.paraglider.trim + 0.5 && motion().velocity.y < 0, `a point beyond the range: the wing glides on (${motion().speed.toFixed(1)} m/s, ${motion().velocity.y.toFixed(1)} m/s up)`);

// a helicopter 40 m off and higher, flying away at 8 m/s: the hook's point is on it as it goes (the shell puts it there each
// frame, nav/special-craft.ts), and the wing is reeled after it until it is there
check(!B.c.hooks().length, 'the host omits a wing hook beyond its range');
line.cast({ x: 0, y: 1, z: 0 });
const castFrom = new THREE.Vector3().copy(motion().p);
let wingCastTop = 0;
for (let i = 0; i < 1.2 / STEP; i++) {
  line.show(castFrom, null, STEP);
  fly(undefined, line.sample(castFrom, null, null));
  if (observedLine()) wingCastTop = Math.max(wingCastTop, observedEnd().y);
}
check(wingCastTop > castFrom.y + 60 && !observedLine(), 'B sees a missed hook under a paraglider go out and come back');
const p0 = { ...motion().p };
const heliAt = (s) => craftSolids('helicopter', { x: p0.x + 10, y: p0.y + 10, z: p0.z - 40 - 8 * s, h: Math.PI }, [], 'craft9');
const b0 = heliAt(0)[0], to0 = { x: b0.x, y: b0.y + b0.top / 2, z: b0.z }, d0 = Math.hypot(to0.x - p0.x, to0.y - p0.y, to0.z - p0.z);
const shot = hookAim(world, heliAt(0), p0, { x: (to0.x - p0.x) / d0, y: (to0.y - p0.y) / d0, z: (to0.z - p0.z) / d0 });
let chased = 0, near = Infinity;
for (; shot?.hold && chased < 8; chased += STEP) {
  const point = holdAt(heliAt(chased), shot.hold).anchor, p = motion().p;
  near = Math.hypot(point.x - p.x, point.y - p.y, point.z - p.z);
  if (near < HOOK.near || glider.craft.core.result !== 'moving') break;
  fly(point, { at: point, hold: shot.hold });
}
check(shot?.hold?.id === 'craft9' && d0 > 40 && d0 < HOOK.range && near < HOOK.near && chased > 1 && wingIn === 0,
  `under the wing a hook at a helicopter ${d0.toFixed(0)} m off flying away at 8 m/s: reeled after it, ${near.toFixed(1)} m from it after ${chased.toFixed(1)} s`);
check(B.c.hooks().some((h) => h.craft === glider.craft.id && h.hold?.id === 'craft9') && !!observedLine(),
  'B sees a paraglider pilot’s hook in the air with its moving hold');
// (back where it was, for the tower)
glider.place({ x: 80, y: G + 50, z: 128, h: Math.PI / 2, speed: CRAFT.paraglider.trim });
for (let i = 0; i < 5; i++) fly();

// the hook high on the tower's face: reeled up and on, let go near it (as the shell does), the glide back
const at = { x: 150, y: 88, z: 128 }, y0 = motion().p.y;
let top = 0, reeled = 0;
for (let i = 0; i < 6 / STEP; i++) {
  const m = motion(), p = m.p;
  if (Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) < HOOK.near || glider.craft.core.result === 'blocked') break;
  fly(at);
  top = Math.max(top, Math.hypot(m.velocity.x, m.velocity.y, m.velocity.z));
  reeled += STEP;
}
const yHook = motion().p.y;
check(top > 0.8 * HOOK.glide && yHook > y0 + 15 && motion().p.x < 150, `a hook on the tower: reeled ${(yHook - y0).toFixed(0)} m up in ${reeled.toFixed(1)} s at up to ${top.toFixed(0)} m/s, to x ${motion().p.x.toFixed(1)} (the face at 150)`);
let peak = yHook;
for (let i = 0; i < 4 / STEP; i++) {
  // (turned away from the tower, as a pilot would)
  glider.input({ drive: 0, turn: 1, lift: 0, side: 0 });
  tick();
  const p = motion().p;
  if (world.blocked(p.x, p.z, p.y - 0.4, p.y + 0.4)) wingIn++;
  peak = Math.max(peak, p.y);
}
const m = motion();
check(!glider.craft.core.ended && m.speed < CRAFT.paraglider.trim + 2 && m.velocity.y < 0 && m.velocity.y > -4 && A.c.seat()?.role === 'pilot',
  `let go: the wing glides again (${m.speed.toFixed(1)} m/s, sinking ${(-m.velocity.y).toFixed(1)} m/s; carried ${(peak - yHook).toFixed(1)} m higher first)`);
check(!observedLine(), 'B no longer sees the paraglider line after release');
check(wingIn === 0, `the wing never in a voxel, the tower's among them (${wingIn} frames)`);

check(B.c.crafts().some((c) => c.type === 'paraglider' && Math.abs(c.core.pose.y - motion().p.y) < 3), 'B sees the wing where A flies it');

if (fail.length) { console.log(`${fail.length} failed`); process.exit(1); }
process.exit(0);
