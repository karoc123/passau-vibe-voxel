# 0039 Stands from the data build, drawn far off by the page

Status: accepted (2026-12-03). Replaces [ADR 0016](0016-placed-vehicles.md)'s "no pipeline step" and its wake radius.

## Decision

- The stands are found once per data build, by the same finder the host has, over every block of the map, and
  shipped as a data file tied to the build's id and the finder's version. Host and page both load it.
- A build without the file, or with one of another build or finder, still gets stands: the host finds them a block
  at a time as players come near, starting a block only once its voxels are in, one block a tick, within a share of
  the tick's time.
- The host makes real vehicles only near a player: within 150 m and 3 s of their speed, kept 60 m further, a few a
  tick, the nearest first. It sends the page only the ids of the stands it has emptied (used and not yet refilled).
- The page draws every other stand of the file out to 1.2 km itself, still, as its vehicle would stand; where a real
  vehicle of the host stands on the spot, the real one is drawn instead.
- The stands' cars have their own cap, apart from the parked cars and wrecks the players leave; a stand the world
  refuses stays empty for the host's run.

## Why

Searching the voxels on the host's tick cost up to ~25 ms when players arrived, and the search's result never
changed within a build. Every game we looked at finds its vehicle spots when the map is made. Drawing the far ones on
the page lets the host hold a seventh of the vehicles it did and ends their popping in at 400 m.

## Consequences

- A rebuild of the map bakes the stands again (~15 s); a stale file is never used.
- A far stand cannot be shot or rammed: its vehicle exists only near a player.
- A map's edits do not move a stand, as before: a crater under one is met when its vehicle is touched.
