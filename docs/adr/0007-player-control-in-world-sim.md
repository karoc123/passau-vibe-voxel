# 0007 Player control in the world sim

Status: accepted. Builds on [ADR 0006](0006-world-sim-seam.md).

## Context

Driving and walking used to write into the sim's objects from the viewer. A hosted world has to decide who controls
each vehicle or walker and apply the outcome of their meeting once, for every player.

## Decision

- **Ids.** A player id names a participant and stays the same across vehicles, walking and camera modes. A vehicle or
  person has an entity id of its own, kept between traffic, player control, parked and wrecked. A vehicle type names a
  model shared by many entities.
- **Commands keyed by player id**, applied in order at the start of the next tick. The sim checks that a seat is
  free and allowed, hands control over at a tick boundary and reports the outcome. Two claims to one car in a tick:
  the first eligible command in the world's order wins. Following with the camera carries no rights.
- **The sim owns** vehicle type changes, walking, parking and the consequences of collisions. The page animates what
  the sim's events report and writes nothing back.
- **One physics world** holds the players' cars and the nearby traffic bodies under one cost a tick. Taking the wheel
  changes the controller of an existing body; letting go lets the same car settle. Parked cars and wrecks keep their
  pose and collide near players.
- **One tick order.** Commands, then traffic, then a fixed number of terrain chunks in a stable order, then physics,
  then the result. The host decides when an input or edit becomes visible to a tick, so arrival times and frames do
  not change the result beyond rounding.
- **Trains and boats** run in the traffic tick on world time, day and seed, and publish plain poses. Meshes, lights
  and bobbing stay in presentation. Coaches are kinematic boxes near players: cars register impacts, trains keep
  their timetable.
- **Tuning is read-only and passed in.** Defaults are frozen beside the code they tune; a vehicle's overrides are
  resolved when it is made. Tools that vary tuning pass a modified copy.

## Consequences

- Trains stopping for obstructions are open.
- How passing edits are shared is ADR 0001's question.
