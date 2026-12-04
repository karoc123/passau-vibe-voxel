// The palette's materials (meta.json palette: [r, g, b, material id] per entry), three.js-free: the material ids and
// the ground's paved classes by colour. voxelMaterial.ts re-exports them for the shaders; core/semantics.ts derives the
// per-entry flags the physics, collision and walkers read.

// a palette entry: colour and material id
export type PaletteEntry = [number, number, number, number];

// material ids, as in scripts/voxelize.py
export const MAT = { SOLID: 0, WALL: 1, GLASS: 2, LEAF: 3, WATER: 4, LAMP: 5, METAL: 6, FLOODLIT: 7, GRASS: 8, MARK: 9, SOIL: 10, CAR: 11,
  ROOF: 12, CONCRETE: 13, CLOCK: 14, BRONZE: 15, SIGN: 16, JET: 17, SIGNBAND: 18, RIBBON: 19, CLASSIC: 20, WINDOW: 21, TENEMENT: 22, WOOD: 23,
  // a room's inside and the inside of its windows (scripts/interiors.py M_INTERIOR, M_INTERIOR_GLASS): indoors, see voxelMaterial.ts SURFACE
  INTERIOR: 24, INTERIOR_GLASS: 25 } as const;

// The ground's paved surfaces, detailed close up in the fragment shader (groundDetail): their palette entries by the
// colours scripts/voxelize.py gives them (C: quantised to 4, as its Palette does), plain SOLID. The class rides in the
// palette texture's alpha over the material id (bits 5-7; material ids stay under 32: `& 31` wherever it is read).
export const GROUND = { SETT: 1, SLAB: 2, ASPHALT: 3, ROADSETT: 4, GRAVEL: 5, CONCRETE: 6 } as const;
const GROUND_COLOURS: [string, number][] = [
  ['#8f8981', GROUND.SETT], // sett, cobblestone: the old town's lanes and squares
  ['#a49f97', GROUND.ROADSETT], // a carriageway paved in stone
  ['#c6c2b8', GROUND.SLAB], ['#b5b4af', GROUND.SLAB], ['#b7b1a6', GROUND.SLAB], // paving (also the default), platforms
  ['#5f636b', GROUND.ASPHALT], ['#6e7178', GROUND.ASPHALT], ['#6a6d73', GROUND.ASPHALT], ['#8a5a52', GROUND.ASPHALT], // roads, car parks, cycle lanes
  ['#d8ccb5', GROUND.GRAVEL], ['#8a8178', GROUND.GRAVEL], // gravel paths, the railway's ballast
  ['#bdbab2', GROUND.CONCRETE],
];
// a palette entry of colour hex (as voxelize.py's Palette quantises it: to 4, Python's round, halves to even)
const isColour = (p: PaletteEntry, hex: string) => [1, 3, 5].every((i, k) => {
  const v = parseInt(hex.slice(i, i + 2), 16) / 4, f = Math.floor(v);
  return Math.min(255, (v - f > 0.5 || (v - f === 0.5 && f % 2) ? f + 1 : f) * 4) === p[k];
});
// the id of the palette entry of colour hex and material mat (plain: SOLID), -1 none
export const paletteId = (palette: readonly PaletteEntry[], hex: string, mat: number = MAT.SOLID) =>
  palette.findIndex((p) => p[3] === mat && isColour(p, hex));
export function groundClass(p: PaletteEntry) {
  if (p[3] !== MAT.SOLID) return 0;
  for (const [hex, c] of GROUND_COLOURS) if (isColour(p, hex)) return c;
  return 0;
}

// A carriageway's face (scripts/constants.py CLS_ROAD, the same ids: tools/tile-roundtrip.mjs): asphalt, a road's setts
// and the markings on them. The shader keeps it one face through the seasons (voxelMaterial.ts road).
export const ROAD_GROUND: readonly number[] = [GROUND.ASPHALT, GROUND.ROADSETT];
export const roadFace = (p: PaletteEntry) => p[3] === MAT.MARK || ROAD_GROUND.includes(groundClass(p));

// Paved ground (scripts/constants.py GROUND_CLASSES in CLS_PAVED, the same ids: tools/tile-roundtrip.mjs): what is walked and driven on -- the paved classes above (not the
// railway's ballast), kerbs (level with the street in the voxels) and the markings on them. Not steps (#a8a296), the
// quays' and retaining walls' stone, lawns (their grass is the foliage tile's) or earth.
const BALLAST = '#8a8178', KERB = '#cfc7b8';
export const pavedGround = (p: PaletteEntry) =>
  p[3] === MAT.MARK || (p[3] === MAT.SOLID && (isColour(p, KERB) || (groundClass(p) > 0 && !isColour(p, BALLAST))));

// the materials of buildings' walls (voxelize.py)
export const WALL_MATS: readonly number[] = [MAT.SOLID, MAT.WALL, MAT.GLASS, MAT.FLOODLIT, MAT.CONCRETE, MAT.BRONZE, MAT.RIBBON, MAT.CLASSIC, MAT.WINDOW, MAT.TENEMENT];

// What a blown-open house shows inside (a face whose cell in front was solid in the node's file): the viewer's own
// palette entries, after the build's -- in no column, op, node file or palette.json, so tuning them needs no rebuild.
// Per kind its tone and its storey band's (the cells of every STOREY-th metre of height, a floor's; the same tone
// twice: no band), sRGB. Material INTERIOR: no facade windows, weather or street light on them.
export const STOREY = 3;
const INTERIOR_TONES = {
  masonry: [[176, 128, 104], [112, 96, 84]],
  concrete: [[168, 164, 156], [112, 110, 106]],
  timber: [[150, 112, 72], [104, 78, 52]],
} as const;
// (the materials the shader paints windows or a roof's cover on; plain ones -- the ground, civil works' concrete --
// keep their own)
const INTERIOR_KIND: Partial<Record<number, keyof typeof INTERIOR_TONES>> = {
  [MAT.WALL]: 'masonry', [MAT.TENEMENT]: 'masonry', [MAT.CLASSIC]: 'masonry', [MAT.FLOODLIT]: 'masonry',
  [MAT.GLASS]: 'concrete', [MAT.WINDOW]: 'concrete', [MAT.RIBBON]: 'concrete', [MAT.ROOF]: 'timber',
};
// entries: appended to the palette (the palette texture's); of: per entry of the build's its interior entry (its
// band's is the next one), 0: it keeps its own
export function interiorPalette(palette: readonly PaletteEntry[]) {
  const kinds = Object.keys(INTERIOR_TONES) as (keyof typeof INTERIOR_TONES)[];
  const entries: PaletteEntry[] = kinds.flatMap((k) => INTERIOR_TONES[k].map(([r, g, b]): PaletteEntry => [r, g, b, MAT.INTERIOR]));
  // (the mesher's merge key and the shader's face hold 12 bits of an entry)
  if (palette.length + entries.length > 4096) throw new Error('no room in the palette for the interior entries');
  const of = Uint16Array.from(palette, (p) => { const k = INTERIOR_KIND[p[3]]; return k ? palette.length + 2 * kinds.indexOf(k) : 0; });
  return { entries, of };
}
