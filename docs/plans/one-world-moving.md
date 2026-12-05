# One world, part two: what moves and what is seen from afar

Adds to `one-world.md` (steps 0–4 stand). Checked against the code and measured on 2026-12-05 on the WSL box under
load 21 on 20 cores, so times are upper bounds. *measured*: `web/.run/measure-moving.mjs` (the host and the page's
own client module on the real data, in Node) and a two-page `playtest.mjs` session in headless Chrome. *computed*:
arithmetic on measured numbers. *estimated*: a guess, method given.

## What was measured

**The one-circle finding is wrong; the symptom is real.** The comment in `world-sim.ts` is stale. The host keeps one
circle per player (two players 1139 m apart: 2 regions, 69 + 102 agents, tick 1.2 ms; *measured*). But a session is
sent cars only within 400 m of its own player (`interest.ts`), and its page draws flow on every road it is sent no car
of. So player B looking at player A's streets is sent 0 of the host's 57 agents there and draws 64 flow cars of its
own in their place (Node); in Chrome with a real host: 63 and 81 flow cars inside the other's circle (*measured*).
Two players never see the same far car.

**A second cause of "vanish when close, back when zoomed out".** The page cuts flow out within 350 m of the *camera*;
the host's agents live within 350 m of the *focus* (what is looked at). Zoomed out, the two centres are hundreds of
metres apart, and a road holds flow or agents depending on where the camera is, not on what the host simulates.

**What a player sees** (weekday 8 h, 13 h in brackets; 1080 px high, 74° view; "unhidden" = a line of sight over
the 1 m columns, trees not counted, so a little high):

| spot | agents in ring | of them in view / unhidden | flow cars 350–1500 m all round | in view | unhidden |
|---|---|---|---|---|---|
| old-town alley, on foot | 69 (52) | 16 / 0 (12 / 0) | 777 (572) | 163 (117) | 0 (0) |
| main road (3 lanes), on foot | 149 | 39 / 36 | 906 | 340 | 67, 20 of them nearer than 700 m |
| Schanzl bridge deck, on foot | 115 (88) | 32 / 15 (23 / 11) | 846 (618) | 231 (167) | 9–18 (15) |
| from Veste Oberhaus | 87 (66) | 25 / 21 (22 / 20) | 666 (501) | 297 (215) | 151 (111) |
| orbit 800 m out, over the cathedral | 69 (52) | 67 / 48 (51 / 39) | 639 (474) | 353 (263) | 281 (209) |
| whole-map view (camera 7 km up) | 71 (52) | all | 70 (51), round a camera off the map | all | all, each under 0.5 px |

The map screen is a 2D picture with no vehicles (code). A car is 9 × 3 px at 350 m, 4.6 × 1.5 at 700 m, 2.2 × 0.7 at
1500 m; a person is 6.5 px tall at 200 m, 3.2 at 400 m (*computed*). People have no far form: sent to 200 m, none
beyond.

**The whole city:** 492 lane-km, 4120 roads of 112 m mean; flow holds 815 cars at 3 h, 3940 at 8 h, 2965 at 13 h,
4046 at 17 h (*measured*). So the owner is right: a player on the ground sees 0–70 far cars, from a height 110–280,
never thousands, and the page computes 500–900 poses a frame to show them.

**Costs:** a ring of 350 m is 0.6–2.7 ms a tick; one of 1000 m (446 cars, 358 people) 3.9 ms; 700 cars and 762 people
6.2 ms (*measured*). The whole city as full agents is about 36 ms a tick against 33 (*computed*): the first
architect's "not affordable" holds for full agents. A car that is only a point on a road, moved by the road's speed,
with a turn at each end: 4427 of them cost 0.40 ms a tick stepped naively 30 times a second, and each changes road
0.088 times a second, 389 road changes a second city-wide (*measured*). Wire today: 7.9 kB/s mean, 13.5 peak a
player with 16 players (`load`); a driver with 136 cars sent 6.8 kB/s (`drive-bytes`); the limit is 20 / 50.

## The class behind the symptoms

