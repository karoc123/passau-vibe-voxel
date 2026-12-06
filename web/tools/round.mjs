// The round through the real host (host/node.ts nodeHost, SimServer sessions, a client per player over a CloneLink)
// on a synthetic flat world with footways: the lobby's ready ticks, a change of difficulty clearing them, the 10 s
// countdown (started again by a join), the scattered drop (each player on foot at a point of their own, apart and
// within the mission's reach, the extraction zone on every page), a win once everyone there is in the zone (one held
// away not waited for), the result, the world reset whole (a crater, enemies, a craft, the kit gone), the lobby
// again; a late joiner dropped near the team; a loss when the clock runs out. Then a fire mission in phases (in the
// words of sim/mission.ts): the engines parked, the tracker's lines on every page (the phase's clock, the engines
// whole, the fires put out), each phase's end (its clock out, water on a fire, every fire out, one in the zone, the
// zone held while everyone gets in), what entering one does (fires, enemies, the zone), won; and lost once both
// engines are wrecked, not at the first.
// usage (in web/): node tools/round.mjs; prints PASS lines, or FAIL and exit 1
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 33');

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
const Z = { x: 420, z: 128, r: 12, color: 0x4fd18b };
const M = { drop: { x: 200, z: 128 }, spread: 120, apart: 60, zone: Z, secs: 600,
  phases: [{ goals: [{ text: 'Reach the extraction zone', at: Z }], enter: [{ kind: 'zone' }], until: [{ kind: 'allIn' }] }] };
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

// the fire mission's phases
const E0 = [{ x: 120, y: G, z: 60, h: 0 }, { x: 320, y: G, z: 200, h: Math.PI / 2 }];
const FIRES = [{ x: 250, y: G + 4, z: 100 }, { x: 254, y: G + 8, z: 100 }, { x: 258, y: G + 4, z: 104 }];
const lose = [{ kind: 'enginesLost' }], engines = { text: 'Fire engines whole', count: 'engines', at: 'engines' };
sim.round.missions.fire = {
  drop: { x: 200, z: 128 }, spread: 120, apart: 30, zone: Z, secs: 600, phases: [
    { goals: [{ text: 'Gear up', clock: true }, engines], enter: [{ kind: 'engines', at: E0 }], until: [{ kind: 'after', s: 2 }], lose },
    { goals: [{ text: 'Fires out', count: 'fires', at: { x: 250, z: 100 } }, engines], enter: [{ kind: 'fires', at: FIRES }, { kind: 'enemies', enemy: 'walker', count: 2, at: [{ x: 260, z: 140 }] }], until: [{ kind: 'sprayed' }], lose },
    { goals: [{ text: 'Put them out', count: 'fires' }, engines], enter: [{ kind: 'lure', at: { x: 250, z: 100 }, r: 100, s: 10 }], until: [{ kind: 'firesOut' }], lose },
    { goals: [{ text: 'Reach the zone', at: Z }], enter: [{ kind: 'zone' }], until: [{ kind: 'reached' }] },
    { goals: [{ text: 'Hold the zone', clock: true }, { text: 'Everyone in' }], enter: [], until: [{ kind: 'hold', s: 3 }, { kind: 'allIn' }] },
  ],
};
const P4 = [A, C, D], step = () => R(A).step, lines = (p) => R(p).goals, burning = () => sim.quest.fires.filter((id) => sim.fires.all.has(id)).length;
const fireRound = async () => {
  for (const p of P4) ask(p, { ready: true });
  await tick(Math.round((COUNTDOWN_S + 0.5) / STEP));
};
ask(A, { mission: 'fire' });
await tick(3);
await fireRound();
const eng = sim.quest.engines.map((id) => sim.carById(id)?.detachedPose);
check(P4.every((p) => R(p).phase === 'live' && R(p).mission === 'fire') && step() === 0 && eng.length === 2 && eng.every((q, i) => q && Math.hypot(q.x - E0[i].x, q.z - E0[i].z) < 1),
  `the fire mission under way: its two engines parked at their spots (${eng.map((q) => q && `${q.x.toFixed(0)},${q.z.toFixed(0)}`)})`);
check(P4.every((p) => { const g = lines(p); return g.length === 2 && g[0].left > 0 && g[0].left <= 2 && g[1].n === 2 && g[1].of === 2 && g[1].at?.length === 2; }),
  `every page's tracker: the phase's clock and the engines whole, pointing at both (${JSON.stringify(lines(D))})`);
const npcs0 = sim.npcs.all.size;
await tick(Math.round(2 / STEP));
check(step() === 1 && burning() === 3 && lines(C)[0].n === 0 && lines(C)[0].of === 3 && lines(C)[0].at?.[0].x === 250,
  `the clock out: the next phase, its three fires lit, the tracker at 0/3 pointing at them (${JSON.stringify(lines(C)[0])})`);
check(sim.npcs.all.size >= npcs0 + 2, `enemies put at the fire (${sim.npcs.all.size - npcs0})`);
sim.fires.wet(FIRES[0], 3);
await tick(3);
check(step() === 2 && burning() === 2 && lines(A)[0].n === 1, `water on a fire, one out: the next phase, 1/3 (${step()}, ${JSON.stringify(lines(A)[0])})`);
for (const f of FIRES) sim.fires.wet(f, 3);
await tick(3);
check(step() === 3 && P4.every((p) => p.c.held('zone')?.x === Z.x), `every fire out: the next phase, the zone on every page (${step()})`);
walk(A, Z.x, Z.z);
await tick(5);
check(step() === 4 && lines(A)[0].left === 3, `one in the zone: the last phase, its clock at 3 s (${step()}, ${JSON.stringify(lines(A)[0])})`);
await tick(Math.round(3.5 / STEP));
check(R(A).phase === 'live' && lines(A)[0].left === 0, `the zone held 3 s, not everyone in: on (${R(A).phase})`);
walk(C, Z.x - 3, Z.z); walk(D, Z.x + 3, Z.z);
await tick(5);
check(R(A).phase === 'result' && R(A).won && R(A).why === 'extracted', `everyone in: won (${R(A).phase} ${R(A).why})`);
await tick(Math.round((RESULT_S + 1) / STEP));
check(R(A).phase === 'lobby' && R(A).mission === 'fire' && !sim.quest.engines.length && !sim.fires.all.size, 'the lobby again, the engines and the fires gone');

// both engines wrecked: lost, not at the first
for (const p of P4) walk(p, 60 + 10 * P4.indexOf(p), 60);
await tick(5);
await fireRound();
const ids = [...sim.quest.engines];
sim.hurt({ kind: 'car', id: ids[0] }, 'blast', 1e6);
await tick(3);
check(R(A).phase === 'live' && lines(A)[1].n === 1 && lines(A)[1].of === 2 && lines(A)[1].at?.length === 1, `one engine wrecked: on, 1/2 whole (${R(A).phase}, ${JSON.stringify(lines(A)[1])})`);
sim.hurt({ kind: 'car', id: ids[1] }, 'blast', 1e6);
await tick(3);
check(R(A).phase === 'result' && R(A).won === false && R(A).why === 'engines', `both wrecked: lost (${R(A).phase} ${R(A).why})`);

host.dispose?.();
for (const f of fail) console.log(`FAIL ${f}`);
process.exit(fail.length ? 1 : 0);
