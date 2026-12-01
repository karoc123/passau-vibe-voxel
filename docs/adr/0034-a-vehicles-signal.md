# 0034 A vehicle's signal: blue lights and siren

Status: accepted (2026-12-01, with the police estate and the fire engine).

## Decision

- A vehicle type may have a signal: blue lamps on its roof that flash in turn, and a siren with them. Whether it has
  one, and where its lamps sit, is part of the type's description; nothing else names the types that have one.
- Only its driver switches it, on and off together. Leaving the wheel or the car wrecked switches it off.
- Every page near the car sees the lamps lit and has the siren where the car is drawn, a predicted car included.
- The page reports the frame's sirens to a sound service. It is silent for now: the game has no sound yet.

## Why

- One switch for lights and siren: a second key for a sound nobody hears yet is not worth a binding.
- Off on leaving the wheel: a parked car flashing for ever, with nobody to switch it off, would be noise.
- A type's signal, not a police car's: the fire engine wanted the same, and a third would be a line of data.
