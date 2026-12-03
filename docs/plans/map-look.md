# The map's look (owner 2026-12-03, grilled)

The owner: the map often feels arbitrary and untidy. Driving through a settlement the street feels jerky ("hakelig"),
the houses all look alike, the quarters have little identity. Oberhaus, Niederhaus and the bridges look poor; the Dom
is fine. Agents start only on the owner's go, after this file.

## Decided

- **Goal:** a map that plays well and looks good. Passau stays recognisable on a meta level; accuracy in detail
  yields to play and looks. Street positions, building sites and heights stay real; small things may differ (tiny
  sheds left out, backyards simplified, tree rows straightened, empty land shaped on purpose).
- **Views that count:** from the ground (on foot, driving) and from mid height (50–300 m).
- **Performance:** near the limit already. "Prettier" mostly means "drawn differently", not "costs more". Detail
  added is paid for by simplifying elsewhere; every study measures its phone cost.
- **Studies first, then roll out.** Studies live on an agent's branch only, never on main, until the owner picks.
- **Style studies, whole map:** switched by URL, `?look=a|b|c`; the default look stays as today. Mostly shading,
  light and colour, no rebuild.
  - A, the architectural model: almost everything matte white or clay with soft light and shadow; colour only for
    water, green, landmarks and what play needs (vehicles, enemies, players).
  - B, illustrated or cel-shaded: few flat colour steps, outlines.
  - C, Townscaper-like: pastels, soft edges, playful.
  - The other "draw it differently" ideas (a curated small palette, darkened edges, window depth, a closer haze) were
    not taken as separate items. Townscaper is one direction to try, not the only one.
- **Two cutouts, for geometry changes only:**
  - The Ilz mouth, about 600 × 600 m: Veste Oberhaus, Niederhaus, a bridge, Ilzstadt lanes. Places' coordinates
    (places.json): Oberhaus 8277,2147; Ilzstadt 8982,2594; Domplatz 8033,2769.
  - The owner's "very arbitrary street": voxel -785,85,2403 (places.json 5359,4451), by Böhmerwaldstraße, Haidenhof.
    Owner's view of it: `?date=12-03&hour=15.48&cam=-839.8,207,2593.7,-784.3,85,2403.1`.
- **Trees, research only:** instanced 3D tree models (the seasons kept, `phenology.json`) and impostors in the
  distance. Today about 464,000 voxel crowns (voxelize.py:2543-2950). A tree hit by a shot or a blast falls or goes
  as a whole, leaving a stump. Compare looks, phone cost and destruction; recommend.
- **Street network, drawn:** each class a fixed width, kerb and sidewalk, grades evened out, the ground beside it
  shaped to the street (clean banks or small retaining walls); real widths may differ. Driving feel first, then
  looks. Built on a branch, judged in the two cutouts (and `road-drive`), map-wide with a rebuild only after the owner
  likes it.
- **Non-voxel details allowed:** small parts (fences, lamps, railings, balconies, bridge rails) as instanced models;
  the carriageway as a smooth surface over the voxels that craters still cut. Meadows and roofs stay unsmoothed.
- **Landmarks rebuilt by hand:** agents build voxel models after open photos and plans (Wikimedia Commons, credited
  in the override's note; no Google Street View, no tokens). Later possibly an in-game editor by the owner, at need
  MagicaVoxel (`.vox`). Order: Veste Oberhaus, Niederhaus, then the bridges.
- **Play places:** 6–10 places designed for play (cover, ways in by air, water and land, a landing spot, sight
  lines; landmarks that orient from the air). I propose a list with reasons, the owner votes.

## Deferred

- House kit (walls, entrances, balconies, garages, porches, plinth; plot with garden, fence or hedge, drive; roofs
  stay LoD2's): after the style is picked, as a small study at the owner's street.
- Quarters' identity: after the studies show how much identity houses, streets and style already give. Rule kept:
  not every settlement gets a highlight.

## Order (at most three agents at once)

1. Wave 1: style studies A, B, C (one agent); tree research (no code); the Veste Oberhaus voxel model.
2. Wave 2: the drawn street network in the two cutouts; the play-place list to the owner.
3. After the style is picked: the house kit at the owner's street; the quarters again.

## Facts behind it (2026-12-03 inventory)

- Walls: mostly hash-picked per OSM id (voxelize.py:1723-1748) from 12 warm plasters in the core (taken from the
  upstream project, not measured in Passau, voxelize.py:1705) or 10 beige/grey elsewhere; OSM gives a colour for
  ~2,300 of ~12,900 buildings. Shader jitter on every face ±3 %, more on grass and leaves (voxelMaterial.ts:508).
- Roofs: one colour each from the orthophoto, 361 roof palette entries.
- Windows are painted by the shader; axis 3 or 4 m and storey height hashed per building (voxelMaterial.ts:522).
- No fences or hedges at all; benches and shelters only from OSM; ~7,700 street-lamp light pools without posts,
  colour hashed (60 % warm, 22 % sodium, 18 % LED).
- Ground: no smoothing where OSM surfaces meet; kerbs flush (height field).
- Set pieces exist for the Dom, Oberhaus, Niederhaus and the Poststeg (passau.py); other churches and the Rathaus
  tower as the data gives them.
- Rendering: sun, hemisphere light, clouds with shadows, reflections, n8ao, bloom, grading, vignette; view fog
  1500 m (Low) / 2500 m (Medium), weather fog from 2.5 km. Phone: 2 M triangles, 2048 shadows, 30 fps cap.
