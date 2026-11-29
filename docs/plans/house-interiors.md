# Blown-open houses show plain blocks inside (plan)

Owner's request: a house hit by the launcher shows its facade, windows and all, on the faces inside the hole; it
should show simple blocks. (b), nice to have: parts no longer held up fall.

## Why it looks like the outside today

The pipeline fills a building solid, every column the facade's palette entry from the ground to the roof voxels
(Altstadt: `TENEMENT>ROOF`, `CLASSIC>ROOF`, `WALL>ROOF` in 97-100 % of the building columns). The windows are not
data: the fragment shader paints them on every upright face of a wall material, by place and building id. A crater
uncovers voxels of the same entry, so they get the same paint. An interior look exists already (material INTERIOR:
no windows, no weather, no street light, the sky's light damped) but no voxel or face uses it.

## (a) The mesher marks the faces a crater uncovered

A face is *uncovered* when the cell before it is air now and was solid in the node's file. The mesher gives such a
face the interior entry of its voxel's material instead of the voxel's own; nothing else changes.

- Only edited nodes are touched (the sectioned jobs, the base's cover in the foliage job too). The job gets the
  file's columns beside the edited ones (from the worker's memo of the node; without it read from the file's URL,
  1.4-2 ms from the HTTP cache) and looks the cell up in the file's runs, only for free faces.
- The interior entries are the viewer's: a few appended to the palette texture after the build's (walls: plaster
  or brick, a little darker; roof voxels: timber; ground keeps its own), and a table material -> interior entry
  beside the other palette flags. They never enter a column, an op, the node files or `palette.json`.
- No shader change, no varying, no attribute: the palette id already rides per face. Faces drop their wall-top
  code (it only cuts windows).
- Host and clients: nothing to keep in step. It is drawing only; every page derives it from its own files and the
  ops it is sent anyway, a late joiner and a node dropped back to its files included. No bytes on the wire.

Measured with a throw-away switch in the mesher (20 Altstadt nodes round 63_21, craters r 3 m at facades, machine
loaded): a crater uncovers 83 unit faces (max 140) of ~2400 free faces in the 7 sections meshed again; the sectioned
job 12.8 ms plain, 11.8 marked (no difference beyond noise); quads 2320 -> 2319. Thirty craters into one front, node
meshed whole: 16 023 -> 16 012 quads (the craters themselves: +5 % over the unedited 15 210), 825 uncovered faces.
Memory: the file's runs per edited node in its worker, ~0.3 MB, 8 nodes kept. Fragments get cheaper (no window
pattern on them).

Steps: 1. the table and the entries; the mesher's lookup behind the columns of the file; the stream hands them
over. 2. section-check also with marking (sections = whole node), and asserts on a carved house: a face into the
hole carries an interior entry, the facade's faces beside the hole their own; mesh-golden stays byte for byte
(unedited nodes have no file columns to compare). 3. The owner looks at it on desktop and phone and picks the tones;
optional after that: a darker band every 3 m (storey floors), which costs quads only on uncovered faces.

Rejected: *interior entries written into the voxels* (a crater repaints its shell; or the pipeline fills houses
with an interior entry behind a 1 m facade shell): they enter the columns, so the palette, the build id, the
semantics of physics and the node files change (a rebuild for the pipeline variant, +runs in every building
column), and the hole's rim loses its facade on the outside too. *In the shader*: it has no way to know what the
file held before the face without a new texture fetch on every wall fragment, on the phone the costliest place.

## (b) Collapse: not as "what floats, falls" -- it almost never floats

Measured on the same fronts (480 blasts, 30 per front, a support check after each: flood from the ground through
the solid cells of a box round the blast): 4 % of the blasts leave anything unconnected, 3.7 voxels on the mean
(median 2, max 17). Houses are solid masses; a 3 m sphere never cuts one free. A stricter rule (a cell must rest on
one below or hang at most 2 cells sideways) triggers on 29 % of the blasts, median 1 voxel: a sphere's roof is an
arch. The check itself is cheap: 0.33 ms a blast in a 17 x 17 box (1.8 ms in 49 x 49), against ~0.1 ms for the
carve; a volley of 16 adds ~5 ms to a tick of ~25 (budget 66).

- Stage 1 (small, after (a)): on the host, after a blast, the support check in the box round it; what is cut free
  is removed in the same tick as box ops (1.8 column spans on the mean, a few bytes each, the same path as the
  crater: clients, colliders, the things standing on it fall by the existing rule) with the blast's dust. It only
  removes crumbs hanging in the air; no bodies, no falling chunks.
- Stage 2 (a decision for the owner, a rule of the game, not physics): a house undercut falls -- per building and
  metre of height the share of its footprint blown away is counted (cheap, from the building ids the host has),
  and over a threshold everything above drops or crumbles. Needs one new op ("building B above z", the op head has
  one kind free) so it costs bytes like a crater, and a view for it (dust, the block sinking); Rapier debris for 16
  players firing is not in the tick's budget and not proposed.
