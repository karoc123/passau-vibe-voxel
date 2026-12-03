import { MAT, ROAD_GROUND } from './core/materials';
import { LIT_N } from './lamplight';

// Style studies of the whole map (docs/plans/map-look.md), by ?look=a|b|c: the one place that decides how a look
// differs. Without the parameter LOOK is null and every user leaves its default path as it was (the city's shaders
// byte for byte, the light, the post's settings): a study is drawn differently, not with more.
//   a  the architectural model: matte white and clay, soft light and shadow, the AO stronger; colour only on water,
//      grass and trees, the floodlit landmarks, the lamps and signs and what moves (crafts, players, enemies: their
//      own materials, untouched)
//   b  illustrated: the sun's light in three flat steps, ink outlines from the depth buffer
//   c  Townscaper-like: each building a pastel of its own, roofs from a few soft tones, bright soft light, the outer
//      edges lit as if rounded
//   d  b's ink outlines in c's soft warm light: the real colours tinted a little towards a pastel per building, the
//      roofs the real ones, softened
type LookId = 'a' | 'b' | 'c' | 'd';

interface Look {
  id: LookId;
  // the light (daylight.ts apply): factors on the sun, the sky's hemisphere and environment, the sun's shadow's blur,
  // the AO's intensity and radius; tint, the sky's light by day turned that much towards white (sRGB hex), so a
  // white wall does not take the blue of the sky
  light: { sun: number; hemi: number; env: number; soft: number; ao: number; aoRadius: number; tint: [string, number] };
  // the last pass (post.ts): saturation, contrast, brightness, vignette, the film grade's share
  post: { saturation: number; contrast: number; brightness: number; vignette: number; film: number };
  // the edge pass (post.ts LookEdges): ink, how dark the outlines (0: none); rim, how much an outer edge is lightened
  edges: { ink: number; rim: number } | null;
  // GLSL in the city's fragment shader (voxelMaterial.ts): pars at file scope; surface after the ground's detail and
  // before the weather, recolouring col (linear) with SURFACE's locals; lights after the lights are summed
  pars: string;
  surface: string;
  lights: string;
}
// The ground (lkGround) marks itself in the scene's alpha for the edges (post.ts EDGES): 1 m terrain steps drew contour
// lines over every slope. Neither the AO's staircase mark (0.5) nor a mirror's (<= REFL_MAX); left at 1 by the AO.
export const GROUND_ALPHA = 0.6;

const Y = 'vec3(0.2126, 0.7152, 0.0722)';
// colour hex -> GLSL linear vec3
const lin = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;
};
const pick = (name: string, hexes: string[]) => `vec3 ${name}(float k) {
    int i = int(k * ${hexes.length}.0) % ${hexes.length};
    ${hexes.map((h, i) => `if (i == ${i}) return ${lin(h)};`).join('\n    ')}
    return ${lin(hexes[0])};
  }`;

// What every look reads: a landmark is what Passau floodlights (lamplight.ts FLOODLIT: the cathedral, both
// fortresses, the Rathaus tower, the churches over the rivers), its capsules already the shader's (uLitA, uLitB); and
// what a face is.
const PARS = `
  float lkGroundOut;
  float lookMark(vec2 p) {
    for (int i = 0; i < ${LIT_N}; i++) {
      vec4 ab = uLitA[i];
      vec2 pa = p - ab.xy, ba = ab.zw - ab.xy;
      if (length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-3), 0.0, 1.0)) < uLitB[i].x * 1.15) return 1.0;
    }
    return 0.0;
  }`;
// (in SURFACE: built, the faces of what stands; ground, the land's top faces and the map's cut; keep, what keeps its
// colour in every look: water, grass, leaves, bark, the lamps, signs, jets, clocks, the parked cars, indoors)
const CLASSES = `
    bool lkNature = m == ${MAT.LEAF} || m == ${MAT.GRASS} || m == ${MAT.WATER} || m == ${MAT.WOOD};
    bool lkKeep = lkNature || m == ${MAT.LAMP} || m == ${MAT.SIGN} || m == ${MAT.JET} || m == ${MAT.CLOCK} || m == ${MAT.CAR} || indoor;
    // (a vertical face under its column's ground is the land's: a slope's step, a cliff)
    bool lkGround = cut || (vRoof < 0.5 && (vert ? lvl < -0.5 && vBid < 0.5 : lvl < 0.5 || vBid < 0.5));
    bool lkMark = !lkGround && lookMark(vVox.xz) > 0.5;
    // (what stands on it, a car, a trunk, a lamp, keeps its outline)
    lkGroundOut = lkGround && (!lkKeep || m == ${MAT.GRASS} || m == ${MAT.WATER}) ? 1.0 : 0.0;
    float lkLum = dot(col, ${Y});
    // the face's detail (windows, joints, plinths, the cell's tone) as a share of its plain colour
    float lkT = clamp(lkLum / max(dot(base, ${Y}), 1e-3), 0.0, 1.6);
    float lkB = hash12(vec2(vBid > 0.5 ? vBid * 0.731 : dot(floor(cell.xz / 9.0), vec2(1.0, 57.0)), 4.7));`;

