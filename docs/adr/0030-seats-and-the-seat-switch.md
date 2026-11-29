# 0030 A vehicle's seats declared once, one seat switch for all

Status: accepted (2026-11-29). Builds on [ADR 0008](0008-server-vision.md), [ADR 0019](0019-the-gunner.md) and
[ADR 0024](0024-the-military-helicopter.md); replaces their seat switch "where the vehicle has a gun".

## Decision

- A vehicle type declares its seats in one list, in the order the seat switch goes round them: the controls first,
  then the others. Each seat says its role (the driver's or pilot's controls, a passenger's), where the one in it
  sits in the vehicle's look, and its mount if it has a gun. The host's seat table, the figures drawn, the seat
  views and the guns all read that one list.
- The seat switch is one command without arguments, the same for every vehicle with more than one seat, cars
  included. The host takes the player to the first seat after theirs in the list that it can give them; a seat
  another player holds, a wreck's controls or one the game mode refuses is passed over. Nothing free: refused, the
  seat kept. From a plain passenger's seat (no gun) the round goes on to the seats with a job and the controls first,
  to another plain seat only when they are all held: one is as good as another.
- The page offers the switch (the C key, the touch button, the help's line: "Change seat") while its snapshot shows
  another seat free, and after the host's answer hands over to the shell of the role now held: the controls' shell
  or the rider's. It never picks the seat.
- Controls left empty behave as they did when their holder got out: a car parks where it is, a boat drifts, a
  helicopter lets itself down. No hold, no autopilot.

## Why

- The owner asked for it: seats belong to the vehicle type, and switching must not be written per vehicle.
- Places kept apart from the seats' list had to be checked against it by a gate; in one list a seat cannot lack one
  unnoticed, and a new vehicle type gets the switch by listing its seats.
- The host picking the seat means two players pressing at once both get a seat, and the page needs no rule of its
  own that could drift from the host's.
- One label instead of "To the gun", "To the wheel": with many seats the page cannot promise which one the host
  gives.

## Consequences

- A bus driver alone is back at the wheel after two presses, not thirty (owner 2026-11-29).
- A driver who switches in a moving car stops it, as getting out does.
- The protocol's number changed with the command.
