"""OSM outlines drawn beside their own LoD2 house, too far off for voxelize's shift of up to 4 m onto LoD2 (Franz-
Stockbauer-Weg 21: 9 m). Most of such an outline's cells lie on the yard, low in the surface model, so it stood there as
a flat grey slab before the neighbours' walls and windows, and its LoD2 house was left out (lod2_only_buildings counts
it as OSM's) or drawn a second time beside it. voxelize.align_to_lod2 moves it with beside_lod2; the gate asks the
same of what the build drew.

usage: uv run python scripts/beside.py --check: the OSM buildings of data/zones.bin still standing beside their own
       LoD2 house, over the whole map (the gate of scripts/check.sh; needs the map's build); exit 1 if any
       uv run python scripts/beside.py --test: the synthetic checks (both: --test --check)
"""
import math
import sys

import numpy as np

REACH = 12  # m: how far an outline may stand beside its own LoD2 house
IOU = 0.6  # the fit it must reach there (under it, mostly a shed or a neighbour's house OSM drew and LoD2 lacks)
# the gate's, of the building as drawn: its outline loses cells after the move (to the paths along it, to the outline's
# simplification), so a drawn fit reads higher than the outline's own (Franz-Stockbauer-Weg 17: 0.61 as OSM drew it,
# 0.65 as drawn). Between the two the gate leaves room, else it failed on houses the build rightly left
CHECK_IOU = 0.65
LOW = 2.5  # m over the terrain: open ground (voxelize's "no building there")


def beside_lod2(outlines, lb, low_off, skip, matched, fit=IOU):
    """The outlines with most of their cells on open ground (low_off: low in the surface model, off every LoD2
    footprint) and an LoD2 house next to them that no other outline covers (a fifth or more of it). Each moves by the
    whole-metre shift up to REACH that fits it best onto such houses, if that fit reaches fit; an LoD2 house goes to one
    outline, the larger first, and a building drawn from LoD2 alone on it (typ "lod2": OSM's outline covered too little
    of it) gives way, marked "gone". lb: LoD2's building ids; skip: id()s of outlines moved already; matched gets the
    moved ones' LoD2 ids. Returns [(outline, dx, dy)]"""
    D_, W_ = lb.shape
    size = np.bincount(lb.ravel())
    size[0] = 0
    cover = np.zeros(len(size), np.int64)
    own = {}
    for o in outlines:
        ids, n = np.unique(lb[o["rr"], o["cc"]], return_counts=True)
        own[id(o)] = dict(zip(ids.tolist(), n.tolist()))
        if o["typ"] != "lod2":  # (LoD2's own stand-in for a house OSM did not cover)
            cover[ids] += n
    taken, out, R = set(), [], REACH
    for o in sorted(outlines, key=lambda f: (-f["area"], f["id"])):
        rr, cc = o["rr"], o["cc"]
        if id(o) in skip or o["typ"] == "lod2" or len(rr) < 12 \
                or o["tags"].get("building") in ("roof", "carport", "canopy") or low_off[rr, cc].mean() < 0.5:
            continue  # (a roof, carport or canopy stands over open ground)
        r0, c0, r1, c1 = rr.min() - R, cc.min() - R, rr.max() + R + 1, cc.max() + R + 1
        if r0 < 0 or c0 < 0 or r1 > D_ or c1 > W_:
            continue
        L_ = lb[r0:r1, c0:c1]
        mine = own[id(o)]
        free = [i for i in np.unique(L_[L_ > 0]).tolist() if i not in taken and cover[i] - mine.get(i, 0) < 0.2 * size[i]]
        if not free:
            continue
        F_ = np.isin(L_, free)
        m_ = np.zeros(L_.shape, bool)
        m_[rr - r0, cc - c0] = True
        best = None
        for dy in range(-R, R + 1):
            for dx in range(-R, R + 1):
                s_ = np.roll(m_, (dy, dx), (0, 1))
                hit = np.unique(L_[s_ & F_])
                if not len(hit):
                    continue
                inter = int((s_ & np.isin(L_, hit)).sum())
                iou = inter / (int(size[hit].sum()) + len(rr) - inter)
                score = iou - 0.004 * math.hypot(dx, dy)  # (of equal fits the smaller shift)
                if best is None or score > best[0]:
                    best = (score, iou, dx, dy, hit)
        if best is None:
            continue
        _, iou, dx, dy, hit = best
        if (dx or dy) and iou >= fit:
            out.append((o, dx, dy))
            matched[id(o)] = set(hit.tolist())
            taken |= matched[id(o)]
    for o in outlines:
        if o["typ"] == "lod2" and -o["id"] in taken:
            o["gone"] = True
    return out


