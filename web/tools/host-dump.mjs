// What a host's dump (./voxel dump: src/host/recorder.ts) says: the tick's spread (p50/p95/p99/max, the ticks over
// their 33 ms), the ticks the clock skipped, the stalls between ticks, where the time went by part, the worst ticks
// with what they did and the GC pauses round them, the bytes sent a second.
// usage (in web/): node tools/host-dump.mjs FILE [--worst N]
import fs from 'node:fs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const worstN = args.includes('--worst') ? +args[args.indexOf('--worst') + 1] : 5;
if (!file) { console.log('usage: node tools/host-dump.mjs FILE [--worst N]'); process.exit(1); }
const { about, ticks: T, gc } = JSON.parse(fs.readFileSync(file, 'utf8'));
const PARTS = ['frame', 'commands', 'settle', 'shots', 'walks', 'voxels', 'keeper', 'stands', 'loot', 'enemies', 'crafts', 'traffic', 'npcs', 'harm', 'events', 'server', 'snapshots', 'send'];
const n = T.t.length, step = about.step;
const f = (v, d = 1) => v.toFixed(d);
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const sum = (a) => a.reduce((x, y) => x + y, 0);

console.log(`${file}\n  commit ${about.commit} ${about.query ? `(${about.query}) ` : ''}up ${about.up} s, node ${about.node}, ${about.cpus}x ${about.cpu}`);
console.log(`  load ${about.load.map((l) => f(l, 2)).join(' ')}, memory ${about.freeMB} of ${about.memMB} MB free, host rss ${about.rssMB} MB (heap ${about.heapMB})`);
if (!n) { console.log('  no ticks yet'); process.exit(0); }
const span = T.t[n - 1] + T.total[n - 1];
const players = [...new Set(T.players)].sort((a, b) => a - b);
console.log(`\n${n} ticks over ${f(span / 1000)} s, players ${players[0]}..${players[players.length - 1]}, ${sum(T.fires)} shots fired`);

// the clock ticks every step; a gap of k steps between two ticks' starts: k-1 skipped (the world slowed), unless the
// clock caught them up in a burst afterwards (then the gaps after it are ~0)
const gaps = T.t.slice(1).map((t, i) => t - T.t[i]);
const lost = Math.max(0, Math.round(span / step) - n);
const stalls = gaps.map((g, i) => [g, i + 1]).filter(([g]) => g > 2 * step).sort((a, b) => b[0] - a[0]);
console.log(`tick ms: p50 ${f(q(T.total, 0.5))} p95 ${f(q(T.total, 0.95))} p99 ${f(q(T.total, 0.99))} max ${f(Math.max(...T.total))}; over ${f(step)} ms: ${T.total.filter((v) => v > step).length}`);
console.log(`clock: ${lost} ticks behind wall time (the world slowed by that); ${stalls.length} stalls over ${f(2 * step, 0)} ms between ticks, longest ${stalls.length ? f(stalls[0][0], 0) : 0} ms`);
const mm = T.msgsMs;
console.log(`messages: ${sum(T.msgs)} handled, ${f(sum(mm) / n, 2)} ms a tick on average, worst ${f(Math.max(...mm))} ms before one tick`);

const total = sum(T.total);
console.log('\nwhere the time went    share   mean    p95    max (ms)');
for (const p of [...PARTS].sort((a, b) => sum(T[b]) - sum(T[a]))) {
  const a = T[p], s = sum(a);
  if (!s) continue;
  console.log(`  ${p.padEnd(18)} ${f((100 * s) / total).padStart(5)}% ${f(s / n, 2).padStart(6)} ${f(q(a, 0.95), 2).padStart(6)} ${f(Math.max(...a), 1).padStart(6)}`);
}

const ago = (t) => `${f((span - t) / 1000)} s before the dump`;
const gcNear = (t0, t1) => gc.filter((g) => g.t + g.ms >= t0 && g.t <= t1);
const gcText = (gs) => (gs.length ? `; GC ${gs.map((g) => `${g.kind} ${f(g.ms)} ms`).join(', ')}` : '');
console.log(`\nworst ${worstN} ticks`);
for (const i of [...T.total.keys()].sort((a, b) => T.total[b] - T.total[a]).slice(0, worstN)) {
  const top = PARTS.map((p) => [p, T[p][i]]).sort((a, b) => b[1] - a[1]).slice(0, 3).filter(([, v]) => v >= 0.05);
  console.log(`  ${f(T.total[i])} ms, ${ago(T.t[i])}: ${top.map(([p, v]) => `${p} ${f(v)}`).join(', ')}`);
  console.log(`    ${T.players[i]} players, ${T.fires[i]} shots, ${T.msgs[i]} messages (${f(T.msgsMs[i])} ms), ${T.sent[i]} snapshots, ${f(T.bytes[i] / 1024)} kB${gcText(gcNear(T.t[i], T.t[i] + T.total[i]))}`);
}
if (stalls.length) {
  console.log(`\nlongest stalls between ticks (the event loop busy elsewhere: messages, GC, the machine)`);
  for (const [g, i] of stalls.slice(0, worstN)) {
    const from = T.t[i - 1] + T.total[i - 1];
    console.log(`  ${f(g, 0)} ms, ${ago(T.t[i])}: ${T.msgs[i]} messages (${f(T.msgsMs[i])} ms) in it${gcText(gcNear(from, T.t[i]))}`);
  }
}

const kinds = {};
for (const g of gc) (kinds[g.kind] ??= []).push(g.ms);
console.log(`\nGC: ${gc.length} pauses, ${f(sum(gc.map((g) => g.ms)))} ms in all${Object.entries(kinds).map(([k, a]) => `; ${k} ${a.length}, max ${f(Math.max(...a))} ms`).join('')}`);
const sec = new Map();
for (let i = 0; i < n; i++) { const s = Math.floor(T.t[i] / 1000); sec.set(s, (sec.get(s) ?? 0) + T.bytes[i]); }
const per = [...sec.values()].slice(0, -1);
if (per.length) console.log(`sent (before deflate, all players): ${f(sum(per) / per.length / 1024)} kB/s on average, ${f(Math.max(...per) / 1024)} at most; backlog at most ${f(Math.max(...T.backlogKB))} kB`);
const levels = ['crowd', 'cars', 'every'].map((k) => `${k} ${f(Math.min(...T[k]), 2)}..${f(Math.max(...T[k]), 2)}`).join(', ');
console.log(`overload levels: ${levels}`);
