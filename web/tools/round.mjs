// The round through the real host (host/node.ts nodeHost, SimServer sessions, a client per player over a CloneLink)
// on a synthetic flat world with footways: the lobby's ready ticks, a change of difficulty clearing them, the 10 s
// countdown (started again by a join), the scattered drop (each player on foot at a point of their own, apart and
// within the mission's reach, the extraction zone on every page), a win once everyone there is in the zone (one held
// away not waited for), the result, the world reset whole (a crater, enemies, a craft, the kit gone), the lobby
// again; a late joiner dropped near the team; a loss when the clock runs out.
// usage (in web/): node tools/round.mjs; prints PASS lines, or FAIL and exit 1
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 21');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { COUNTDOWN_S } = await imp('src/sim/contract/round.ts');
const { RESULT_S } = await imp('src/sim/round.ts');
const { frameOf, mapToGrid, cellToAbsZ } = await imp('src/core/layers.ts');
const { SPAWN_HEIGHT } = await imp('src/sim/craft/craft-collision.ts');

const fail = [], pass = (s) => console.log(`PASS ${s}`), check = (ok, s) => (ok ? pass(s) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));

const G = 5, SIZE = [512, 256];
const { dir, data } = await synthData({ size: SIZE, ground: () => G, surface: () => 'earth', boxes: [] });
// (footways across the map every 20 m, where the drop puts the players)
data.traffic.peds = Array.from({ length: 10 }, (_, i) => ({ a: 2 * i, b: 2 * i + 1, w: 2, side: 1, p: [[20, 30 + 20 * i, G], [480, 30 + 20 * i, G]] }));
const host = nodeHost(dir, { world: 'tiles', edits: true, physics: { bodies: false }, spawners: [] }, data), sim = host.sim;
const M = { drop: { x: 200, z: 128 }, spread: 120, apart: 60, zone: { x: 420, z: 128, r: 12, color: 0x4fd18b }, secs: 600 };
sim.round.missions.extract = M;

const all = [];
const add = (name) => {
  const session = host.connect(name), link = sessionLink(session), c = new MirrorSimClient(new CloneLink(link), { roads: [], peds: [], ctrls: [] }, null, host.hello);
  const p = { c, link, session, name, backs: [], seen: 0 };
  all.push(p);
  c.send({ kind: 'view', view: { focus: { x: 60, z: 60 } } });
  return p;
};
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const p of all) p.c.update(STEP);
    host.update(STEP);
    for (const p of all) {
      p.link.deliver();
      for (const e of p.c.eventsSince(p.seen)) if (e.kind === 'back' && e.player === p.name && e.drop) p.backs.push(e);
      p.seen = p.c.tick;
    }
    await settle();
  }
};
const R = (p) => p.c.held('round');
const ask = (p, a) => p.c.send({ kind: 'round', ...a });
const walk = (p, x, z) => {
  p.c.send({ kind: 'view', view: { focus: { x, z } } });
  p.c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h: 0, moving: false } } });
};
const feet = (p) => sim.players.get(p.name)?.walk?.pose;

const A = add('a'), B = add('b');
walk(A, 60, 60); walk(B, 70, 60);
await tick(10);
check(R(A)?.phase === 'lobby' && R(B)?.phase === 'lobby' && !R(A).ready.length, `both pages see the lobby, no one ready (${R(A)?.phase})`);

// a tick, then a change clears it
ask(A, { ready: true });
await tick(3);
check(R(B).phase === 'lobby' && R(B).ready.join() === 'a', `A ready, B not: still the lobby (${R(B).phase}, ready ${R(B).ready})`);
ask(B, { difficulty: 'hard' });
await tick(3);
check(R(A).difficulty === 'hard' && !R(A).ready.length, `B picks hard: every tick cleared on A's page (${R(A).difficulty}, ready ${R(A).ready})`);

// all ready: the countdown; a join starts it again
ask(A, { ready: true }); ask(B, { ready: true });
await tick(3);
const ends0 = R(A).ends;
check(R(A).phase === 'countdown' && Math.abs((ends0 - A.c.tick) * STEP - COUNTDOWN_S) < 0.5, `both ready: the countdown, ${((ends0 - A.c.tick) * STEP).toFixed(1)} s to the drop`);
await tick(Math.round(5 / STEP));
const C = add('c');
walk(C, 80, 60);
await tick(3);
check(R(A).phase === 'lobby' && R(A).ready.length === 2, `C joins 5 s in: the countdown stops, A and B stay ready (${R(A).phase})`);
ask(C, { ready: true });
await tick(3);
check(R(C).phase === 'countdown' && R(C).ends > ends0 + Math.round(4 / STEP), `C ready: the countdown from the start again (${((R(C).ends - C.c.tick) * STEP).toFixed(1)} s)`);

// the drop
await tick(Math.round(COUNTDOWN_S / STEP));
const P3 = [A, B, C], at = P3.map(feet);
check(P3.every((p) => R(p).phase === 'live' && R(p).team.length === 3) && Math.abs((R(A).ends - A.c.tick) * STEP - M.secs) < 1,
  `the countdown out: the round under way for the three, ${((R(A).ends - A.c.tick) * STEP).toFixed(0)} s on the clock`);
