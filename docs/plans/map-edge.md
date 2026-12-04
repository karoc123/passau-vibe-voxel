# The map's edge: no sliced houses, roads that lead somewhere

**Today.** The voxels stop at the built blocks' bound (30.2 km of edge around 42 km²), which runs mostly over the hills:
the ground there lies a median 81 m above the volume's floor, so the cut face (the shader's soil and gneiss strata) is a
cliff up to 158 m tall. Beyond it there is nothing: the far ground (terrain chunks) stops at the map's edge too, and
past it shows the sky's ground colour under the haze. Measured on the committed data: 81 OSM buildings are cut by the
bound (26 keep under a quarter of their outline, 30 a quarter to three quarters), and 154 ways cross it (36
residential, 32 tracks, 30 service, 10 tertiary, 7 primary, 4 secondary, 6 motorway carriageways of the A3; 101 runs of
road paving touch the edge cells). A car at a road's end vanishes when no player is near, else stops at a dead end.
Whatever moves meets a wall at the bound (plane: 20 m inside). Seen in shots: houses halved along the cut (the
south edge at row 1408, the east edge at Hals), the A3's bridge ramp ending in the air at the north edge, a street
on the east edge running into white haze. In the south and east the land beyond is Austria:
no DGM1, ALKIS or Niederbayern OSM there (that is why those blocks are not built).

## Options weighed

| option | look | cost | risk |
|---|---|---|---|
| A. Drop buildings the bound cuts (decided over the whole outline, as features are today) | no sliced house; yards and gardens stay | none; 81 buildings | a region must see the whole outline: LoD2 tiles and OSM do (halo 384 m; OSM is cut 100 m off the map's rectangle, so a house longer than that on the outer edge counts as "cut", which is the answer anyway) |
| B. End roads at their last junction | stub roads gone | none | long roads (B 12, A3) still end in the void, only earlier; cars lose their way in and out: rejected |
| C. Rim: real terrain 1 km beyond the bound, as far-ground heightfield only (4 m near, 16 m beyond), coloured by land use with the roads painted on | roads run on into fields and forest; the cliff is buried | +~0.7 MB (16 m) to ~3 MB (4 m) served, ~+0.3 M triangles; ~40 DGM1 sheets (~140 MB raw, Bavaria only); build seconds | the seam voxel/heightfield; Austria needs another source; must not be walkable (the wall stays) |
| D. Rim as voxels at the coarse LOD (level 8 tiles) | as C, plus houses and trees as blocks | +~1.7 MB, +~1.9 M triangles; the whole pipeline (DSM, laser, LoD2) beyond the bound | heavy, and players would see houses they cannot reach: rejected |
| E. Island: C's rim falls off to a coast, a sea plane to the horizon | the diorama as an island; rivers flow into the sea | C plus a plane and a beach band (negligible) | not Passau any more beyond the bound; the falloff takes 80 m of hill down within the rim |
| F. Distant real ring, 10 km at 64 m (Copernicus GLO-30 across the border) | the Bavarian Forest's ridges and the Inn valley on the horizon | ~0.4 MB, ~0.35 M triangles | coarse: only under haze |
| G. More fog at the edge | hides it only from afar; the walls stay visible to whoever stands there | none | fog over the city too |

## Recommendation (staged)

1. **A now**: the cheapest visible win, and it scales: when the map grows the rule drops the new edge's houses and the
   old ones come back by themselves.
2. **C, the rim**, as an extension of the far ground (`terrain.py` writes chunks over the bound grown by the rim, the
   viewer draws them where no tile is). Colour from ALKIS land use and OSM (fields, forest, water, roads painted as
   grey strips at their real widths), not the orthophoto (2.7 GB raw for the ring, and a flat photo next to voxels).
   Its first metres meet the voxels' edge cell height for height, so the cliff disappears below ground. Then roads do
   not end: they run on, painted, into the land, and cars may leave along them out of sight.
3. **E or F**, the owner's choice, on top of C: the island (coast within the rim's outer 300-400 m, a sea at the level
   of the Danube below the map, a beach band; the existing water shader) or the real horizon ring.

Cost of 1+2: ~3 MB served, ~0.3-0.5 M triangles at most (far ground's budget), a few seconds of build; no change
to tiles, physics, nav or the sim.

## Steps (one agent each)

1. `voxelize.py`: drop a building whose whole outline (LoD2 or OSM) crosses the built bound; a gate: no building's cells
   touch an edge cell. Rebuilds only the edge regions.
2. `fetch_bayern.sh`/`aoi.sheets`: fetch DGM1 (only) for the rim beyond the map's rectangle; `prep.py` mosaics it.
3. `terrain.py`: chunks over the map grown by the rim (heights from DGM1, colours from land use and OSM ways), the
   first band matched to the edge; `meta.json` says the rim's extent. `check.py windows` stays byte-equal.
4. Viewer (`farground.ts`, `terrain.ts`): chunks at negative indices and beyond W, D; drawn where no tile is; a
   shot set `edge` (the five places below) as the gate.
5. (Stage 3) the island's falloff and sea, or the ring from GLO-30.

## Open questions for the owner

- Island (E) or real horizon (F), or neither? The island changes the geography; F stays true but costs a third source.
- Austria (south and east of the bound): Copernicus GLO-30 (30 m, free with attribution) for the rim there, or
  Upper Austria's open DGM (1 m, CC BY 4.0, a second fetcher)? Or let the rim stop at the border there?
- Drop cut houses always, or keep those with three quarters or more inside (25 of 81) and close them with a wall?
- Should cars drive out along the rim's painted roads (they vanish there), or keep stopping at the bound?
