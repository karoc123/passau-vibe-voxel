// The page's one world model (world/model.ts) over data/: the crafts' collisions, the streamer's edited nodes and its
// client's edits share each node's fetch and decode. The Web Worker running the sim makes its own.
import { WorldModel } from './world/model';
import { dataUrl } from './core/data-contract';
import { fetchGzip } from './fetch';

let shared: WorldModel | null = null;
/** the page's world model (a node near the drone's or the car's 3 x 3 kept a while after both let go) */
export function viewerModel(N: number) {
  shared ??= new WorldModel({ N, load: (p) => fetchGzip(dataUrl(p)), keep: 9 });
  return shared;
}