const gaps = at.flatMap((q, i) => at.slice(i + 1).map((r) => Math.hypot(q.x - r.x, q.z - r.z)));
check(P3.every((p) => p.c.seat()?.role === 'walker' && p.backs.length === 1) && at.every((q) => Math.hypot(q.x - M.drop.x, q.z - M.drop.z) <= M.spread + 1)
  && Math.min(...gaps) >= M.apart, `each dropped on foot at a point of their own, told by a drop (apart ${gaps.map((g) => g.toFixed(0))} m)`);
// (a page walks on where it was till it hears of the drop and has the tiles there: those poses not taken, its first
// from the drop spot taken)
const seatWalk = (p, x, z) => p.c.send({ kind: 'seatInput', role: 'walker', input: { x, y: G, z, h: 0, moving: false } });
seatWalk(A, 60, 60);
await tick(3);
const stale = Math.hypot(feet(A).x - at[0].x, feet(A).z - at[0].z);
seatWalk(A, at[0].x + 0.2, at[0].z);
await tick(3);
check(stale < 0.5 && Math.abs(feet(A).x - at[0].x - 0.2) < 0.05, `A's page still walking at the old place does not pull A back (${stale.toFixed(1)} m); its poses from the drop taken (moved ${(feet(A).x - at[0].x).toFixed(2)})`);
check(P3.every((p) => { const z = p.c.held('zone'); return z && z.x === M.zone.x && z.z === M.zone.z && z.r === M.zone.r; }), 'every page shows the extraction zone');

// what the round leaves behind: a crater, enemies, a craft, a weapon in hand (the crafts the stands put out aside)
const frame = frameOf(data.meta), hole = { x: 150, z: 200 }, [col, row] = mapToGrid(frame, hole.x, hole.z);
A.session.send({ kind: 'edit', op: { kind: 'sphere', col, row, z: cellToAbsZ(frame, G), r: 4, colour: 0 }, ref: 1 });
A.c.send({ kind: 'request', request: { kind: 'enemy', enemy: 'walker', count: 3, at: { x: 100, z: 220, h: 0 } } });
A.c.send({ kind: 'request', request: { kind: 'arm', weapon: 'mg' } });
B.c.send({ kind: 'request', request: { kind: 'craft', type: 'helicopter', spot: { x: 300, y: G + SPAWN_HEIGHT.helicopter, z: 60, h: 0 } } });
await tick(10);
const left = () => ({ hole: G - sim.ground.support(hole.x, hole.z, G + 1), npcs: sim.npcs.all.size, crafts: [...sim.crafts.values()].filter((c) => !sim.stands?.of({ kind: 'craft', id: c.id })).length, mg: sim.players.get('a')?.kit?.held.primary });
const before = left();
check(before.hole > 2 && before.npcs >= 3 && before.crafts === 1 && before.mg === 'mg', `the round leaves a crater, enemies, a craft, A's MG (${JSON.stringify(before)})`);

// A and C in the zone, B held away: won
walk(A, M.zone.x - 3, M.zone.z); walk(C, M.zone.x + 3, M.zone.z);
await tick(5);
check(R(A).phase === 'live', `two of three in the zone: the round goes on (${R(A).phase})`);
all.splice(all.indexOf(B), 1);
B.session.leave(true);
await tick(3);
check(R(A).phase === 'result' && R(A).won === true && R(A).why === 'extracted', `B held away: everyone there is in the zone, won (${R(A).phase} ${R(A).why})`);

// the result, then the world as it was and the lobby again
await tick(Math.round((RESULT_S - 1) / STEP));
check(R(C).phase === 'result', 'the result shown till its time is out');
await tick(Math.round(1.5 / STEP));
const after = left();
check(R(A).phase === 'lobby' && R(C).phase === 'lobby' && R(A).difficulty === 'hard' && !R(A).ready.length, `then the lobby again, the difficulty kept (${R(A).phase} ${R(A).difficulty})`);
check(after.hole < 0.5 && after.npcs === 0 && after.crafts === 0 && !after.mg && !A.c.held('zone'), `the world reset whole: no crater, enemies, craft, MG or zone (${JSON.stringify(after)})`);
check([A, C].every((p) => p.c.seat()?.role === 'walker'), 'the players on foot where they were');

// a late joiner near the team; then the clock out: lost
M.secs = 20;
ask(A, { ready: true }); ask(C, { ready: true });
await tick(Math.round((COUNTDOWN_S + 1) / STEP));
check(R(A).phase === 'live' && R(A).team.join() === 'a,c', `the second round under way for A and C (${R(A).phase} ${R(A).team})`);
const D = add('d');
await tick(5);
const dAt = feet(D), near = [A, C].map((p) => Math.hypot(feet(p).x - dAt?.x, feet(p).z - dAt?.z));
check(R(D).team.includes('d') && D.c.seat()?.role === 'walker' && D.backs.length === 1 && Math.min(...near) <= 45,
  `D joins late: in the team, dropped ${Math.min(...near).toFixed(0)} m from a teammate`);
await tick(Math.round(20 / STEP));
check(R(A).phase === 'result' && R(A).won === false && R(A).why === 'time', `the clock out: lost (${R(A).phase} ${R(A).why})`);
await tick(Math.round((RESULT_S + 1) / STEP));
check(R(D).phase === 'lobby', 'and the lobby again');

host.dispose?.();
for (const f of fail) console.log(`FAIL ${f}`);
process.exit(fail.length ? 1 : 0);
