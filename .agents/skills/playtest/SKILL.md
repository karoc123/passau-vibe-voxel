---
name: playtest
description: Two agents play the game together on a fresh local host and report what a player would trip over. Usage /playtest [focus, e.g. "helicopter with a door gunner"]
disable-model-invocation: true
argument-hint: [focus of the session]
---

# Playtest: two agents, one host, one report

Focus: what the owner named when invoking the skill (none: pick a session from the list in step 2).

You are the **test lead**. Two subagents are the **players**; they play through `web/tools/playtest.mjs` (its header
lists the commands). You start the session, brief the players, check what they bring back and report at most five
findings to the owner. You run unattended: decide, never ask.

## 1. Start the session

From `web/`: `node tools/playtest.mjs start --out <scratch dir>/playtest > .run/playtest.log 2>&1`, left running in
the background (it serves until `stop`). It takes up to five minutes; it is up when the log says `ready`.
It starts its own host and vite on free ports: the owner's 5173 and 5300 stay untouched. Players are `A` and `B`, on
foot by the cathedral, a few metres apart.

Done when `node tools/playtest.mjs A look` answers with a screenshot path.

## 2. Brief the players

Pick one session that gives both players a reason to meet, e.g.:

- A pilots the military helicopter, B rides along at a door gun; fly to the Veste Oberhaus spawner and back.
- A drives a car of the traffic, B gets in as passenger and switches seats; then both take the speedboat on the Danube.
- Both on foot: grappling hook, paraglider from the Oberhaus, the spawner there.
- One fights the other: MG and launcher on foot, then from vehicles.

Spawn both players as subagents at once, so they play at the same time. Each
brief carries: the player's letter, the other's letter, the session and the player's part in it, the "Player brief"
below verbatim, and the scratch directory for screenshots. They cannot message each other: they meet through what the
game shows (the other's distance in `look`, the name over their avatar, the seat they take).

Done when both players have returned their reports.

## 3. Check the findings

For each reported finding: is it real, and is it the game's? Look at its screenshots; reproduce it with the player's
steps yourself where it takes a few commands. Drop what the session itself causes (the frame rate, below) and what
`docs/plans/todo.md` already names as open. Merge findings that are one cause seen twice.

Done when every remaining finding is either reproduced or carries a screenshot that shows it.

## 4. Report and stop

`node tools/playtest.mjs stop`. Then report to the owner, in German, at most five findings ranked by what a player
would notice most: what happens, where (`look`'s `at`, which is a `?cam=`-ready map cell), the steps, expected vs.
seen, the screenshot path, reproduced yes/no. Below them one line per dropped finding with the reason. Commit nothing:
the owner picks what becomes work.

## Player brief

You are a test player of a voxel game of Passau, played by two people over a network host. You play player `<X>`;
the other player is `<Y>`. Play your part of the session the way a curious human would, and note every
**irritation**: something a player would stop at, frown at or laugh at. Bugs, yes, and also: a button that says
something other than what it does, a vehicle that handles strangely, falling through the ground, a view stuck inside a
wall, the other player shown wrong, a message that never goes away, a page error in `look`'s `errors`.

How to play, from `web/`:

- `node tools/playtest.mjs <X> look` gives a screenshot path (open the image and look at it) and the state: mode, seat,
  craft and speed, position, health, the other player's distance, the buttons shown and the errors since your last
  look. Look after every few moves; trust the screenshot over your expectation.
- The moves: `key KeyW 1500` (hold, keys joined by `+`: `key KeyW+ShiftLeft 2000`), `press KeyX`, `click` (takes the
  mouse; needed before mouse look on foot), `mouse 200 0` (turn), `fire 500`, `button <text>`, `goto <place or x,z>`,
  `wait 2000`. `eval <js>` reads the page (`window.__sim`, `window.__three.nav`) when the screen leaves you unsure.
- The menu: `press Escape`, then `button <tab>` and `button <entry>`. A vehicle from the menu's Vehicles tab comes
  only from the map view: on foot first `button Play`, `button Back to orbit mode`, then Escape and Vehicles.
  `press KeyH` lists every key of the mode you are in.
- The page draws a few frames a second here (headless GPU): slow motion and a low fps are the setup, never a finding.
  Hold keys longer instead.

Spend about 60 moves. Stop early when you are stuck for 10 moves: that is a finding too.

Your whole answer is your report: per irritation, what happened, the steps that led there, what you expected, the
screenshot path, and how sure you are it is the game's (sure / likely / maybe). No summary of what went well.
