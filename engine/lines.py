"""Where a part glows: in its grooves, carvings and pale inlays, so the wood between them keeps its shading. The game's own glowing brooms are painted like that.
A glow spread evenly over a part looks like flat paint in daylight (first seen in the game on 2026-12-26)."""
import os
import numpy as np

LUM = np.array([.2126, .7152, .0722], "f4")
ENOUGH = .02                                                 # share of a part that has to light up; less, and the part is too plain for lines
step = lambda lo, hi, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - lo) / max(hi - lo, 1e-6), 0, 1))


def soft(a, r):
    """average over a square of 2 r + 1 points, twice"""
    for _ in range(2):
        for ax in (0, 1):
            b = np.take(a, [0], ax).repeat(r + 1, ax), a, np.take(a, [-1], ax).repeat(r, ax)
            c = np.cumsum(np.concatenate(b, ax), ax, dtype="f8")
            n = a.shape[ax]
            a = ((np.take(c, range(2 * r + 1, 2 * r + 1 + n), ax) - np.take(c, range(n), ax)) / (2 * r + 1)).astype("f4") if c.shape[ax] > 2 * r + n else a
    return a


def lines(z):
    """0 to 1 for every point of the painted sheet, and the numbers of the parts that have enough of them"""
    ids, n = z["id"], z["N"].astype("f4") * 2 - 1
    seen = (ids != 255).astype("f4")
    slope = [np.where(ids != 255, n[..., k], 0) for k in (0, 1)]     # to the right, and down
    dip = np.zeros(ids.shape, "f4")
    for r in (1, 2, 4):                                      # fine and broad grooves
        x, y = (soft(s, r) for s in slope)
        dip += np.maximum(0, -(np.gradient(x, axis=1) + np.gradient(y, axis=0))) * r
    light = z["D"].astype("f4") @ LUM
    around = soft(light * seen, 20) / np.maximum(soft(seen, 20), 1e-3)
    pale = light / (around + .06) - 1                        # how much paler than what is around it
    inside = soft(seen, 2) > .98                             # the rim of a piece of the sheet is no groove
    out, good = np.zeros(ids.shape, "f4"), []
    for i in np.unique(ids[ids != 255]):
        k = ids == i
        lo, hi = np.percentile(dip[k & inside], (84, 97)) if (k & inside).any() else (0, 0)
        h = np.maximum(step(lo, max(hi, .05), dip) * inside, step(.4, 1, pale))[k]
        out[k] = h
        if h.mean() >= ENOUGH:
            good.append(int(i))
    return np.where(seen > 0, np.maximum(out, soft(out, 1) * .9), 0), good


def kept(folder, z):
    """the same, worked out once for a broom"""
    file = os.path.join(folder, "lines.npz")
    if not os.path.exists(file):
        where, good = lines({k: z[k] for k in ("id", "N", "D")})
        np.savez(file, where=where.astype("f2"), good=np.array(good, "i4"))
    k = np.load(file)
    return k["where"].astype("f4"), k["good"].tolist()
