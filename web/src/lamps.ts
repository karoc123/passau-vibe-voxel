import * as THREE from 'three';
import { lampColour } from './lamplight';
import { cutFogGlsl, FOG_CUT } from './daylight';
import { LAMP_TOP } from './lamp-posts';

/** a point of light: where (world: x, height, z) and its colour (sRGB 0..255) */
export type Head = { x: number; y: number; z: number; rgb: readonly [number, number, number] };

/** the street lamps' far dots (x, y, ground: map cells), at their housings' height over the street */
export const streetHeads = (lamps: [number, number, number][], origin: readonly [number, number] = [0, 0]): Head[] =>
  lamps.map(([x, y, z]) => ({ x, y: z + LAMP_TOP, z: y, rgb: lampColour(x, y, origin) }));

// The street lamps placed along the streets seen from afar, where their posts (lamp-posts.ts) are not drawn: a soft
// point of light at the housing's height, in the lamp's colour, bright enough at night for the bloom to give it a halo,
// faded out towards the eyes where the lamp itself is drawn (near: no point floats where a lamp stands); the airfields'
// runway lights (runway-lights.ts) the same, smaller, near too. A point sprite
// ~0.75 m across (uSize), never under ~2.5 pixels (its light spread over them
// instead, so a far street is a string of faint dots, not of sparks). Drawn after the city, tested against its depth
// and writing none; added to the colour only, so the scene's alpha (the reflections' and the AO's marks) is untouched.
// (beyond the view distance, daylight.ts, the lamps fade with the city: they are drawn without fog)
const VERT = `${cutFogGlsl('viewMatrix')}
attribute vec3 color;
uniform float uScale; uniform float uOn; uniform float uSize; uniform vec2 uNear;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = uSize * uScale / max(-mv.z, 1.0), s = max(px, 2.5);
  gl_PointSize = min(s, 64.0);
  float near = uNear.y > 0.0 ? smoothstep(uNear.x, uNear.y, length(mv.xyz)) : 1.0;
  vCol = color * uOn * near * 5.0 * (px / s) * mix(1.0, px / s, 0.5) * (1.0 - cutFog(mv.xyz));
}`;
const FRAG = `
varying vec3 vCol;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vCol * (exp(-d * 9.0) + 0.06 * (1.0 - d)), 1.0);
}`;

// In CELL m squares, a Points object each (three culls each by the view's frustum); only the squares within reach of
// the camera (the view distance where one is set, else the far plane) are in the group at all, so a frame's work grows
// with what is near, not with the map's lamps. (The heads add up, ONE + ONE: the order they are drawn in is no matter.)
const CELL = 1024;

export class LampHeads {
  readonly group = new THREE.Group();
  private readonly mat: THREE.ShaderMaterial;
  // by cell (cy * 65536 + cx)
  private readonly cells = new Map<number, THREE.Points>();
  private windowKey = '';

  // size: a head's width (m); near: from and to how far (m) from the eyes it fades in (none: drawn at any distance)
  constructor(scene: THREE.Scene, heads: Head[], name: string, size = 0.75, near: readonly [number, number] = [0, 0]) {
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 500 }, uOn: { value: 0 }, uSize: { value: size }, uNear: { value: new THREE.Vector2(...near) }, fogCut: { value: FOG_CUT } },
      depthWrite: false, transparent: true, fog: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    const scale = (renderer: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera) => {
      const cam = camera as THREE.PerspectiveCamera, h = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
      this.mat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov ?? 50) / 2));
    };
    const by = new Map<number, Head[]>();
    for (const h of heads) {
      const k = Math.floor(h.z / CELL) * 65536 + Math.floor(h.x / CELL);
      (by.get(k) ?? by.set(k, []).get(k)!).push(h);
    }
    const c = new THREE.Color();
    for (const [k, list] of by) {
      const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3);
      list.forEach(({ x, y, z, rgb: [r, g, b] }, i) => {
        pos.set([x, y, z], 3 * i);
        c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
        col.set([c.r, c.g, c.b], 3 * i);
      });
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeBoundingSphere();
      const pts = new THREE.Points(geo, this.mat);
      pts.matrixAutoUpdate = false;
      pts.onBeforeRender = scale;
      this.cells.set(k, pts);
    }
    this.group.visible = false;
    this.group.name = name;
    scene.add(this.group);
  }

  // the cells in the square around the camera that its reach spans, in the group (looked at again only when that
  // square changes)
  update(camera: THREE.PerspectiveCamera) {
    if (!this.group.visible) return;
    const reach = FOG_CUT.y > 0 ? Math.min(FOG_CUT.y, camera.far) : camera.far, p = camera.position;
    const x0 = Math.floor((p.x - reach) / CELL), x1 = Math.floor((p.x + reach) / CELL), y0 = Math.floor((p.z - reach) / CELL), y1 = Math.floor((p.z + reach) / CELL);
    const key = `${x0},${x1},${y0},${y1}`;
    if (key === this.windowKey) return;
    this.windowKey = key;
    this.group.clear();
    // (the cells held or the square's, whichever are fewer)
    if (this.cells.size < (x1 - x0 + 1) * (y1 - y0 + 1)) {
      for (const [k, pts] of this.cells) {
        const cx = k % 65536, cy = Math.floor(k / 65536);
        if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) this.group.add(pts);
      }
    } else {
      for (let cy = Math.max(0, y0); cy <= y1; cy++) for (let cx = Math.max(0, x0); cx <= x1; cx++) {
        const pts = this.cells.get(cy * 65536 + cx);
        if (pts) this.group.add(pts);
      }
    }
  }

  // how far on, 0..1: the street lamps by night, the runway lights by night and in poor weather
  set on(n: number) {
    this.mat.uniforms.uOn.value = n;
    this.group.visible = n > 0.02;
  }
}
