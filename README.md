# Passau in voxels

A diorama of Passau (42.1 km² within 9344 × 5760 m), the city of three rivers, at 1 m voxels, in the style of MagicaVoxel renders:
the Altstadt peninsula between Danube and Inn with the cathedral (Dom St. Stephan), the Dreiflüsseeck where Danube,
Inn and Ilz meet, Veste Oberhaus and the Ilzstadt, the Innstadt to the south, the Hauptbahnhof and St. Nikola; west up
the Danube past Hacklberg, Heining and the Kachlet dam to Schalding, both banks; north over Haidenhof, Ries, Grubweg
and the Ilz valley up to Hals and its loops; south up the Inn to the Ingling dam (Kraftwerk Passau-Ingling), its
Austrian bank too; south-west over Auerbach and the Messe to Kohlbruck, the Passauer Erlebnisbad and the Tierheim.
The grid is north-up and anchored on the cathedral (`scripts/aoi.py`; the extent is set in `scripts/map.json`).

The date, the hour and the weather are set in the menu (**Esc**); cars, trains, pedestrians and bikes move on the
real OSM network; river-cruise ships moor at the Danube quay by season and the Dreiflüsse excursion boats run their
loop; at night street lights, lit windows and floodlit landmarks come on. Landmarks carry labels, and a search box
(`/`) finds streets, squares, buildings and stops. **M** (or the menu) toggles a north-up minimap showing your position
and heading, rivers, roads and nearby landmarks; on a phone it is on at first, off over the map and on a very low
screen. **,** (comma), the corner button on the minimap, a tap on it on a phone or the menu's **Map** opens the whole
city full screen with street names: drag to move, wheel or pinch to zoom,
**,** or **Esc** closes it. A click on either map, or a tap on the full one, sets a waypoint (a beam over the spot in the city, its
distance and direction at the top of the screen); clicking it again, its distance or **Backspace** clears it. With a
host both maps show the other players near you, labelled with the name they chose (else their id), on foot or in what
they drive or fly; the name is shown over them too.