const A: Look = {
  id: 'a',
  light: { sun: 0.75, hemi: 2.3, env: 0.8, soft: 2.5, ao: 1.45, aoRadius: 1.3, tint: ['#fff8ef', 0.75] },
  post: { saturation: 0.05, contrast: 0.04, brightness: 0.02, vignette: 0.3, film: 0.35 },
  edges: null,
  pars: PARS,
  surface: `
  {${CLASSES}
    if (!lkKeep && !lkMark) {
      if (lkGround) {
        // the base board: clay, the paved lighter than the earth, a carriageway a mid grey
        bool earth = m == ${MAT.SOIL} || ((pa >> 5) == 0 && m == ${MAT.SOLID} && base.r > base.b * 1.25);
        bool carr = ${ROAD_GROUND.map((c) => `(pa >> 5) == ${c}`).join(' || ')};
        col = (earth ? ${lin('#cdb8a0')} : carr ? ${lin('#a9a49c')} : ${lin('#dcd6cc')}) * mix(0.85, 1.04, smoothstep(0.03, 0.45, lkLum)) * (0.98 + 0.04 * h);
        if (m == ${MAT.MARK}) col = ${lin('#ece8e0')};
        if (cut) col *= 0.82;
      } else {
        // card and plaster: white, the windows and the facade's relief kept as a light grey
        col = ${lin('#f2efe8')} * mix(1.0, lkT, 0.45);
        if (vRoof > 0.5 || m == ${MAT.ROOF}) col *= 0.97;
      }
      gRough = max(gRough, 0.8); gMetal = 0.0;
      gEmissive *= uNight; // (a window's sheen of the sky goes; its lights at night stay)
    } else if (lkNature && m != ${MAT.WATER}) {
      col = mix(vec3(dot(col, ${Y})), col, 0.8) * 1.08; // greens a little quieter, as flock on a model
    }
    col *= mix(0.78, 1.0, vAO); // the corners' shade deeper, from the mesh's own AO: no cost, and there where the screen-space AO is off (Low)
  }`,
  lights: '',
};

// b's light: the sun's angle to a face in three steps (full, half, none), its shadow left soft. Stepping what reached
// the face (angle and shadow together) put the steps along the shadows' soft, noisy edges: in a low sun, blotched
// bands across every roof
const CEL = `
  {
    float sunE = 0.0; vec3 sunD = vec3(0.0, 1.0, 0.0);
    #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) { float e = dot(directionalLights[i].color, ${Y}); if (e > sunE) { sunE = e; sunD = directionalLights[i].direction; } }
    #endif
    float got = dot(reflectedLight.directDiffuse, ${Y}) / max(dot(diffuseColor.rgb, ${Y}) * sunE * RECIPROCAL_PI, 1e-5);
    float nl = clamp(dot(normal, sunD), 0.0, 1.0), sh = clamp(got / max(nl, 1e-3), 0.0, 1.0);
    float fw = max(fwidth(nl), 1e-3) * 0.75;
    float q = (0.5 * smoothstep(0.08 - fw, 0.08 + fw, nl) + 0.5 * smoothstep(0.35 - fw, 0.35 + fw, nl)) * sh;
    q = mix(q, min(got, 1.0), uNight); // (the moon's light as it is: stepped, it lit the roofs as by day)
    reflectedLight.directDiffuse *= sunE > 1e-4 ? q / max(got, 1e-3) : 1.0;
    reflectedLight.directSpecular *= 0.25 * q;
  }`;

const B: Look = {
  id: 'b',
  light: { sun: 1.0, hemi: 1.2, env: 1.0, soft: 0.6, ao: 0.6, aoRadius: 0.8, tint: ['#ffffff', 0.3] },
  post: { saturation: 0.18, contrast: 0.1, brightness: 0.0, vignette: 0.25, film: 0 },
  edges: { ink: 0.8, rim: 0 },
  pars: PARS,
  surface: `
  {${CLASSES}
    // fuller colour, the cell's tone and the grass's and leaves' mottle mostly flattened
    col = max(mix(vec3(lkLum), col, m == ${MAT.GRASS} || m == ${MAT.LEAF} ? 1.0 : 1.15), 0.0);
    if (m == ${MAT.LEAF}) col *= 0.98 / (0.8 + 0.35 * h);
    else if (m == ${MAT.GRASS}) col *= 0.98 / (0.88 + 0.2 * h);
    else col *= 1.0 / (0.97 + 0.06 * h);
    gRough = max(gRough, 0.6);
  }`,
  lights: CEL,
};

