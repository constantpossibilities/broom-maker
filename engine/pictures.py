"""Puts the chosen colours and glow on the painted sheet and writes the four pictures the way the game keeps them.

blender -b --factory-startup -P pictures.py -- <folder from take.py> <choices.json>
page/looks.js does the same sums on the graphics card, so the page shows what comes out here. Change both or neither."""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import bc
from lines import kept

LUM = np.array([.2126, .7152, .0722], "f4")
GAME_LIGHT = 2.0                                             # Blender's glow 1 is about 2 in the game's material
PALE = .45
ALL_OVER = .5                                                # a whole part that shines needs less than thin lines do


def linear(hexed):
    c = np.array([int(hexed[i:i + 2], 16) / 255 for i in (1, 3, 5)], "f4")
    return bc.lin(c).astype("f4")


def hue(c, part):
    """the colour of the light. How bright it is, the slider says. White looks three times as bright as orange, so pale colours get less"""
    g = linear(c.get("glowColour") or c["colour"]) if c.get("glowColour") or c.get("colour") else np.array(part["colour"], "f4")
    g = g / max(float(g.max()), 1e-3)
    return g * min(1, PALE / max(float(g @ LUM), 1e-3))


def dress(z, parts, choices, folder):
    D, E, M, R, O, N = (z[k].astype("f4") for k in "DEMRON")
    where, rich = kept(folder, z) if any(choices.get(str(p["id"]), {}).get("glow") and p["glow"] <= .02 for p in parts) else (None, [])
    for part in parts:
        c = choices.get(str(part["id"]))
        if not c:
            continue
        k = z["id"] == part["id"]
        d, e = D[k], E[k]
        light = d @ LUM
        mean = max(float(np.dot(part["colour"], LUM)), 1e-4)
        if c.get("colour"):
            mix = float(c.get("strength", 1))
            new = linear(c["colour"]) * np.minimum(light / mean, 3)[:, None]
            D[k] = np.clip(d + (new - d) * mix, 0, 1)
        if c.get("glow") is not None:
            glow = float(c["glow"])
            if part["glow"] > .02:                           # it has light of its own: keep where it sits
                new = e * (glow / part["glow"])
                if c.get("glowColour"):
                    new = linear(c["glowColour"]) * new.max(1, keepdims=True)
            else:
                fine = part["id"] in rich and c.get("where", "lines" if part.get("game") else "all") == "lines"
                new = hue(c, part) * glow * (where[k] if fine else ALL_OVER * (.25 + .5 * np.minimum(light / mean, 1.5)))[:, None]
            E[k] = new
        finish = c.get("finish")
        if finish == "matte":
            M[k], R[k] = 0, np.maximum(R[k], .85)
        elif finish == "shiny":
            R[k] = R[k] * .35
        elif finish == "metal":
            M[k], R[k] = 1, np.clip(R[k] * .55, .12, 1)
    return D, E, M, R, O, N


def write(folder, choices):
    z = np.load(os.path.join(folder, "paint.npz"))
    J = json.load(open(os.path.join(folder, "mesh.json")))
    D, E, M, R, O, N = dress(z, J["parts"], choices, folder)
    seen = (z["id"] != 255)[..., None].astype("f4")
    top = float(np.percentile(E.max(-1)[seen[..., 0] > 0], 99.9)) if seen.any() else 0.0
    top = max(top, .05)
    clean = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-6)
    pics = dict(D=(D, bc.bc1, bc.srgb), E=(np.clip(E / top, 0, 1), bc.bc1, bc.srgb), MRO=(np.clip(np.stack([M, R, O], -1), 0, 1), bc.bc1, lambda a: a),
                N=(N, bc.bc5, lambda a: clean(a * 2 - 1) * .5 + .5))

    def one(name):
        a, pack, ready = pics[name]
        a = bc.fill(a, seen)
        with open(os.path.join(folder, "tex_%s.bin" % name), "wb") as f:
            while True:
                m = ready(a)
                if m.shape[0] < 4:
                    m = m.repeat(4 // m.shape[0], 0).repeat(4 // m.shape[1], 1)
                f.write(pack(m))
                if a.shape[0] == 1:
                    break
                a = bc.half(a)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(one, pics))
    bright = top * GAME_LIGHT if top > .06 else 0.0
    json.dump(dict(bright=min(bright, 30)), open(os.path.join(folder, "tex.json"), "w"))
    print("OUT pictures written, glow %.2f" % bright, flush=True)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]
    write(a[0], json.load(open(a[1], encoding="utf-8")).get("parts", {}))
