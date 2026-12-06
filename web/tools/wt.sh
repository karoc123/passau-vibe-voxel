#!/usr/bin/env bash
# Dev commands in this checkout or an agent worktree (.claude/worktrees/*). In a worktree they use the main
# checkout's node_modules and data (web/public), and vite its own dep cache.
#   tools/wt.sh setup            a worktree's first step: fast-forward its branch to main where it can, link
#                                node_modules and the pipeline's large inputs under data/ from the main checkout;
#                                installs the commit hook that keeps tile data off branches (tools/pre-commit.sh)
#   tools/wt.sh records          in a worktree: the steps' records copied from main again where main rebuilt since
#                                (setup and scripts/build_data.sh run it); records-test: its synthetic check
#   tools/wt.sh reap [dir]       stop the processes running in this worktree (or dir, a worktree), by their cwd;
#                                use it instead of pkill -f, which hits other worktrees' processes too
#   tools/wt.sh merge BRANCH     in the main checkout: merge an agent's branch (--no-ff), refusing one that carries
#                                tile data; then reap, remove its worktree and delete the branch
#   tools/wt.sh tsc              type check
#   tools/wt.sh gates [args]     tools/gates.mjs
#   tools/wt.sh vite [port] [lan]  dev server on 127.0.0.1, or every interface with lan (default port: the first free
#                                from 5230)
#   tools/wt.sh vite-own [port] [lan]  the same, serving this checkout's own web/public (a branch's rebuilt data),
#                                with a vite cache in web/.run/
#   tools/wt.sh serve [args]     the world as a network host for ?server= pages (tools/serve.mjs; default port 5300)
#   tools/wt.sh <script> [args]  node <script>, e.g. tools/judder.mjs 5230 --what car
set -euo pipefail
web="$(cd "$(dirname "$0")/.." && pwd)"
main="$(git -C "$web" worktree list --porcelain | sed -n '1s/^worktree //p')"
cd "$web"
if [ "$web" != "$main/web" ]; then
  export VOXEL_DATA="${VOXEL_DATA:-$main/web/public/data}"
  export VOXEL_PUBLIC="$main/web/public"
  export VOXEL_VITE_CACHE="$main/web/node_modules/.vite-$(basename "$(dirname "$web")")"
