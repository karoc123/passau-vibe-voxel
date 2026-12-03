// Not a tool: what the gates that drive the page in a browser share (not in lib.mjs, which every gate loads).
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { web } from './data-dir.mjs';

const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

/** a vite dev server of web/ on a free port, the page's data dataDir's, its host at hostPort (without: the page's own
 * worker): its port once it answers. Not started: its log printed as gate's FAIL and fail() called (it exits). Its own
 * dep cache (not the one of the dev server running beside it); killed and the cache gone at the process's exit, also
 * when a wait throws */
export async function startVite(gate, dataDir, hostPort, fail) {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), `${gate}-gate-`));
  const port = await freePort();
  const host = hostPort === undefined ? {} : { VITE_HOST_PORT: String(hostPort) };
  const vite = spawn(process.execPath, [path.join(web, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: web, env: { ...process.env, VOXEL_PUBLIC: path.dirname(dataDir), VOXEL_VITE_CACHE: cache, ...host }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  vite.stdout.on('data', (d) => (log += d));
  vite.stderr.on('data', (d) => (log += d));
  process.on('exit', () => { vite.kill(); fs.rmSync(cache, { recursive: true, force: true }); });
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) return port;
    if (i > 300 || vite.exitCode !== null) { console.log(`FAIL ${gate}: vite did not start\n${log}`); fail(); }
    await new Promise((r) => setTimeout(r, 100));
  }
}
