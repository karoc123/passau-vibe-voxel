"""Check that the palette registry (scripts/palette.json) parses and is append-only against git revisions (HEAD and
where the branch left main, or REV): every entry a revision has keeps its id and its value, new ones only follow them
(docs/adr/0002-addressing.md: an edit's palette id must mean the same colour in every build), and no colour is there
twice (two branches' appends put together by merge=union, .gitattributes). Also that web/public/data/meta.json's
palette is the registry's first entries, where there is one. Run by the gate tile-roundtrip and scripts/check.sh.

Not part of overrides.py check: overrides.py is loaded by the region builds (region_inputs.deps_of_process), and any
change to it would rebuild every region.

usage: uv run python scripts/palette_check.py [REV]     (REV: default HEAD and the merge-base with main)
       uv run python scripts/palette_check.py --paved-ids  the registry's ids of paved ground (paved_ids)
"""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def check(rev=None):
    if rev is None:
        base = subprocess.run(["git", "merge-base", "main", "HEAD"], cwd=HERE, capture_output=True, text=True)
        return all([check("HEAD")] + ([check(base.stdout.strip())] if base.returncode == 0 else []))
    errs = []
    try:
        now = json.loads((HERE / "palette.json").read_text())["palette"]
    except ValueError as e:
        print(f"palette_check: scripts/palette.json does not parse ({e}): two appends merged without a comma between?")
        return False
    r = subprocess.run(["git", "show", f"{rev}:scripts/palette.json"], cwd=HERE, capture_output=True, text=True)
    if r.returncode:
        print(f"palette_check: no scripts/palette.json at {rev}, nothing to compare")
        old = []
    else:
        old = json.loads(r.stdout)["palette"]
    if len(now) < len(old):
        errs.append(f"{len(old) - len(now)} entries removed ({rev} has {len(old)}, now {len(now)})")
    bad = [i for i, (a, b) in enumerate(zip(old, now)) if a != b]
    for i in bad[:10]:
        errs.append(f"id {i} changed: {old[i]} -> {now[i]}")
    if len(bad) > 10:
        errs.append(f"... {len(bad)} changed in all")
    seen = {}
    for i, e in enumerate(now):
        if (j := seen.setdefault(tuple(e), i)) != i:
            errs.append(f"id {i} is id {j}'s colour again: {e}")
    meta = HERE.parent / "web/public/data/meta.json"
    if meta.exists():
        mp = json.loads(meta.read_text()).get("palette", [])
        if mp != now[:len(mp)]:
            errs.append("meta.json palette is not the registry's first entries")
    for e in errs:
        print("palette_check:", e)
    if not errs:
        print(f"palette_check: ok, {len(old)} entries as at {rev}, {len(now) - len(old)} appended")
    return not errs


def class_ids(classes):
    """the registry's ids whose ground voxelize.py gives one of classes (constants.GROUND_CLASSES, each in its colour
    as voxelize.Palette quantises it, plain M_SOLID) and every marking's. Of CLS_PAVED: what
    web/src/core/semantics.ts calls PAVED by colour; of CLS_ROAD: what web/src/core/materials.ts calls a carriageway's
    face (web/tools/tile-roundtrip.mjs compares both)"""
    import constants as K
    pal = [tuple(e) for e in json.loads((HERE / "palette.json").read_text())["palette"]]
    q = lambda h: tuple(min(255, int(round(int(h[i:i + 2], 16) / 4)) * 4) for i in (1, 3, 5))  # noqa: E731
    own = {q(getattr(K, k.upper())) + (K.M_SOLID,) for k, c in K.GROUND_CLASSES.items() if c in classes}
    return [i for i, e in enumerate(pal) if e[3] == K.M_MARK or e in own]


if __name__ == "__main__":
    if sys.argv[1:2] in (["--paved-ids"], ["--road-ids"]):
        import constants
        print(json.dumps(class_ids(constants.CLS_PAVED if sys.argv[1] == "--paved-ids" else constants.CLS_ROAD)))
        sys.exit(0)
    sys.exit(0 if check(*sys.argv[1:2]) else 1)
