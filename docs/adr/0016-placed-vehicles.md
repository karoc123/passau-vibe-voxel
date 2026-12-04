# 0016 Placed vehicles, found from the map

Status: accepted. Builds on [ADR 0015](0015-health-and-damage.md).

## Decision

- Vehicles stand in the world for anyone to take: helicopters on landing room, speedboats off a bank, hovercraft on
  a bank facing the water, floatplanes on long open water, paragliders on high ground over a clear drop, cars beside
  the slower roads. None stands on a carriageway, so the traffic never stops for one. Debug spawning stays a tool.
- The stands are found by an algorithm from the voxels and the roads, not from a hand-placed list, once per data
  build. They ship as a data file tied to the build's id and the finder's version; host and page both load it.
- A build without a matching file still gets stands: the host finds them a block at a time as players come near,
  within a share of its tick.
- The host makes real vehicles only near a player, a few a tick, the nearest first. A stocked craft is asleep until
  touched. Taken, moved, harmed or wrecked, a vehicle is used: from then on it is a left vehicle like any other, and
  the stand refills after a while, never in front of a player.
- The page draws every other stand far out itself, still, as its vehicle would stand; where the host has a real
  vehicle on the spot, the real one is drawn. The host sends only which stands it has emptied.
- A craft crosses the wire only when its state changed.
- The stands' cars have their own cap, apart from the cars players leave; a stand the world refuses stays empty for
  the host's run.
- Players and NPCs take them with the same seat commands; a placed paraglider is launched by its pilot's seat.

## Why

Algorithmic stands keep the framework map-agnostic, which a game of squads across the whole map needs. Searching the
voxels on the host's tick cost a long tick when players arrived, and the result never changes within a build. Making
vehicles only near players and drawing the far ones on the page keeps the map as cheap as the street life and ends
their popping in.

## Consequences

- A rebuild of the map bakes the stands again; a stale file is never used.
- A far stand cannot be shot or rammed: its vehicle exists only near a player.
- An asleep craft does not feel a crater under it until someone touches it; edits do not move a stand.
- A vehicle taken from a stand and left on it blocks the refill until it is gone.
