#!/usr/bin/env node
// A vehicle is drawn in its paint from every side and at every distance. In the page (its own vite dev server,
// headless Chrome, a tiny scene by the cathedral at noon in July, clear): one bus of the traffic's meshes stood in the
// most open spot there, its side turned to the sun's bearing, painted in turn in every colour the traffic paints with
// (sim/flow.ts CAR_COLOURS, BUS_COLOUR, each vehicle type's own paint); the pixel the finished frame shows of its roof
// (in the sun) and of the side turned from the sun, from NEAR m and from FAR m (zoomed in as much, so the pixel is
// the same spot of the bus; each view first told to be the paint's by painting it magenta):
//   far     the pixel from FAR m is the one from NEAR m, within SAME of 255 a channel
//   shade   a light paint's side out of the sun at SHADE or more of the paint's own value (darker, it changes its
//           name: a yellow bus was olive green from the street); a paint of some colour within HUE degrees of the
//           hue its roof shows
// And every vehicle type's paint, closed and opened, is that one material.
// And the city's painted metal keeps dark at night: the scene's every voxel made metal in one paint, at night, for each metal paint of the palette and one of every hue; at night its pixel's value over its own at most
// NIGHT_K times the white's (a crane's yellow shone of itself, voxelMaterial.ts: glow is the material's, not a colour's)
// usage (in web/): node tools/paint.mjs [-v]; prints PASS lines, or FAIL and exit 1
import { dataDir } from './data-dir.mjs';
import { pageServer } from './page-gate.mjs';
import { imp } from './lib.mjs';
console.log('PLAN 7');

const args = process.argv.slice(2);
const verbose = args.includes('-v');
const NEAR = 10, FAR = 160, SAME = 24, SHADE = 0.4, HUE = 14;
// a light paint, a paint of some colour (of its own value and saturation)
const LIGHT = 0.75, COLOUR = 0.3;
const { CAR_COLOURS, BUS_COLOUR } = await imp('src/sim/flow.ts');
const { VEHICLES } = await imp('src/sim/vehicles.ts');
const { MAT } = await imp('src/core/materials.ts');
// the night's metal: its hour, a paint of every hue (saturated, light), the share over white's allowed
const HOUR_NIGHT = 23, NIGHT_K = 1.3;
const NIGHT_HUES = [[230, 40, 36], [236, 120, 30], [232, 200, 40], [60, 200, 70], [40, 180, 200], [50, 90, 220], [200, 50, 200]];
const PAINTS = [...new Set([BUS_COLOUR, ...CAR_COLOURS, ...Object.values(VEHICLES).map((v) => v.paint).filter(Boolean)])];
// the scene (?cam= in the project grid) and, in world metres, where to look for an open spot
const Q = 'play&cam=2006,22,687,2060,23,696&crop=192&ui=0&autores=0&weather=clear&date=7-15&hour=13&taa=0&res=0.5';
const C = { x: 8204, z: 2744 };

