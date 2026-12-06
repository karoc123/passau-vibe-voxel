# 0044 The jetpack

Status: accepted (2026-12-06). Builds on [ADR 0035](0035-a-craft-is-a-package.md).

## Decision

- The jetpack is a craft package of the family the helicopter and the paraglider are in, worn rather than sat in: its
  one seat is its wearer standing, put on and taken off from foot with E. Its wearer walks it on its feet (a kerb or
  a block stepped up as on foot), Space lifts them off, Shift lets them down, and in the air the stick let go holds the
  height. On touch both sticks fly it, the right one up and down.
- Its tank is a charge, not fuel: 8 s of full thrust (more holding the height, more letting down), full again after
  4 s on its feet with the thrust off. It burns only while its flame is lit: lit by thrust up, out on the feet or with
  the charge gone. With no charge, no wearer, or walked off a roof unlit, it falls as a body does, at the walk's
  gravity.
- A landing or a fall harms its wearer as one on foot does: a crash at the player's safe speed passes whole to them.
  Taken off high up, the wearer is under a paraglider, as out of any aircraft.
- Placed jetpacks stand in the world at the foot of a tower, at least ten storeys over open ground beside it, facing
  it: at most one a block.

## Why

- As a craft it is the host's, run ahead on the page and drawn for others with no new wire state; the walk is the
  page's own and could not be.
- A charge refilled on the feet keeps it a tool for hops onto roofs and towers, not a second helicopter; holding the
  height lets a player line up a landing.
- The flame lit rather than the stick held decides what holds the wearer up, so walking off an edge falls and no
  charge is spent on the ground.

## Consequences

- The wearer is drawn as their own figure standing with the pack on the back; the pack left standing is set down on
  its nozzles.
- One charge climbs about 50 m: the towers the stands look for are within it.
