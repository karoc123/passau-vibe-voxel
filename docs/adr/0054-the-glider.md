# 0054 The glider

Status: accepted (2026-12-06).

## Decision

- The glider is a plane with long wings and no engine, on the planes' own flight: it glides about 30 to 1 at
  90 km/h, sinks slowest (under 0.8 m/s) at about 70 km/h, and hands off settles at its trim speed, not level.
- It is launched by a winch from a stand at the end of each grass strip, facing down the strip: with the lever up the
  cable pulls it to 108 km/h, it rotates into a steep climb and lets go by itself at about 300 m (or when the
  pilot lets go). Elsewhere it has no way up but rising air. From the sandbox it starts in the air.
- Rising air comes in thermals, decided in one place: the map is cut into cells of 400 m, most with one thermal of
  80 to 115 m radius at a place fixed by the cell. Its strength is the sun its ground takes in, read from the
  material of the top voxels round its core: bare earth (fields, meadows and lawns, as the ground is stored) and
  villages strong, woods and water too weak for any. Strongest at the core, it reaches 700 m over
  the ground. Everywhere else the air sinks gently.
- No season, hour or weather changes the thermals.

## Why

- Fun before realism: a pilot who learns where the air rises and circles tightly in it stays up as long as they
  like; one who does not comes down within about four minutes from the winch's height.
- Thermals fixed by the ground can be learned and shared between players: every machine computes the same air from
  the same tiles, so nothing about them goes on the wire.
- A winch is a launch with no second aircraft and no pilot for it; it fits a grass strip of 400 m.
- The glider shares the planes' law so that stall, landing, crashes and resets behave as every plane's do.

## Consequences

- The air can only be seen by flying it (the climb in the status line); a cloud or a sound for it would be new work.
- A thermal's strength follows the stored ground's materials; if the fields get their own material, their sun is a
  new line in the one table.
- A change to where the stands are found needs the stands rebaked.
