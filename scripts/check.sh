#!/usr/bin/env bash
# The pipeline's quick gates, run from anywhere; the web's are web/tools/gates.mjs.
#   palette     scripts/palette_check.py: the palette registry parses and is append-only against HEAD and main
#   overrides   scripts/overrides.py check: every per-object override valid (needs data/raw/osm.json; stale ones are
#               printed, not failed)
#   interiors   scripts/interiors.py --test: the synthetic checks of carving rooms
#   ground      scripts/ground.py --test: the synthetic checks of the ground under a deck and of a carriageway and
#               a yard's tracks graded
#   tunnels     scripts/tunnels.py --test: the synthetic checks of the passages under a junction's deck
#   roofs       scripts/roofs.py --test: the synthetic checks of where a roof is LoD2's (a step between two roofs)
#   sites       scripts/sites.py --test: the synthetic checks of the building sites' props (where they stand, what a
#               site's size gets), that the crane is climbed from the ground to its jib's tip and that its mast keeps
#               its paint at every distance level (tiles.py downsample, block_colour)
#   lanes       scripts/traffic.py --lane-check: the lane spacing the same in traffic.py and web/src/sim/road-net.ts
#   traffic     scripts/traffic.py --test: the synthetic check of a deck's lanes kept as mapped over a road under it
#   water       scripts/water_steps.py: no step in the water's top across open water, over the whole map (needs the
#               map's build, data/ground.npz; steps at weirs and the river stretches' cuts are listed, not failed)
#   edge        scripts/zones.py --edge-check: no building stands on the bound, the built blocks' edge (needs the map's
#               build, data/zones.bin: the bound cuts no house, voxelize.py drops such a house whole)
#   records     web/tools/wt.sh records-test: an agent worktree's copies of main's build records follow main's rebuilds,
#               its own kept
#   beside      scripts/beside.py --test --check: the synthetic checks of moving an outline drawn beside its LoD2
#               house onto it, and no OSM building left standing as a low slab beside its own, over the whole map
#               (needs the map's build, data/zones.bin; ~35 s)
# --fixture adds scripts/check.py verify: the hard checks on the fixture map's build (builds its workspace
# data/check/<fixture>/base first where code or inputs changed: ~5 min from nothing, seconds when it is up to date).
# usage: scripts/check.sh [--fixture]; a PASS / FAIL table with times, exit code 1 if a gate fails
set -u
cd "$(dirname "$0")/.."

fixture=0
for a in "$@"; do
  case "$a" in
    --fixture) fixture=1 ;;
    -h|--help) sed -n '2,26p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown argument: $a" >&2; exit 2 ;;
  esac
done

names=() results=() times=()
gate() {
  local name=$1; shift
  local t0=$SECONDS out rc
  echo "== $name: $*"
  out=$("$@" 2>&1); rc=$?
  printf '%s\n' "$out" | tail -n 20
  names+=("$name") times+=("$((SECONDS - t0))")
  if [ $rc -eq 0 ]; then results+=(PASS); else results+=("FAIL (exit $rc)"); fi
}

gate palette uv run python scripts/palette_check.py
gate overrides uv run python scripts/overrides.py check
gate interiors uv run python scripts/interiors.py --test
gate ground uv run python scripts/ground.py --test
gate tunnels uv run python scripts/tunnels.py --test
gate roofs uv run python scripts/roofs.py --test
gate sites uv run python scripts/sites.py --test
gate lanes uv run python scripts/traffic.py --lane-check
gate traffic uv run python scripts/traffic.py --test
gate water uv run python scripts/water_steps.py --max 0
gate edge uv run python scripts/zones.py --edge-check
gate records bash web/tools/wt.sh records-test
gate beside uv run python scripts/beside.py --test --check
if [ $fixture -eq 1 ]; then
  gate fixture-verify uv run python scripts/check.py verify
fi

fail=0
printf '\n%-15s %-14s %s\n' gate result time
for i in "${!names[@]}"; do
  printf '%-15s %-14s %s s\n' "${names[$i]}" "${results[$i]}" "${times[$i]}"
  [ "${results[$i]}" = PASS ] || fail=1
done
[ $fail -eq 0 ] && echo "PASS" || echo "FAIL"
exit $fail
