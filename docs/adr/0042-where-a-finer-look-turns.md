# 0042 Where a vehicle's finer look takes over

Status: accepted (2026-12-05).

## Decision

- Every vehicle with a finer look near the camera (the traffic, the river's ships, every craft) switches to it by
  one rule: where the coarse look's distance from the fine one spans one pixel of a 1080 px high view at the
  camera's field of view.
- That distance (the gap) is measured from the two looks' surfaces: the 90th percentile, both ways. Where only the
  fine look has see-through glass, it counts as at least 10 cm.
- A narrower field of view (the map's) moves every switch further out by the same factor.
- Each traffic type draws the fine look on its nearest cars, up to a cap per type.

## Why

The traffic switched at 45 m, the ships at 170 and 320 m, the crafts at 12 to 110 m, each set by hand. The owner
saw the switch while walking up, and saw boats and aircraft switch at other distances than cars. Below a pixel
the eye cannot tell the two looks apart, whatever the look.

## Consequences

- A look whose coarse level is boxes and not the fine shape (the traffic, the ships) is drawn fine much further
  out. Its cost grows with the cars near the camera, held by the cap.
- A coarse level built closer to the fine one brings its switch, and its cost, closer in by itself.
