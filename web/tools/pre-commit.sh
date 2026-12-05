#!/usr/bin/env bash
# Branches commit no tile data: their rebuilt regions collide on merge, and main is rebuilt whole after a series of
# pipeline merges (AGENTS.md). `git commit -a` in a worktree that rebuilt regions sweeps them in otherwise.
set -euo pipefail
branch="$(git symbolic-ref --quiet --short HEAD || echo detached)"
[ "$branch" = main ] && exit 0
[ "${ALLOW_DATA:-}" = 1 ] && exit 0
staged="$(git diff --cached --name-only -- web/public/data | head -5)"
[ -z "$staged" ] && exit 0
echo "pre-commit: tile data staged on branch $branch, e.g.:" >&2
echo "$staged" | sed 's/^/  /' >&2
echo "Branches commit no tile data. Unstage it: git restore --staged web/public/data" >&2
echo "(If this branch really must carry data, ALLOW_DATA=1 git commit ...)" >&2
exit 1
