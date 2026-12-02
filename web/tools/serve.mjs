// The world as a network host (src/host/ws.ts) for pages opened with ?server=ws://<this machine>:<port>. Bound to every
// interface by default, so a phone on the LAN reaches it. It logs only who comes and goes: a Pi's SD card is not worn
// by a line every few seconds. SIGUSR2 (./voxel dump) writes its last two minutes of ticks to --dumps (default
// .run/dumps) and prints the file's path; tools/host-dump.mjs reads it.
// usage (in web/): node tools/serve.mjs [--port 5300] [--host 0.0.0.0] [--dumps DIR] [query, e.g. 'seed=3&spawners=0']
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { imp } from './lib.mjs';
import { dataDir } from './data-dir.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const port = +opt('--port', 5300), host = opt('--host', '0.0.0.0'), dumps = opt('--dumps', '.run/dumps'), query = args[0] ?? '';
const { serve } = await imp('src/host/ws.ts');
const h = serve({ dir: dataDir, host, port, query, log: (l) => console.log(l) });
const bound = await h.port;
const lan = Object.values(os.networkInterfaces()).flat().filter((a) => a?.family === 'IPv4' && !a.internal).map((a) => a.address);
console.log(`host on ws://${host}:${bound} (data ${dataDir}${query ? `, ${query}` : ''}); open the page with ?server=ws://${lan[0] ?? 'localhost'}:${bound}`);
let commit = '?';
try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
const started = Date.now();
// the ticks with what the machine is and was doing; whole or not at all, as ./voxel dump reads it as soon as it is there
const dump = () => {
  const at = new Date().toISOString(), mem = process.memoryUsage(), MB = (b) => Math.round(b / 2 ** 20);
  const about = { at, commit, query, up: Math.round((Date.now() - started) / 1000), node: process.version, cpu: os.cpus()[0]?.model,
    cpus: os.cpus().length, load: os.loadavg(), memMB: MB(os.totalmem()), freeMB: MB(os.freemem()), rssMB: MB(mem.rss), heapMB: MB(mem.heapUsed) };
  const { step, ticks, gc } = h.ticks();
  fs.mkdirSync(dumps, { recursive: true });
  const file = path.join(dumps, `host-${at.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(`${file}.part`, JSON.stringify({ about: { ...about, step }, ticks, gc }));
  fs.renameSync(`${file}.part`, file);
  return file;
};
process.on('SIGUSR2', () => {
  try { console.log(`dump ${dump()}`); } catch (e) { console.log(`dump failed: ${e.message}`); }
});
process.on('SIGINT', () => { h.close(); process.exit(0); });
