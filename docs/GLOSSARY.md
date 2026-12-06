# Glossary

The words the owner and the code use for the same thing. One name per thing; use these in code, docs and talk.

## Modes of the player

- **Orbit mode**: the map view the page starts in; the city dragged, turned and zoomed from above, a double-click
  flies there. The player has no body in it and is seen by nobody. Not "free camera".
- **Walk**: on foot, first person (walker, avatar). Swims in deep water.
- **Figure**: the body on foot as drawn and as it meets the world (a player's avatar, an NPC, a **passer-by** of the
  street life, a **rider** on a bike or a motorbike, a craft's own pilot): three quarters of a grown-up, about 1.4 m,
  the eyes at about 1.28 m; it climbs a block's step all the same.
- **Ride**: following a person or a car, or driving a car (the car driven is a craft on the ride's camera).
- **Craft**: a vehicle that owns the camera and the input; every vehicle but a car. A craft type is a package.
- **Family**: the core a craft runs, so its law, events and wire state. One kind of shell flies a family's crafts.
- **Helicopter**: the light, unarmed one, a two-seater (pilot and one passenger).
- **Fire helicopter**: the light helicopter's airframe in yellow and red with a **water bucket** on a long line under
  it: dipped into the river it fills, and its pilot drops the water on a fire (left mouse, G, or Drop). `fireHelicopter`
  in code. Not "firefighting helicopter" or "water bomber"; the bucket is not a "tank".
- **Fire boat**: the speedboat's hull in red with blue lights, its gun post carrying a **water cannon** that lobs its
  water in an arc onto a bank: a pilot and its gunner. `fireBoat` in code, its cannon `monitor`. Not "fireboat" or
  "fire tug".
- **Kayak**: a boat its one rider paddles: about 12 km/h, turning on the spot, low and narrow enough for gaps and
  low bridges the speedboat does not pass; its rider is drawn with a paddle stroking. Stands of them close under the
  rivers' banks. `kayak` in code. Not "canoe" (an open boat, knelt in).
- **Carried over**: the kayak lifted over a weir or a narrow strip of land to the water beyond, up or down, when its
  rider keeps paddling into the bank there; not "portage" in the game's words.
- **Zille**: the long flat-bottomed wooden river boat with an outboard, the boat for a group: a pilot at the tiller,
  eight passengers on its thwarts, anyone else standing on its floorboards. `zille` in code (plural Zillen). Not
  "barge", "punt" or "longboat".
- **Military helicopter**: a bigger helicopter with its own numbers and four seats: the pilot, a **door gun** each
  side (a gunner's seat), a bench without a gun. Its pilot flies for the gunners. `gunship` in code. Not "attack helicopter"
  or "armed helicopter".
- **Combat plane**: the craft on the floatplane's flight with its own numbers and a heavy machine gun fixed in its
  nose; its pilot aims by flying. `fighter` in code. Not "warplane" or "armed floatplane".
- **Bomber plane**: a twin-engined plane on wheels: its pilot flies, the **bomb sight** in its glazed nose (a gunner's
  seat) drops its bombs. From the sandbox it starts in the air. `bomberPlane` in code. Not "bomber" alone (the zombie
  that bursts).
- **Glider**: a one-seat plane with long wings and no engine: it glides about 30 to 1 at 90 km/h and lands on its
  skid and wheel on flat open ground. It stands at the grass strips, where the **winch** (Space) pulls it up its
  cable to about 300 m and lets it go (by itself at the top, or Shift). From the sandbox it starts in the air. Not
  "sailplane". A **thermal** is a column of rising air over sunny ground (fields, villages, bare land), never over
  woods or water, the same at every season and hour; circled tightly it lifts the glider, elsewhere the air sinks.
- **Armoured car**: a car on four big wheels for four, up to 50 km/h: the driver, the **turret** (a heavy machine gun)
  on its roof (a gunner's seat, turning with its aim), two seats. Bullets and blades do it no harm, a blast does.
  Reached from the menu's Vehicles. `armouredCar` in code. Not "tank" (it has no tracks) or "APC".
- **Bicycle**: a car its one rider pedals: about 23 km/h on the flat, slower uphill, freewheeling faster downhill; it
  leans into turns and fits footways and park paths. Stands of them by the rivers; a hard crash throws the rider off.
  The street life's cyclists are passers-by, not bicycles. Not "bike" (that is the motorbike's short name in code).
- **Quad**: a car its one rider sits astride, a passenger behind, for forest and field tracks: all four wheels
  driven, about 60 km/h, light and bouncy, up raw slopes the off-roader gives up on. One stand at most a block, on a
  track out among fields or trees away from the roads; never in the traffic. Not "ATV" or "quad bike".
- **Jetpack**: a craft worn on the back: on its feet its wearer walks, Space lifts them off, and in the air it holds
  the height until let down; out of charge or walked off a roof unlit, it falls as a body does. **Put on** and **take
  off** (E), not "board" or "get in". Not "rocket pack" or "jet suit".
- **Wingsuit**: a craft worn, with wings between arms and legs: on its feet its wearer walks, off an edge it glides
  fast and low (about 6 to 1), W dives, S flares into a swoop up; X or E in the air opens the paraglider in its
  place. Put on and taken off as the jetpack is. Not "flying suit" or "squirrel suit".
- **Skateboard**: a craft its rider stands on across the deck: pushed (W), braked (S), carved (A/D), it rolls on and
  coasts to a stop. **Step on** and **step off** (E). An **ollie** (Space) pops it about 1.2 m up; in the air A/D spin
  it. A **manual** (Shift held) rolls on the back wheels, losing no speed to them. Landed on a **rail** from above it
  **grinds** along it (the board along) or **slides** (across), until the rail ends, it stalls or Space hops it off.
- **Rail**: what a skateboard grinds: a street's **kerb** where it has a sidewalk (not round a crossing), a handrail,
  a guard rail or a low wall, at the height they are drawn. Not a fence, and no voxel: a voxel's edge is a ledge.
- **Passenger**: riding along in a car or craft another player drives or flies; steers nothing.
- **Opened car**: a car drawn with someone in it: its windows see-through (**panes**), its cabin hollowed. Every other
  car keeps a solid cabin with dark glass in the same places.
- **Boarding**: getting into a vehicle from foot beside it; a vehicle may be moving, at any speed.
- **Bail out**: getting out (X) of an aircraft high in the air, pilot or passenger: the player hangs under an open
  paraglider beside it, clear of it, and the aircraft flies on empty (a helicopter keeps its speed and sinks). Where no paraglider opens the player starts beside the aircraft and falls;
  standing on the ground X gets out onto foot. Not "eject" or "deploy".
- **Open**, **fold away**: what X does with the paraglider: opened over a player in the air on foot (a jump, a
  fall, on the grappling hook's line), folded away from under it into a fall on foot. Not "release", "canopy button" or "let go".
- **Grappling hook**: a line fired at a voxel or a vehicle in range that reels the player there (onto a vehicle's
  roof), on foot or under the paraglider; **reel**: the pull; **hang**: held on the line high on a wall; **hold**: the
  spot on a vehicle the line follows. Not "grapple" or "rope".
- **Mouse look**: in every vehicle the player sits in, the mouse is taken and swings the chase or seat view as a
  drag does (a pilot's swings back behind after a moment); at a gun it aims.
- **Menu**: what Esc (or ☰, top left) opens in every mode: Resume and its **tabs**, one section shown at a time. Not
  "pause menu": the world goes on.
- **Help**: the keys of the situation the player is in (the map, on foot, each vehicle, at a gun, riding along), or on
  a touch screen what the thumbs do. **Key strip**: its first keys at the bottom left of a desktop. Not "legend".
- **Sandbox**: the menu's part that grants things for trying out (a vehicle is put down near the view with the player
  in it). Not "debug menu".
- **Status**: top left beside ☰, what the vehicle the player is in has to say (speed, height, a message).
- **Start menu**: where a page begins: alone (the host in its worker) or on a server.

## World and multiplayer

- **Host**: the one place the world is simulated (in a browser's worker alone, or `serve` for several players).
- **Page**: the browser side of a player: draws and takes input; its walk is its own, the rest the host's.
- **Session**: one player's connection to a host.
- **Player name**: the name a player chose for the others (optional; else their id, p1, p2, ...); the host cleans it.
- **Ping**: the page's round trip to a host on the network, ms.
- **Prediction**: the page running its player's own craft or car ahead from its input, corrected to each snapshot (the
  correction blended out, a big one shown at once). Not "client-side physics".
- **Tick**: one step of the host's simulation (30 a second); the budget is its 33 ms.
- **Snapshot**: what a host sends a session each tick about what lies near that player.
- **Presence**: a place the host keeps living (street life, traffic) because a player is there.
- **Log**: the host's ordered list of the world's edits (voxel ops and resets); every page mirrors it and derives its
  views (columns, meshes, collision) from the files and the log. Not "deltas".
- **Roster**: every car of the city, the host's. A **leg** is one of them outside every player's ring, kept coarsely
  on its road; inside a ring the same car (same id) is in the full traffic. Not "far car", not "flow".
- **Overload**: the host over its tick; it gives way in a fixed order (people, cars, send rate).
- **PROTOCOL**: the number page and host must share; bumped when the wire or the shared code changes.

## Map data

- **Node**: one file of tiles (an octree node) the page and the host stream in.
- **Region**: a block of the map the pipeline builds at once.
- **Stretch**: a piece of river with one water level, between weirs (map config).
- **Gate**: an automated check guarding what a player would notice (`web/tools/gates.mjs`).
- **Cap**: a 1 m column's top drawn as a sloped quad (four corner heights) instead of its voxel's flat top: what
  wheels and feet stand on.
- **Rule building**: a building drawn by rule instead of as surveyed: its outline straightened to one or two
  rectangles, a **rule roof** of one type (flat, with a parapet on halls; shed, gable, hip, mansard) from its
  surveyed eaves to its ridge. Its counterpart, a **tidied roof**: the survey's (LoD2's) roof with dormers, spikes
  and near levels taken out (a building no two rectangles cover). A **landmark** keeps its outline and roof as
  surveyed: churches, castles and their grounds, towers, buildings with OSM parts or a curated override.

## Game building blocks

- **Life**: what has health: a player (wherever they are: on foot, at a wheel, along for the ride), a car, a craft,
  an NPC. Not "entity": a player's avatar is an entity, their health stays with the player.
- **Health**: a life's points, 0 to its type's max; the host's alone, pages are told.
- **Damage kind**: what did the harm (a bullet, a blast, a crash, ...); each type takes each kind by a factor of its
  own.
- **Toughness**: a type's health as data: max, the factor per damage kind, the share passed to those in a vehicle
  (through), the speed a crash or a fall is taken at without harm (safe).
- **Down**: a player at 0: steers, walks and fires nothing until **back** (full health, on foot where they last
  stood on the ground).
- **Wreck**: a vehicle at 0: its driver's or pilot's controls dead, that seat refused; those in it are not harmed by
  that. A wreck is charred. Not "destroyed". **Crashed**: a craft whose crash made it a wreck: it lies where it came
  down, those in it put on foot beside it.
- **Tank**: a vehicle's fuel, full at the start, burnt by load; **empty**: no power (not a wreck: not charred,
  its seat free). The paraglider and the drone have none. **Charge**: the jetpack's tank, burnt only by thrust and
  filled again on its feet; its gauge says Charge. **Power**: what drives a vehicle; a wreck or an empty tank
  cuts it. **Gauge**: the HUD's fuel bar.
- **Placed vehicle**: a vehicle the host put in the world for anyone to take (not spawned from the sandbox).
- **Stand**: where a placed vehicle of one class stands, found from the map's voxels and roads by the data build (by
  the host when the build has none); **stocked** with a real vehicle while a player is near, drawn by the page alone
  further off; **used** once its vehicle is taken, moved, harmed or wrecked (the vehicle
  then a left one like any other), **refilled** a while later out of sight.
- **Zone**: a marked area, a circle with a colour, one at a time: put down and cleared by a host control (in the
  sandbox from the menu's Debug), drawn as a wall in the world and a ring on the maps; the host tells when a player in
  the world comes **into** it or goes **out of** it. What it is for (extraction, an objective) is a round's rule, not
  the zone's. Not "area", "region" or "trigger".
- **Round**: one mission played by the team, decided by the host: the **lobby** (the free world while the players
  tick **ready** and choose mission and difficulty), the **countdown**, the **drop** (each player put on foot at a spot
  of their own; a **late joiner** near the team), the clock, the **result** (won or lost), then the world **reset**
  whole. Not "match", "game" or "session" (a session is a player's link to the host).
- **Mission**: what a round is about, as data: its ground (drop, extraction zone, clock) and its **phases** in order,
  each with what entering it does, what ends it and what loses the round meanwhile, in a small fixed vocabulary. Not
  "level", "scenario" or "quest". A phase is not a round's lobby/live/result (those are the round's **states** in
  speech, `phase` in the code's round state).
- **Quest tracker**: the round's box on the right of the screen: the mission, its clock and the lines of the phase
  under way (a count, a phase's clock, how far its place is; ticked when done). Not "HUD line", "objectives panel".
- **Fire**: a point that burns, flames and smoke, harming whoever stands in it; lit by a host control (in the sandbox
  from the menu's Debug), and every wreck burns. The fire engine's water cannon puts one out in a few seconds; it does
  not spread, and so do the hose and the fire extinguisher. Not "blaze"; to **light** one (the control's name: "fire"
  is a weapon's shot).
- **Hose**: pulled off a fire engine's tail by a player on foot (E), in their hands in place of what their utility slot
  holds, drawn sagging from the engine to the nozzle; it winds back when put back, let go, walked out past 40 m, or
  its player leaves their feet. Its stream, like the water cannon's, knocks enemies on foot back unharmed. Not "pipe".
- **Load** (of water): a sixteenth of the fire helicopter's bucket let go at once, falling; where it comes down it
  does what the water cannon's stream does, more of it at once. The fire boat's cannon throws its water as loads too. Not "drop" (a drop is a single drip off the bucket).
- **Fire extinguisher**: a utility-slot item found as loot that sprays powder at fires for a few seconds and is gone
  once empty. Not "extinguisher gun".
- **Air strike**: a circle marked by a blinking red ring on the ground, then 5 s later bombs bursting in it one after
  another, each a crater; called by a host control (in the sandbox from the menu's Debug). No plane is drawn. Not
  "bombardment" or "airstrike".
- **Supply drop**: a plane called by a host control (in the sandbox from the menu's Debug) passes high over a spot and
  drops a **crate** there under a parachute; smoke rises where it lies, its load (a strong weapon, rounds for it,
  bandages) lies beside it to be taken as any loot. Not "airdrop" or "care package".
- **Poison cloud**: one area a host control puts down (in the sandbox from the menu's Debug), drawn as a green dome,
  where every player in the world, in a vehicle too, slowly loses health; it stays until the control clears it. Not
  "gas" or "toxic zone"; unlike the **zone** it harms.
- **Transmitter**: one object a host control puts down (in the sandbox from the menu's Debug), a case with a mast,
  started with E beside it; it **sends** only while a player is in its area (a circle drawn as the zone's wall, in
  amber) and waits while none is, and while it sends it is a decoy drawing the zombies round it. Not "radio" or
  "beacon".
- **Flag**: a point a player puts on the full map (a right click or a held tap) for every player to see on both maps
  for 30 s, a player's last one each; nothing in the world. Unlike the **waypoint**, the page's own. Not "ping" (that
  is the round trip) or "marker".
- **Landing room**: level, dry, open ground round a point, wide enough to set a craft down on.
- **Asleep**: a placed craft not yet touched: not stepped, sent once.
- **NPC**: a body on foot the host runs (no player behind it), by the players' walk; drawn as an avatar. Not "bot".
  An enemy NPC keeps a **duty**: a **guard** stands at its **post** facing one way, a **patrol** walks its **loop**.
- **Mind**: an enemy NPC's state machine: **post**, **attack** (a player, on foot or in a vehicle, noticed by a clear
  sight line in its **field of view**, ~120° ahead: fires, follows
  a little), **search** (walks to where it last saw them, looks round), **back** (to its post). Not "AI". Hit, a
  guard takes **cover**: a spot near whose voxels hide its body from the shooter, not its eyes, and fires from there.
- **Enemy kind**: what an enemy NPC is, a package each: the **guard** (a spawner's, with a gun) or a **zombie** kind.
  The zombies are the **crowd's enemies**: put down round the
  players at the world's **zombie rate**, a group now and then a **horde**. Not "monster", not "mob".
- **Bystander**: what a zombie goes for besides the players: a person of the crowd or a spawner's guard. A person near
  a zombie, or hurt, runs (panics) for a while.
- **Windup**: the time a blow is drawn back before it lands, an enemy's or a close weapon's; shown as a **warning**.
  **Knock**: how far a blow throws a body back. Not "telegraph", not "swing delay".
- **Mount**: a weapon fixed to a seat of a vehicle's type, in its data: the point a shot leaves from, its **swing**
  (how far either side of its middle off the bow it turns) and its pitch's limits; at a **stop** the crosshair greys.
  A **nose mount** turns with the vehicle's nose, pitch too (the combat plane's). Not "turret".
- **Mount aim**: where a gunner has their mount's gun: its turn off the mount's middle and its pitch, held within the
  swing and the pitch's limits. Each page draws the gun turned so, its **muzzle** (the barrel's end) where its flash
  shows. `aim` in the snapshot's passengers and the aim command.
- **Gunner**: a passenger at a mount; no role of its own. Not "co-pilot".
- **Heavy machine gun**: the gun of the armoured car's turret, the speedboat, the military helicopter's doors and the
  combat plane's nose; harder per hit than the carried MG. The anti-aircraft gun's own gun hits hardest. A mount's gun
  never runs dry but runs hot: its **heat** fills while it fires and drains while it rests, and at full it stops
  until it has cooled. `hmg` and `autocannon` in code. Not "overheat meter", not "ammo".
- **Aim point**: the world point under a gunner's crosshair (a pilot's: along the nose) as their page sees it, sent
  with each shot; the host aims at it from the mount where it has the vehicle.
- **Gunsight**: the combat plane's dot, where its nose points at its gun's range.
- **Seat switch**: one key (or, on a touch screen, one button: "Change seat") to the next free seat of the own
  vehicle, any with more than one seat: the controls, each gun, the plain seats, round again. The host picks it.
- **Spawner**: a chosen place where a **squad** of enemy NPCs keeps watch; **manned** when a player
  comes near (never in front of one), **stood down** once all are far, **cleared** when its squad is dead, **refilled** a
  while after its first loss. Not "camp", "outpost" or "base".
- **Lookout**: an enemy NPC that guards a high place of a spawner with numbers of its own (a long sight, a tight
  spread, no leash) and fires at players in vehicles as on foot; air defence's first step. Not "flak" or "sniper".
- **Anti-aircraft gun**: a vehicle that stands where it is put, with no drive and one seat, its gunner's, at a mount
  that turns all round and up to the sky; a spawner's is manned by an NPC gunner, whom hits on the gun reach as they
  would a player there; once that one is shot, anyone may take the seat. Not "flak", "turret" or "AA".
- **Enemy plane**: a combat plane flown by an NPC **pilot** with a player's input and trigger; a spawner's alarm calls
  it, it appears and goes out of sight, makes **passes** at a player (turn in, a shallow dive with a few seconds of
  fire, pull out, climb away) with pauses between, and its pilot dies with it. Not "bot", "AI plane" or "bomber".
- **Leash**: how far an NPC follows or searches from its post. **Alarm**: an NPC that notices a player telling its
  squad.
- **Spread**: how far an NPC's aim strays from where it aims, more the further off.
- **Incoming fire**: a shot or blast that met the page's player (a **hit**: their body or the vehicle they sit in) or
  passed close (a **near miss**), read by their page from the host's events. **Arc**: its mark on a ring round the
  screen's middle, towards where it came from as the view looks. Not "damage indicator".
- **Dead**: an NPC at 0: lies where it fell, no target and no body to shots, taken away after a while. A player is
  down, never dead.
- **Walkable grid**: the host's cells, a metre each, round an NPC, each with the floor a walker stands on there (or
  none), read from the voxels as a search reaches them; **stale** once an edit touches it.
- **Way**: the points an NPC walks to in turn, found on a walkable grid. Not "path" (a road's or footpath's line).
- **Piece**: voxels a blast or a dig cut free of the world: nothing joins them to the floor any more. It **falls**
  as a whole and is put down as the same voxels where it lands. **Crumb**: a piece too small to fall, gone with the
  blast. **Held up**: joined to the floor through other voxels. Not "debris", not "rubble" (there is none).
