# 0048 The wingsuit

Status: accepted (2026-12-06). Builds on [ADR 0044](0044-the-jetpack.md).

## Decision

- The wingsuit is a worn craft as the jetpack is: put on and taken off from foot with E, walked on its feet, Space
  jumps. It has no engine: walked or jumped off an edge, it flies.
- Its flight is made for fun, not realism: about 108 km/h at 6 to 1 let go, W dives to about 3 to 1 and faster, S
  flares, trading speed for a swoop of about 20 m up, and pulled up too far it stalls. While slow it pulls itself
  out of a fall onto a 3 to 1 path, so a roof of four storeys already gives a glide of about 50 m.
- In the air, X or E (on touch the paraglider button) opens the paraglider where the wearer is, as from foot, even
  low; the suit is stowed. Where no canopy fits it says so and flies on.
- On its feet it lands and skids out harmlessly; flown into a wall it harms its wearer by the host's crash rule as
  any craft does.
- Placed wingsuits stand where a jump is highest: on a roof or on the ground a step back from an edge, with a clear
  line out and at least 30 m down. A ledge of the Dom's west towers and the Veste's hill are such places; at most
  one a block.

## Why

- The owner wanted a jump off the Veste or the Dom, fast and close to roofs, then the canopy. A steep glide keeps
  the player low over the town, the flare makes skimming a roof a choice, and the pull-out keeps low jumps playable.
- Opening the paraglider from the suit rather than leaving the suit flying keeps one thing in the air per player and
  gives a safe landing from any height.
- As a craft it reuses the host's motion, the crash rule and the stands, with no new wire state beyond its type.

## Consequences

- The wearer is drawn as their own figure, arms and legs spread under the suit's wings while it flies.
- The jetpack's wearer stands on their soles too: both suits' seat is the wearer standing, with no seat's lift.
