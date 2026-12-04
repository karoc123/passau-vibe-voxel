# 0002 Addressing edits

Status: accepted.

## Context

Node files count cells from the map's corner and from the volume's floor. Both move when the map grows or a lower
terrain lowers the floor, and node keys shift with the corner. An edit stored in those terms would move or vanish with
the next build.

## Decision

- **Project grid and absolute height.** An op is addressed by the project grid's column and row (fixed for the
  project) and the cell bottom's height in whole metres above sea level.
- **Node addresses are routing only.** A node's delta names its build and node so a server can hand it over in one
  piece; the ops inside stay absolute and apply over any build.
- **Colours are palette ids, append-only.** A build only appends palette entries, never removes or reorders them, so
  an id means the same colour and material in every build. 0 is air.
- **Buildings by stable key, never by build id.** Building ids in the tiles are build-local. Anything that outlives a
  build names a building by its source's key (the OSM way or relation, or the LoD2 id). The top of the 16-bit id range
  is reserved for buildings players add; the pipeline stops before the map's own buildings reach it.
- **Wire form.** Varints, positions as differences from the op before: a few bytes an op.

## Consequences

- Whatever a build cannot hold (under its floor, outside its map) is clipped for that build only; the op stays.
- A gate checks the palette registry against git for append-only.
- A building's key lives as long as its source object. An outline redrawn under a new id gets a new key; references to
  the old one are stale and must be reported, not silently moved.
- A brick's address (ADR 0001) will be the cell's address plus a sub-cell index, so this address space stays.