Every symptom is one of two mistakes. **Two authors:** the same thing is made twice by different rules (flow and
agents; the timetable and the voxels; each player's own flow). **A coarse form that decides again:** a far or coarse
form works a fact out for itself instead of reducing the fine form's result (coarse tiles ignore edits; the shader
drops every leaf at 1 m and keeps brown blocks at 2–8 m, `leafGone(…, fine)`; boxes for far vehicles). The first
architect's answer for traffic keeps two authors and makes them agree by rule. The concepts below differ in how many
authors remain.

## Concepts

### A. The picture reads the world (the first architect's steps 5–7)

Flow stays a function every page computes; it also reads the ways and stops at a break; the host tells each page
which cells it simulates.
- Truth: two (agents on the host, the function on each page), kept apart by cells.
- Far to near: a spawned agent is put on a flow car (250 of 250 today), then drives differently; the flow car's twin
  loops on its road for everyone else. Two players: agree only if the host also sends every other player's cells.
- Destruction: a flow car ends at the break. It cannot fall, so "cars drive into gaps" holds near only. Each page
  needs the ways view, so it loads the 1 m files of every edited node on a road it draws flow on.
- Cost: host 0, wire 0, page as today plus those files. Test: flow equality in Node, as today.
- Breaks: nothing. Deletes: nothing. Trains need a third kind of log entry (wreck facts) so pages can leave runs out.

### B. One roster: everything far is on rails, and the host owns the rails

The trains already show the form: a mover is a *leg*, (path, lane, place at a tick, speed, acceleration), and where
it is is a function of the clock. Make that the one far form of every vehicle and let only the host write legs.
- Truth: one. The host holds every car of the city as a leg (about 4000 at peak, 200 kB). When a leg ends the host
  writes the next (next road by the car's own hash, entry spaced behind the lane's last entrant). Inside a player's
  ring the same car, same id, type and colour, is run by the full traffic sim; leaving every ring it is a leg again.
  Trains: the timetable becomes the host's generator of legs. Boats are already the host's and sent; unchanged.
- Far to near: no handover on the page at all. The page draws ids; whether the host steers a car by a leg or by the
  sim it cannot tell, it gets a leg or a correction either way (the agent wire already sends a car only when its
  reckoning drifts). The model's look turns by ADR 0042's one-pixel rule. The same pixel rule sets how exact a far
  sample must be: an error under a pixel at that distance is not sent.
- Two players: the same ids at the same places; B is sent A's ring cars as coarse samples.
- Destruction: only the host reads the ways (step 5, host only). A leg is cut where its path is not carried. The car
  runs to the cut at speed and falls: in a ring as a body (today's rule), far off as one more leg with gravity down
  to the first solid voxel, where a wreck stands. Trains the same, every run. Roads behind a blown bridge run empty
  by themselves, because nothing arrives. The wreck is sim state like a car's, so the log keeps two kinds of entry.
- Cost: host about 13 leg ends a tick city-wide, under 0.1 ms (*estimated* from the 0.40 ms naive loop); agents
  unchanged. Wire: a page in interest of 500–900 far cars gets 45–80 legs a second; at 8 bytes binary 0.4–0.6 kB/s,
  as today's JSON about 25 bytes, 1–2 kB/s before deflate (*computed*); sent for the view only, a third of that.
  Phone: evaluating up to 900 legs a frame, what `farCars` does now, minus the hashing (0.8 µs a car, *measured*).
- Test: one Node check on the synthetic world. Random edits and two roaming players; at random ticks every car a
  session holds is where the host has it within the pixel rule; no car is on an uncarried stretch for a second; a
  car promoted or demoted keeps its place within 0.5 m and its id; a late joiner equals an early one.
- Breaks: ADR 0041's "the host sends no far traffic" (amended: it sends legs; cost stays far under a ring's).
  Spawning changes from "fill my circle" to "promote what drives in" (the owner allowed that). Deletes: `flow.ts` as a
  drawing source (kept as the roster's first fill), `farCars`, the camera ring, the sent-roads rule, the page's ways
  view and its file loads for far roads, the wreck-fact log entry, the `flow` gate.

### C. The same simulation on every device

Seed plus log in, the whole traffic sim run by every page; nothing sent.
- Truth: one in name, a copy per device. Far and near are one sim, so nothing pops.
- Cost: a 1000 m ring is 3.9 ms a tick on this desktop, on a phone at a quarter of the speed 16 of its 33 ms
  (*computed*). It needs bit-equal maths in every browser, a full state transfer for a late joiner, and fails at
  the first car a player rams (Rapier is not deterministic across devices). ADR 0041 ruled it out; the numbers agree.
- Worth keeping from it: nothing beyond what B takes (a leg is a tiny deterministic program the host hands out).

### D. Densities on the road graph

The host keeps cars per road as numbers that flow along the graph (a break is a sink); pages draw cars from them.
- Truth: one field, 4120 numbers, a few kB a minute. Traffic answers the world: roads empty behind a break.
- Far to near: a drawn car has no identity, so the agent that replaces it is another car, as with flow today. Cars
  cannot fall, only fade. Two players agree on how many, not on which.
- Cost: lowest of all. Test: conservation in Node. Breaks: nothing. It repairs "ignores the world", not "pops".

## Recommendation: B

It is the only one with a single author, and the measurements say it is cheap: under 0.1 ms on the host and 1–2 kB/s
a player, against 15 ms and 7.9 kB/s today. It removes work the accepted plan would otherwise build: the ways view
on the page, the cell protocol between flow and agents, the third log entry. And the owner's rules (drive in and
fall, trains fall in each run, the oldest unseen wreck goes) become one rule on one kind of thing, the leg.

