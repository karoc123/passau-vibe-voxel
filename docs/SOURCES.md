# Sources, licences and credits

| Source | Licence | Used for |
|---|---|---|
| **DOM20**, digital surface model, 0.2 m ([Bayerische Vermessungsverwaltung](https://www.geodaten.bayern.de)) | CC BY 4.0 | Building heights where LoD2 has no roof, tree crowns, bridge decks |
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

## Photographs the hand-built places follow

Wikimedia Commons photographs, each module naming the titles it used (none of them is shipped; they were looked at):

- Hals weir (`scripts/dams.py`): Gras-Ober (CC BY-SA 3.0), Donald Judge (CC BY 2.0), Mattes (CC BY 3.0 de); the
  weir after the Stadt Passau's published permit plans.
- Passau Hbf, ZOB, Schanzl (`scripts/station.py`): Renardo la vulpo (CC BY-SA 4.0), High Contrast (CC BY 3.0 de),
  Simon Legner (CC BY-SA 4.0), Aconcagua (CC BY-SA 3.0), -wuppertaler (CC BY 4.0).
- University campus (`scripts/campus.py`): Aconcagua (CC BY-SA 3.0), Gras-Ober (CC BY-SA 3.0), Kurt Seebauer
  (CC BY-SA 3.0), Konrad Lackerbeck (CC0), Tobias K. (CC0), Mr Thinktank (CC BY 2.0).
- Mariahilf (`scripts/mariahilf.py`): Ricardalovesmonuments (CC BY-SA 4.0), Cmcmcm1 (CC BY-SA 4.0), Flocci Nivis
  (CC BY 4.0), Mattana (CC BY-SA 3.0), Thomas Ledl (CC BY-SA 4.0).
- St. Paul (`scripts/stpaul.py`): High Contrast (CC BY 3.0 de), Andreas Praefcke (CC BY 3.0), Rosa-Maria Rinkl
  (CC BY-SA 4.0), Aconcagua (CC BY-SA 3.0), Flocci Nivis (CC BY 4.0).
- St. Michael (`scripts/michael.py`): Liberaler Humanist (CC BY-SA 3.0), Flocci Nivis (CC BY 4.0), Dguendel
  (CC BY 3.0), Aconcagua (CC BY-SA 3.0), Cmcmcm1 (CC BY-SA 4.0), Rosa-Maria Rinkl (CC BY-SA 4.0).
- Altes Rathaus tower (`scripts/rathaus.py`): Radler59 (CC BY-SA 4.0), Andreas Praefcke (CC BY 3.0), Tsungam
  (CC BY-SA 4.0), Aisano (CC BY-SA 4.0), Lothar Mueller (CC BY-SA 4.0).
- St. Bartholomäus in the Ilzstadt (`scripts/bartholomaeus.py`): MoatlNdb (CC BY 3.0), Cmcmcm1 (CC BY-SA 4.0),
  Dguendel (CC BY 3.0), Aisano (CC BY-SA 3.0).
- Kloster Niedernburg and its Heilig-Kreuz-Kirche (`scripts/niedernburg.py`): Dguendel (CC BY 3.0), H.Helmlechner
  (CC BY-SA 4.0), Flocci Nivis (CC BY 4.0).
- Veste Oberhaus and Niederhaus (`scripts/veste.py`): Carsten Steger (CC BY-SA 4.0), Dguendel (CC BY 3.0), Flocci
  Nivis (CC BY 4.0), Gras-Ober (CC BY-SA 3.0), H.Helmlechner (CC BY-SA 4.0), High Contrast (CC BY 3.0 de), Jojoo64
  (CC BY-SA 4.0), Radler59 (CC BY-SA 4.0), Rolf Kranz (CC BY-SA 4.0), Rosa-Maria Rinkl (CC BY-SA 4.0), Willi
  Heidelbach (CC BY-SA 3.0).

## Code and dependencies

Derived from [warsaw-vibe-voxel](https://github.com/stared/warsaw-vibe-voxel) by Piotr Migdał (MIT, `LICENSE`).
Python (`pyproject.toml`, `uv.lock`): numpy, scipy, rasterio, affine, shapely, webcolors (BSD-3-Clause), pyproj (MIT),
pillow (MIT-CMU), laspy (BSD-2-Clause) with lazrs (MIT / Apache-2.0); osmium (BSD-2-Clause) only for
`fetch_osm.sh`, added there by `uv run --with`. The viewer's: `web/package.json`; Rapier
(`@dimforge/rapier3d-compat`, Apache-2.0) is the car and body physics.
