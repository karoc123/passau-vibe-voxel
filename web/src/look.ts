import { MAT } from './core/materials';
import { LIT_N } from './lamplight';
import { illustratedAtLoad } from './settings';

// The illustrated look (the menu's Graphics, settings.ts look; ?look=d): ink outlines from the depth buffer in a soft
// warm light, the real colours tinted a little towards a pastel per building, the roofs the real ones softened. The one
// place that decides how it differs. It is baked into the shaders at load, so it changes with a reload. Standard: LOOK
// is null and every user leaves its default path as it was (the city's shaders byte for byte, the light, the post's
// settings): the illustrated look is drawn differently, not with more.
interface Look {
  // the light (daylight.ts apply): factors on the sun, the sky's hemisphere and environment, the sun's shadow's blur,
  // the AO's intensity and radius; tint, the sky's light by day turned that much towards white (sRGB hex), so a
  // white wall does not take the blue of the sky
  light: { sun: number; hemi: number; env: number; soft: number; ao: number; aoRadius: number; tint: [string, number] };
  // the last pass (post.ts): saturation, contrast, brightness, vignette, the film grade's share
  post: { saturation: number; contrast: number; brightness: number; vignette: number; film: number };
  // the edges (post.ts EDGES): ink, how dark the outlines; rim, how much an outer edge is lightened
  edges: { ink: number; rim: number };
  // GLSL in the city's fragment shader (voxelMaterial.ts): pars at file scope; surface after the ground's detail and
  // before the weather, recolouring col (linear) with SURFACE's locals
  pars: string;
  surface: string;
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
// the pastels the walls lean towards: Townscaper's facades, chalk white among them
const WALLS = ['#f6e7c8', '#f4bfa8', '#f8d3a0', '#c6e6cf', '#bcd9ee', '#f4e8a2', '#dccbe9', '#f2c6cc', '#f7f3ea', '#a9d8d2'];

// A landmark is what Passau floodlights (lamplight.ts FLOODLIT: the cathedral, both fortresses, the Rathaus tower, the
// churches over the rivers), its capsules already the shader's (uLitA, uLitB)
const PARS = `
  float lkGroundOut;
  float lookMark(vec2 p) {
    for (int i = 0; i < ${LIT_N}; i++) {
      vec4 ab = uLitA[i];
      vec2 pa = p - ab.xy, ba = ab.zw - ab.xy;
      if (length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-3), 0.0, 1.0)) < uLitB[i].x * 1.15) return 1.0;
    }
    return 0.0;
  }
  vec3 lookWall(float k) {
    int i = int(k * ${WALLS.length}.0) % ${WALLS.length};
    ${WALLS.map((h, i) => `if (i == ${i}) return ${lin(h)};`).join('\n    ')}
    return ${lin(WALLS[0])};
  }`;

// (ground: the land's top faces, a vertical face under its column's ground (a slope's step, a cliff) and the map's
// cut; keep, what keeps its colour: water, grass, leaves, bark, the lamps, signs, jets, clocks, indoors; lkT, the
// face's detail (windows, joints, plinths, the cell's tone) as a share of its plain colour; lkB, a building's own number)
const SURFACE = `
  {
    bool lkNature = m == ${MAT.LEAF} || m == ${MAT.GRASS} || m == ${MAT.WATER} || m == ${MAT.WOOD};
    // painted metal that is no building's (a crane, a container, a rail) keeps its paint: the warm stone below took the
    // cranes' yellow to a tan
    bool lkKeep = lkNature || m == ${MAT.LAMP} || m == ${MAT.SIGN} || m == ${MAT.JET} || m == ${MAT.CLOCK} || indoor
      || (m == ${MAT.METAL} && vBid < 0.5);
    bool lkGround = cut || (vRoof < 0.5 && (vert ? lvl < -0.5 && vBid < 0.5 : lvl < 0.5 || vBid < 0.5));
    bool lkMark = !lkGround && lookMark(vVox.xz) > 0.5;
    // (what stands on it, a trunk, a lamp, keeps its outline)
    lkGroundOut = lkGround && (!lkKeep || m == ${MAT.GRASS} || m == ${MAT.WATER}) ? 1.0 : 0.0;
    float lkLum = dot(col, ${Y});
    float lkT = clamp(lkLum / max(dot(base, ${Y}), 1e-3), 0.0, 1.6);
    float lkB = hash12(vec2(vBid > 0.5 ? vBid * 0.731 : dot(floor(cell.xz / 9.0), vec2(1.0, 57.0)), 4.7));
    if (lkMark || lkKeep) {
      if (m == ${MAT.WATER}) col = mix(col, ${lin('#2f8fa0')} * (0.6 + 0.6 * lkT), 0.27);
      else if (m == ${MAT.LEAF}) col = col * mix(vec3(1.0), vec3(1.05, 1.22, 0.75) * 1.25, 0.6);
      else if (m == ${MAT.GRASS}) col = mix(col, ${lin('#9ccf62')} * clamp(lkT, 0.6, 1.2), 0.33);
      else if (lkMark) col = mix(col, vec3(1.0), 0.15);
    } else {
      if (lkGround) {
        // the ground light and warm, sand and stone, the streets a soft grey; warmer than the sky's light at dusk,
        // which turned it lilac
        col = mix(vec3(lkLum), col, 0.5) * 1.2 + ${lin('#3a2c18')};
      } else if (vRoof > 0.5 || m == ${MAT.ROOF} || (!vert && vBid > 0.5)) {
        // the real roofs, softened (a pastel per roof took one per roof part: a patchwork)
        col = mix(vec3(lkLum), col, 0.85) * 1.1;
      } else if (vBid < 0.5) {
        // what stands but is no building (town and fortress walls, quays, piers): a light warm stone
        col = mix(vec3(lkLum), col, 0.35) * 1.3 + ${lin('#201a10')};
      } else {
        // a building's own colour (the face's detail kept) a third of the way to its pastel: full pastels in ink
        // outlines looked like a colouring book
        col = mix(col * 1.1 + 0.02, lookWall(lkB) * mix(1.0, lkT, 0.85), 0.35);
        gRough = max(gRough, 0.55);
        if (lkT < 0.5) col = mix(col, ${lin('#3f5a73')} * 0.45, 0.6); // the windows' glass a deep blue
      }
      // under the lamps at night: light walls lit as by day, a light street glowed (the lamps light by albedo)
      col *= mix(1.0, 0.6, uNight);
    }
  }`;

const ILLUSTRATED: Look = {
  light: { sun: 0.85, hemi: 2.1, env: 0.75, soft: 1.8, ao: 1.1, aoRadius: 1.4, tint: ['#fff0dc', 0.6] },
  post: { saturation: 0.15, contrast: 0.03, brightness: 0.02, vignette: 0.2, film: 0.5 },
  edges: { ink: 0.75, rim: 0.12 },
  pars: PARS,
  surface: SURFACE,
};

export const LOOK: Look | null = illustratedAtLoad() ? ILLUSTRATED : null;