**Esc** or the ☰ button at the top left opens the menu in every mode and lets go of the mouse: **Resume** and a tab
for each of its sections (beside the section shown on a wide screen, over it on a phone). **Play**, the tab it opens
at: **Map** and the minimap's and the labels' switches, **Walk here**, **Back to orbit mode** (on foot, riding, in a
craft), **Full screen** (not on an iPhone: its Safari has none for a page), **Start menu**, the player's settings (a
name for the others to see, optional, and a frame-rate cap: 30, 60 or unlimited; 60 by default, 30 on a phone; both
kept in the browser) and the **Help**. **Graphics** (a quality preset, under Advanced each setting; kept in the
browser); then under **Sandbox** what is granted for trying things out: **Vehicles** (every vehicle there is, put down
near the view with you in it), **Time & weather** (the day, the hour, the weather; kept in the URL only: on a server
the day and hour are the world's, changed for everyone) and **Debug** (NPCs, the enemy
plane, the zombies' rate and horde chance, zombies put down ahead, a fire lit ahead, an air strike called ahead, a poison cloud, a transmitter, the frame rate); last **Credits & licences**. Top left beside ☰ are the search and,
in a vehicle, its status (speed, height, what it has to say); on a phone the search is the map's alone. The frame rate, the triangles drawn
and the ping are a line under Debug, and on the screen if switched on there: on a desktop at the top right, on a phone
(where it is on at first) the rate and the ping alone under ☰. An open map or panel closes first.
On a phone every place has one job in every situation: ☰ and the status top left, the minimap top right, one button
by the right thumb (Jump, handbrake, drift, Fire in the combat plane, the passenger's view), a grappling hook's button
over each thumb on foot and under the paraglider (walk and hook, or look and hook), and at the bottom's middle, where
no thumb steering lands: Get in/out and the seat switch, over them the health as three short bars and the weapon's
name. Their sizes come from the screen's shorter side, none under 44 px. Held across is how it is meant to be played;
upright runs too and says so once.

At the bottom left of a desktop a strip names the keys of what you are doing now (on foot, each vehicle, at a gun,
riding along, the map) for the first three minutes; **H** lists them all and brings the strip back; the menu's
**Help** has the same, on a phone what the thumbs do, and can turn the strip off.
The page opens on a start menu: play alone or on a server, the server preselected when `./voxel start` serves the
page (else the last one chosen). `?server=` or `?play` skips it.

Live: <https://karoc123.github.io/passau-vibe-voxel/> (GitHub Pages, deployed on every push to `main` by
`.github/workflows/pages.yml`).

```sh
cd web && pnpm install && pnpm dev     # http://localhost:5173  (?view=dom&date=7-15&hour=13&weather=clear)
```

Camera presets (`?view=`): `overview`, `dom`, `oberhaus`, `fromoberhaus`, `eck`, `kachlet`, `schalding`,
`hacklberg`, `ilztal`, `north`, `city`. Other URL parameters: `cam=x,y,z,tx,ty,tz` (x and z in the project grid's
metres: column = easting − 827371, row = 5390500 − northing, y over the volume's floor; so a link keeps its place
when the map grows; the viewer works in map cells, the project grid's less `meta.json` `origin`), `date=M-D`, `hour=`, `weather=clear|cloudy|rain|snow`, `tilt=0`, `ui=0`, `crop=R` (a tiny
scene: see "Agent tools"). All of them: "URL parameters".

> **Derived from [warsaw-vibe-voxel](https://github.com/stared/warsaw-vibe-voxel) by Piotr Migdał (MIT licence, see
> `LICENSE`).** The pipeline and the viewer are his; this repository ports them to Passau and Bavarian open data.
>
> Original projects:
> - Warsaw: [github.com/stared/warsaw-vibe-voxel](https://github.com/stared/warsaw-vibe-voxel), the code this repository
>   is forked from, and its write-up [Invisible Cities, one shot](https://quesma.com/blog/invisible-cities-one-shot/)
> - Portland: [portland.ooo-yay.com](https://portland.ooo-yay.com/), the same idea for Portland, Oregon


## Data sources and licences

| Source | Licence | Used for |
|---|---|---|
| **DOM20**, digital surface model, 0.2 m ([Bayerische Vermessungsverwaltung](https://www.geodaten.bayern.de)) | CC BY 4.0 | Building heights where LoD2 has no roof, tree crowns, parked vehicles, bridge decks |
| **DGM1**, digital terrain model, 1 m (Bayerische Vermessungsverwaltung) | CC BY 4.0 | Ground relief; the rivers where OSM's outlines are cut by the map edge |
| **DOP20**, orthophoto, 0.2 m (Bayerische Vermessungsverwaltung) | CC BY 4.0 | Roof colours, foliage tones, grass and fields OSM doesn't map, vehicle colours, the three rivers' own colours |
| **LoD2** 3D building models, CityGML (Bayerische Vermessungsverwaltung) | CC BY 4.0 | Roof planes (pitched roofs, ridges), building footprints the OSM outlines are moved onto, buildings OSM lacks |
| **Laserdaten**, airborne LiDAR point clouds (LAZ), Feb 2021, ~11 points/m² (Bayerische Vermessungsverwaltung) | CC BY 4.0 | Tree canopy heights, crown bases, conifers (dense and bright in the leaf-off scan) vs. broadleaved trees outside the species map, trimming the surface model's smeared crown rims |
| **Einzelbäume 3D**, single trees with height from the 2024 flight, GeoPackage of district 124014, cut to the map (Bayerische Vermessungsverwaltung) | CC BY 4.0 | A trunk under every crown, one crown per tree |
| **ALKIS Tatsächliche Nutzung** (actual land use), shapefiles of the Stadt Passau and the Landkreis Passau (Bayerische Vermessungsverwaltung) | CC BY 4.0 | The class of open land OSM says nothing about: forest, copse, grassland, arable land, park, waste land, car park, cemetery; the ponds OSM does not map |
| **[Tree Species Germany](https://geoservice.dlr.de/web/maps/eoc:tcde:2022)** 2022 and 2016, 10 m, the map's window of the [GeoTIFFs](https://download.geoservice.dlr.de/TREE_SPECIES_DE/files/) – DLR Earth Observation Center (Wegler et al.) | CC BY 4.0 | The forests' trees by genus: pine, spruce, Douglas fir, fir, larch, beech, oak, birch, alder (2016 where 2022 shows canopy loss): conifer or broadleaved crown, evergreen or bare in winter, the larch's and the broadleaves' seasons |
| **[OpenStreetMap](https://www.openstreetmap.org/copyright)**, [Geofabrik](https://download.geofabrik.de/europe/germany/bayern/niederbayern.html) daily extract for Niederbayern | ODbL, © OpenStreetMap contributors | Footprints and 3D parts, facade and roof colours, roads, paths, railways, bridges, trees, street lamps, names, the traffic network |
| **[Deutscher Wetterdienst](https://opendata.dwd.de/climate_environment/CDC/)**, phenological observations | [DL-DE BY 2.0](https://www.govdata.de/dl-de/by-2-0), source: Deutscher Wetterdienst | When each tree species leafs out, colours and drops its leaves (stations within 100 km of Passau below 500 m) |
| **[iNaturalist](https://www.inaturalist.org/)** "Leaves" annotations, weekly counts | see iNaturalist's terms | The same, for species the DWD does not record |
| **[Open-Meteo](https://open-meteo.com/)** historical archive (ERA5) for 48.574° N, 13.466° E | CC BY 4.0 | The typical weather of each day of the year |
| **[Wikimedia Commons](https://commons.wikimedia.org/)** photos (listed in `scripts/foliage_photos.json`) | per photo | Autumn and summer colour of each species' canopy |

Attribution to show wherever the model or its data is published (the viewer's credits line carries all of it):
- *Datenquelle: Bayerische Vermessungsverwaltung – [www.geodaten.bayern.de](https://www.geodaten.bayern.de)*, licence
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (DOM20, DGM1, DOP20, LoD2, ALKIS Tatsächliche Nutzung, Laserdaten, Einzelbäume 3D; the model is a modified,
  derived work of them)
- *© OpenStreetMap contributors*, [ODbL](https://www.openstreetmap.org/copyright). The files in `web/public/data`
  are a Produced Work built from OSM; the cut `data/raw/osm.json` itself is ODbL.
- *Weather data by [Open-Meteo.com](https://open-meteo.com/)* (CC BY 4.0), *Quelle: Deutscher Wetterdienst*
  (phenology, DL-DE BY 2.0)
- *Tree Species Germany 2022/2016 – DLR Earth Observation Center (Wegler et al.)*, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
  (`data/raw/treespecies_*.tif` are cut-outs of it, unchanged)

`web/public/data/meta.json` records the OSM snapshot's timestamp and the Bavarian sources (written by
`scripts/voxelize.py`).

Inherited from the upstream project, measured on Warsaw and not yet on Passau (used as generic Central European
values):
- `web/public/data/windows.json`: how many windows are lit at night, by building type, hour and weekday. Upstream
  counted them on dated night photos of Warsaw. The file is kept as it is; nothing in this repository rebuilds it.
  (`windows.bin`, which building is of which type, is Passau's own, from OSM.)
- The colour of lawns through the year (`LAWN_LAB` in `scripts/phenology.py`) and the plaster palette for old-town
  houses without an OSM colour.

## Build the data

```sh
sh scripts/build_data.sh
```

Needs [uv](https://docs.astral.sh/uv/), `curl`, and Node with `web/node_modules` installed (`cd web && pnpm install`:
the triangle counts run the viewer's mesher). The first run downloads about 6.6 GB of Bavarian rasters (62 sheets of 1 km), 0.5 GB of LoD2 models, 6.0 GB of LiDAR point clouds, 41 MB of ALKIS land use and the 0.37 GB single-tree GeoPackage (cut and deleted), the Geofabrik extract and 0.7 GB of DWD tables into `data/raw` (git-ignored, reused afterwards).
From cached raw data the build takes about 31 minutes (WSL, 20 cores, 2026-11-27: prep 5 min, then laser 4 min with
lod2 alongside, the volume in 48 regions of 1024 m, 16 at once, 17 min, the steps after it 4½ min, 2 of them
`tile_fields.py` and 1 `tris.mjs`); a region's process peaks at ~3.5 GB of RAM, the steps after the regions at 2 GB;
`data/` holds 11 GB afterwards (6 GB of it `data/cache`, 3.8 GB `data/orto.npy`). Given the same `data/raw`, it reproduces the committed `web/public/data` byte for byte (checked on
2026-11-20; the gzip files are written with `mtime=0`).

**Incremental.** A rerun does only what changed: each step runs when what it reads or writes changed since it last ran
(`scripts/stamp.py`, records in `data/cache/stamps/`; `FORCE=1` runs every step, `FORCE=flood,boats` some), and
`voxelize.py` builds again only the regions whose inputs or code changed (see "Regions"). With nothing changed the
whole of `build_data.sh` takes 4 s. To iterate on one place: `uv run python scripts/voxelize.py --only x=COL,y=ROW`
(the region holding that map cell, built again whatever its hash; `--status` lists the regions and what changed for
each), then `sh scripts/build_data.sh` for the steps after it (the Altstadt's region: 2½ min, then 1 min; a small
region at the map's edge: 20 s). After an edit of `voxelize.py` (or a module the regions load) every region is stale;
to look at one place first: `JUST=ROW_COL sh scripts/build_data.sh` (`voxelize.py --just ROW_COL[,ROW_COL..]` or
`--just x=COL,y=ROW`: those regions alone, the others left as they are, stale ones included, and the steps after them
run on that mix: ~3 min on the real map instead of ~9). It writes no `data/cache/regions.stamp`, so the next plain
`sh scripts/build_data.sh` builds the regions left stale and runs the steps after them again: run it before
committing data.

**The map's config: `scripts/map.json`.** The extent (a window of the project grid: its corner on 1024 m blocks, its
size, the bounding box of the blocks), the blocks built (`blocks`: runs of the project grid's 1024 m blocks, each whole
or only its first rows; a block not listed is empty, as beyond the map: no region, node files, terrain, traffic or
labels there, its cells dropped from whatever a cover's core holds of them, `scripts/window.py`; in the viewer a cut
face like the map's edge and a wall for whatever moves, `web/src/core/built.ts`), the volume's floor, the rivers' level (one, or per stretch: boxes or polygons in EPSG:25832, each with its own level;
`uv run python scripts/river_levels.py` measures them along the rivers' OSM lines from the terrain model; the first
box or polygon that holds a cell is its stretch: the Danube above the Kachlet dam at 299.75 m, its edge along the
walkway over the weir and on to the lock's upper gates, the Danube below it, the Ilz above the Hals weir at 301.4 m; the Inn above
the Ingling dam at 302.95 m (stepping along its weir) and its first kilometre below it at 291.45 m; elsewhere 290.921 m.
A river body stands at its stretch's level cell by cell, so where two stretches' levels come to different voxels the
water steps on their edge: a falling river's stretches are polygons whose edges lie under bridges, along weirs or
across a rapid of our choosing, never a box's edge across open water (the Ilz from below the Hals weir to the Ilzsteg falls
7 m in 1 m steps: `river_levels.py --cuts` lists a river's bridges and weirs with the water's level between them,
`--split NAME A,B,.. --voxels K1,K2,..` makes the polygons between cuts at those distances down its line);
`scripts/water_steps.py` counts the steps left in the water's top. Stretches 2 m or more apart are pools apart:
voxelize.py cuts a water body where their water meets (a box edge along a bank cuts nothing), so no level is a median
across a weir; the pools split the sorted levels at gaps of 2 m or more, so a falling river's stretches must leave
such a gap somewhere: the Ilz's loop at 297.7 m stays 2.05 m under the Danube's 299.75 m above the Kachlet, else every
level is one pool and the Kachlet's weir stands in a block at a median), the anchor, and the default cover of regions (`size`; `jobs`: how many at once, `auto` the cores less 4, within `mem_gb` or `REGION_MEM_GB`, else 75 % of the memory available: `scripts/regions.py` plan), and `roofs`: `{"rules": true, "look": "slopes"}` builds buildings by rule (`scripts/roofs.py`: every building but a landmark that one or two rectangles cover straightened to them, with a flat, shed, gable, hip or mansard roof; the rest their surveyed roof tidied; `look` `slopes`: the roof caps draw the rule's planes, `steps`: even voxel steps and no caps; off when absent). `MAP_CONFIG=path` picks another file. The project grid
(column = easting − 827371, row = 5390500 − northing) never moves: hashes, noise and curated places key on it, so a
larger map keeps today's cells as they are; the outputs (tiles, the viewer's coordinates, `data/*.npz`) are in map
cells, the project grid's less the map's corner (`meta.json` `origin`). The viewer's shaders hash and pattern by the
project grid's coordinates too (`voxelMaterial.ts` `uOrg`: a voxel's tone, window rhythms, the leaves' turn, the
ground's stones; the lamps' colours), and `?cam=` is in them. The steps:

| Step | Writes |
|---|---|
| `fetch_osm.sh` | `data/raw/osm.json`: OSM cut to the AOI + 100 m, via `uv run --with osmium` (`OVERPASS=1` asks the public Overpass servers instead of Geofabrik). Skipped when `osm.json` exists, unless `OSM_REFRESH=1` |
| `fetch_bayern.sh` | `data/raw/{dsm,dtm,orto}_*.tif`: the 1 km sheets under the built blocks and a region's halo (384 m) round them; `data/raw/lod2/*.gml`: the 2 km LoD2 tiles; `data/raw/tn_09262.zip`, `tn_09275.zip`: ALKIS Tatsächliche Nutzung of the Stadt Passau (3 MB) and the Landkreis Passau (38 MB; the map's west and north edges reach into it), read by `alkis_tn.py`; `data/raw/laser/*.laz`: the LiDAR point clouds (62 sheets, 6.0 GB); `data/raw/baeume_aoi.csv`: the Einzelbäume register cut to the AOI (0.4 MB; the 370 MB GeoPackage is read once by `clip_baeume.py`, with sqlite3 under `python -I`, and deleted); `data/raw/treespecies_2022.tif`, `treespecies_2016.tif`: DLR Tree Species Germany cut to the map's window (EPSG:3035 as published, ~60 kB each; `clip_species.py` under `python -I` reads only the window's tiles of the 530 MB cloud-optimised GeoTIFFs over HTTP ranges, `scripts/species_map.py` puts them on the grid for `voxelize.py`; without them, or with `NO_SPECIES_MAP=1`, the conifers come from OSM and the laser alone). Files already there are not fetched again; the register and the species maps are cut again when the map's bounds changed (`data/raw/cut_bounds.txt`) |
| `laser.py` | `data/laser.npz`: per 1 m cell vegetation statistics from the point clouds (highest return, lowest tenth, pulses caught in the canopy, single-return pulses, ground returns); optional for `voxelize.py` (`NO_LASER=1` ignores it) |
| `prep.py` | `data/prep.npz`: the rasters mosaicked on the grid (surface 0.5 m, terrain 1 m, each 1 m cell's colour: the median of its 5 x 5 orthophoto pixels; DGM1 stops at the Austrian border, the Inn's far bank above the Innstadt takes the laser's ground and water returns instead); `data/orto.npy`: the orthophoto at 0.2 m, for `look.py` |
| `lod2.py` | `data/lod2.npz`: LoD2 roof planes, roof types and footprints on the grid |
| `voxelize.py` | `web/public/data/tiles/`, `meta.json`, `traffic.json` (its polylines packed: `scripts/trafficpack.py`); `data/trees.json` (the tree register, `scripts/trees.py`: OSM and Einzelbäume), `data/qa_roadmask.bin.gz` (both not served: the viewer reads neither), `data/ground.npz`, `data/footprints.npz`, `data/crowns.npz`; region by region, only the regions that changed (`data/cache/regions/`). Stops without `data/lod2.npz` (`NO_LOD2=1` builds from the surface model and OSM alone) |
| `places.py` | `places.json`: the search index (streets, squares, buildings, stops) |
| `streets.py` | `streets.json`: the drawn street network's lines (each carriageway at its class's width, `scripts/ways.py` `class_width`; its sidewalk sides), laid by the viewer as a smooth strip over the caps (`web/src/streets.ts`; `?streets=0` hides it) |
| `flood.py` | `data/river.bin` (which cells are river, under the bridges too: the nodes' `rivr`), `flood.json` (the river's points every 24 m) |
| `boats.py` | `boats.json`: cruise-ship berths on the Danube quay, the excursion boats' loop |
| `terrain.py` | `terrain/near`, `terrain/far{k}`: the bare land in chunks, shown while the tiles load and beyond the view distance; `data/terrain.bin` (the whole, for the tools) |
| `zones.py` | `data/zones.bin` (the building of each 1 m column), `zones.json`: each building's box, four numbers each in one flat list (a building shows once all its tiles are in), the building under each label, each building's stable key (`w<osm id>`, `r<osm id>`, `lod2:<gml:id>`: `scripts/lod2_ids.py`; building ids are build-local, docs/adr/0002-addressing.md) (needs `data/footprints.npz`) |
| `objects.py` | `objects/<k>.json`: every building's and street's box by OSM id, in 64 files by id, for the viewer's `?focus=` (needs `data/ground.npz`) |
| `windows.py` | `windows.bin`: what each building is (residential, office, church …), per building, for its windows at night (needs `data/footprints.npz`) |
| `climate.py` | `climate.json`: the typical weather of each day (Open-Meteo, cached in `data/raw/climate`) |
| `phenology.py` | `phenology.json`, `data/foliage.bin` (DWD and iNaturalist, cached in `data/raw/dwd`; needs `data/trees.json`) |
| `tile_fields.py` | into every node file of `tiles/` (`scripts/tilefile.py`: a header of tagged sections): per cell the building, whether it is river, foliage and the light of lit windows on the street, at the node's own cell size, from the `data/` maps above; at 1 m the `caps` of sloped paved ground and bridge decks, at every level the `roof` caps of pitched roofs (`scripts/caps.py`, from `data/surface.npz` and `data/ground.npz` `cls`, the class raster `voxelize.py` writes: what each cell's ground is, steps, a paved kind, a bare deck, by the palette entry it painted, so no step after it reads a meaning from a colour; docs/adr/0005-surface-caps.md). Nothing of the map's size is loaded by the viewer whole: each node brings its part. Run again after `voxelize.py` or `tiles_lod.py`. Over 1024 m windows in 8 processes (`-j N`; `-j 1` without `--windows`/`--window-size`: the whole map in one window, the same bytes) |
| `world_id.py` | `meta.json` `world`: the build id (a hash over the contents of `tiles/1` and `1f`), the palette's length and hash, origin, base, the project grid (docs/adr/0001-world-layers.md); every build, written only when it changed. `scripts/palette_check.py [REV]` checks the palette registry is append-only against a git revision |
| `web/tools/tris.mjs` | `meta.json` `tiles.tris`: every tile's triangles per level as the viewer meshes it (its own mesher, run in Node), for the render budget; the viewer needs it (needs the tiles' buildings, `tile_fields.py`). In 8 processes (`--jobs K`), each node meshed again only when its files or the mesher's code changed (`data/cache/tris.json`; `--no-cache`) |
| `web/tools/lamps.mjs` | `streetlamps.json`: the street lamps placed along the streets in town (`web/src/streetlamps.ts`; needs `data/zones.bin`, `data/foliage.bin`, `data/terrain.bin`, `traffic.json`) |
| `web/tools/bake-stands.mjs` | `stands.json`: where vehicles stand for the taking, found over every block of the map (`web/src/sim/stand-finder.ts`; tied to `meta.json` `world.buildId`: a host given a stale or no file finds them itself). ~15 s |

**Windows.** The steps after the volume (`tiles.py`'s export in `voxelize.py`, `tiles_lod.py`, `tile_fields.py`,
`zones.py`, `terrain.py`) work window by window (`scripts/window.py`): a window's core is a rectangle of the grid on
1024 m boundaries (a node of every tile level, a terrain chunk), and the step reads only the region of the core and a
halo around it (its reach: the tiles 16 m, `tile_fields.py` 32 m, `terrain.py` 8 m, `zones.py` 0), the `data/` files
row band by row band. `--windows NXxNY` or `--window-size METRES` choose the cover (the whole map in one window by
default); every cover writes the same bytes (`uv run python scripts/check.py windows` checks it, see "Checks").

**Regions.** `voxelize.py` builds the volume region by region (`scripts/region.py`, `scripts/regions.py`): a region
is a window's core and a halo of 384 m round it, built in a process of its own, which reads its own cut of OSM (the
elements within 64 m of it), writes its core's tiles and leaves its core's rasters, volume and lists in
`data/cache/regions/<row>_<col>/`. `--regions NXxNY`, `--region-size METRES` or `--whole` choose the cover
(`scripts/map.json`'s by default: 1024 m, 4 at once; `-j N`); every cover writes the same bytes (`uv run python
scripts/check.py covers` checks it, with the steps after it, and that an incremental rebuild changes nothing). A region
is built again only when the hash of what it reads changed (`scripts/region_inputs.py`: its windows of
`data/prep.npz`, `lod2.npz`, `laser.npz`, hashed per 128 m block once per file; its OSM cut; the raw files it reads;
the code files its process loaded, by their syntax tree (comments rebuild nothing); the map's config; the large
features' decisions it took), or the palette registry no longer starts with the colours it was built with, or its files
are gone. A region keeps its core's volume as compressed 128 m column blocks (`vol.npz`, ~2 MB a km², 1/160 of the
raw volume). The driver holds nothing of the map's size (`scripts/mapstore.py`): the map-sized files are written row
band by row band from the regions' cores, and the passes over the whole map read the regions' rasters and volume
blocks where they look. What makes
a region's core independent of what lies beyond its halo: the volume's floor and the rivers' level pinned per project
(`aoi.BASE`, `aoi.RIVER_LEVEL`), noise and hashes on the project grid's coordinates (fixed to EPSG:25832, `aoi.py`),
a palette registry (`scripts/palette.json`: ids never depend on the order colours are met; a build adds new colours
to it, sorted, each a line of its own after the last that begins with its comma, so that two branches' appends merge
line by line), a feature decided over its whole outline when it spans under 192 m, and beyond that (a long lawn,
car park or untagged path) over its whole outline too, from counts made by every region over its core in a feature
pass before the regions and added up by the driver (`scripts/features.py`, `data/cache/features.json`), sizes
and levels of connected areas (the rivers' bodies, straw fields) counted within a window of 192 m, nearest-cell fills
bounded, box filters summed exactly, the floating-debris passes judging pieces up to 64 m across, curated places in
EPSG:25832 or project grid rows and columns, built only where the region holds them. The labels, the camera presets,
the tram paths and `traffic.json` are made after the regions, network-wide over OSM's vectors and the lists the
regions hand over, sampling the rasters (a label's box, a path's cells: never the map's size); `flood.py` and
`boats.py` still work on the whole map's rasters (see `scripts/window.py`).

Python dependencies (`pyproject.toml`, `uv.lock`): numpy, scipy, rasterio, affine, shapely, webcolors (BSD-3-Clause),
pyproj (MIT), pillow (MIT-CMU), laspy (BSD-2-Clause) with lazrs (MIT / Apache-2.0) for the LAZ files; osmium (BSD-2-Clause) only for `fetch_osm.sh`, added there by `uv run --with`.

**Checks.** What the build notes on the way is logged to `data/debug/report.json` (a few of its checks stop the
build: a carriageway painted as pavement). The checks of the pipeline itself run on a fixture map, not on the map
of `scripts/map.json`, so that they cost the same however large the map grows: `scripts/fixtures/altstadt.json`,
2048 × 1152 m round the Altstadt (a `MAP_CONFIG` like `map.json`, built with the normal pipeline from the same
`data/raw`, in workspaces under `data/check/<fixture>/`; the inputs `prep`, `lod2`, `laser.npz` built for it once
per code and config). `uv run python scripts/check.py COMMAND` (each prints its time and peak RAM, exits 1 on a
failure; `-j 2` regions at once by default):

| Command | Checks | Time (-j 2) |
|---|---|---|
| `verify` | nothing left floating (`data/debug/floating_left.json`, `floating.json` empty), every carriageway in its own colour, LoD2's roofs and the laser's canopy heights taken for most cells, OSM's outlines within 3 m of LoD2's, the cars' lanes and the footpaths of `traffic.json` on the volume's surface (sunk / hovering shares under a threshold) | 4 s on a built fixture |
| `golden --record DIR` / `--compare DIR` | every output of a fresh fixture build (`web/public/data`, the arrays of `data/*.npz` with the inputs, `data/*.bin`) hashed, or compared with the record: a refactor that must not change a byte | ~5 min |
| `covers [COVER ...]` | `voxelize.py` over the fixture as one region and over each cover (default `2x2`), then the steps after it: the same bytes; an incremental rerun builds nothing, a region built again alone (`--only`) changes nothing | ~12-16 min, 4.2 GB |
| `windows [STEP ...]` | the windowed steps (`zones`, `terrain`, `tile_fields`, `tiles_lod`) over the whole fixture and over 2 × 2 windows (both seams and a corner; `--covers 2x1,1x2` others): the same bytes | ~9 min (`tiles_lod.py`) |
| `extent` | the fixture against `altstadt_wide.json` (1024 m more to the west): every 128 m block of the volume and every tile node that sees the same map within `region.HALO` holds the same voxels, colour by colour (what growing the map relies on) | ~6.5 min the first time, then seconds |
| `all` | `verify`, `covers`, `windows`, `extent` | ~30 min |

`--fixture scripts/fixtures/holes.json` has a block left out and one built only in its first rows: run `covers` and
`windows` on it after a change to what a cover or a window holds (`window.py`, `mapstore.py`).

Not covered: the node steps (`tris.mjs`, `lamps.mjs`, `bake-stands.mjs`) and `climate.py`. `FINALDUMP=1` still makes `voxelize.py`
save the whole volume (`data/cache/final_vol.npy`, for `traffic.py` run alone).

## How the data is fused (scripts/voxelize.py)

- **Buildings.** OSM outlines are moved onto the LoD2 footprints (OSM stands ~3 m off the Bavarian data here);
  buildings LoD2 has and OSM lacks (sheds, back houses) are added from LoD2. Roofs are LoD2's planes where they agree
  with the surface model or a crown the laser saw stands over them (walls and a tower's rim return as vegetation too,
  so not beside LoD2's own higher part) or where the surface model's step between two roofs lies a cell or two off
  LoD2's, otherwise the surface model; OSM's `height` wins only for spires the model
  under-samples and for buildings that went up after the survey flight.
- **Rivers.** OSM's multipolygons of the Danube and the Ilz are cut by the map edge and do not close, so the rivers are
  taken from the terrain model: flat cells at the water's level. Each river keeps its own colour from the orthophoto
  (the Danube dark green, the Inn milky jade, the Ilz peat-dark), smoothed over ~50 m.
- **The historic core** (`landmarks.HISTORIC_CORE`: the Altstadt and the Innstadt) gets plastered houses in warm
  colours where OSM gives none, and pitched tiled roofs fitted to the surface model.
- **Vegetation.** A cell is a tree if the surface model stands over the terrain and the orthophoto is green (or an OSM
  tree is near), and it is not a building's wall edge. OSM trees without a crown in the model are drawn as young trees.
  Where the 2021 laser scan saw open ground beside its canopy, the surface model's smeared crown rims are cut back;
  canopy heights are the laser's (grown by up to 1.5 m to the 2024 surface; the surface model wins where a tree has
  been cut since). Every crown stands on a trunk: OSM's trees and the Einzelbäume register's (merged within 3 m, OSM
  keeping the species), one crown per trunk. Crown depth follows the laser's crown base (halfway to the default for
  broadleaved trees, whose winter scan reads low); crowns that stop the winter pulses (a fifth of them single returns)
  are conifers: cones in needle green, evergreen in the viewer (but the larches, light green in summer, golden in
  autumn, bare in winter). Inside every broadleaf crown stands its bare wood (a
  material of its own, wood): the trunk on up to a fork, a leader, 3-5 limbs and branches out towards the rim a metre
  or two under the leaves, one voxel thick, drawn per tree from a generator seeded by its trunk's project grid cell;
  inside a larch's cone a straight leader and whorls of near-level branches every 1.2-1.7 m.
  The viewer meshes wood where it meets leaves too (`mesher.worker.ts`, 1 m foliage tiles only) and lets the leaves
  fall tree by tree in autumn, every one of them by winter, so a bare tree is its trunk and branches; on the 2-8 m
  levels, which have no branches, a bare crown is a thinned grey-brown mass.
- **Bridgeheads.** The terrain model leaves out bridges, and often with them the last metres of an approach or the
  plaza over a road diving under the bridgehead. Ground next to a deck at a bridge's end (within 20 m of a bridge way's
  end that a way on the ground goes on from) is lifted to the surface model's level where that stands 2 m or more over
  the terrain, level, at the deck's height or on a ramp down from it (12 % at most, up to 40 m out); never under a way
  that does not come off the bridge, on railway land, by the water or under a crown (`ground.bridgehead` in
  `scripts/ground.py`).
- **Bridges** (`scripts/bridgeworks.py`, on the decks `voxelize.py` builds from the surface model): piers by the
  bridge's kind and length (none in the fairway), a railing along every deck's edge over a drop, a girder that deepens
  with a long beam's span and an arch under an arch's (never into a boat's or a vehicle's room under it), a suspension
  bridge's towers, cables and hangers; structure and material from the OSM tags (`bridge:structure`, `material`, of
  the way or its `man_made=bridge` outline), the rest from a street override's `bridge` where photos were looked at
  (Schanzlbrücke, Luitpoldbrücke, Innsteg).
- **Set pieces** (`scripts/passau.py`): the Dom rebuilt (west towers with copper cupolas, front with gable and
  portal, nave and aisles with arched windows, east end and crossing drum from LoD2); Veste Oberhaus and Veste
  Niederhaus built by hand (`scripts/veste.py`: a table of each one's ranges keyed by OSM way, footprints and heights
  from OSM and LoD2 at build time, roofs, windows, towers, the bell tower and Niederhaus' tower stump set from Commons
  photographs credited there); the Ingling, Kachlet and Hals dams built by hand with a kit of their own
  (`scripts/dams.py`: a row of a table each, laid out along its crest: the weir's piers, gates and hoist houses or the
  Kachlet's brick hoist bridge, the powerhouse on LoD2's heights, the crane, the river's levels either side of the
  gates, the decks over it kept; the Kachlet's locks are their chambers' water overrides; the Hals weir on the Ilz, a
  line in OSM, as a band along its bridge: three fixed crests under steel flaps and a sluice gate after the Stadt
  Passau's published permit plans, the weir turbine's hut and the headrace's walls after Commons photographs by
  Gras-Ober (CC BY-SA 3.0), Donald Judge (CC BY 2.0) and Mattes (CC BY 3.0 de)); Passau Hbf, the ZOB and the Schanzl
  built by hand (`scripts/station.py`: the station's seven parts on OSM's outlines at LoD2's heights in ochre render
  with white pilasters, cornices and arched windows, the platforms' canopies on posts kept 4 m over the platform; the
  ZOB's planted roof, LoD2's outline, on slanted post pairs off the bus lanes; the Schanzlturm under its copper roof
  and corbels; the Parkhaus Schanzl's open decks), after Commons photographs by Renardo la vulpo (CC BY-SA 4.0), High
  Contrast (CC BY 3.0 de), Simon Legner (CC BY-SA 4.0), Aconcagua (CC BY-SA 3.0) and -wuppertaler (CC BY 4.0), titles
  in the module; the Universität Passau's campus on the Inn built by hand (`scripts/campus.py`: its blocks on OSM's
  outlines under LoD2's roofs cell by cell in zinc, in their cream, coral, terracotta or grey render with drawn
  windows, the Philosophicum's round windows and ivy, the Mensa's glass hall, the library's glass storey; the
  Innsteg-Aula in brick with tall windows; Nikolakloster's walls drawn again under its roof, LoD2's planes kept), after
  Commons photographs by Aconcagua (CC BY-SA 3.0), Gras-Ober (CC BY-SA 3.0), Kurt Seebauer (CC BY-SA 3.0), Konrad
  Lackerbeck (CC0), Tobias K. (CC0) and Mr Thinktank (CC BY 2.0), titles in the module;
  Mariahilf built by hand (`scripts/mariahilf.py`: the pilgrimage church on OSM's outline at LoD2's
  ridge, white with yellow pilasters and cornice, gabled at its front, its two towers' double copper onions; the
  covered Wallfahrtsstiege a walkable gallery along OSM's steps, treads rising with the hill under a grey roof, on
  through the monastery's ground floor to the forecourt, walked by the footpaths as an underpass is), after Commons
  photographs by Ricardalovesmonuments (CC BY-SA 4.0), Cmcmcm1 (CC BY-SA 4.0), Flocci Nivis (CC BY 4.0), Mattana
  (CC BY-SA 3.0) and Thomas Ledl (CC BY-SA 4.0), titles in the module; OSM's walls on the hill as stone
  curtain walls and the bastions' faces built sheer; the Poststeg footbridge over the station's tracks.
- **Labels and camera presets**: `scripts/landmarks.py` (`LABELS`, `EXTRA_LABELS`, `make_views`), plus named parks
  over 2.5 ha (`scripts/labels.py`).
- **Per-object overrides** (see below). Prefer fixing `building:colour`, `height`, `building:part`, `width` and
  `surface` in OSM itself where OSM is wrong; an override is for what OSM does not model.

## Per-object overrides (scripts/overrides/)

One JSON file per object, so that many agents can each refine one building or street (the `/verfeinern` skill,
`.agents/skills/verfeinern/SKILL.md`, linked from `.claude/skills/` for Claude Code) and their branches merge without conflicts:
`scripts/overrides/building/<way id>.json` (`r<id>.json` for a relation; an outline or a `building:part`) and
`scripts/overrides/street/<way id>.json` (a highway or railway way). A file says *what* to build as parameters, never voxels, so
it is rebuilt from the data on every build, in any region cover and on a larger map. The format, its keys and its
CLI are documented in `scripts/overrides.py`; the parts in `scripts/parts.py` (`uv run python scripts/parts.py`
lists them and their parameters).

- **Buildings**: wall and roof colour and material; `roof.shape` (`flat`, `gabled`, `hipped`, `pyramidal`, with
  `eaves`, `ridge` in metres over the footprint's median ground and `ridge_dir`), which rebuilds the roof surface
  (and the viewer's roof plane shading) from parameters; facade `zones` and a `crown` band; `windows` (real window
  openings on every straight edge: bay, rows); `parts`; a `label`. Applied in `voxelize.py`: the roof shape before
  the roof is rounded to voxels, zones, windows and parts on the finished building.
- **Parts** (`scripts/parts.py`): `helm` (a tower's pyramid, cone, needle, dome or onion with cross or ball),
  `dormer`, `chimney`, `bay_window` (oriel), `arcade` (arches cut into the ground floor). Placed `at` the centre,
  the highest column, an EPSG:25832 point or a fraction along and across the footprint, `repeat`ed by a step. A new
  part is a function and an entry in `PARTS`.
- **Streets**: `width`, `lanes`, `surface`, `layer` (set as the way's OSM tags when OSM is read, so the volume, the
  traffic and the lamps all see them; `layer` gives a bridge way a deck of its own beside another of the same layer at
  another level), `sidewalk` (paved strips left and right of the carriageway, with a kerb line),
  `trees` and `lamps` every so many metres along a side (added as OSM nodes, ids from 10^15: young trees where the
  surface model has no crown, lamps with their poles and light); a bridge way's `piers` (its spans), a through
  `truss` over one of those spans, and `bridge` (its structure, a suspension bridge's towers, its railing and colours).
- **Water** (`scripts/overrides/water/<way id>.json` or `r<relation id>.json`, a `natural=water` area): a `level` of
  its own (m a.s.l.; the polygon then leaves the river bodies whose median level the rest of the water takes), `walls`
  (the face colour of its banks, default concrete; its outline counts as a mapped wall; `false`: natural banks),
  `close` (a multipolygon whose outer ring the extract's bbox cut, closed off the map: the Inn's pool above the Ingling
  dam) and `gates` (`waterway=lock_gate` lines drawn from
  the lower water to a `top`, a walkway on top, concrete under an optional `sill`; the river water by a gate's outer
  side takes its stretch's level, not the DGM's interpolated median over the approach). The Kachlet lock's two chambers
  (one full, one empty, as on the survey day) are the example; their gate ways' geometry is in the file's `osm` basis.
- **Validation and staleness**: every build (`region_inputs.cut_osm`) validates all files (unknown keys, bad colours
  or materials, a file name that is not an id of the right kind: the build stops with the list) and warns when an
  object's OSM geometry changed since the override was written (its `osm` block holds hashes of geometry and tags,
  written by `overrides.py new`, refreshed by `overrides.py rebase`) or the object vanished. `uv run python
  scripts/overrides.py check` does the same by hand.
- **Rebuilds**: an override is in the key of the regions whose core lies within 128 m of its object
  (`region_inputs.OVERRIDE_REACH`), so editing one file rebuilds those regions only (one to four:
  `voxelize.py --status`), then the steps after them.
- Not covered (yet): changing a building's footprint or height outright (OSM's job: `height`, `building:part`),
  per-facade colours by compass side (zones run along the long axis), street furniture other than trees and lamps,
  a street's own height (kerbs are drawn flush: the ground is a height field).

**Looking at an object: `uv run python scripts/look.py building|street ID [--out DIR]`** draws the orthophoto, the
surface model and the LoD2 roofs round it with the OSM outline (`look.png`, 5 px per metre, a 10 m grid) and prints
what the parameters come from: its OSM tags, the heights over the ground (DOM20 percentiles, LoD2 eaves and ridge,
the ridge's bearing, the roof type), towers in the surface model with their width at every 2 m of height, the
roof's colour in the orthophoto. `overrides.py info` gives the object's place and its `?focus=` link.

## Viewer (web/)

three.js + Vite + TypeScript. The city is streamed in tiles (`web/public/data/tiles/{1,1f,2,4,8}/x_y.bin`): 128 × 128
cells of 1 m (buildings and ground; foliage in `1f`), 2, 4 or 8 m. `web/src/city.ts` picks each node's level by its
size on screen and a budget of triangles drawn (the detail setting), the nodes nearest the camera finest; the whole
map at 8 m is the least it draws, and within ~100 m of a camera near the ground nothing is coarser than 2 m.
Each node's file also brings what the shader reads per cell (the buildings, where the river is, foliage, the
window light on the street: `scripts/tile_fields.py`); the nodes shown hold pages of two array textures
(`web/src/fields.ts`), so no texture or array grows with the map. A 1 m node with sloped streets or bridge decks also
brings their caps, the corner heights of those columns' tops, which the mesher, the walkers, the car and the drone all
take as the one surface (`web/src/core/surface.ts`, docs/adr/0005-surface-caps.md); a node of any level with pitched
roofs brings their caps likewise (section `roof`), drawn as the roofs' slopes only (`web/src/roofs.ts`; the roofs
collide as voxels); everything else is its voxels. Tiles are meshed in workers; the traffic simulation (`web/src/sim/`) runs within ~350 m of each player; further out the page draws the road traffic as flow and the trains from their timetable itself.

```sh
cd web
pnpm check                                   # tsc
pnpm gates                                   # tsc + the fast headless checks (node tools/gates.mjs), see "Agent tools"
pnpm build                                   # static site in web/dist
node tools/shoot.mjs --shots city=view=city --out /tmp/shots   # headless screenshot (see "Agent tools")
node tools/where.mjs 25,1713                  # what lies at a ?cam=/HUD point (block built?, tile node, OSM names); or a name: where.mjs Tierheim
node tools/playtest.mjs start                # a host and two headless players driven by commands (the /playtest skill); `stop` ends it
```

### Two or more players

One machine hosts the world; every page that names it joins as a player of its own and sees the others on foot, their
cars and crafts. A page that cannot reach its host says so at the top and tries again every 3 s (no reload needed); back within 30 s it is the same player, in the same seat, with the same name (meanwhile the vehicle stands, hands off, and no one else gets the seat). Alone (the start menu's **Play alone**, or `?play`) the world runs in a Web Worker.

To host a game on a box of its own (a Pi, a server in the LAN), from the repository's root: `./voxel start` runs the
built page (port 8080) and the host (5300) in the background and prints the link to open (its start menu offers that
host first: the page is built for its port); `./voxel stop`, `status`,
`logs`, `restart` (after a pull), `run` (in the foreground). It needs node 22 and pnpm (or corepack); it installs the
packages and builds the page itself when the commit changed. By hand, for development:

```sh
cd web
pnpm install                                 # once: the host needs ws
tools/wt.sh serve                            # the host on port 5300, every interface; prints the URL to give pages
tools/wt.sh serve --port 5300 'seed=3' # the world's start as a page's URL would give it (?seed=, ?spawners=, ...)
tools/wt.sh serve 'active=600'               # the street life's radius round each player in m (default 350)
tools/wt.sh serve 'interest=1500'            # what each player is sent: the agents, crafts, bodies, events within m (default active + 150)
tools/wt.sh serve 'every=2'                  # every 2nd tick's snapshot: half the bytes, but drawn motion stops every few frames
tools/wt.sh vite 5231 lan                    # the page, reachable from the LAN (a phone)
```

Open `http://<machine>:5231/?server=ws://<machine>:5300` in each browser (a bare `?server` means this page's machine,
port 5300), or the page bare and the server's address in its start menu. Every player has living streets round them, however far apart. Each player gets every tick's snapshot of
what lies near them, two to a message: the crafts whole, the bodies, avatars and cars let go when they change (one at
rest once), the cars and people only when the page's reckoning of them drifts (never the trains: every page works out their timetable), edits as their ops; ~10-15 kB/s per player on the wire by the cathedral (deflated). Under WSL2 the LAN reaches the host only with mirrored networking
or a port forward.

The host keeps what players leave (craters, parked cars, crafts put down) only while it runs: a restart starts the
world afresh.

`web/tools/` holds the build's Node steps (`tris.mjs`, `lamps.mjs`, `bake-stands.mjs`), the agent checks below (the gates, `shoot.mjs`)
and the benches; `lib.mjs` (`imp`: a web/ module through vite's runner; `serveTiles`: the node files from disk to
`fetch`), `data-dir.mjs` and `real-city.mjs` are shared helpers, not tools. `web/checks/` holds the check harnesses the
tools run (synthetic worlds in `world.ts`, results as `check.ts` `Check`); it is type-checked with `src/` but not part of
the app: nothing in `src/` may import it (`tools/core-deps.mjs`).

No analytics: the page loads nothing beyond its own files and the Google font.

## URL parameters

Every query parameter the viewer reads (`web/src/main.ts`, `focus.ts`, `settings.ts`), in one place.

| Parameter | What |
|---|---|
| `view=` | a camera preset (above; default `overview`) |
| `cam=x,y,z,tx,ty,tz` | camera and target in the project grid's metres (above); Ctrl+C in the viewer copies one |
| `focus=bld:<id>`, `bld:r<id>`, `street:<id>` | frame one building or street (`focus.ts`); with `az=` (bearing, default 200), `el=` (degrees up), `fit=` (distance factor) |
| `crop=R`, `crop=x0,z0,x1,z1`, `crop=fit` | a tiny scene: only the tiles within R m / that box / round the `focus=` object ("Agent tools") |
| `date=M-D`, `hour=`, `weather=clear\|cloudy\|rain\|snow` | the day, the hour (decimal) and the weather; the viewer writes them back as they change |
| `ui=0` | no panels (for screenshots) |
| `look=d\|0` | the illustrated look (`web/src/look.ts`: ink outlines, soft warm light, the colours a little towards pastels) or the standard one; the menu's Graphics → Look, kept in the browser; it reloads the page (baked into the shaders) |
| `server=ws://host:port` | join the world of a network host (`tools/wt.sh serve`) instead of playing alone; bare `server`: this page's machine, port 5300. The world's start (`seed`, `date`, `hour`, `lifephys`) is then the host's; no start menu |
| `play` | alone, without the start menu (the tools, a shared link) |
| `seed=` | the street life's random seed (default: a new one each load) |
| `autores=1\|0` | measure resolution and detail once even under automation (`1`) or never (`0`; `autores.ts`) |
| `zombies=`, `horde=` | the zombies round each player: their rate (0 none, 1 the usual, up to 30) and the chance (0..1) a group is a horde of 8 to 14; asked of the world once joined, as the Debug sliders do |
| `lifephys=0` | no Rapier bodies for traffic cars near edits (they drive on over a hole; see Driving) |
| `lpnear=`, `lpmax=` | debug knobs of those bodies: the reach round an edit in m (default 60), the most bodies (default 60) |
| `res=`, `detail=`, `shadow=`, `ao=`, `bloom=`, `tilt=`, `refl=`, `grade=`, `lod=0\|1\|2\|4\|8`, `lodpx=`, `prepass=`, `occl=`, `dist=`, `taa=` | the graphics settings (the menu's Graphics), each described in `web/src/settings.ts`; the URL wins over what the visitor stored |

Page globals for the console and agent tools (none needed by the viewer): `window.__ready` (first frame drawn),
`__three` (camera, scene, renderer, daylight, `city()`, `setGfx` …: `main.ts`), `__streamer`, `__sim` (the world sim,
`sim/world-sim.ts`) and `__life` (its presentation; both read by `tools/shoot.mjs`).

## Agent tools (checking a change)

All run from `web/` with no GPU. `npm` is not on PATH: use `tools/wt.sh` (`setup` first in a git worktree; it
fast-forwards the branch to main where it can and links the main checkout's `node_modules`, data and the pipeline's
large inputs under `data/`: a region rebuilt there, `voxelize.py --only`, needs no copy, and what the build writes stays
in the worktree; `tools/wt.sh vite-own PORT` serves the worktree's own `web/public`, a
branch's rebuilt data). Each tool's header says what it checks and its options.

**Gates: `node tools/gates.mjs`** (`tools/wt.sh gates`). tsc and the headless checks in parallel, a PASS / FAIL table,
exit code 1 on a failure. A gate that failed runs once more at the end, alone, and fails only if it fails then too
(`PASS (retried alone)`: a timing budget missed under the others' load). Each gate names the files it guards (`paths` in `GATES`); `--changed [REF]` runs only the
gates whose paths match what changed since REF (default `main`, from the merge-base; uncommitted and untracked files
too) and says which gate ran for which file; `--since REF` the same for the commits `REF..HEAD` alone (`--since
ORIG_HEAD` after a merge); tsc always runs, a change to a `CORE` file (`src/core/`,
`sim/contract/`, the tools' shared files, package.json, tsconfig) runs them all. Before a merge `--changed`; the
whole fast set after a series of merges. `--list` shows every gate, its set, what it guards and its paths, and checks
that every file of `src/` and `tools/` is in a gate's paths or in `UNGATED` (the gate `gate-coverage`: a new package
needs a gate or a line there); name gates to run only those; `--full` adds the slow ones; `--golden FILE` adds the
mesher's byte comparison (record it before the change with `node tools/mesh-golden.mjs write FILE`); `-v` prints
every gate's output. The gate `load` times the network host (one player firing alone, then 16 players by the cathedral, ~50 s, up to three runs):
it runs after the others, alone; a machine busy with other work can still fail it. The gate `knip` fails on an unused file, export or dependency; a module only a tool loads by name
(`imp('src/...')`, real-city's `load('...')`) is an entry through `web/knip.config.js`, a name loaded any other way
goes in its `ignore`. The pipeline's quick gates:
`scripts/check.sh` (`--fixture` adds `check.py verify` on the fixture map, minutes; some verify failures exist on main,
so compare against main).

Gotcha: building ids are 16-bit end to end: the map's stay below 60000
(`scripts/zones.py` fails there), 60000-65535 are reserved for players' builds.

Not gates: `remesh-bench`, `mesh-profile`, `life-phys`, `life-phys-scan` (where the traffic's paths leave no room for a
car), `rapier-car-bench`, `judder` (the followed vehicle's judder under emulated frame pacing). `rapier-car.mjs
--real`, `--road`, `--roads` drive the car in the real city (the benchmark for its feel on real ramps).

**Tiny scene: `?crop=R`** (or `?crop=x0,z0,x1,z1` in metres) loads only the tiles within R m of the camera's first
target. With `cam=` it frames any spot; Ctrl+C in the viewer copies a `?cam=` link of the spot under the mouse.

**Screenshots: `node tools/shoot.mjs`**. Builds `dist`, serves it on port 5194 (`--port`; never 5173, the owner's dev
server), shoots in headless Chrome with motion held still and a fixed date, hour and weather, so two runs of the same
code differ by < 0.02 % of pixels.

```sh
node tools/shoot.mjs --set quick --out /tmp/…/ref                         # before the change
node tools/shoot.mjs --set quick --out /tmp/…/new --compare /tmp/…/ref    # after: table + diff images
node tools/shoot.mjs --shots 'mine=cam=1600,40,700,1650,20,720&hour=20' --crop 128 --out …   # ad hoc: name=query
```

`--list` shows the named shots and sets. Compare only sets taken with the same `--gl` and `--size` (the two renderers
differ by up to ~9 % of pixels on glazing). `DIR/shots.json` has each shot's times and console errors (look there
first). A whole-city shot takes 33-77 s, a `crop=192` shot ~15 s.

**One object: `?focus=bld:<id>` / `?focus=street:<id>`** frames that building or street (`&az=`, `&el=`, `&fit=`,
`&crop=fit`). `node tools/shoot.mjs --focus bld:<id> --out DIR` shoots it from four sides, from above and at night.

**How a quarter's streets drive: `node tools/street-drive.mjs X,Z,R`** (map cells) drives the Rapier car along every
traffic road within R m, end to end at 40 km/h or the road's speed, and reports the vertical jolts (p99, p99.9, samples
over 4 m/s²), pitch and roll jitter, step wedges and wall hits. `--routes DIR` takes the routes from another build's
`traffic.json` (the same lanes before and after a change to the ground); `--json FILE` for a per-road comparison.

## FPV Acro prototype

Start the viewer with `cd web && pnpm dev`. Choose an orbit view near where you want to start, then click
**FPV Acro** among the menu's **Vehicles**. On Windows with a controller connected, use the Windows browser and move a stick
or press a controller button so its axes appear under **Controller setup**.

1. Use **Learn axes** and follow the four stick prompts, or select and invert each axis by hand. Standard gamepads start
   with a Mode 2 layout. The live values should show positive right roll, forward pitch and right yaw.
2. Use **Calibrate range** to sample both ends of each channel. Leave the attitude sticks centred and lower throttle
   before finishing. The browser saves the profile for this device on this site.
3. Lower throttle fully and click **Arm controller**. The drone starts in the air. Around 39% throttle holds altitude
   when level. Centred attitude sticks hold the current orientation. Set camera tilt before arming.

**T** resets to the launch point, **Enter** arms the last input source again and **Esc** opens the menu (its **Back to orbit mode** returns to the map). The keyboard
option uses W/S for pitch, Z/V for roll (Y/V on a German keyboard), A/D for yaw and R/F to raise or cut throttle. It starts at hover throttle.

The flight uses independent 1 m collision data for terrain, structures and trees across the whole 9,344 × 3,456 m model.
A swept drone volume catches thin voxels even at speed. Hard impacts deflect and spin the drone briefly while it
stays armed. The drone can settle on the ground and take off again with throttle. The flight waits if a collision tile
is still loading. Moving traffic and seasonal leaf visibility are visual effects in this spike.
Roof and wall collisions follow the source voxels, including where a rendered roof or facade is smoothed.

## Driving

The menu's **Vehicles** shows every vehicle as a tile, grouped Road, Water and Air. A road tile takes the car you're
following, or a nearby one, and makes it that vehicle: car, city car, coupé, classic RWD, police estate, electric sport
sedan, fire engine, tractor, Ape, van, pickup, off-roader, bus, motorbike or camper van (`web/src/sim/vehicles.ts`).
W/S (or the up/down arrows) accelerate, brake and reverse. A/D or the left/right arrows steer. Space applies the handbrake and
loosens lateral grip. A standard gamepad uses the left stick, RT/LT, and the bottom face button. **Park car** leaves
the same car where you stop, T puts it back on the road, and the menu's **Back to orbit mode** (**Esc**) takes you back to the map. The city car turns tighter at parking speed. The classic RWD can slide in a turn under throttle.
The off-roader has more clearance over dirt ridges and more body roll in turns. In the police estate and the fire engine, **B** (or the
touch button above the handbrake) switches the blue lights and siren together. Nearby players see and hear them. They
switch off when you leave the wheel. **G** sounds the horn, which draws the zombies within ~80 m. The electric sport sedan accelerates quickly. Letting go of the accelerator
slows it and recovers some charge, shown beside its speed. The fire engine has a separate roof seat for the water
cannon. Board as a passenger or switch to it with **C**. Use the existing gunner controls to aim and spray while
someone else drives. The tractor is a single-seater that can crawl up unpaved slopes. The Ape has a single seat and an open
bed, and a fast, tight turn can lift its inside rear wheel.

The car is a rigid body on four ray-cast wheels with suspension (Rapier, `web/src/physics/rapier/`: `life-phys.ts`,
`car.ts`), over colliders built from the same 1 m voxel data near the car (`terrain.ts`), including bridge decks;
sloped streets and decks are the caps the viewer draws (one surface for everybody), steps up to ~1 m that are not
capped (terraces, platforms, low walls) get an invisible ramp. Traffic cars and buses near it are solid; hit one at more than ~15 km/h (between the
two) and it is knocked out of the traffic, tumbles and stays where it comes to rest. The player and nearby traffic
bodies use the same Rapier world and voxel colliders. People walking or cycling that
the car runs into are shoved away along the hit and tip over flat (a short scripted fall of the street life's figure,
no physics: `view/life.ts`), and lie there until the car is ~35 m away. The traffic recognises the player vehicle in its
spatial checks. It can jump, flip and land on its roof, where it stays (park it, take
another). Driving into the river ends in a splash and a restart a little way back; a landing from ~8 m is a crash
(no control for a moment). The motorbike turns on a ~2.7 m circle at walking pace and leans up to ~45° at speed
(a fast corner wants slowing down), out-accelerates the cars except the coupé, and stops from 50 km/h in ~8 m
(`tools/vehicles.mjs` `bike_turn`). On the motorbike the rider comes off only when a hit costs ~8 m/s along its heading (head
on into a wall from ~30 km/h) or something moving shoves it as hard, not on a glancing scrape, and the note says why
(`player-car.ts`, `tools/vehicles.mjs` `bike_wall`, `bike_scrape`). Rapier (`@dimforge/rapier3d-compat`, Apache-2.0, ~1.7 MB gzip) is loaded by the host
in the background at its start (in the sim's Web Worker); the wheel
asked for before that is refused as loading and `drive.ts` asks again. Rapier is the only car physics. The mode's
panel and input are `web/src/nav/drive.ts`; it sends the local player's commands to the world sim
(`web/src/sim/world-sim.ts`, which ticks on its own clock in a Web Worker). The shared road world resolves player commands and contacts, and
`physics/rapier/player-car.ts` handles crash recovery and saves the recent safe poses. The same code runs headless
in `tools/rapier-car.mjs` (`drive_*`).

The traffic takes some of its cars from the same catalog, by the car's id (no random number drawn): about 1 in 14 a
coupé, 1 in 12 a van, 1 in 16 a pickup, 1 in 20 a motorbike, 1 in 56 a camper van. A traffic car within 60 m of an
edited box (at most 60) becomes a Rapier body chasing its path (`physics/rapier/life-phys.ts`); one that drives into
a dug hole is a wreck and stays as a collider. A body that loses its path (3 m across, 10 m along, rolled over, water)
is a wreck within 12 m of an edit, else it is blended back onto the path over 0.6–2 s. With nothing edited there are
no bodies and no Rapier step.

## Airship

Choose **Airship** in the vehicle menu to start at a clear spot near the view. It uses the helicopter's controls
for slow flight and hovering. The pilot flies while a second player aims and fires the grenade launcher from the
right-side mount. The gondola also has a rear passenger seat.

## Boat

Choose **Boat** among the menu's **Vehicles** (from the map view) to put a speedboat in on the river nearest the view, facing
downstream. W/S (or the arrows) throttle and reverse, A/D steer, Space drifts, T puts it back on open water, Esc
opens the menu (Back to orbit mode exits); touch and gamepad as the car. Up to ~67 km/h; shores, quay walls and bridge piers stop it, it passes under
the bridges. The motion is `web/src/sim/craft/boat-motion.ts` (no DOM, fixed step), checked headless by `tools/boat.mjs`;
the mode is `nav/boat.ts`. The river boats (`view/boats.ts`) neither collide with nor avoid it.

Choose **Jet ski** in the same menu for one rider. It uses the boat controls, accelerates to about 76 km/h, and
leans into much tighter turns. Its bow lifts when you accelerate.

## Plane

Choose **Plane** among the menu's **Vehicles** (from the map view) to fly a small floatplane from where the camera is, or **Plane on
the river** to start afloat on the river nearest the view. A/D turn (it banks by itself and levels when let go), W/S
nose down/up (flight convention; "Invert pitch" under the status at the top left swaps, on a desktop), Space or R throttle up, Shift or F down (held,
stepless 0–100 %), T back to the last safe point, Esc opens the menu (Back to orbit mode exits). Touch: the left thumb is the
stick, the throttle a slider on the right. Gamepad (standard): left stick, RT/LT or the right stick's Y
for the throttle. Speed is energy: up to ~245 km/h level at full throttle, climbing costs speed, below ~86 km/h it
stalls and sinks. Touch the water slowly (≤ 130 km/h, sinking ≤ 3 m/s, wings near level) to float and taxi; past
~97 km/h with the stick pulled it takes off. Land, roofs and fast or steep water are a crash: the wreck lies where it
came down and you are on foot beside it (T puts only a flying plane back, at a safe pose ~3 s earlier). The flight is `web/src/sim/craft/plane-flight.ts` (no DOM, fixed step, all numbers in `PLANE`), checked by
`tools/plane.mjs`; the mode is `nav/plane.ts`.

**Gyroplane** starts on a clear strip of ground near the view. It seats a pilot and a passenger in tandem.
Use the same flight controls. On the ground, raise the throttle and pull the nose up after rolling. Lower the nose
while rolling after touchdown to brake. The main rotor spins with forward speed, while the rear propeller provides thrust.

**Jet** in the same panel: a small aerobatic trainer, started in the air only (it needs no runway and cannot land).
The same keys, but A/D roll (200°/s; let go and the bank holds, within ~35° of level the wings level themselves) and
W/S pitch about the wings (hold S for a loop); let go and it holds its path, so a turn is bank and pull. ~450 km/h
level at full throttle (the last 15 % of the lever drawn as the afterburner), ~630 in a dive, up to 7 g; hard pulls
bleed speed, below ~166 km/h it stalls. Any water is a splash. Its numbers are `JET` in `plane-flight.ts` (the same
core as the floatplane's, `AEROBATIC` flight law), the model `web/src/view/crafts/jet/`.

## Paraglider, hovercraft and helicopter

- **X** opens a paraglider (or the button that says so): in the air on foot (a jump, a fall, while the grappling
  hook reels you: the line is let go) it opens over you, flying on with the speed you had. Getting out (**E**) of a
  helicopter, plane or jet high in the air, as pilot or passenger, leaves you under one; the empty aircraft flies on
  unpiloted. Where none opens (too low, a wall or roof in its way, the drone) you are beside the vehicle at its
  height, falling from there. Under it E folds it away: you fall, and X opens it again.
  Steer with A/D, W is the speed bar, S brakes (flare before touching down). Hands up it glides about 8:1 at 40 km/h.
  Land on dry ground to continue on foot.
- Choose **Hovercraft** among the menu's **Vehicles** to start near the view on land or water. W thrust, S brakes then backs,
  A/D steer. It keeps its momentum and drifts through turns; approach low banks and ramps to cross between land and water.
- Choose **Helicopter** among the menu's **Vehicles** to start on clear land near the view. Space climbs, Shift descends,
  W/S tilt the nose to fly forward and back, A/D turn and Z/V (Y/V on a German keyboard) slide sideways. It gathers speed over a few seconds
  (up to 160 km/h) and settles into a hover when the stick is let go; on its skids it stays put until Space lifts it.

The left touch or gamepad stick steers and controls forward/back motion. On the helicopter, the right touch or
gamepad stick climbs and descends (up/down) and slides sideways; the gamepad triggers climb and descend too.
Their motion laws and numbers are `CRAFT` in `web/src/sim/craft/craft-motion.ts`, the models (at the walker's and the
cars' scale) one package per craft in `web/src/view/crafts/<type>/`. **Esc**, then **Back to orbit mode**, returns to the map.

## Walking

Choose **Walk here** in the menu to start on foot, in first person, at the current view or beside the vehicle you're
following. W/S walk, A/D step sideways, the left/right arrows turn, Shift runs and Space jumps (in the air you keep the speed you took off with and only steer: Shift does nothing there);
the mouse looks around (a click takes it back after a tab switch). On touch screens the left thumb walks, the right
thumb looks. Wheel and pinch zoom in orbit mode only. **Esc** releases the mouse and opens the menu; its **Back to orbit mode** returns to the map. Cars, train coaches, other players
on foot and the crafts standing about (hovercraft, helicopter, boat) are solid: you walk round them, and a car driven
into you shoves you along. The crowd is not: you pass through people.

Walk up to a car or a craft standing about and press **E** (or the button) to get in; a car may be moving,
however fast (it keeps its speed). E is the one key for what is within reach: it or the button gets out again onto
foot beside it, in anything. Beside a
car or craft another player drives or flies the prompt is **ride along**: a free seat (a hovercraft has 20, a
helicopter 3, a car up to 3, a bus 30) where the driver's or pilot's steering carries you. Drag looks around,
**V** (on a touch screen the eye button) swaps the chase view and the seat's, **E** gets out beside it. If the pilot gets out you stay aboard (the
craft comes to rest; anyone may take the controls); if the craft is taken away you are put on foot where it was.
Players in orbit mode cannot board.

On foot a player carries three slots: **1** a primary weapon (machine gun, grenade launcher, revolver, pump shotgun,
crossbow or sniper rifle), **2** a close weapon (katana, crowbar, bat or fire axe; bare fists when there is none) and **3** a utility
(the flare gun: a flare that burns where it lands; the fuel can: poured into the vehicle in front of you, a share of a
tank a pour). The wheel cycles through the slots that hold something. A new player has bare hands and finds the rest
lying along the footways: walking over it takes what is of use (a weapon for an empty slot, rounds for a weapon held,
bandages); a weapon whose slot holds another is offered, **E** swaps them (if it is nearer than a vehicle to get into). The host's `?loot=` sets how much lies
about (1 the usual, 0 none). The orbit menu's Debug, Try a weapon, puts one in its slot, its rounds without end. Every weapon that fires has a magazine and the rounds
carried besides: an empty magazine reloads on its own from them, **R** reloads before. The slots at the bottom show
the rounds in the magazine and those carried. **B** puts on a bandage (when carried and hurt): standing still for 3 s
gives 40 health back; walking off or a hit undoes it, the bandage kept. **C** (or Ctrl held; on a touch screen ⤓ over
Jump) crouches: slower, and the zombies see you only within 22 m and lose you sooner. A zombie's blow that leaves you
under half your health injures you: you run slower until a bandage is done. At 0 you are down for 30 s (in a vehicle, put out
beside it first: on the ground under it from one in the air, swimming in water): you crawl, and get up at full health
when the time is over. Another player beside you holding **E** (the button, held, on a touch
screen) for 3 s brings you back sooner, at 25. **Back to orbit mode** takes you out of the
world, also while down: nothing there harms you any more, and Walk here puts you back on foot at full health, your
weapons and rounds kept. On a touch screen ↻ reloads and ✚ puts on a
bandage beside Jump while they would do something; a weapon to take is the button that also gets in.

Zombies (Debug: their rate and horde chance; `?zombies=`) come round each player on the footways out of sight and go
when far. Walkers shamble, sprinters run, screamers wake those near, brutes take a lot, bombers burst near you, climbers
come up walls. Each draws its blow back before it lands (its arms up, a bomber glowing): step away and it misses. A
close weapon is drawn back too before its blow lands, knocks a zombie back and cancels its blow; a car at speed runs
them over. Shots are heard far, a blow a few metres; they are drawn as red dots on the maps. With no player in sight a
zombie goes for the passers-by and a spawner's guards near it: people run from a zombie a few metres off, and two blows
fell one. A passer-by is hurt by shots and blasts too, and runs. Taking a motorbike out of the traffic puts its rider
off on the footway beside it, running.
The katana sweeps enemies ahead at normal pace. Sprint toward a target to make a faster forward strike.
The pump shotgun fires a spread of pellets that loses much of its effect at distance. The foregrip cycles after each shot.
The crossbow fires a quiet bolt with a visible curved flight. Aim ahead of moving targets.
The sniper rifle's right button steps its scope through 4x and 8x and back. Its bullet falls over its flight (about
0.7 m at 150 m): hold over at range. A head hit fells anyone on foot, a body needs two.
The left button attacks (held: the MG about 10 shots a second, the launcher one grenade each 1.5 s),
**Q** fires the grappling hook at what you look at (up to 80 m: you
are reeled there; a vehicle, moving or not, holds it too and you are put on its roof, riding along; at nothing the
line flies out and comes back; again at the sky or jump to let go; under the paraglider the same). On a touch screen the right thumb fires: a tap is one shot, held still it fires on
(and may then drag to sweep), a drag only looks, at a mounted gun as on foot; a tap on the weapon name at the bottom takes the next slot and the buttons over
the thumbs fire the grappling hook (under the paraglider too). At a wheel or in a plane the menu's Back to a safe spot is **T**. In an aircraft the pilot's view stays behind it: the mouse
does not turn it. A tap on the left half picks whom to follow. The host decides each shot and each
grenade's flight from your eyes as it has them; the others nearby see the gun in your hand, the flash, tracer and
sparks, the grenade's arc and its blast. A grenade blows a crater of about 3 m into whatever it hits, the same for
every player (also one who joins later) and kept until the host restarts.

## Known limits

- Windows are procedural, generated in the shader from floor height and material, not real window positions.
- The surface model is matched from aerial images: it is noisier than LiDAR on roofs and stands a metre or two over
  open water (cleared in `voxelize.py`).
- Only the Dom, the two fortresses and the Poststeg have hand-made detail; the Rathaus tower and the other churches
  are as the data gives them, the bridges as their tags and a few overrides describe them.
- Lit windows at night follow Warsaw's statistics (`windows.json`, see above), and the night lighting (street lights,
  floodlit landmarks) is placed by rule, not from a lighting survey.
- Boats are simulated: berths and the excursion loop come from OSM, but the season's ship numbers, the timetable and
  the high-water stop are rules of thumb (`web/src/view/boats.ts`), not real schedules.
- Trees come from OSM only (no municipal tree register is merged), so most crowns have no species and follow the
  median calendar.
- Parked cars are frozen from the survey flight; moving traffic is simulated, not real.
