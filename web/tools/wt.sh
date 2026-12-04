#!/usr/bin/env bash
# Dev commands in this checkout or an agent worktree (.claude/worktrees/*). In a worktree they use the main
# checkout's node_modules and data (web/public), and vite its own dep cache.
#   tools/wt.sh setup            a worktree's first step: fast-forward its branch to main where it can, link
#                                node_modules and the pipeline's large inputs under data/ from the main checkout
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
cmd="${1:-}"; shift || true
case "$cmd" in
  setup)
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
       for p in cache/stamps cache/regions.stamp cache/*.json cache/inputs/*.json; do
         if [ -e "$p" ] && [ ! -e "$w/$p" ]; then cp -r "$p" "$w/$p"; fi
       done)
      echo "linked node_modules and $m's inputs into $w; data served: $VOXEL_PUBLIC"
    else echo "linked node_modules; data served: $VOXEL_PUBLIC"; fi ;;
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
  '') sed -n '2,12p' "$0" | sed 's/^# //'; exit 1 ;;
  *) exec node "$cmd" "$@" ;;
esac
