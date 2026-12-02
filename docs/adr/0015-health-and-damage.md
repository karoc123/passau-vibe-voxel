# 0015 One health model, decided by the host

Status: accepted (2026-11-27; a crash's wreck 2026-11-29, free bumps 2026-11-30, the crowd 2026-12-02, the owner's). The first game building
block; builds on [ADR 0008](0008-server-vision.md).

## Decision

- Health belongs to a life: a player (wherever they are, so it survives getting in and out of vehicles), a car, a
  craft, an NPC, a person of the crowd (one hurt runs from what hurt it; at 0 it falls and leaves the crowd). Every type's numbers are data in the tuning: max, a factor per damage
  kind (bullet, blast, crash, fall), the share of a vehicle's damage that reaches those in it, the speed a crash or a
  fall is taken at without harm. A weapon says what it does in its own package.
- The host alone decides harm, from what it has itself: a shot's ray, a blast's reach, the road physics' contacts of a
  driven car, the velocity a craft loses in a tick (one rule for every craft), and a fall read off the walk's poses.
  A page's word on its own harm would be a cheat's, and the walk is the page's.
- At 0 a vehicle is a wreck: its controls are dead and its seat refused, those in it are harmed only by what reaches
  them. A craft that crashes (its crash took its last health, or a plane's flight ended on the ground, the water or
  a wall) is a wreck where it came down: once it lies still those in it are on foot beside it, in the water
  swimming. No craft is put back in the air after a crash; the reset key is for a whole one only. A crash passes on
  a share of at most the vehicle's whole health, so one crash alone never kills a healthy player in it. A player at 0 is down, then back after a few seconds at full health where they last stood on the ground; the
  page follows the host's word. How long a player is down is tuning; there is no mode-as-data layer (the owner's
  call; game modes are gone: ADR 0036).
- Health crosses only when it changes, and only to sessions that see the life (their own player always); a life at
  full health is never sent.

## Why

One model keeps players, vehicles and NPCs comparable without a rule per pair. Deciding on the host is what makes a
co-op game against NPCs fair over the network. Sending changes only keeps a standing fight free of bytes.

## Consequences

- Hard driving and flying cost health, a bump does not (the owner's, 2026-11-30): what a vehicle loses at once below a
  town's speed limit, a traffic car brushed in passing and a landing its own flight law takes are free.
- A fall on foot is measured from poses that arrive unevenly; a long stall mid-air splits it into two smaller falls.
- A plane shot to a wreck glides down with its controls dead and its pilot in it, until it crashes.
- Put back in the air at a safe point, a crashed plane's pilot was somewhere they had not flown to (often the water
  they took off from): that read as wrong.
- A player down in a crashed craft stays in it and comes back as anyone down does.
