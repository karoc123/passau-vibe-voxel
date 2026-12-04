# 0006 The world sim and its presentation

Status: accepted.

## Context

The world is hosted, and destruction is part of it (ADR 0001). Physics that players see, a car falling into a dug hole
or stopping at a placed block, has to be decided in one place, and that place is the host. The street traffic used
to simulate, draw, pick and roll its dice in one class, and its bodies stepped on the frame clock with a wall-clock
budget.

## Decision

- **One host owns the world sim:** the traffic, trains, river boats and the road physics. The page, the tools and the
  server create it and tick it the same way, whether or not anything is drawn.
- **The sim has no three.js, no DOM and no fetch.** Positions are plain vectors; presentation lives apart. A gate
  enforces the import rules.
- **A fixed tick** of 1/30 s, the physics stepping inside it. Trains and boats advance in the same ticks.
- **Budgets by count, never by milliseconds.** Colliders are built a number of chunks a tick and age by the sim's
  clock. Wall-clock time is for stats only.
- **Seeded randomness.** Runs agree within tolerances, not bit for bit (ADR 0041).
- **Inputs** go through the host: the hour and day, the players' positions, the edits, the ground and water, the tiles
  and the players' commands, each stamped with the player's id by the host.
- **The world's edits are the sim's**, kept by presence (ADR 0008).
- **Outputs:** the agents' state per tick, each player's reads, and events with the tick that made them, so several
  readers each take theirs.
- **The players' vehicles' cores** follow the same rule (plain state and maths, one fixed-step runner); their shells
  read the input and draw them.
- **Presentation only draws:** the sim between its last two ticks, effects that change nothing in the sim, picking on
  screen. It never decides anything the sim depends on.

## Consequences

- The sim runs headless in Node, as it does on the host; gates drive it that way.
- A page draws the host's snapshots and keeps its presentation unchanged.
