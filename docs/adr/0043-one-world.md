# 0043 One world: base data, a log of edits, views derived from them

Status: accepted (owner, 2026-12-05; built 2026-12-06). Amends ADRs 0001, 0009 and 0041.

## Context

Each system read the voxels its own way: the page edited its own columns, distance levels ignored edits, far cars and
trains read heights off the files. Each fix met the same class of bug in a new place.

## Decision

- **The world is base data plus one ordered log of edits.** The base is the pipeline's build (node files, ways, boats,
  stands). The log holds voxel edits and resets, each with a sequence number and a tick; only the host appends. An
  entry is only what cannot be recomputed from the base and the entries before it.
- **Every reader is a view**: columns at every level, meshes, collision, the walk's grids, the ways, the traffic. Each
  has an update, a build from scratch and a digest; a gate holds that both builds agree after every batch of edits.
- **A coarser form never decides; it reduces the finer form's result.** A distance level is its file patched where
  the 1 m columns differ: a cell loses its solid when over half its voxels are air now, an air cell takes the topmost
  added colour when a quarter of it is solid now. The 1 m look is the truth in every season.
- **The ways are on the host only**: every metre of a lane, footway or track is carried, over a gap or blocked, asked
  only inside edited regions. Cars drive into a gap and fall, never brake; roads behind it run empty.
- **The host owns every car**: far ones as legs, the same car by id in the full sim inside a player's ring. Trains
  are a timetable on both sides plus the host's track breaks; coaches fall at a break, the newest wreck stays.
- **A blast's edits stay until the host restarts**; at the memory cap the longest-untouched nodes go back, none in view.

## Why

- The pipeline's downsample is not a plain reduction (wall colours, decks over air, roof planes); a second one would
  drift. A patched file shows an unedited level byte for byte.
- Outside edited regions the base answers, checked once at build time, so the city's size stays out of the tick.
- The log is small map-wide (thousands of craters in tens of kB); columns are not (300 edited nodes ~200 MB).
- No full determinism across devices (the physics is not): integer voxel maths on one build and log is enough.

## Consequences

- The mesher workers decode files off the main thread, so they hold their own copy of the world model.
- The log has no cap: a reset drops its nodes' earlier entries. Each host has a log id; a page handed another host's
  log starts over. A node with thousands of edits replays slowly: a snapshot entry only once measured.
- A tree visibly changes between levels, in summer too: accepted, since the 1 m look is the reference.