const { url, browser } = await pageServer(dataDir);
const results = [];
const check = (name, pass, detail) => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass && !verbose ? '' : `: ${JSON.stringify(detail)}`}`); };
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 300 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const t0 = Date.now(), at = (what) => verbose && console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)} s ${what}`);
  page.on('console', (m) => m.text().startsWith('@') && at(m.text().slice(1)));
  await page.goto(`${url}?${Q}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
  await page.waitForFunction(() => { const c = window.__three.city(); return c?.complete && c?.settled && window.__streamer?.idle; }, null, { timeout: 300000, polling: 200 });
  await page.waitForFunction(() => !!window.__life, null, { timeout: 240000 });
  at('loaded');
  const got = await page.evaluate(async ([C, PAINTS, NEAR, FAR]) => {
    const T = window.__three, L = window.__life, M = L.M, cam = T.camera, V3 = cam.position.constructor, w = T.nav.world;
    L.update = () => {}; // (the bus stood here is the only thing of the street life drawn)
    // frames of the page's own loop, ms at least: the shadow map follows a view that rests
    const frames = (n, ms) => new Promise((done) => { const t0 = performance.now(); const tick = () => (--n <= 0 && performance.now() - t0 > ms ? done() : requestAnimationFrame(tick)); requestAnimationFrame(tick); });
    await frames(3, 100);
    for (const g of M.group.children) if (g.isInstancedMesh) { g.count = 0; g.visible = false; }
    // the most open spot round C: the widest circle with nothing 1-4 m over its level ground
    let spot = null;
    for (let dx = -120; dx <= 120; dx += 8) for (let dz = -120; dz <= 120; dz += 8) {
      const x = C.x + dx + 0.5, z = C.z + dz + 0.5, y = w.support(x, z, 80);
      if (w.blocked(x, z, y + 1, y + 4)) continue;
      let r = 4;
      scan: for (; r <= 60; r += 4) for (let a = 0; a < 12; a++) {
        const px = x + r * Math.cos(a * Math.PI / 6), pz = z + r * Math.sin(a * Math.PI / 6);
        if (w.blocked(px, pz, y + 1, y + 4) || Math.abs(w.support(px, pz, y + 6) - y) > 2) break scan;
      }
      if (!spot || r > spot.r) spot = { x, y, z, r };
    }
    const B = M.vehicles.bus, body = B.body, Mat4 = body.matrixWorld.constructor, Q4 = cam.quaternion.constructor, Col = body.material.color.constructor;
    const P = new V3(spot.x, spot.y, spot.z), sun = T.daylight.lightDir, h = Math.atan2(-sun.z, sun.x);
    const m = new Mat4().compose(P, new Q4().setFromAxisAngle(new V3(0, 1, 0), h), new V3(1, 1, 1));
    for (const k of ['body', 'dark', 'head', 'tail']) { const o = B[k]; o.setMatrixAt(0, m); o.count = 1; o.visible = true; o.instanceMatrix.needsUpdate = true; }
    B.tail.setColorAt(0, new Col(0.5, 0.05, 0.05)); B.tail.instanceColor.needsUpdate = true;
    // the bus's side towards the sun's bearing; a view: the point looked at and the direction to the camera
    const side = new V3(Math.cos(h), 0, -Math.sin(h));
    const from = (a, s) => side.clone().multiplyScalar(s * Math.cos(a)).add(new V3(0, Math.sin(a), 0));
    const views = { roof: [P.clone().add(new V3(0, 2.9, 0)), from(0.9, 1)], shade: [P.clone().add(new V3(0, 0.8, 0)).addScaledVector(side, -1.25), from(0.75, -1)] };
    const gl = T.renderer.getContext();
    // the pixel in the middle; null in a frame the page did not draw (the canvas already handed on: all zero)
    const read = () => { const px = new Uint8Array(4); gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[3] ? [px[0], px[1], px[2]] : null; };
    // ... once RUN frames drawn one after the other show it within 3 a channel, the first drawn after the change not
    // counted (it can still be the one before it; a frame the page did not draw is no frame; on a loaded machine one
    // paint's roof read once as the ground beside the bus, [29, 45, 55] for a silver): the pixel the page keeps showing.
    // Every frame drawn is read, with no waits between: 80 pixels read, and waits each made the gate take minutes
    const info = T.renderer.info.render, RUN = 4;
    const steady = async () => {
      const seen = [];
      let drawn = info.frame, skip = 1;
      for (let k = 0; k < 600; k++) {
        await frames(1, 0);
        if (info.frame === drawn) continue;
        drawn = info.frame;
        const now = read();
        if (!now || skip-- > 0) continue;
        seen.push(now);
        const last = seen.slice(-RUN);
        if (last.length === RUN && last.every((p) => p.every((v, i) => Math.abs(v - last[0][i]) <= 3))) return now;
      }
      return seen.at(-1) ?? null;
    };
    const paint = (c) => { body.setColorAt(0, new Col(c)); body.instanceColor.needsUpdate = true; };
    const out = { spot, sunUp: sun.y, one: Object.values(M.vehicles).concat(Object.values(M.open)).every((v) => v.body.material === body.material), views: {} };
    for (const [name, [aim, dir]] of Object.entries(views)) for (const d of [NEAR, FAR]) {
      T.controls.target.copy(aim); cam.position.copy(aim).addScaledVector(dir, d); cam.zoom = d / NEAR; cam.updateProjectionMatrix(); cam.lookAt(aim);
      paint('#ff00ff');
      // (the view resting a while, as the shadow map's refit waits for; then until the city is in for it and the
      // shadow map drawn: under a loaded machine's GPU the parts and tiles took longer than any fixed wait)
      await frames(4, 700);
      for (let k = 0; k < 1500; k++) {
        const c = T.city();
        if (c?.complete && c?.settled && window.__streamer?.idle && !T.daylight.job) break;
        await frames(1, 0);
      }
      console.log(`@${name} ${d}: the city in (${info.frame} drawn)`);
      const px = { magenta: await steady() };
      for (const c of PAINTS) { paint(c); px[c] = await steady(); }
      out.views[`${name} ${d}`] = px;
      console.log(`@${name} ${d}: read (${info.frame} drawn)`);
    }
    return out;
  }, [C, PAINTS, NEAR, FAR]);

  // The city's painted metal at night: every voxel of the scene made metal in one paint (the palette's every entry
  // turned to it), the pixel at HOUR_NIGHT of the ground at the open spot, for each metal paint of the palette and a paint of
  // every hue. Lit as the night lights it, its pixel's value over its own the white's share at most (within NIGHT_K): a
  // paint that shines of itself is far over it (the cranes' yellow lit up the night)
  const metal = await page.evaluate(async ([METAL, HUES, HOURS, spot]) => {
    const T = window.__three, L = window.__life, M = L.M, cam = T.camera, info = T.renderer.info.render, gl = T.renderer.getContext();
    for (const k of ['body', 'dark', 'head', 'tail']) M.vehicles.bus[k].count = 0;
    const frames = (n, ms) => new Promise((done) => { const t0 = performance.now(); const tick = () => (--n <= 0 && performance.now() - t0 > ms ? done() : requestAnimationFrame(tick)); requestAnimationFrame(tick); });
    const read = () => { const px = new Uint8Array(4); gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[3] ? [px[0], px[1], px[2]] : null; };
    const steady = async () => {
      const seen = [];
      let drawn = info.frame, skip = 1;
      for (let k = 0; k < 600; k++) {
        await frames(1, 0);
        if (info.frame === drawn) continue;
        drawn = info.frame;
        const now = read();
        if (!now || skip-- > 0) continue;
        seen.push(now);
        const last = seen.slice(-4);
        if (last.length === 4 && last.every((p) => p.every((v, i) => Math.abs(v - last[0][i]) <= 3))) return now;
      }
      return seen.at(-1) ?? null;
    };
    const tex = T.daylight.uniforms.uPalette.value, data = tex.image.data, n = data.length / 4;
    const paints = [];
    for (let i = 1; i < n; i++) if ((data[i * 4 + 3] & 31) === METAL) paints.push(String([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]));
    paints.push(...[[236, 236, 232], ...HUES].map(String));
    const P = new cam.position.constructor(spot.x, spot.y, spot.z);
    T.controls.target.copy(P); cam.position.copy(P).add(new P.constructor(4, 9, 3)); cam.zoom = 1; cam.updateProjectionMatrix(); cam.lookAt(P);
    const paint = (c) => { const v = c.split(',').map(Number); for (let i = 1; i < n; i++) data.set([...v, METAL], i * 4); tex.needsUpdate = true; };
    const out = {};
    for (const hour of HOURS) {
      T.setHour(hour);
      await frames(4, 700);
      for (let k = 0; k < 1500 && T.daylight.job; k++) await frames(1, 0);
      for (const c of new Set(paints)) { paint(c); out[`${hour} ${c}`] = await steady(); }
    }
    return { paints: [...new Set(paints)].map((c) => c.split(',').map(Number)), out };
  }, [MAT.METAL, NIGHT_HUES, [HOUR_NIGHT], got.spot]);

  const hsv = ([r, g, b]) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const h = d === 0 ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, s: mx ? d / mx : 0, v: mx / 255 };
  };
  const hueOff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  check('a clear day, an open spot', got.sunUp > 0.5 && got.spot.r >= 12, { sunUp: got.sunUp, spot: got.spot });
  check('every vehicle type, closed and opened, has the one paint material', got.one, {});
  const V = got.views, seen = Object.entries(V).filter(([, px]) => !(px.magenta[1] < 60 && px.magenta[0] > 80 && px.magenta[2] > 80)).map(([k, px]) => [k, px.magenta]);
  check('each view shows the paint (magenta when painted so)', seen.length === 0, seen);
  const far = [], shade = [];
  for (const c of PAINTS) {
    for (const face of ['roof', 'shade']) {
      const a = V[`${face} ${NEAR}`][c], b = V[`${face} ${FAR}`][c], off = Math.max(...a.map((v, k) => Math.abs(v - b[k])));
      if (off > SAME) far.push({ paint: c, face, near: a, far: b });
    }
    const own = hsv([1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16))), sun = hsv(V[`roof ${NEAR}`][c]), dark = hsv(V[`shade ${NEAR}`][c]);
    const hue = own.s > COLOUR ? hueOff(sun.h, dark.h) : 0, share = dark.v / own.v;
    if ((own.v >= LIGHT && share < SHADE) || hue > HUE) shade.push({ paint: c, roof: V[`roof ${NEAR}`][c], shade: V[`shade ${NEAR}`][c], share: +share.toFixed(2), hue: Math.round(hue) });
    if (verbose) console.log(`  ${c}: roof ${V[`roof ${NEAR}`][c]} / ${V[`roof ${FAR}`][c]}, shade ${V[`shade ${NEAR}`][c]} / ${V[`shade ${FAR}`][c]}`);
  }
  check(`far: ${PAINTS.length} paints drawn from ${FAR} m as from ${NEAR} m, the roof and the shaded side`, far.length === 0, far);
  check(`shade: a light paint's side out of the sun at ${SHADE} of the paint's value or more, a coloured one's in its hue`, shade.length === 0, shade);
  // a pixel's value over the paint's own
  const share = (px, c) => Math.max(...px) / Math.max(...c);
  const white = metal.out[`${HOUR_NIGHT} 236,236,232`], wShare = share(white, [236, 236, 232]), glow = [];
  for (const c of metal.paints) {
    const night = metal.out[`${HOUR_NIGHT} ${c}`], s = share(night, c);
    if (verbose) console.log(`  metal ${c}: night ${night} (${s.toFixed(2)} of its value; white ${wShare.toFixed(2)})`);
    if (s > wShare * NIGHT_K + 0.02) glow.push({ paint: c, night, share: +s.toFixed(2) });
  }
  check(`night: ${metal.paints.length} metal paints lit only as the night lights them (at most ${NIGHT_K} x white's share)`, glow.length === 0, { white: +wShare.toFixed(2), glow });
  check('no page errors', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(results.every(Boolean) ? 0 : 1);
