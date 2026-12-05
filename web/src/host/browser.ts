// The host's browser ports (host/sim-host.ts HostPorts) for the Web Worker (host/sim.worker.ts). The clock is
// performance.now, the log console.warn, the road physics' code its own chunk (a dynamic import), the data and the
// node files fetched from a base URL. The page's
// render side loads its files through its own loaders (fetch.ts, viewer-tiles.ts: presentation, which may not import
// the host); the two fetches below are theirs, kept apart by the layers.
import { dataUrl } from '../core/data-contract';
import { WorldModel } from '../world/model';
import type { HostPorts } from './sim-host';

async function fetchGzip(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${res.status} ${url}`);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export const fetchJson = <T>(url: string): Promise<T> => fetch(url).then((r) => r.json() as Promise<T>);

/** the world's model over base's data/ (as the viewer's, viewer-tiles.ts) */
export const modelAt = (N: number, base = '') => new WorldModel({ N, load: (p) => fetchGzip(dataUrl(p, base)), keep: 9 });

/** the browser's ports over model (the worker's: modelAt) */
export const browserPorts = (model: WorldModel): HostPorts => ({
  model,
  now: () => performance.now(),
  log: (what, error) => { if (error === undefined) console.warn(what); else console.warn(what, error); },
  physicsLoader: () => import('../physics/rapier/life-phys'),
});