For the coarse-versus-fine class the same sentence holds: **a coarser form never decides, it reduces the finer
form's result, and one check compares the two.** Destruction on coarse tiles: step 4 as planned. Vehicles: ADR 0042
stands. Seasons: the 1 m rule is the truth (a bare tree is trunk and branches); the coarse rule becomes its average,
thinner crowns in bark colour, not a brown mass. One guard for the class instead of one per case: the same scene
drawn once at 1 m and once forced coarse from the same camera, blurred to the coarse cell's size, compared by colour
and covered area, in summer, in winter and after a blast (one browser check, three shots).

## How steps 5–7 of `one-world.md` change

- **Step 2** loses the third kind of log entry: the log is voxel ops and resets.
- **Step 4** gains the levels guard above and the winter rule.
- **Step 5, ways:** on the host only. Agents read it as planned. No ways view on the page, no replication check of
  it, no node files fetched for far roads. Done when: the ways view is green; `fall` is green.
- **Step 6, the roster** (replaces "far cars"): legs for every car, promote and demote at the rings, the far fall,
  legs on the wire with the pixel rule, the page draws what it is sent. Done when: the movers check is green; in a
  two-page session both pages show the same car ids on a street 1 km from both; the camera ring and `farCars` are
  gone; `load` and `drive-bytes` stay under their limits.
- **Step 7, trains:** the timetable writes legs on the host, cut at a break; the page evaluates legs with the code
  it has. Done when: on the synthetic world a train meets a blown span, alike on the host and two pages, in the
  movers check. No separate train check.
- **Tests:** `flow` and the far half of `popin-check` go into the movers check; net one gate fewer, none in a browser.

## Risks

- A promoted car meets the traffic sim's spacing 350 m out and may brake once there, 3 px tall. If it shows, legs get
  the signals' phases (a pure function of time already).
- Far falls have no physics: a car dropping on a ship or a house roof lands on the first solid voxel, upright.
- The roster is city-wide state, against the letter of ADR 0041. At 13 events a tick it grows with the map tenfold
  before it matters; if it ever does, only cells near players stay live and the rest is refilled from the hash.
- The winter rule needs tuning by shots; the guard holds whatever it becomes.

## Owner's answers (2026-12-05)

All five as recommended: B; far falls in a plain arc; roads behind a break run empty; the close look of a tree is the
truth, and the levels jump in summer too, so the guard's summer shot counts as much as the winter one; no people
beyond 200 m for now. Folded into the steps of `one-world.md`.