def check():
    """beside_lod2 asked of the buildings data/zones.bin holds, over the whole map; exit 1 if it would move any"""
    import gzip
    import json
    from scipy import ndimage
    import window
    from aoi import D, MAP_C0, MAP_R0, W
    from roofs import wall_clean
    keys = json.load(open("web/public/data/zones.json"))["keys"]
    zones = np.frombuffer(gzip.open("data/zones.bin").read(), np.uint16).reshape(D, W)
    z = np.load("data/lod2.npz")
    lb = np.where(z["cen"], z["bid"], 0)
    del z
    # the open ground as voxelize's (the surface model with its walls' ramps snapped: a yard at a wall's foot is open
    # ground there; read band by band, 16 rows round each for wall_clean's reach)
    low = np.zeros((D, W), bool)
    for r0 in range(0, D, 512):
        r1, a, b = min(D, r0 + 512), max(0, r0 - 16), min(D, r0 + 528)
        dsm, _ = wall_clean(window.npz_region("data/prep.npz", "dsm", (a * 2, b * 2, 0, W * 2)))
        top = dsm[(r0 - a) * 2:(r1 - a) * 2].reshape(r1 - r0, 2, W, 2).max((1, 3))
        low[r0:r1] = top - window.npz_region("data/prep.npz", "dtm", (r0, r1, 0, W)) < LOW
    kind = {f"{e['type'][0]}{e['id']}": e["tags"]["building"] for e in json.load(open("data/raw/osm.json"))["elements"]
            if "building" in e.get("tags", {})}
    outlines = []
    for b, sl in enumerate(ndimage.find_objects(zones), 1):
        if sl is None:
            continue
        rr, cc = np.nonzero(zones[sl] == b)
        k = keys[b - 1]
        outlines.append(dict(id=b, key=k, typ="lod2" if k.startswith("lod2:") else "osm", area=len(rr),
                             tags={"building": kind.get(k, "yes")}, rr=rr + sl[0].start, cc=cc + sl[1].start))
    left = beside_lod2(outlines, lb, (lb == 0) & low, set(), {}, CHECK_IOU)
    print(f"buildings drawn: {len(outlines)}; OSM buildings still beside their own LoD2 house: {len(left)}")
    for o, dx, dy in left[:30]:
        x, z_ = int(o["cc"].mean()) + MAP_C0, int(o["rr"].mean()) + MAP_R0  # (the project grid: ?cam=)
        print(f"  {o['key']} ({o['area']} cells) at {x},{z_}: its house {dx} m east, {dy} m south")
    sys.exit(1 if left else 0)


def test():
    """synthetic: an outline 9 m beside its LoD2 house on open ground moves onto it, and the LoD2-only stand-in there
    gives way; one fitting too poorly, one over its house already and a carport stay"""
    def rect(r0, r1, c0, c1, **kw):
        rr, cc = np.mgrid[r0:r1, c0:c1]
        return dict(rr=rr.ravel(), cc=cc.ravel(), area=(r1 - r0) * (c1 - c0), tags={"building": "house"}, typ="osm", **kw)
    lb = np.zeros((120, 120), np.int32)
    lb[20:30, 30:40] = 1  # the house OSM drew 9 m west of it
    lb[60:70, 60:70] = 2  # a house OSM drew where it is
    lb[90:100, 20:40] = 3  # a long house beside a small outline
    low_off = lb == 0
    far = rect(20, 30, 21, 31, id=10)
    on = rect(60, 70, 60, 70, id=11)
    small = rect(90, 94, 10, 14, id=12)
    port = rect(40, 50, 30, 40, id=13)
    port["tags"] = {"building": "carport"}
    stand_in = rect(20, 30, 30, 40, id=-1)
    stand_in["typ"] = "lod2"
    outlines = [far, on, small, port, stand_in]
    matched = {}
    got = beside_lod2(outlines, lb, low_off, set(), matched)
    assert [(o["id"], dx, dy) for o, dx, dy in got] == [(10, 9, 0)], got
    assert matched == {id(far): {1}} and stand_in.get("gone") and not on.get("gone"), matched
    print("beside: synthetic checks pass")


if __name__ == "__main__":
    if not {"--test", "--check"} & set(sys.argv):
        sys.exit(__doc__)
    if "--test" in sys.argv:
        test()
    if "--check" in sys.argv:
        check()