fi
hook="$(git rev-parse --git-common-dir)/hooks/pre-commit"
install_hook() {
  mkdir -p "$(dirname "$hook")"
  printf '#!/bin/sh\nh="$(git rev-parse --show-toplevel)/web/tools/pre-commit.sh"\n[ -x "$h" ] && exec "$h"\nexit 0\n' > "$hook"
  chmod +x "$hook"
}
# Every process whose cwd lies inside $1, by pid, but the caller and its parents: a worktree's vite, Chrome, gates
# and builds, and nothing else.
reap() {
  local d="$1" pid cwd n=0 mine=" " q=$$
  while [ "$q" -gt 1 ]; do mine="$mine$q "; q="$(awk '{print $4}' "/proc/$q/stat")"; done
  for p in /proc/[0-9]*; do
    pid="${p#/proc/}"; case "$mine" in *" $pid "*) continue ;; esac
    cwd="$(readlink "$p/cwd" 2>/dev/null)" || continue
    case "$cwd/" in "$d"/*) kill "$pid" 2>/dev/null && n=$((n + 1)) ;; esac
  done
  echo "reaped $n processes in $d"
}
# The steps' records (stamps, the regions' stamp, the caches' JSON) copied from main describe main's outputs, which are
# linked here: when main rebuilds, the outputs change under the links, and a copy left as it was makes a build here
# trust a record of outputs that are gone (a region rebuilt here crashed putting the crowns together). So a copy
# follows main's while it is as copied; one this worktree's build rewrote or removed is its own and kept.
# $2/cache/from-main: each record's hash as last copied.
sync_records() {  # MAIN_DATA WORKTREE_DATA
  local m="$1" w="$2" man="$2/cache/from-main" p h was cur new="" odd="" next
  mkdir -p "$w/cache"; touch "$man"; next="$(mktemp "$man.XXXX")"
  for p in $(cd "$m" && ls -d cache/stamps/*.json cache/regions.stamp cache/*.json cache/inputs/*.json 2>/dev/null); do
    [ -f "$m/$p" ] || continue
    h="$(sha256sum < "$m/$p" | cut -c1-64)"
    was="$(awk -v p="$p" '$2 == p { print $1 }' "$man")"
    cur=""; if [ -f "$w/$p" ]; then cur="$(sha256sum < "$w/$p" | cut -c1-64)"; fi
    if [ -z "$cur" ] && [ -n "$was" ]; then echo "$was $p" >> "$next"; continue; fi  # removed by a build here
    if [ "$cur" != "$h" ]; then
      if [ -n "$cur" ] && [ "$cur" != "$was" ]; then  # rewritten here (or copied before from-main was kept)
        if [ -n "$was" ]; then echo "$was $p" >> "$next"; else odd="$odd $p"; fi
        continue
      fi
      mkdir -p "$(dirname "$w/$p")"; cp "$m/$p" "$w/$p.tmp" && mv "$w/$p.tmp" "$w/$p"
      if [ -n "$cur" ]; then new="$new $p"; fi
    fi
    echo "$h $p" >> "$next"
  done
  mv "$next" "$man"
  if [ -n "$new" ]; then echo "records refreshed from main (main rebuilt since they were copied):$new"; fi
  if [ -n "$odd" ]; then echo "records unlike main's, of unknown origin (copied before this check, or written by a build here):$odd"
    echo "  if no build here wrote them, delete them and run tools/wt.sh records again"; fi
  return 0
}
is_worktree() { case "$1/" in "$main"/.claude/worktrees/?*/) [ "$1" != "$main" ] ;; *) false ;; esac; }
cmd="${1:-}"; shift || true
case "$cmd" in
  setup)
    install_hook
    [ "$web" = "$main/web" ] && { echo "main checkout: nothing to link"; exit 0; }
    head="$(git rev-parse HEAD)"
    if ! git merge --ff-only -q main >/dev/null 2>&1; then echo "not fast-forwarded to main (the branch has commits of its own, or changes in the way)"
    elif [ "$(git rev-parse HEAD)" != "$head" ]; then echo "fast-forwarded to main"; fi
    ln -sfn "$main/web/node_modules" node_modules
    # What a region rebuilt here (voxelize.py --only) reads, from the main checkout where this worktree has none:
    # data/raw, the steps' outputs before voxelize.py, the regions' and the rasters' caches linked; the steps' records
    # copied. What the build writes stays here: stamp.py and regions.py own_regions replace a link before writing.
    m="$main/data" w="$(dirname "$web")/data"
    if [ -d "$m" ]; then
      mkdir -p "$w/cache/regions" "$w/cache/inputs"
      (cd "$m"
       for p in raw prep.npz orto.npy laser.npz lod2.npz cache/regions/* cache/inputs/*/; do
         p="${p%/}"
         if [ -e "$p" ] && [ ! -e "$w/$p" ] && [ ! -L "$w/$p" ]; then ln -s "$m/$p" "$w/$p"; fi
       done
       :)
      sync_records "$m" "$w"
      echo "linked node_modules and $m's inputs into $w; data served: $VOXEL_PUBLIC"
    else echo "linked node_modules; data served: $VOXEL_PUBLIC"; fi ;;
  records)
    [ "$web" = "$main/web" ] || [ ! -d "$main/data" ] || sync_records "$main/data" "$(dirname "$web")/data" ;;
  records-test)
    t="$(mktemp -d)"; mkdir -p "$t/m/cache/stamps"
    echo a > "$t/m/cache/stamps/s.json"; echo a > "$t/m/cache/x.json"; echo a > "$t/m/cache/y.json"
    sync_records "$t/m" "$t/w" > /dev/null
    # main rebuilt; here a build rewrote x.json and removed y.json
    for f in stamps/s.json x.json y.json regions.stamp; do echo b > "$t/m/cache/$f"; done
    echo own > "$t/w/cache/x.json"; rm "$t/w/cache/y.json"
    sync_records "$t/m" "$t/w" > /dev/null
    r="$(cat "$t/w/cache/stamps/s.json" "$t/w/cache/x.json" "$t/w/cache/regions.stamp"; [ -e "$t/w/cache/y.json" ] || echo gone)"
    rm -rf "$t"
    [ "$r" = "$(printf 'b\nown\nb\ngone')" ] || { echo "records-test: FAIL (a stale copy kept, or a record of this worktree's own overwritten)"; exit 1; }
    echo "records-test: ok" ;;
  reap)
    d="$(cd "${1:-$web/..}" && pwd)"
    is_worktree "$d" || { echo "reap: $d is not an agent worktree (the main checkout is never reaped)"; exit 1; }
    reap "$d" ;;
  merge)
    b="${1:?usage: tools/wt.sh merge BRANCH}"
    [ "$web" = "$main/web" ] || { echo "merge: run it in the main checkout"; exit 1; }
    [ "$(git symbolic-ref --short HEAD)" = main ] || { echo "merge: main is not checked out"; exit 1; }
    git diff --quiet && git diff --cached --quiet || { echo "merge: main has uncommitted changes to tracked files"; exit 1; }
    data="$(git diff --name-only "main...$b" -- public/data | head -5)"
    if [ -n "$data" ] && [ "${ALLOW_DATA:-}" != 1 ]; then
      echo "merge: $b carries tile data (branches commit none), e.g.:"; echo "$data" | sed 's/^/  /'
      echo "drop it on the branch (git checkout main -- web/public/data; commit), or ALLOW_DATA=1"; exit 1
    fi
    wt="$(git worktree list --porcelain | awk -v b="refs/heads/$b" '/^worktree /{w=substr($0,10)} $0=="branch "b{print w}')"
    git merge --no-ff --no-edit "$b" || { echo "merge: stopped on a conflict; resolve, commit, then tools/wt.sh merge $b again to clean up"; exit 1; }
    if [ -n "$wt" ] && is_worktree "$wt"; then reap "$wt"; git worktree remove -f -f "$wt"; fi
    git branch -D "$b" ;;
  tsc) exec node node_modules/typescript/bin/tsc --noEmit -p . ;;
  gates) exec node tools/gates.mjs "$@" ;;
  vite-own)
    export VOXEL_PUBLIC="$web/public" VOXEL_DATA="$web/public/data" VOXEL_VITE_CACHE="$web/.run/vite-cache"
    echo "data: $VOXEL_PUBLIC" ;&
  vite)
    port="${1:-}" bind=127.0.0.1
    [ "${2:-}" = lan ] && bind=0.0.0.0
    if [ -z "$port" ]; then
      port=5230
      while (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; do port=$((port + 1)); done
    fi
    echo "vite on http://$bind:$port/"
    exec node node_modules/vite/bin/vite.js --host "$bind" --port "$port" --strictPort ;;
  serve) exec node tools/serve.mjs "$@" ;;
  '') sed -n '2,20p' "$0" | sed 's/^# //'; exit 1 ;;
  *) exec node "$cmd" "$@" ;;
esac
