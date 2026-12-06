# Passau in voxels

Passau, the city of three rivers, as a playable diorama of 1 m voxels in the style of MagicaVoxel renders: 42.1 km²
within 9344 × 5760 m round the Altstadt, from the Kachlet dam to the Ingling dam and up the Ilz to Hals, built from
Bavarian open data and OpenStreetMap. Cars, trains, people and boats move on the real network; day, hour, season and
weather change the light, the trees and the lit windows. Walk, drive, fly, play together, and hold off zombies.

Live: <https://karoc123.github.io/passau-vibe-voxel/> (GitHub Pages, deployed on every push to `main`).

> **Derived from [warsaw-vibe-voxel](https://github.com/stared/warsaw-vibe-voxel) by Piotr Migdał (MIT licence, see
> `LICENSE`).** The pipeline and the viewer are his; this repository ports them to Passau and Bavarian open data.
> His write-up: [Invisible Cities, one shot](https://quesma.com/blog/invisible-cities-one-shot/). The same idea for
> Portland: [portland.ooo-yay.com](https://portland.ooo-yay.com/).

Sources, licences and photo credits: [docs/SOURCES.md](docs/SOURCES.md).

## Playing

The page opens on a start menu: alone, or on a server. **Esc** (or ☰) opens the menu in every mode: the map, **Walk
here**, **Back to orbit mode**, the graphics, and under **Sandbox** every vehicle, the time and weather, and the debug
switches. **H** lists the keys of what you are doing; a strip at the bottom left names them for the first minutes.

| Key | What |
|---|---|
| **/** · **M** · **,** | search · minimap · the whole map (a click sets a waypoint, **Backspace** clears it) |
| W A S D · Shift · Space | walk, run, jump; in a vehicle drive or fly (each vehicle: [docs/vehicles.md](docs/vehicles.md)) |
| **E** | get in or out, ride along in another player's seat, take a weapon, revive a downed player (held 3 s) |
| **1 2 3** · wheel | primary weapon, close weapon, utility |
| click · **R** · **B** | fire · reload · bandage (stand still 3 s) |
| **Q** · **X** · **C** | grappling hook · paraglider · crouch |
| **T** | in a vehicle: back to a safe spot |

A new player has bare hands and finds weapons, rounds and bandages along the footways. Zombies come out of sight round
each player: walkers, sprinters, screamers, brutes, bombers, climbers; each draws its blow back before it lands, so a
step away dodges it. At 0 health you crawl for 30 s, then get up; a teammate brings you back sooner. A phone is held
across; every control has one fixed place by a thumb.

## Hosting

On a box of its own (a Pi, a LAN server), from the repository's root: `./voxel start` serves the built page (port
8080) and the host (5300) in the background and prints the link to open; `stop`, `status`, `logs`, `restart` (after
a pull), `run` (foreground). It needs node 22 and pnpm (or corepack), and installs and builds by itself when the
commit changed.

Everyone who opens that link plays in one world. A page that loses its host retries every 3 s; back within 30 s it
is the same player in the same seat. The host keeps craters and parked vehicles only while it runs. Under WSL2 the LAN
reaches the host only with mirrored networking or a port forward. No analytics: the page loads nothing beyond its own
files and the Google font.

## Developing

```sh
cd web && pnpm install && pnpm dev     # http://localhost:5173/?view=dom&date=7-15&hour=13&weather=clear
pnpm check                             # tsc
pnpm gates                             # tsc + the fast headless checks
pnpm build                             # static site in web/dist
tools/wt.sh serve                      # a network host on port 5300 ('seed=3', 'active=600', 'interest=1500')
sh scripts/build_data.sh               # the data, from open sources (see docs/pipeline.md)
```

- **Data**: [docs/pipeline.md](docs/pipeline.md): the build's steps, regions and windows, how the sources are fused,
  the set pieces and the per-object overrides. The first build downloads ~14 GB and takes ~31 minutes; a rerun
  does only what changed.
- **Viewer** (three.js, Vite, TypeScript): the city streams in tiles of 128 × 128 cells at 1, 2, 4 or 8 m, the level
  chosen by size on screen within a triangle budget; tiles are meshed in workers. The world sim ticks in a Web
  Worker alone or on the host; the street life runs within ~350 m of each player, and further out the host keeps
  every car coarsely, as a leg.
- **Decisions**: `docs/adr/`. **Names**: `docs/GLOSSARY.md`. **Open work**: `docs/plans/todo.md`.

**URL parameters** (`web/src/main.ts`, `focus.ts`, `settings.ts`): `view=` a camera preset (`overview`, `dom`,
`oberhaus`, `fromoberhaus`, `eck`, `kachlet`, `schalding`, `hacklberg`, `ilztal`, `north`, `city`);
`cam=x,y,z,tx,ty,tz` in the project grid's metres (column = easting − 827371, row = 5390500 − northing; Ctrl+C in the
viewer copies one); `focus=bld:<id>|bld:r<id>|street:<id>` with `az=`, `el=`, `fit=`; `crop=R|x0,z0,x1,z1|fit`;
`date=M-D`, `hour=`, `weather=clear|cloudy|rain|snow`; `ui=0`; `look=d|0`; `server=ws://host:port` (bare: this
machine, 5300); `play` (no start menu); `seed=`; `zombies=`, `horde=`; `lifephys=0`, `lpnear=`, `lpmax=`;
`autores=`; `showroom[=x,z]` (the vehicles, aircraft and boats with a finer look near the camera beside their far look, round that grid
point or the view's target; `showroom=-5713,-798&cam=-5713,130,-700,-5713,65,-830` all of them on the field by the Schalding airstrip, `crop=160` enough; `&boats=x,z` the boats and the river's ships round a point of their own, on the water there: `showroom=-5713,-798&boats=-5700,-1520&cam=-5700,160,-1480,-5700,0,-1640&crop=300` on the Danube at Schalding); and the graphics settings (`res=`, `detail=`, `shadow=`, … each described in `settings.ts`; the URL wins
over what the browser stored). Page globals for tools: `__ready`, `__three`, `__streamer`, `__sim`, `__life`.

## Agent tools

All run from `web/` with no GPU. `npm` is not on PATH: use `tools/wt.sh`. In a git worktree `tools/wt.sh setup` comes
first: it fast-forwards to main and links the main checkout's `node_modules` and the pipeline's large inputs, so a
region rebuilt there needs no copy; `tools/wt.sh vite-own PORT` serves the worktree's own `web/public`. Ports 5173 and
5300 are the owner's. Each tool's header says what it checks and its options.

- **Gates: `node tools/gates.mjs`**. tsc and the headless checks in parallel; a failed gate is retried once alone.
  `--changed [REF]` runs the gates whose `paths` match what changed (before a merge), `--since ORIG_HEAD` after one;
  a change to a core file runs them all. `--list` shows every gate and checks every file of `src/` and `tools/` is
  in a gate's paths or `UNGATED`; `--full` adds the slow ones. `load` (the host under 16 players) runs last and alone;
  a busy machine can still fail it. `knip` fails on an unused file or export: a module loaded only by name goes in
  `web/knip.config.js`. The pipeline's quick gates: `scripts/check.sh` (some `--fixture` failures exist on main:
  compare against main).
- **Screenshots: `node tools/shoot.mjs`** builds and serves `dist` on 5194, shoots in headless Chrome with motion held
  still (two runs differ by < 0.02 % of pixels): `--set quick --out DIR [--compare REF]`, `--shots 'name=query'`,
  `--focus bld:<id>` (four sides, above, night). Compare only shots of the same `--gl` and `--size`. Errors are in
  `DIR/shots.json`. A whole-city shot takes up to 77 s; `?crop=R` loads only the tiles within R m (~15 s).
- **`node tools/where.mjs X,Z`** or a name: what lies there. **`node tools/playtest.mjs start`**: a host and two
  headless players (the `/playtest` skill). **`node tools/street-drive.mjs X,Z,R`**: drives every road within R m
  and reports jolts, jitter and wall hits.
- **`node tools/bench.mjs MODEL`**: one model alone (`armouredCar`, `vehicle:police:all`, `craft:fighter:both`,
  `ship:boat`, or a builder's new one as `module:view/x.ts#build`) from six sides in `data/cache/bench/MODEL/sheet.png`,
  in 1-2 s (5 s the first time); `--list` names them all, `--views` picks sides. An edit shows on the next call.
- **`node tools/preview.mjs NAME`** (also `bench.mjs set:NAME`; a set piece: stpaul, dom, oberhaus, ...): only that
  piece rebuilt over a cached snapshot of its region, rendered from N/E/S/W, from above and at eye height beside its
  Commons photographs (`scripts/preview_photos.json`) in `data/cache/preview/NAME/sheet.png`, in ~20 s; the snapshot
  takes a minute more the first time per piece and with `--fresh` (after a change to what runs before the set pieces).
- **`node tools/beside.mjs CAM`** (`?cam=` or any page query): this worktree's `src` and `web/public` beside the
  main checkout's, same view, one PNG in `data/cache/beside/` with the share of pixels that differ; `--branch DIR`,
  `--base DIR`. ~15 s (35 s cold).
- bench, preview, beside and the browser gates share headless Chromes and one dev-mode vite per checkout, kept
  running by `tools/keeper.mjs` (started on first use, gone after 30 idle minutes; `node tools/keeper.mjs
  status|stop`; stop it after editing the keeper itself).
- **`uv run python scripts/look.py building|street ID`**: the orthophoto, surface model and LoD2 round one object,
  and what its parameters come from (before writing an override).

Gotcha: building ids are 16-bit end to end; the map's stay below 60000, 60000–65535 are players' builds.

## Known limits

- Windows are procedural, from floor height and material, not real window positions; lit windows at night follow
  Warsaw's statistics (`web/public/data/windows.json`, inherited), the night lighting is placed by rule.
- The surface model is matched from aerial images: noisier than LiDAR on roofs.
- Only the set pieces (docs/pipeline.md) have hand-made detail; the Rathaus tower and most churches are as the data
  gives them, the bridges as their tags and a few overrides describe them.
- Boats' numbers, timetables and the high-water stop are rules of thumb, not real schedules.
- The survey's parked cars are not drawn (their car parks and kerbs are bare ground); the traffic is simulated.