// Townscaper's facades: bright pastels, chalk white among them; its roofs few, soft and darker
const WALLS = ['#f6e7c8', '#f4bfa8', '#f8d3a0', '#c6e6cf', '#bcd9ee', '#f4e8a2', '#dccbe9', '#f2c6cc', '#f7f3ea', '#a9d8d2'];
const ROOFS = ['#d9866c', '#6f86a3', '#b5776a', '#c6675f', '#d9866c', '#8a7f9e'];
// c's and d's colours; pastel: how far a building's walls go to its pastel (1: all of it, c), roof how far its roofs go
// to c's tones (d keeps its real roofs: a building's roof parts each took their own tone, a patchwork)
const SOFT = (pastel: number, roof: number) => `
  {${CLASSES}
    if (lkMark || lkKeep) {
      if (m == ${MAT.WATER}) col = mix(col, ${lin('#2f8fa0')} * (0.6 + 0.6 * lkT), ${(0.45 * Math.max(pastel, 0.6)).toFixed(2)});
      else if (m == ${MAT.LEAF}) col = col * mix(vec3(1.0), vec3(1.05, 1.22, 0.75) * 1.25, ${Math.max(pastel, 0.6).toFixed(2)});
      else if (m == ${MAT.GRASS}) col = mix(col, ${lin('#9ccf62')} * clamp(lkT, 0.6, 1.2), ${(0.55 * Math.max(pastel, 0.6)).toFixed(2)});
      else if (lkMark) col = mix(col, vec3(1.0), 0.15);
    } else {
      if (lkGround) {
        // the ground light and warm, sand and stone, the streets a soft grey; warmer than the sky's light at dusk,
        // which turned it lilac
        col = mix(vec3(lkLum), col, 0.5) * 1.2 + ${lin('#3a2c18')};
      } else if (vRoof > 0.5 || m == ${MAT.ROOF} || (!vert && vBid > 0.5)) {
        col = mix(mix(vec3(dot(col, ${Y})), col, 0.85) * 1.1, lookRoof(lkB) * mix(0.96, 1.04, h) * clamp(lkT, 0.8, 1.1), ${roof.toFixed(2)});
      } else if (vBid < 0.5) {
        // what stands but is no building (town and fortress walls, quays, piers): a light warm stone
        col = mix(vec3(lkLum), col, 0.35) * 1.3 + ${lin('#201a10')};
      } else {
        // a building's own colour (the face's detail kept) towards its pastel
        vec3 pc = lookWall(lkB) * mix(1.0, lkT, 0.85);
        col = mix(col * 1.1 + 0.02, pc, ${pastel.toFixed(2)});
        gRough = max(gRough, 0.55);
        if (lkT < 0.5) col = mix(col, ${lin('#3f5a73')} * 0.45, 0.6); // the windows' glass a deep blue
      }
      // under the lamps at night: light walls lit as by day, a pastel street glowed (the lamps light by albedo)
      col *= mix(1.0, 0.6, uNight);
    }
  }`;
const SOFT_PARS = `${PARS}
  ${pick('lookWall', WALLS)}
  ${pick('lookRoof', ROOFS)}`;
const SOFT_LIGHT = { sun: 0.85, hemi: 2.1, env: 0.75, soft: 1.8, ao: 1.1, aoRadius: 1.4, tint: ['#fff0dc', 0.6] as [string, number] };

const C: Look = {
  id: 'c',
  light: SOFT_LIGHT,
  post: { saturation: 0.18, contrast: -0.02, brightness: 0.03, vignette: 0.2, film: 0.5 },
  edges: { ink: 0, rim: 0.3 },
  pars: SOFT_PARS,
  surface: SOFT(1, 1),
  lights: '',
};

const D: Look = {
  id: 'd',
  light: SOFT_LIGHT,
  post: { saturation: 0.15, contrast: 0.03, brightness: 0.02, vignette: 0.2, film: 0.5 },
  edges: { ink: 0.75, rim: 0.12 },
  pars: SOFT_PARS,
  surface: SOFT(0.35, 0),
  lights: '',
};

function parse(): Look | null {
  if (typeof location === 'undefined') return null;
  const v = new URLSearchParams(location.search).get('look');
  return ({ a: A, b: B, c: C, d: D } as Record<string, Look>)[v ?? ''] ?? null;
}
export const LOOK: Look | null = parse();
