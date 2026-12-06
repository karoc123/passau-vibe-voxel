# Vehicles

How each vehicle drives or flies, and the reasons behind its rules. The keys are in the game (**H**).

## Driving

The menu's **Vehicles** shows every vehicle as a tile, grouped Road, Water and Air. A road tile takes the car you're
following, or a nearby one, and makes it that vehicle: car, city car, coupé, classic RWD, police estate, electric sport
sedan, fire engine, tractor, Ape, van, pickup, off-roader, bus, motorbike or camper van (`web/src/sim/vehicles.ts`).
W/S (or the up/down arrows) accelerate, brake and reverse. A/D or the left/right arrows steer. Space applies the handbrake and
loosens lateral grip. A standard gamepad uses the left stick, RT/LT, and the bottom face button. **Park car** leaves
the same car where you stop, T puts it back on the road, and the menu's **Back to orbit mode** (**Esc**) takes you back to the map. The city car turns tighter at parking speed. The classic RWD can slide in a turn under throttle.
The off-roader has more clearance over dirt ridges and more body roll in turns. In the police estate and the fire engine, **B** (or the
touch button above the handbrake) switches the blue lights and siren together. Nearby players see and hear them. They
switch off when you leave the wheel. **G** sounds the horn, which draws the zombies within ~80 m. The electric sport sedan accelerates quickly. Letting go of the accelerator
slows it and recovers some charge, shown beside its speed. The fire engine has a separate roof seat for the water
cannon. Board as a passenger or switch to it with **C**. Use the existing gunner controls to aim and spray while
someone else drives. The tractor is a single-seater that can crawl up unpaved slopes. The Ape has a single seat and an open
bed, and a fast, tight turn can lift its inside rear wheel.

