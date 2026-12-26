"""Shared by give.py and take.py: reading what tool/extract.js left behind, and the game's packed pictures.

Blender axes used everywhere: x right, y towards the nose, z up, metres. The game's: x left, y nose, z up, centimetres.
"""
import json
import os
import bpy
import numpy as np

ITEM = "broom_maker"                                         # the mark that says which broom a file came from
GUIDE = "GUIDE - not part of the broom"
# What the game runs best with. Its own 17 brooms have 10 000 to 34 000 faces and reach 42 cm wide, 157 back, 108 forward, 46 up, 67 down;
# custom brooms flown without trouble reached 139 wide, 183 back, 123 forward and 76 up (measured 2026-12-26).
FACES = 36000
ROOM = 12000                                                 # faces for new things, even on a broom that is heavy already
BOX = ((-.70, -1.85, -.70), (.70, 1.25, .80))                # metres, Blender axes, from the middle of the broom
# where the rider's joints are in the game's own flying clip, centimetres in the game's axes, seen from the rider's root bone, and how thick the rider is between
# them. The game holds that bone to the broom's socket "playerAttachSocket", which its clips keep at SEAT.
SEAT = np.array((0, -17.24, 17.43))
POSE = {k: tuple(np.array(v) + SEAT) for k, v in dict(hips=(0, -16, 12), chest=(0, 14, 23), head=(0, 36, 34), lh=(0, 47.8, -2), rh=(0, 38.7, -1), le=(23, 24, -2), re=(-23, 22, -2), lf=(19, -36, -30), rf=(-16, -67, -21), lt=(16, -39, -36), rt=(-9, -81, -34), lk=(17, 14, -13), rk=(-17, 2, -23)).items()}
BODY = [("hips", "chest", .135, .15), ("chest", "head", .06, .10)] + [(a.replace("*", s), b.replace("*", s), x, y) for s in "lr" for a, b, x, y in
        (("chest", "*e", .055, .042), ("*e", "*h", .042, .035), ("hips", "*k", .08, .06), ("*k", "*f", .055, .04), ("*f", "*t", .04, .035))]
HANDS = ((0, .05, .165), (0, .39, .165), .075)               # the piece of the handle the rider holds: 8 to 19 cm hovering, 15 to 31 cm flying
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


# ---------------------------------------------------------------- the same pictures as Blender materials
images = {}


def image(folder, name):
    if name not in images:
        a = picture(folder, name)
        if a.shape[2] == 2:                                  # a normal map: the game keeps two of three, and its green points down
            xy = a * 2 - 1
            z = np.sqrt(np.clip(1 - (xy ** 2).sum(2), 0, 1))
            a = np.stack([a[..., 0], 1 - a[..., 1], z * .5 + .5], 2)
        h, w = a.shape[:2]
        im = bpy.data.images.new(name, w, h)
        im.colorspace_settings.name = "sRGB" if name[-2:] in ("_D", "_E") else "Non-Color"
        px = np.ones((h, w, 4), "f4")
        px[..., :3] = a[::-1]
        im.pixels.foreach_set(px.ravel())
        im.pack()
        images[name] = im
    return images[name]


def material(folder, J, name, pics):
    """One of the game's own looks as a Blender material."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.location, nt.nodes["Material Output"].location = (300, 200), (620, 200)

    def tex(kind, y):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image, t.location, t.label = image(folder, pics[kind]), (-500, y), {"D": "Colour", "MRO": "Metal, roughness, shade", "N": "Bumps", "E": "Glow"}[kind]
        return t
    nt.links.new(tex("D", 500).outputs[0], b.inputs["Base Color"])
    if "MRO" in pics:
        s = nt.nodes.new("ShaderNodeSeparateColor")
        s.location, s.name = (-100, 150), "Broom shade"      # take.py looks for this name
        nt.links.new(tex("MRO", 200).outputs[0], s.inputs[0])
        nt.links.new(s.outputs[0], b.inputs["Metallic"])
        nt.links.new(s.outputs[1], b.inputs["Roughness"])
    if "N" in pics:
        n = nt.nodes.new("ShaderNodeNormalMap")
        n.location = (-100, -100)
        nt.links.new(tex("N", -100).outputs[0], n.inputs["Color"])
        nt.links.new(n.outputs[0], b.inputs["Normal"])
    if "E" in pics:
        nt.links.new(tex("E", -400).outputs[0], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = J["glow"] if "E" in pics else 0
    return m


# ---------------------------------------------------------------- points
def weld(p, n):
    """One point for all that share a place and face about the same way (the two sides of a thin leaf stay apart). Returns the group of every point and their number."""
    q = np.round(p * 1e5).astype(np.int64)
    order = np.lexsort(q.T)
    q = q[order]
    new = np.r_[True, (q[1:] != q[:-1]).any(1)]
    starts = np.where(new)[0]
    ends = np.r_[starts[1:], len(p)]
    group = np.empty(len(p), int)
    alone = ends - starts == 1
    group[order[starts[alone]]] = np.arange(alone.sum())
    count = int(alone.sum())
    for a, b in zip(starts[~alone], ends[~alone]):
        heads = []
        for i in order[a:b]:
            for k, h in heads:
                if n[i] @ h > -.2:
                    group[i] = k
                    break
            else:
                heads.append((count, n[i]))
                group[i] = count
                count += 1
    return group, count
