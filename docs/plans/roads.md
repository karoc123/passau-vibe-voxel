# Roads: open spots on the carriageways

Places where a car cannot drive the drawn carriageway, left after the general pipeline fixes. Coordinates are voxel
x (column), z (row) as `?cam=` uses them. Fix generally where possible; prefer correcting OpenStreetMap itself, else an
override in `scripts/overrides/`. A fixed spot gets a patch in `scripts/fixtures/road-defects.json` so it cannot come
back unnoticed, and its row goes.

## Spots

| voxel (x, z) | where | what |
|---|---|---|
| 2333-2358, 1420-1442 | roads 1359/1360, way 73518484 | a building (LoD2/ALKIS) spans the carriageway for 30 m; no passage or tunnel mapped |
| 8559-8581, 2707-2710 | Bräugasse, way 7864013 | a lane narrower than a car between house walls: 5 m in the wall |
| 6890-6900, 619-681 | Triftsperrstraße, way 122276595 | the edge drops 2.3 m under a car's right wheels for 35 m (narrow road on an embankment) |
| 6367, 2520 | Schulstraße westbound, road 1342 | the street kinks 43° at a building corner; the follower cuts the kink and stops (the lane itself is clear: a follower error) |
| 803, 116 | road 2510, way 693917949 | the path's end at a junction 2.5 m over the drawn surface |
| 3316, 3183 | Steffelmühlweg, way 163930982 | path over a hole at a small bridge's deck (7 m) |
| 1686, -887 | Fritz-Abelein-Brücke, way 9666821 | no deck over the water: deck 1.1 m over it, under the deck rule's 2 m |
| 1072, -1840 | Triftsperre, way 27663957 | no deck: a walkway on a weir 0.7 m over the water |
| -2212, 364 | path 163931217 | no deck: the surface model 6 m under the terrain model there |
| -2295, 396 | path 1113369109 | 3 m gap over water, cause unknown |
| 1998, 681 | building passage (owner, 2026-11-23) | house built solid where a way runs through; check `tunnel=building_passage` / `covered=yes` in OSM and whether `clearance.py` reads it |
| 2613, 477 | Anton-Niederleuthner-Brücke's end, way 8027919, footway 853342668 | no `bridge` tag, 6 m over the Ilz, so left on water |
| -3841, -682 | passages under the B 8 (way 73518491) and the railway (73518482) | mapped shorter than road and tracks are wide; steps 73518490/89 start inside them |
| -2009, 1078 | B 12 bridge over the Rottalbahn, way 34755059 | 25 m long; the deck is wider than three lanes |
| -1282, 1156 | Stelzhamerstraße tunnel, way 8022045 | blocked: the railway embankment over it is high only in its middle third (tracks 27355998, 593528918 0–1 m over the floor) |
| 1285, 993 | rail tunnels 24153461, 101216178 under the ZOB | north portal blocked for 3 m by building 96488064's walls carried into the trench |

The B 8 over the Baderbachl mouth (way 73317832) is carried as a culvert; a `bridge=culvert` tag in OSM is still right.

Dents the sag lift does not take (no rim on carriageway the terrain model agrees with): 131 stretches, mostly 1–6
cells. The larger ones: service 28093589 (1416, 929; 39 cells, 4 m), service 296695191 (-3250, -87; 30 cells, 6 m),
Industriestraße 125812800 (-4775, -1267; 20 cells), Innstraße 98905800 (1266, 1300; 14 cells), Hennebergerstraße
73317824 (-3257, -27; 13 cells).

## How the main roads drive

`web/tools/road-drive.mjs` (gate `road-drive`, budgets in the tool) drives the main roads at their speed and lists
bumps, edges under a wheel, a carriageway tilted 10 % or more to a side, grades over 12 % and curves over 0.5 g, worst
first; `--near X,Z,R` for a cut-out,
`--trace X,Z` for the wheels at a spot. On the committed map (rebuilt with the caps over holes, verges and
slabs, 2026-11-27; before it): bumps 69 spots (93), edges 76 (113), steep 99 (100), tight 296 (296); the body's
vertical acceleration p99 1.85 m/s^2 (1.97), p99.9 4.98 (6.19). What the caps cannot take (a cap stays within 60/64 m of its voxel), by cause, the voxels' to fix in
`voxelize.py`:

- A deck's end metres off the road: 6368, 4945 (way 96354683, 4 m up onto the deck in 5 m); 3515, 4012 (way
  1110709995, a 9 m hump over 15 m: the column solid up to a deck over the road).
- Pits: single carriageway cells a metre or more under the terrain model (6016, 2786, way 1498612191: 0.4 m at
  58 km/h), and the carriageway's edge at a drop where its last cells were lowered (6080, 2805).
- An asphalt voxel standing on the ground (grnd a metre under the drawn top, so no cap): under the B 85 bridge at
  5146, 2488 (way 96131678, 0.5 m), 111 such columns in the B 85 fixture.
- Tight: kinked polylines on fast roads (the A 3, way 8017122 at 86 km/h: 15-20 degree kinks every 10 m round
  874, 1117); smoothing the ways' lines before they are drawn, or the speeds there, is the fix. Steep: real grades
  (way 136322280 at 7368, 2258, 24 %).

## Waiting for a rebuild

The committed tiles are from before the ground passes `under_deck` and `grade` (`scripts/ground.py`) and the passages'
shared floor at a joint (`scripts/tunnels.py`): every region is stale. Measured on the fixtures built with them
(before -> after): neighbouring carriageway cells a metre or more apart, haissengasse 4.4 % -> 2.4 %, altstadt 4.7 % ->
2.6 %; tilt, haissengasse 17 spots, 220 m -> 8, 44 m, altstadt 19, 212 m -> 17, 189 m (committed map: 485 spots,
8154 m of 171 km); the body's acceleration p99.9, 2.82 -> 2.60 and 2.61 -> 2.16 m/s^2; edges, haissengasse 2 spots,
4 m -> 3, 12 m (way 38928987 at 52-103, 660), altstadt 3, 7 m -> 2, 5 m. After the rebuild: lower the budgets in
`road-drive.mjs` to the new counts, measure the dents and pits listed above again (the grade's median takes single
cells), and look at the two spots of the owner's feedback (627, 550 and 1257, 627).

Left by the grade: a drawn width hanging more than 3 m over a wall (the B 85 at 714, 519: asphalt at the wall's foot),
and the tilt of a road across a hillside where the terrain falls less than a metre over its width -- the caps still
take the terrain model there. Giving them the line's profile as their source took altstadt's tilt to 116 m but its
edges to 39 m (a cell at the road's edge a metre off its verge becomes a node relaxed from the voxels' tops,
`caps.py`): the caps need the made carriageway as a surface of its own first.

In snow the old town's sett streets still take the pavements' cover (patches, snow in the joints first): the page
knows a carriageway by its surface (asphalt, a road's setts, markings), and setts are the squares' too (`FRAGEN.md`).

## The lane scan

`web/tools/life-phys-scan.mjs --lanes --dump FILE` samples every metre of every lane's path as the traffic drives it,
at three points across a car's footprint, against the drawn surface (a cap as drawn, at most 1.2 m over the path).
Flags: body (solid under 1.8 m over the surface, or in a wall), step (0.6 m or more along or across), hole (1.5 m or
more under the path). `uv run python scripts/clearance.py FILE` sorts the dump into classes; for a fixture, build it
with `check.py build --fixture F`, scan with `VOXEL_DATA=data/check/<name>/base/web/public/data` and run
`clearance.py --data` inside the workspace.

Map after the general fixes (lanes moved onto the drawn carriageway, one cap surface per carriageway, crowns 3 m
clear): 995 m flagged on 382 km of lanes (0.26 %), before the full rebuild: leaves 569 m (expected to go with the
rebuild), buildings 94, holes 84, steps 190, trunks 41, stone 16. Re-measure on current data before working from
these numbers.