The car is a rigid body on four ray-cast wheels with suspension (Rapier, `web/src/physics/rapier/`: `life-phys.ts`,
`car.ts`), over colliders built from the same 1 m voxel data near the car (`terrain.ts`), including bridge decks;
sloped streets and decks are the caps the viewer draws (one surface for everybody), steps up to ~1 m that are not
capped (terraces, platforms, low walls) get an invisible ramp. Traffic cars and buses near it are solid; hit one at more than ~15 km/h (between the
two) and it is knocked out of the traffic, tumbles and stays where it comes to rest. The player and nearby traffic
bodies use the same Rapier world and voxel colliders. People walking or cycling that
the car runs into are shoved away along the hit and tip over flat (a short scripted fall of the street life's figure,
no physics: `view/life.ts`), and lie there until the car is ~35 m away. The traffic recognises the player vehicle in its
spatial checks. It can jump, flip and land on its roof, where it stays (park it, take
another). Driving into the river ends in a splash and a restart a little way back; a landing from ~8 m is a crash
(no control for a moment). The motorbike turns on a ~2.7 m circle at walking pace and leans up to ~45° at speed
(a fast corner wants slowing down), out-accelerates the cars except the coupé, and stops from 50 km/h in ~8 m
(`tools/vehicles.mjs` `bike_turn`). On the motorbike the rider comes off only when a hit costs ~8 m/s along its heading (head
on into a wall from ~30 km/h) or something moving shoves it as hard, not on a glancing scrape, and the note says why
(`player-car.ts`, `tools/vehicles.mjs` `bike_wall`, `bike_scrape`). Rapier (`@dimforge/rapier3d-compat`, Apache-2.0, ~1.7 MB gzip) is loaded by the host
in the background at its start (in the sim's Web Worker); the wheel
asked for before that is refused as loading and `drive.ts` asks again. Rapier is the only car physics. The mode's
panel and input are `web/src/nav/drive.ts`; it sends the local player's commands to the world sim
(`web/src/sim/world-sim.ts`, which ticks on its own clock in a Web Worker). The shared road world resolves player commands and contacts, and
`physics/rapier/player-car.ts` handles crash recovery and saves the recent safe poses. The same code runs headless
in `tools/rapier-car.mjs` (`drive_*`).

The traffic takes some of its cars from the same catalog, by the car's id (no random number drawn): about 1 in 14 a
coupé, 1 in 12 a van, 1 in 16 a pickup, 1 in 20 a motorbike, 1 in 56 a camper van. A traffic car within 60 m of an
edited box (at most 60) becomes a Rapier body chasing its path (`physics/rapier/life-phys.ts`); one that drives into
a dug hole is a wreck and stays as a collider. A body that loses its path (3 m across, 10 m along, rolled over, water)
is a wreck within 12 m of an edit, else it is blended back onto the path over 0.6–2 s. With nothing edited there are
no bodies and no Rapier step.

## Airship

Choose **Airship** in the vehicle menu to start at a clear spot near the view. It uses the helicopter's controls
for slow flight and hovering. The pilot flies while a second player aims and fires the grenade launcher from the
right-side mount. The gondola also has a rear passenger seat.

## Boat

Choose **Boat** among the menu's **Vehicles** (from the map view) to put a speedboat in on the river nearest the view, facing
downstream. W/S (or the arrows) throttle and reverse, A/D steer, Space drifts, T puts it back on open water, Esc
opens the menu (Back to orbit mode exits); touch and gamepad as the car. Up to ~67 km/h; shores, quay walls and bridge piers stop it, it passes under
the bridges. The motion is `web/src/sim/craft/boat-motion.ts` (no DOM, fixed step), checked headless by `tools/boat.mjs`;
the mode is `nav/boat.ts`. The river boats (`view/boats.ts`) neither collide with nor avoid it.

Choose **Jet ski** in the same menu for one rider. It uses the boat controls, accelerates to about 76 km/h, and
leans into much tighter turns. Its bow lifts when you accelerate.

Choose **Fire boat** for the speedboat in fire service red, up to 54 km/h. C moves you to its water cannon (or a
second player takes that seat): aim at a fire on a bank and fire; the water goes up in an arc and comes down where
you aim, out to about 80 m, and three seconds of it put a fire out. It knocks enemies on foot back, unharmed.

Choose **Zille** for the long wooden river boat with an outboard, up to 31 km/h: room for a pilot and eight
passengers (C goes round the seats; more players stand on its floorboards and ride along). It keeps its line, turns
wide, slides sideways when drifted and turns on the spot at rest. Zillen stand at the landing stages and on the banks.

Choose **Kayak** for a paddled boat for one: W/S paddle forward and back, A/D steer (it turns on the spot too),
up to about 12 km/h. It is short, narrow and low, so it slips through gaps, under low footbridges and close along
the banks where the speedboat cannot. Keep paddling into a weir or a strip of land up to 16 m across with water up
to 4 m higher or lower beyond, and after a second you are carried over to that water (the Ilz dam above its mouth).
Kayaks stand close under the banks, on the Ilz too.

## Plane

Choose **Plane** among the menu's **Vehicles** (from the map view) to fly a small floatplane from where the camera is, or **Plane on
the river** to start afloat on the river nearest the view. A/D turn (it banks by itself and levels when let go), W/S
nose down/up (flight convention; "Invert pitch" under the status at the top left swaps, on a desktop), Space or R throttle up, Shift or F down (held,
stepless 0–100 %), T back to the last safe point, Esc opens the menu (Back to orbit mode exits). Touch: the left thumb is the
stick, the throttle a slider on the right. Gamepad (standard): left stick, RT/LT or the right stick's Y
for the throttle. Speed is energy: up to ~245 km/h level at full throttle, climbing costs speed, below ~86 km/h it
stalls and sinks. Touch the water slowly (≤ 130 km/h, sinking ≤ 3 m/s, wings near level) to float and taxi; past
~97 km/h with the stick pulled it takes off. Land, roofs and fast or steep water are a crash: the wreck lies where it
came down and you are on foot beside it (T puts only a flying plane back, at a safe pose ~3 s earlier). The flight is `web/src/sim/craft/plane-flight.ts` (no DOM, fixed step, all numbers in `PLANE`), checked by
`tools/plane.mjs`; the mode is `nav/plane.ts`.

**Gyroplane** starts on a clear strip of ground near the view. It seats a pilot and a passenger in tandem.
Use the same flight controls. On the ground, raise the throttle and pull the nose up after rolling. Lower the nose
while rolling after touchdown to brake. The main rotor spins with forward speed, while the rear propeller provides thrust.

**Jet** in the same panel: a small aerobatic trainer, started in the air only (it needs no runway and cannot land).
The same keys, but A/D roll (200°/s; let go and the bank holds, within ~35° of level the wings level themselves) and
W/S pitch about the wings (hold S for a loop); let go and it holds its path, so a turn is bank and pull. ~450 km/h
level at full throttle (the last 15 % of the lever drawn as the afterburner), ~630 in a dive, up to 7 g; hard pulls
bleed speed, below ~166 km/h it stalls. Any water is a splash. Its numbers are `JET` in `plane-flight.ts` (the same
core as the floatplane's, `AEROBATIC` flight law), the model `web/src/view/crafts/jet/`.

## Paraglider, hovercraft and helicopter

- **X** opens a paraglider (or the button that says so): in the air on foot (a jump, a fall, while the grappling
  hook reels you: the line is let go) it opens over you, flying on with the speed you had. Getting out (**E**) of a
  helicopter, plane or jet high in the air, as pilot or passenger, leaves you under one; the empty aircraft flies on
  unpiloted. Where none opens (too low, a wall or roof in its way, the drone) you are beside the vehicle at its
  height, falling from there. Under it E folds it away: you fall, and X opens it again.
  Steer with A/D, W is the speed bar, S brakes (flare before touching down). Hands up it glides about 8:1 at 40 km/h.
  Land on dry ground to continue on foot.
- Choose **Hovercraft** among the menu's **Vehicles** to start near the view on land or water. W thrust, S brakes then backs,
  A/D steer. It keeps its momentum and drifts through turns; approach low banks and ramps to cross between land and water.
- Choose **Helicopter** among the menu's **Vehicles** to start on clear land near the view. Space climbs, Shift descends,
  W/S tilt the nose to fly forward and back, A/D turn and Z/V (Y/V on a German keyboard) slide sideways. It gathers speed over a few seconds
  (up to 160 km/h) and settles into a hover when the stick is let go; on its skids it stays put until Space lifts it.

The left touch or gamepad stick steers and controls forward/back motion. On the helicopter, the right touch or
gamepad stick climbs and descends (up/down) and slides sideways; the gamepad triggers climb and descend too.
Their motion laws and numbers are `CRAFT` in `web/src/sim/craft/craft-motion.ts`, the models (at the walker's and the
cars' scale) one package per craft in `web/src/view/crafts/<type>/`. **Esc**, then **Back to orbit mode**, returns to the map.


## FPV Acro prototype

Start the viewer with `cd web && pnpm dev`. Choose an orbit view near where you want to start, then click
**FPV Acro** among the menu's **Vehicles**. On Windows with a controller connected, use the Windows browser and move a stick
or press a controller button so its axes appear under **Controller setup**.

1. Use **Learn axes** and follow the four stick prompts, or select and invert each axis by hand. Standard gamepads start
   with a Mode 2 layout. The live values should show positive right roll, forward pitch and right yaw.
2. Use **Calibrate range** to sample both ends of each channel. Leave the attitude sticks centred and lower throttle
   before finishing. The browser saves the profile for this device on this site.
3. Lower throttle fully and click **Arm controller**. The drone starts in the air. Around 39% throttle holds altitude
   when level. Centred attitude sticks hold the current orientation. Set camera tilt before arming.

**T** resets to the launch point, **Enter** arms the last input source again and **Esc** opens the menu (its **Back to orbit mode** returns to the map). The keyboard
option uses W/S for pitch, Z/V for roll (Y/V on a German keyboard), A/D for yaw and R/F to raise or cut throttle. It starts at hover throttle.

The flight uses independent 1 m collision data for terrain, structures and trees across the whole 9,344 × 3,456 m model.
A swept drone volume catches thin voxels even at speed. Hard impacts deflect and spin the drone briefly while it
stays armed. The drone can settle on the ground and take off again with throttle. The flight waits if a collision tile
is still loading. Moving traffic and seasonal leaf visibility are visual effects in this spike.
Roof and wall collisions follow the source voxels, including where a rendered roof or facade is smoothed.

