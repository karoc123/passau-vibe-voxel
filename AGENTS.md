# AGENTS.md

## Work

- Each week should end with something newly playable.
- Refactors happen where a feature needs them, in that feature's branch. Pure cleanup (delete, merge) is always fine.
- No abstractions "for later": a new abstraction needs a real user now.
- A review ends in at most five findings, not in packages.
- A gate guards something a player would notice, or the data format.
- A bug fixed gets a guard over its whole class (every type, model or case like it), so it cannot come back
  unnoticed: a gate, an assertion, or a type the compiler checks. One place decides a thing, not each user of it.
- A check asserts what happens. No check that something removed stays gone: it stays green whatever the code does.

## Docs

- Decisions in force: `docs/adr/` (decision and reason, under 40 lines, no paths or symbols). Open work: one file,
  `docs/plans/todo.md`, under 150 lines. A feature's plan is at most one page and is deleted when it lands. Questions
  to the owner: asked in chat, the open ones in `todo.md`. How to run things: README. Names of things:
  `docs/GLOSSARY.md` (one name per thing).
- When work lands, delete its line or plan; `git log` holds the history.
- Write down only what the code, config or `--help` cannot tell: the reason, the convention, the gotcha.
- Comments give reasons. They do not describe the file, point at docs, or say where code used to be.

## Running things

- `web/tools/wt.sh` runs setup, tsc, gates and vite (`npm` is not on PATH). In an agent worktree, `tools/wt.sh setup`
  comes first (it fast-forwards to main and links node_modules and the pipeline's inputs under data/). Port 5173 is
  the owner's dev server, 5300 the owner's game server.
- `tools/wt.sh vite-own PORT` serves the worktree's own `web/public` (a branch's rebuilt data). `tools/wt.sh reap`
  stops your worktree's processes; `pkill -f` hits other worktrees' too.
- Commits stay local (the owner pushes); `.github/` is the owner's.
- Test by need: before a merge `node tools/gates.mjs --changed` (tsc and the gates guarding what the branch
  changed); the full fast set after a series of merges.
- A branch that changes the pipeline rebuilds only the regions it needs to check its work (`JUST=…`) and does not
  commit that data (a commit hook refuses it): branches' tile data collide on merge. The lead merges with
  `tools/wt.sh merge BRANCH` and rebuilds the whole map on main after a series of such merges (owner 2026-12-05). `scripts/palette.json` is append-only. Open data only.
