# 0025 Bail out with the get-out key, and the mouse in every vehicle

Status: accepted (2026-11-27, the owner's; amended 2026-11-28, 2026-11-30 and 2026-12-02, the owner's).

## Decision

- Getting out of an aircraft high in the air puts the player under an open paraglider, from every seat of every
  aircraft a player sits in. The empty aircraft flies on without a pilot.
- Where no paraglider opens (too low, a wall or roof in its way, a vehicle that is no aircraft) the player leaves a
  vehicle in the air just outside it, at its height, and falls from there with its speed. Only a vehicle standing
  on the ground or the water is stepped out of onto the ground beside it.
- One key acts on what is within reach: it gets out of every vehicle, folds a
  paraglider away into a fall, and on foot takes the weapon offered or gets in, whichever is nearer. No vehicle's
  own controls use it. A second key only opens a paraglider in the air on foot (a jump, a fall, on the grappling
  hook's line: any height), flying on with the body's speed; the button says what it does.
- Every vehicle a player sits in takes the mouse, as walking does. Where it aims nothing, it swings the chase or seat
  view as a drag does; a driver's view swings back behind after a moment. Touch and gamepad stay as they were.
- The pilot of an aircraft is the exception: the mouse is taken (a gun fires by its button) but does not turn the
  view, which stays behind the aircraft. Passengers and gunners in it look and aim as anywhere. One rule says which
  seats the mouse turns the view from, and a gate takes every aircraft type.
- Each aircraft type states whether it is in the air, and each vehicle whether it takes the mouse: a new type is
  refused by the compiler until it says.
- A helicopter set down on a vessel's deck stands on it and is carried along, as a walker on a roof; the vessel goes
  on. The other crafts meet a deck as a wall.

## Why

- One key that always gets out is easier than a second key that only works in some aircraft. Set down on the ground
  under the aircraft, the player was moved somewhere they had not been: leaving a vehicle means being outside it,
  nothing more. A key that got out of some vehicles only, and another for the rest, were mixed up; one key for
  whatever is within reach is the one to learn. A height to open at kept it out of a hook-then-glide.
- The controls a pilot sent last are for the seat they sat in: taken by the next craft, a plane's left the paraglider
  out of it hanging still in the air.
- A vehicle that leaves the mouse free read as broken, and a turned view is the use a mouse has where there is no gun.
- A view swung round an aircraft that banks and pitches read as strange, and the pilot steers by the view behind.

## Consequences

- A player who only wanted out of a hovering helicopter high up gets a paraglider instead.
- The page's run ahead sets its helicopter down on a deck but does not carry it; the host's snapshots correct it.
