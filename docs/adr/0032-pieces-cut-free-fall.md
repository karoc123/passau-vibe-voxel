# 0032 Pieces cut free fall

Status: accepted (2026-11-29, the owner's request: a bridge blown at both ends left its middle in the air).

## Decision

- After every tick in which voxels were made air, the host asks what the holes cut free: from the voxels round each
  hole it searches through touching voxels for the world's floor. Reaching the floor, a part of the map not loaded,
  or a budget of steps means held up. Only a search that ends by itself has found a piece cut free.
- The search steps by column, not by voxel: a column's touching voxels are one step, water left out (it holds
  nothing). Columns side by side hold together where their voxels overlap in height or meet at an edge.
- A piece of fewer than 20 voxels is made air at once, with the blast. A larger one is taken out of the world as one
  edit and, a fall later, put down as the same voxels where the first of them meets the world below: one edit again.
  It falls straight down, unturned. One that would end under water is not put down.
- Both edits are of a new kind, a set of voxels given as rows with their colours, and travel like every other edit.
  The players near are told the piece falls and how far; their page draws it from the edit it was sent anyway.
- What stood on the piece falls by the rule for anything whose ground is blown away. A body in the voxels when they
  are put down is under the piece and is crushed, unless it stood on the piece when that was cut free.
- A page may not send the new kind of edit.

## Why

- Asked only of single craters in houses, the question looked useless: houses are solid from the ground up and a
  crater never cuts them free. A bridge is the case that floats, and there the search is cheap by column: a house
  answers with its first column, a 30 m span costs about a thousand steps, under a millisecond.
- Edges count as holding: a deck one voxel thick that climbs a metre along its way must stay one deck.
- A piece as one edit, not a crater-like edit per column: a span is a thousand columns, and every edit makes a
  node's columns again. As rows it is a few kilobytes on the wire, twice (out, down).
- No physics body: sixteen players firing leave no tick time for debris, and a straight fall needs none. The piece
  is a set of voxels and a motion, so a house toppling over can later reuse the two edits with another motion.
- Put down a fall later, not at once: the page's walk runs on the page's voxels, and a player on the piece must
  fall with it, not find it under them already.
- No rubble: the owner asked for the piece to lie there as it was.

## Consequences

- Something built floating in the map's data (a cable, a sign) goes with the first crater beside it.
- Trees and grass on a piece stay where they were; the piece does not turn or break on landing.
- What is held up depends on what the host has loaded: a part of the map not loaded holds everything.
