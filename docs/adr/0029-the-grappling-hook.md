# 0029 The grappling hook

Status: accepted (2026-11-27, the owner's; the button alone and on touch 2026-11-28; vehicles and the shot at nothing
2026-11-30, the owner's; the line seen by the others 2026-12-01; the numbers may change in play).

## Decision

- A player on foot or under a paraglider fires a line at the voxel or the vehicle aimed at (a car, a train, a vessel,
  an aircraft), up to 80 m off, and is reeled there fast. Nothing in range: the line flies out to its range and comes
  back, pulling nothing. People are not hooked.
- A line on a vehicle holds the spot hit and follows it. On foot the player is reeled onto its roof over that spot,
  let go there and stands on it, carried along as anyone on a roof. Out of the line's reach or of sight, it lets go.
- The right mouse button fires it, on foot and under the paraglider; a touch screen has a button for it in both. The
  button does nothing else: aiming with a narrower view is gone. A second press at nothing or at the same point, or a
  jump, lets go.
- The pull runs where the motion already runs. On foot that is the page's walk: the body is reeled through the
  walk's own collision checks in short steps, and the host bounds the poses by the reel's speed while the pose names
  a hook point within range. Under the paraglider it is the craft's motion on the host, the hook point part of the
  pilot's input, so the page's run ahead reels the same way.
- On foot the reel ends by itself where the ground is near: the player lands standing. A point near a wall's top
  pulls them up onto it. High on a wall they hang until they let go or jump. Let go in flight, they keep part of the
  speed. The host counts no fall while a walker is on the line.
- Under the paraglider the wing turns to where it is pulled and is let go a few metres short; the glide then carries
  the speed and the climb on, so hooks can be chained for height.

## Why

- A pull applied anywhere else than in the motion would be corrected by it a moment later and jerk.
- The hook has the button alone: the owner asked for the narrower view to go, and a press that fires at once needs
  no wait to tell a tap from a hold.
- No fall on the line: reeling down from a roof is the hook's point, and a landing that kills would make it useless.
- Hanging instead of dropping: a hook high on a wall would otherwise end in a deadly fall every time.
- Onto a vehicle's roof, not hanging at its side: riding on a roof the walk already had, and it is got into from there.

## Consequences

- A page that lies about a hook point moves faster than a run and takes no fall harm while it does; the host checks
  only the range, not that a voxel or a vehicle is there.
- Others see the line: its tip comes with each pose, bounded by the host; one on a vehicle follows it as drawn.
