// The page's one world model (world/model.ts) over data/: the crafts' collisions and its client's edits share each
// node's fetch and decode; the streamer forwards its log to the meshers. The Web Worker running the sim makes its own.
import { WorldModel } from './world/model';
import type { Frame } from './core/layers';
import { dataUrl } from './core/data-contract';
import { fetchGzip } from './fetch';

let shared: WorldModel | null = null;
/** the page's world model, a mirror of its host's (a node near the drone's or the car's 3 x 3 kept a while after both
 * let go) */
export function viewerModel(frame: Frame) {
  shared ??= new WorldModel({ N: frame.N, load: (p) => fetchGzip(dataUrl(p)), keep: 9, frame });
  return shared;
}
