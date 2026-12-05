// Not a tool: what the gates that drive the page in a browser share (not in lib.mjs, which every gate loads).
import path from 'node:path';
import { createRequire } from 'node:module';
import { web } from './data-dir.mjs';
import { CHROME_ARGS, keeper } from './keeper.mjs';

/** the page served with dataDir's data and a Chrome to open it in: the kept ones (tools/keeper.mjs, warm between runs;
 * closing the browser closes this gate's pages only and hands the Chrome back), a Chrome of the gate's own when
 * headed. url: the page's address, ending in '/'. another(): one more such Chrome, for a gate's next page that draws
 * beside the first: a Chrome draws all its pages on one thread (three pages in one drew 4 frames a second each) */
export async function pageServer(dataDir, { headed = false } = {}) {
  const k = await keeper();
  const url = await k.vite(web, path.dirname(dataDir));
  const another = () => {
    if (!headed) return k.browser();
    const { chromium } = createRequire(path.join(web, 'package.json'))('playwright-core');
    return chromium.launch({ channel: 'chrome', headless: false, args: CHROME_ARGS });
  };
  return { url, browser: await another(), another };
}

/** a page in ctx built as `./voxel start` builds it for the host at port (the start menu offers it first): the kept
 * vite reads VITE_HOST_PORT from the page's globalThis.__VITE_HOST_PORT (keeper.mjs), set here before its modules run */
export const hostPortFor = (ctx, port) => ctx.addInitScript((p) => { globalThis.__VITE_HOST_PORT = p; }, String(port));
