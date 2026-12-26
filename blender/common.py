"""Shared by give.py and take.py: reading what tool/extract.js left behind, and the game's packed pictures.

Blender axes used everywhere: x right, y towards the nose, z up, metres. The game's: x left, y nose, z up, centimetres.
"""
import json
import os
import numpy as np

ITEM = "broom_maker"                                         # the mark that says which broom a file came from
GUIDE = "GUIDE - not part of the broom"
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
to_blender = lambda p: np.asarray(p, float) * (-.01, .01, .01)
to_game = lambda p: np.asarray(p, float) * (-100, 100, 100)
turn_over = lambda n: np.asarray(n, float) * (-1, 1, 1)      # directions, either way


def base(folder):
    """The broom as the game has it, in Blender axes."""
    J = json.load(open(os.path.join(folder, "model.json"), encoding="utf-8"))
    read = lambda name, kind: np.fromfile(os.path.join(folder, name), kind)
    n = J["points"]
    tan = read("tan.i1", "i1").reshape(n, 8)
    J.update(p=to_blender(read("p.f4", "<f4").reshape(n, 3)), n=unit(turn_over(tan[:, 4:7] / 127.0)), uv=read("uv.f4", "<f4").reshape(n, 2).astype(float),
             w=read("w.f4", "<f4").reshape(n, -1).astype(float), i=read("i.u4", "<u4").reshape(-1, 3).astype(int), face=read("face.u4", "<u4").astype(int))
    J["i"] = J["i"][:, ::-1]                                 # mirrored, so the faces turn round
    f = np.cross(J["p"][J["i"][:, 1]] - J["p"][J["i"][:, 0]], J["p"][J["i"][:, 2]] - J["p"][J["i"][:, 0]])
    if (f * J["n"][J["i"]].sum(1)).sum() < 0:
        J["i"] = J["i"][:, ::-1]
    for b in J["bones"]:
        b["at"] = to_blender(b["at"])
    return J


# ---------------------------------------------------------------- pictures
def _colours(d):
    b = np.frombuffer(d, "<u2").reshape(-1, 4)
    a, e = b[:, 0].astype(int), b[:, 1].astype(int)
    f = lambda c: np.stack([(c >> 11 & 31) / 31, (c >> 5 & 63) / 63, (c & 31) / 31], 1)
    A, E, four = f(a), f(e), (a > e)[:, None]
    pal = np.stack([A, E, np.where(four, (2 * A + E) / 3, (A + E) / 2), np.where(four, (A + 2 * E) / 3, 0)], 1).astype("f4")
    bits = b[:, 2].astype("u4") | b[:, 3].astype("u4") << 16
    k = np.stack([bits >> np.uint32(2 * i) & 3 for i in range(16)], 1)
    return pal[np.arange(len(b))[:, None], k]


def _single(d):
    b = np.frombuffer(d, "u1").reshape(-1, 8)
    a, e = b[:, 0].astype("f4"), b[:, 1].astype("f4")
    bits = np.zeros(len(b), "u8")
    for i in range(6):
        bits |= b[:, 2 + i].astype("u8") << np.uint64(8 * i)
    big = a > e
    pal = [a, e] + [np.where(big, ((7 - i) * a + i * e) / 7, ((5 - i) * a + i * e) / 5 if i < 5 else (0 if i == 5 else 255)) for i in range(1, 7)]
    k = np.stack([(bits >> np.uint64(3 * i) & np.uint64(7)).astype(int) for i in range(16)], 1)
    return np.stack(pal, 1)[np.arange(len(b))[:, None], k] / 255


def picture(folder, name):
    """rows from top to bottom, 0..1"""
    J = json.load(open(os.path.join(folder, name + ".json")))
    d = open(os.path.join(folder, name + ".dxt"), "rb").read()
    w, h = J["x"], J["y"]
    if J["format"] == "PF_DXT1":
        px = _colours(d)
    elif J["format"] == "PF_BC5":
        q = np.frombuffer(d, "u1").reshape(-1, 16)
        px = np.stack([_single(q[:, :8].tobytes()), _single(q[:, 8:].tobytes())], 2)
    elif J["format"] == "PF_DXT5":
        q = np.frombuffer(d, "u1").reshape(-1, 16)
        px = _colours(q[:, 8:].tobytes())
    else:
        raise ValueError("picture format " + J["format"])
    c = px.shape[2]
    return px.reshape(h // 4, w // 4, 4, 4, c).transpose(0, 2, 1, 3, 4).reshape(h, w, c)
