# 0038 The anti-aircraft gun

Status: accepted (2026-12-03). Builds on [ADR 0019](0019-the-gunner.md), [ADR 0023](0023-the-lookout.md),
[ADR 0027](0027-the-enemy-plane.md) and [ADR 0035](0035-a-craft-is-a-package.md).

## Decision

- The gun is a craft package of a family of its own, one with no drive: put down, it comes down on what is under it
  and stands. Its one seat is a gunner's, a passenger's with a mount; there are no controls. Its MG turns all round,
  up to nearly straight overhead and 20 degrees down.
- At the Oberhaus it stands where the lookout stood. Its spawner mans it with an NPC, stands it down with the squad,
  and mans it again at the refill (the gun left standing there is manned, no second one put beside it).
- The NPC holds the seat as the enemy plane's pilot holds the controls: no player, no body of its own. A hit on the
  gun reaches it as it would a player there, by an NPC's toughness; at 0 it is gone and the seat is free for anyone,
  from foot as any gunner's seat. The gun itself takes a hundred MG hits and no crash.
- The NPC uses a lookout's numbers: it picks the nearest player its mount reaches in a clear line within that sight,
  waits the reaction time, fires bursts from the mount with the lookout's spread, and alarms its spawner. Its shots
  are a mounted gun's, so the pages draw their tracers.
- From the sandbox's garage a player gets one put down ahead of them on foot (or at the map's focus), sitting at
  its gun: a request for a craft seats the player in its type's first seat.

## Why

- A gun as a thing gives the fight at the Oberhaus a target to clear and a prize: shoot the gunner, take the gun.
- No body for the NPC keeps it out of the walking and the crowd's code; the hit reaching it through the gun is the one
  rule players in vehicles already follow.
- The lookout's numbers were tuned against a helicopter; the gun keeps them until they are tried in play.

## Consequences

- The gun's barrel does not follow its gunner's aim in the look; the shots and their tracers do.
- The NPC fires at players only, not at zombies.
- A gun left by a player stays as any left craft, dropped once no one has been near for a while.
