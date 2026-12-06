# 0053 Ultra Low

Status: accepted (2026-12-06).

## Decision

- A fourth graphics preset below Low, "Ultra Low": Low without the shadows, the trees, the sheen and the sky in glass
  and water, and with a view distance of 400 m, the slider's new least.
- No preset leaves out cars, pedestrians, loot, enemies or players. Trees left out are not drawn, but their trunks
  still stop a car, a walker and a bullet.
- Everyone's sliders and switches reach down to Ultra Low's values, and no lower.
- On first start the resolution and detail still go down on their own first, to 0.6 and 0.5 at the least. If the game
  is still well under 20 fps there, it is put on Ultra Low and says so. The menu changes it back.

## Why

- A very weak laptop must still be able to play along. Measured on Low with CPU rendering at three spots: on foot in
  the old town, driving, and above the city where the helicopter hovers. In one browser each lever was switched off
  and on again in turn, twice, the second time in reverse order; a second run had the CPU slowed fourfold. The
  machine was shared and loaded, so each figure is the smaller of the two rounds, as a share of the frame (1.4 to
  2.8 s on Low):

  | Lever off                 | foot | drive | fly   | foot, CPU/4 | drive, CPU/4 | fly, CPU/4 |
  |---------------------------|------|-------|-------|-------------|--------------|------------|
  | shadows                   | 16 % | 6 %   | 21 %  | 5 %         | 14 % (1 of 2)| 8 %        |
  | trees                     | 20 % | 16 %  | 22 %  | 24 %        | 5 %          | 24 %       |
  | sheen, sky in glass       | 15 % | 2 %   | 13 %  | 6 %         | 8 %          | 14 %       |
  | view 1.5 km to 600 m      | 0 %  | 11 %  | noise | 13 %        | 14 %         | 86 %       |
  | view 600 m to 400 m (*)   | 8 %  | 0 %   | 15 %  | 8 %         | 1 %          | 12 %       |
  | street surfaces           | 0 %  | 0 %   | 0 %   | 1 %         | 1 %          | noise      |
  | street lamps              | 1 %  | 3 %   | 0 %   | 0 %         | 0 %          | 2 %        |
  | post-processing           | 2 %  | 0 %   | 1 %   | 0 %         | 0 %          | noise      |
  (*) measured on Ultra Low at 600 m, as a share of its frame (0.8 to 2 s).

- Shadows, trees, sheen and both steps of the view distance pay at most spots; they go. Street surfaces, lamps and
  post-processing do not pay; they stay. Altogether Ultra Low's frame took a half to two thirds of Low's.
- The helicopter could not be placed in the air at CPU rendering's one or two frames a second, so the flying spot is
  the camera where it would hover. What is drawn there is the same.
- Without the sheen the sky's light is added to the ambient light instead, so the city keeps its brightness.
