# 0003 Re-mesh cost of an edit

Status: accepted.

## Context

An edit re-meshed every touched node whole. The old town's nodes are tall, so the mesher's dense volume is large and
its greedy passes scan it six times. A crater over a node corner touched four nodes, and a node with foliage was
meshed twice, once plain and once for the foliage's cover. An edit cost far more than a frame.

## Decision

- **Mesh only where faces can be.** The mesher scans each column only between its neighbour's solid bottom and its
  own top, and allocates nothing per quad. This also speeds streaming.
- **Never mesh the base twice for an edit.** Where the foliage's cover is the base's mesh, the plain base job is
  skipped and the old mesh shows until the new cover replaces it.
- **An edited node is meshed in sections.** An unedited node keeps its one mesh. Once edited, a node is meshed as
  small square sections, each its own geometry, and an edit re-meshes only the sections it can have changed.
- **Sections equal the whole node.** Every analysis reads a box round the sections meshed and emits only their
  faces, with greedy merges cut at section edges. What reaches far (a staircase's chamfers, a roof's slopes) is taken
  from the whole node: a worker keeps a memo per edited node, and without it the boxes grow until it comes out right.

## Why

The time is proportional to the volume scanned and the faces found, and both scale with the area meshed. Small
sections cut an edit's cost several times over; the price is more draws, paid only by edited nodes.

## Consequences

- Gates compare the meshes with a golden, and the union of an edited node's sections with its whole mesh. The
  `volley` gate holds what a volley of craters costs a phone's page.
- An edited node costs more draws and some memory in its worker.
- Limiting the dense volume to the edit's height band is not done: a node's columns, wall tops and roof planes need
  the full column.
