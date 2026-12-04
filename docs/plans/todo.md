# To do

Open work only. When something lands, delete its line.

## Game building blocks (owner)

A stable framework first, the game later: blocks that combine, so concepts are tried fast. The whole map, moving by
air, water and land; no house or alley fights. Loot and routes wait for a concept.

Numbers to try in play: the enemies on foot and their spawners; the fuel tank's minutes; the gunner's swing; the
grappling hook; the lookout and the anti-aircraft gun at the Oberhaus; the combat plane and its swing; the enemy plane
and its feel at the Oberhaus; the military helicopter's swing and its drawn tilt against the level mount; health and
damage (a hard landing or a drone's bump may wreck too readily); placed vehicles' wake and refill.

Open:
- More spawners. NPCs in vehicles only once enemies on foot have been seen and played.
- Perception (sight lines, noise) in small steps.
- The enemy plane: boarding a moored plane at the shore, the pilot bailing out on a paraglider, an NPC on a seat as a
  body of its own.
- The military helicopter: firing from a pass at speed, a place on the map once the Oberhaus spawner is cleared, NPC
  door gunners.
- Placed vehicles: how and where, refined with the owner; the draw cost of many standing crafts on the phone.
- Dogfights later, not ruled out. Wind and weather later.
- Traffic gridlock: the double signalled junction at map 6400,2735 locks box-busy for minutes in the evening rush.
- Roofs: the rule buildings' `slopes` look is on, for the owner to look at in the viewer.

Standing rules: desktop first, and the phone must keep running well (the owner tests on it); the traffic sim is
frozen (fixes only); meadows and roofs are never smoothed.

## The map's look (owner)

Goal: plays well and looks good, Passau recognisable on a meta level; "prettier" means drawn differently, not more
expensive.
- Trees as instanced voxel models, a study on an agent branch waiting for the owner: costs more triangles so far;
  next the budget, per-tile culling, impostors far. A hit tree goes, a stump stays.
- Then: the play places (proposed, the owner votes); the house kit at the owner's street once the style is picked;
  the quarters' identity after that (not every settlement a highlight).

## Airfields

- Helipads on roofs (with ladders up to them), once the airfields are seen and lit.

## The gamemaster (owner)

- The gamemaster through the controls: `gamemaster.md`.

## Now: the server (ADR 0041)

- Measure a host on a Raspberry Pi; only then compact the wire or move a hot part to Rust.

## Later, in this order of likelihood

- Overload: the third step thins a whole session's snapshots, not the others' agents inside one; that needs the
  agent wire to keep what a snapshot leaves out. Cars given back refill slowly, from the sources.
- Bandwidth (owner: at most 20 kB/s mean and 50 peak a player, phones over the internet): `ws-smoke`, `load` and
  `drive-bytes` hold it. Most of a round's bytes are the moving bodies of every tick. Not measured: a busy square, a
  late joiner after many craters, a phone on 4G. Binary only after a Pi measurement.
- Host tick under sustained fire: the shots' flight and traces and deflating the snapshots are the largest shares.
- The page under a volley (`volley`): if a real phone shows hitches, make a crater's columns in the mesher worker
  instead of on the page.
- A headless probe mode (no city, players placed, an item, a round end).
- Lag compensation for hits.
- Host lags, once a dump (`./voxel dump`) points at the host and not at what part: a CPU profile on demand
  (`./voxel profile S`, Node's own inspector, no package); bots that walk, drive and fire against a remote host (the
  `load` gate's clients, aimed at a URL).
- Gates: many guard `src/sim/**`, so a sim change starts most of them. Merge those guarding the same, narrow the
  paths, drop what no longer guards what a player notices.

## On hold until the game is decided (owner)

- Once a concept is picked: player building (anywhere, or own plots only; may players rebuild or tear down the
  imported houses for good?). Destruction resets at a round's end (`gamemaster.md`).
- Creative mode (the map maintained by hand, kept apart from a round's damage): who may write (the team only, never
  in a deployed build), where the edits live, how they survive a pipeline rebuild. A concept first.
- Enterable houses: probed, on hold (`building-looks.md`).
- Owner question: does a house undercut by blasts fall (a rule of the game, `house-interiors.md`)?

## Pipeline and city

- A house blown open shows plain blocks inside (ADR 0031): the owner picks the tones and whether the storeys' bands
  stay, on desktop and phone. Not done: a filled eave step's fascia into a crater keeps the roof's look.
- Road spots the general fixes leave: `roads.md`.
- `voxelize.py` stage split (each stage a function over a context, one per commit under the golden check): only when a
  pipeline feature needs it.

## Small defects

- The presence radius and delay that keep edits and left vehicles are guesses.
- Temporary damage needs the tile cache to expose a node's raw files.
- Kept things: crafts and cars left go once the presence delay runs out (only craters last, until the host
  restarts); wrecks are kept as cars.
- Solo, the worker and the page each fetch and decode the nodes round the player. A channel from page to worker only
  when a measurement shows the start waits.
- The own car is predicted only over a network, so in solo it answers a little later. Its page world has the terrain
  alone: the traffic, other players' cars and coaches come as corrections, and along a wall the two worlds part often.
- Prediction: an event told ahead that the host then never has (a plane's crash on a craft that turned away within a
  round trip) stays told. Rare; taking it back runs through the client, the craft link and the plane's nav.
- A helicopter on a vessel's deck: the page's run ahead sets it down but does not carry it, so a snapshot corrects
  it. The other crafts meet a deck as a wall.
- A fast low plane on a phone: the near ground's finest level reaches too short a way ahead (the draw budget, not the
  stream), and long frames come a few times a minute (`fly-stream`). Not measured: the GPU's uploads, the workers on a
  slow CPU.
- A coloured light at night at voxel 1005,79,2339 (a car park in the forest; nothing in the map data lights there):
  look at it in the viewer some time (low priority).

## Owner questions (asked in chat when they matter)

- The viewer's credits line: iNaturalist (tree species) and the Bundeswaldinventur in it, or the sources file enough?
- The Grubweg label sits 10 m inside the map's east edge: move it 100–200 m west?
- Winter: the old town's sett carriageways keep the pavements' patchy snow (the page cannot tell sett road from sett
  square); an even slush cover would need a colour of their own.
