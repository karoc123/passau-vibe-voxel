# 0049 The skateboard

Status: accepted (2026-12-06). Builds on [ADR 0035](0035-a-craft-is-a-package.md) and [ADR 0044](0044-the-jetpack.md).

## Decision

- The skateboard is a craft package of the jetpack's family, worn as it is: one seat, its rider standing across the
  deck, stepped on and off from foot with E. It needs no fuel and has no charge.
- It is played, not simulated: a push to a run's pace on the flat, faster only downhill; the wheels hold, so the speed
  goes where the board points; an ollie of a fixed height (onto a voxel's step, a low wall, a handrail); a spin in the
  air; a landing keeps the speed along the board and a backwards one turns the rider round. A manual held loses no
  speed to the wheels.
- It rolls on the drawn surface, over anything a cap's height or lower; a voxel's full step is a wall unless jumped.
- What it grinds is what the page draws but nothing collides with: the kerbs of the street network (where a street has
  a sidewalk, ended round each crossing) and the barriers along the drawn lines (handrails, guard rails, low walls; a
  fence is too high). Host and page read them from the same two data files and set them on the ground as the drawing
  does. Landed on one from above at walking pace or more, it grinds along it or slides across it; it leaves at the
  end, where it bends sharply, where something stands on it, at a stall, or hopped off to a side.
- Boards stand on the pavement of quiet streets, at most one a block.

## Why

- As a craft it is the host's, predicted on the page and drawn for others; the only new state is the trick under way
  and whether the jump is let go.
- Kerbs and barriers are everywhere in the city and match what the player sees; voxels have no rails, and an
  invented set would not match the picture.
- Fun before realism: no bail on a sloppy landing, a carve that turns on the spot at rest, numbers chosen for feel.
- The look owes nothing to any skate game: no names, trick lists, art or sounds of theirs.

## Consequences

- The host loads the street network and the lines it did not need before (small files).
- A crash at a wall at downhill speed harms the rider as one on foot is harmed; a landed ollie or a kerb does not.
