"""Reads the file people made and turns it into the points and pictures of a game broom.

blender -b --factory-startup -P take.py -- look <file>                        which broom was it, and what is in it?
blender -b --factory-startup -P take.py -- make <file> <base folder> <out> [fit]    the work itself; fit: shrink what is too big
Lines that start with OUT go to the person using the tool."""
import json
import math
import os
import re
import sys
import time
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import common as C
from common import unit

ARGS = sys.argv[sys.argv.index("--") + 1:]
SIZE = 2048                                                  # of the pictures; what the game file we fill has
SHAPES = {"MESH", "CURVE", "SURFACE", "FONT", "META"}
SHARES = (1, .5, .25, .11, .045)                             # of the faces, for the five detail levels
GUIDES = {"Rider", "Hands go here", "Stay inside this box", "FRONT", "BACK"}
NEAR = 2e-4                                                  # metres: closer than this to a point of the game's broom means it is that point
started = time.time()


def clock(what):
    print("TIME %5.1f %s" % (time.time() - started, what), flush=True)


def say(kind, text):
    print("OUT %s %s" % (kind, text), flush=True)


def stop(text):
    say("stop", text)
    sys.exit(5)


def pictures(tree, seen):
    for n in tree.nodes if tree else ():
        if n.type in ("TEX_IMAGE", "TEX_ENVIRONMENT") and n.image:
            seen.add(n.image)
        elif n.type == "GROUP" and n.node_tree:
            pictures(n.node_tree, seen)
    return seen


def find_pictures():
    """Blender likes to save only the way to a picture, seen from the file. A file that was dropped on the page is a copy somewhere else, so look from where people work too"""
    work = os.environ.get("BROOM_MAKER_GIVEN") or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "brooms")
    seen, lost = set(), []
    for o in bpy.data.objects:
        for s in o.material_slots:
            if s.material:
                pictures(s.material.node_tree, seen)
    for im in sorted(seen, key=lambda i: i.name):
        if im.source not in ("FILE", "TILED") or im.packed_file or not im.filepath:
            continue
        there = lambda p: os.path.isfile(p.replace("<UDIM>", "1001"))
        if there(bpy.path.abspath(im.filepath)):
            continue
        near = os.path.normpath(bpy.path.abspath(im.filepath, start=work))
        if there(near):
            im.filepath = near
            im.reload()
        else:
            lost.append(os.path.basename(im.filepath.replace("\\", "/")))
    if lost:
        names = ", ".join('"%s"' % n for n in sorted(set(lost)))
        say("note", "%s %s not in your file, so what wears %s is pink. In Blender: File, External Data, Pack Resources. Then save and load it again." % (names, *(("is", "it") if len(set(lost)) == 1 else ("are", "them"))))


def load(file):
    kind = os.path.splitext(file)[1].lower()
    if kind == ".blend":
        try:
            bpy.ops.wm.open_mainfile(filepath=file, load_ui=False, use_scripts=False)
        except RuntimeError as e:
            stop("Blender could not open this file (%s). If it was saved with a newer Blender than %s, save it as .glb instead." % (str(e).strip().splitlines()[-1], bpy.app.version_string))
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.use_scripts_auto_execute = False
    how = {".glb": lambda: bpy.ops.import_scene.gltf(filepath=file), ".gltf": lambda: bpy.ops.import_scene.gltf(filepath=file), ".fbx": lambda: bpy.ops.import_scene.fbx(filepath=file),
           ".obj": lambda: bpy.ops.wm.obj_import(filepath=file), ".stl": lambda: bpy.ops.wm.stl_import(filepath=file), ".ply": lambda: bpy.ops.wm.ply_import(filepath=file)}
    if kind not in how:
        stop("Broom Maker reads .blend, .glb, .gltf, .fbx, .obj, .stl and .ply files, not %s." % (kind or "files without an ending"))
    try:
        how[kind]()
    except Exception as e:
        stop("This file could not be read: %s" % str(e).strip().splitlines()[-1])


def in_guide(o):
    return any(c.name.startswith("GUIDE") for c in o.users_collection) or re.sub(r"\.\d+$", "", o.name) in GUIDES


def mark():
    """the item name give.py left: on the object, or, after an export, only in the names"""
    for o in bpy.data.objects:
        if o.get(C.ITEM):
            return o[C.ITEM]
    for s in bpy.data.scenes:
        if s.get(C.ITEM):
            return s[C.ITEM]
    for x in list(bpy.data.meshes) + list(bpy.data.objects):
        m = re.search(r"Broom[A-Z]\w+?(?=_|\.|$)", x.name)
        if m:
            return m.group(0)
    return None


# ================================================================ what is in the file, as plain meshes
def gather():
    dg = bpy.context.evaluated_depsgraph_get()
    made = []
    for inst in dg.object_instances:                         # Blender reuses these from one step to the next: take everything out now
        o = inst.object
        this = o.original
        src = inst.parent.original if inst.is_instance and inst.parent else this
        if o.type not in SHAPES or not inst.show_self or in_guide(this) or in_guide(src) or this.hide_render or src.hide_render:
            continue
        name, matrix = this.name, inst.matrix_world.copy()
        me = bpy.data.meshes.new_from_object(o, preserve_all_data_layers=True, depsgraph=dg)
        if me is not None and len(me.polygons):
            made.append((name, me, matrix))
    old = list(bpy.data.objects)
    home = bpy.data.collections.new("take")
    bpy.context.scene.collection.children.link(home)
    out = []
    for name, me, matrix in made:
        if matrix.determinant() < 0:                         # mirrored: make it real, or its faces look inwards
            me.transform(matrix)
            me.flip_normals()
            matrix = Matrix()
        ob = bpy.data.objects.new(name, me)
        ob.matrix_world = matrix
        home.objects.link(ob)
        if not any(me.materials):
            me.materials.clear()
            me.materials.append(bpy.data.materials.get("Plain") or plain())
        for i, m in enumerate(me.materials):
            if m is None:
                me.materials[i] = bpy.data.materials.get("Plain") or plain()
        out.append(ob)
    for o in old:
        o.hide_render = o.hide_viewport = True
    bpy.context.view_layer.update()
    return out


def plain():
    m = bpy.data.materials.new("Plain")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.6, .6, .6, 1)
    return m


def points(ob):
    p = np.empty(len(ob.data.vertices) * 3, "f4")
    ob.data.vertices.foreach_get("co", p)
    m = np.array(ob.matrix_world)
    return p.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def tree_of(p):
    t = KDTree(len(p))
    for i, v in enumerate(p):
        t.insert(v, i)
    t.balance()
    return t


def edit(obs, *steps):
    """runs steps with these objects open for editing and all of them selected"""
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    for s in steps:
        s()
    bpy.ops.object.mode_set(mode="OBJECT")


# ================================================================ where the game's broom is in all this
SIDES = (("to the left", 0, 0), ("to the right", 0, 1), ("back", 1, 0), ("forward", 1, 1), ("down", 2, 0), ("up", 2, 1))


def groups(obs):
    """new things that touch each other belong together"""
    box = [(p.min(0) - .01, p.max(0) + .01) for p in map(points, obs)]
    mark = list(range(len(obs)))
    for i in range(len(obs)):
        for j in range(i):
            if (box[i][0] <= box[j][1]).all() and (box[j][0] <= box[i][1]).all():
                a, b = mark[i], mark[j]
                mark = [b if m == a else m for m in mark]
    return [[o for o, m in zip(obs, mark) if m == k] for k in sorted(set(mark))]


def too_big(new, tree, shrink):
    """Says what sticks out of the room a broom has, on which side and by how much. With shrink, makes it smaller around the spot where it is fixed."""
    lo, hi = np.array(C.BOX[0]), np.array(C.BOX[1])
    out = []
    for g in groups(new):
        p = np.concatenate([points(o) for o in g])
        some = p[:: max(1, len(p) // 4000)]
        far = np.array([tree.find(v)[2] for v in some])
        fix = some[far <= far.min() + .02].mean(0)
        fix = np.clip(fix, lo, hi)
        a, b = p.min(0), p.max(0)
        over = [(side, float(lo[k] - a[k] if not up else b[k] - hi[k]), float(abs((hi if up else lo)[k]))) for side, k, up in SIDES]
        over = [(s, d, m) for s, d, m in over if d > .002]
        if not over:
            continue
        with np.errstate(divide="ignore", invalid="ignore"):
            fits = np.nanmin(np.r_[np.where(b > fix + 1e-6, (hi - fix) / (b - fix), 1), np.where(a < fix - 1e-6, (lo - fix) / (a - fix), 1), 1])
        names = sorted({re.sub(r"\.\d+$", "", o.name) for o in g})
        fits = max(float(fits) * .995, .01)
        out.append(dict(names=names, over=[dict(side=s, cm=round(d * 100, 1), limit=round(m * 100)) for s, d, m in over], size=[round(float(v) * 100) for v in b - a], fits=round(fits * 100), shrunk=bool(shrink)))
        if shrink:
            t = Matrix.Translation(Vector(fix))
            for o in g:
                o.matrix_world = t @ Matrix.Scale(fits, 4) @ t.inverted() @ o.matrix_world
    bpy.context.view_layer.update()
    return out


def in_the_way(new):
    """new things the rider's hands or body go through"""
    def inside(p, a, b, ra, rb):
        a, b = np.array(a), np.array(b)
        t = np.clip((p - a) @ (b - a) / max((b - a) @ (b - a), 1e-9), 0, 1)
        return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1) < (ra + (rb - ra) * t) * .8
    at = {k: C.to_blender(v) for k, v in C.POSE.items()}
    found = {}
    for o in new:
        p = points(o)
        if len(o.data.edges) < 20000:                        # a long face can go through somebody with all its corners outside
            e = np.empty(len(o.data.edges) * 2, "i4")
            o.data.edges.foreach_get("vertices", e)
            e = e.reshape(-1, 2)
            e = e[np.linalg.norm(p[e[:, 0]] - p[e[:, 1]], axis=1) > .03]
            p = np.concatenate([p] + [p[e[:, 0]] * (1 - t) + p[e[:, 1]] * t for t in np.linspace(.04, .96, 24)])
        name = re.sub(r"\.\d+$", "", o.name)
        for what, hit in (("hands", inside(p, C.HANDS[0], C.HANDS[1], C.HANDS[2], C.HANDS[2])), ("body", np.any([inside(p, at[a], at[b], x, y) for a, b, x, y in C.BODY if not b.endswith("h")], axis=0))):
            if hit.any():
                found.setdefault(what, []).append(name)
    return {k: sorted(set(v)) for k, v in found.items()}


def line_up(obs, base):
    """Exports turn and resize things. Finds the turn that puts the game's broom back where it belongs; returns the share of it that was found."""
    p = np.concatenate([points(o) for o in obs])
    g = np.random.default_rng(1)
    used = np.unique(base["i"])
    probe = base["p"][g.choice(used, min(400, len(used)), replace=False)]
    axes = [Matrix.Rotation(math.radians(a), 4, "X") for a in (0, 90, -90, 180)]
    ways = [Matrix.Scale(s, 4) @ Matrix.Rotation(math.radians(z), 4, "Z") @ x for s in (1, .01, 100, .0254, 39.37) for x in axes for z in (0, 90, 180, -90)]
    t = tree_of(p)
    best = (0, None)
    for i, way in enumerate(ways):
        s, back = way.median_scale, way.inverted()
        few = probe if i == 0 else probe[:60]
        hit = np.mean([t.find(back @ Vector(q))[2] * s < NEAR * 2 for q in few])
        if hit > best[0] + .02:
            best = (hit, way)
        if hit > .9:
            break
    hit, way = best
    if way is not None and hit > .25 and way != Matrix():
        for o in obs:
            o.matrix_world = way @ o.matrix_world
        bpy.context.view_layer.update()
        say("note", "The file came back turned or resized; it was put right.")
    return hit


# ================================================================ sorting: the game's own paint, plain things, special things
def is_game(m):
    """painted with the game's own pictures (an export only keeps the name)"""
    return bool(m and ((m.node_tree and m.node_tree.nodes.get("Broom shade")) or re.match(r"Broom[ _.](handle|tail)", m.name)))


GRAINS = {"TEX_NOISE", "TEX_VORONOI", "TEX_WAVE", "TEX_MAGIC", "TEX_CHECKER", "TEX_BRICK", "TEX_GRADIENT", "TEX_GABOR", "TEX_WHITE_NOISE", "TEX_ENVIRONMENT"}
OWNER = {"OBJECT_INFO", "ATTRIBUTE", "VERTEX_COLOR", "NEW_GEOMETRY", "TANGENT", "PARTICLE_INFO", "HAIR_INFO", "UVALONGSTROKE"}


def needs_own_object(tree, seen=()):
    """True if the look depends on which object it is on, so the object cannot be joined with others before it is painted"""
    for n in tree.nodes:
        if n.type in OWNER or (n.type in ("UVMAP", "NORMAL_MAP") and getattr(n, "uv_map", "")):
            return True
        if n.type == "TEX_COORD" and any(o.is_linked and o.name != "UV" for o in n.outputs):
            return True
        if n.type in GRAINS and "Vector" in n.inputs and not n.inputs["Vector"].is_linked:
            return True
        if n.type == "GROUP" and n.node_tree and n.node_tree not in seen and needs_own_object(n.node_tree, (*seen, tree)):
            return True
    return False


def repaint(obs, folder, base):
    """Some formats lose the game's pictures. Its faces get them back, found by name."""
    made = {}
    for o in obs:
        for i, m in enumerate(o.data.materials):
            if not is_game(m) or not len(o.data.uv_layers):
                continue
            k = re.search(r"tail|handle", m.name).group(0)
            tex = [n.image.name for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image] if m.node_tree else []
            sets = list({p["D"]: p for p in base["pictures"].values()}.values())
            pics = next((p for p in sets if any(p["D"] in t for t in tex)), sets[0])
            key = k + pics["D"]
            if key not in made:
                made[key] = C.material(folder, base, "Broom " + k, pics)
            o.data.materials[i] = made[key]


def whole_again(o):
    """Files keep a point for every side of an edge. One point again, with the shading as it was; faces that are there twice go."""
    me = o.data
    n, m = len(me.vertices), len(me.loops)
    N, vi = np.empty(m * 3, "f4"), np.empty(m, "i4")
    me.corner_normals.foreach_get("vector", N)
    me.loops.foreach_get("vertex_index", vi)
    N = N.reshape(-1, 3)
    V = np.zeros((n, 3))
    for k in range(3):
        V[:, k] = np.bincount(vi, N[:, k], minlength=n)
    p = np.empty(n * 3, "f4")
    me.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    size = float(np.ptp(p, axis=0).max()) or 1.0
    group, count = C.weld(p / size * 10, unit(V))           # to a millionth of its size, whatever its scale
    if count < n:
        keep = me.attributes.new("keep_n", "FLOAT_VECTOR", "CORNER")
        keep.data.foreach_set("vector", N.ravel())
        first = np.full(count, -1)
        first[group[::-1]] = np.arange(n)[::-1]
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        to = first[group]
        bmesh.ops.weld_verts(bm, targetmap={bm.verts[int(i)]: bm.verts[int(to[i])] for i in np.where(to != np.arange(n))[0]})
        bm.to_mesh(me)
        bm.free()
        a = np.empty(len(me.loops) * 3, "f4")
        me.attributes["keep_n"].data.foreach_get("vector", a)
        me.attributes.remove(me.attributes["keep_n"])
        me.update()
        me.shade_smooth()
        me.normals_split_custom_set(unit(a.reshape(-1, 3)).tolist())


def once(o):
    """drops faces that lie exactly on another face (an export brings hidden copies along)"""
    p = np.round(points(o) * 1e4).astype(np.int64)
    seen, twice = set(), []
    for f in o.data.polygons:
        k = [tuple(p[v]) for v in f.vertices]
        a = k.index(min(k))
        k = tuple(k[a:] + k[:a])
        twice.append(k in seen)
        seen.add(k)
    if any(twice):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(twice)[0]], context="FACES")
        bm.to_mesh(o.data)
        bm.free()


def split(obs):
    """Faces with the game's paint and faces with other paint become separate objects."""
    out = []
    for o in obs:
        me = o.data
        game = [is_game(m) and len(me.uv_layers) > 0 for m in me.materials]
        k = np.empty(len(me.polygons), "i4")
        me.polygons.foreach_get("material_index", k)
        mine = np.array(game)[np.clip(k, 0, len(game) - 1)]
        if mine.any() and not mine.all():
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            me.vertices.foreach_set("select", np.zeros(len(me.vertices), bool))
            me.edges.foreach_set("select", np.zeros(len(me.edges), bool))
            me.polygons.foreach_set("select", ~mine)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_mode(type="FACE")
            bpy.ops.mesh.separate(type="SELECTED")
            bpy.ops.object.mode_set(mode="OBJECT")
            rest = next(x for x in bpy.context.selected_objects if x != o)
            out += [(o, True), (rest, False)]
        else:
            out.append((o, bool(mine.all())))
    return out


def join(obs, name):
    for o in obs:
        me = o.data
        me.transform(o.matrix_world)
        o.matrix_world = Matrix()
        layers = me.uv_layers
        src = next((l.name for l in layers if l.active_render), None)
        for l in [l.name for l in layers if l.name != src]:
            layers.remove(layers[l])
        if src:
            layers[0].name = "src"
        else:
            layers.new(name="src")
    if len(obs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.join()
    obs[0].name = name
    return obs[0]


# ================================================================ fewer faces
def count(ob):
    return sum(len(f.vertices) - 2 for f in ob.data.polygons)


def fair(sizes, room):
    """the most faces any one thing may have so that all together fit: small things keep all of theirs"""
    left, todo = room, sorted(sizes)
    for i, n in enumerate(todo):
        if n * (len(todo) - i) > left:
            return left // (len(todo) - i)
        left -= n
    return max(todo)


def thin(ob, share):
    m = ob.modifiers.new("thin", "DECIMATE")
    m.ratio, m.use_collapse_triangulate = max(share, .0005), True
    done(ob)
    ob.data.validate()


def done(ob):
    """makes the modifiers real"""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear()
    old, ob.data = ob.data, me
    if old.users == 0:
        bpy.data.meshes.remove(old)


def soften(ob):
    """a thinned thing has no use for its old shading: smooth, with real edges kept"""
    me = ob.data
    if "custom_normal" in me.attributes:
        me.attributes.remove(me.attributes["custom_normal"])
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))


def spots(ob):
    """about how many points the game needs for it: one for every direction at every place, and some for the cuts in the picture sheet"""
    me = ob.data
    n = np.empty(len(me.loops) * 3, "f4")
    v = np.empty(len(me.loops), "i4")
    me.corner_normals.foreach_get("vector", n)
    me.loops.foreach_get("vertex_index", v)
    return int(1.3 * len(np.unique(np.c_[v, np.rint(n.reshape(-1, 3) * 40)].astype("i4"), axis=0)))


def triangles(ob):
    m = ob.modifiers.new("three", "TRIANGULATE")
    m.keep_custom_normals = True
    done(ob)


# ================================================================ the sheet all pictures share
def spread(obs, game):
    """Lays every face flat on one sheet: layer "game". Faces with the game's paint keep the pieces its artists cut."""
    new = [o for o in obs if o != game]
    for o in obs:
        layers = o.data.uv_layers
        src = next((l.name for l in layers if l.active_render), None)
        while len(layers) > 7:
            layers.remove(next(l for l in layers if l.name != src))
        a = np.zeros(len(o.data.loops) * 2, "f4")
        if o == game:
            layers[src].uv.foreach_get("vector", a)
        g = layers.new(name="game", do_init=False)
        g.uv.foreach_set("vector", a)
        layers.active = layers["game"]
        if src:
            layers[src].active_render = True
    if new:
        edit(new, lambda: bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=0, correct_aspect=False, scale_to_bounds=False))
    size = {}
    for o in obs:                                            # as many dots per centimetre on the new things as on the game's
        me = o.data
        n = len(me.polygons)
        v = np.empty(n * 3, "i4")
        me.loops.foreach_get("vertex_index", v)
        v = v.reshape(n, 3)
        p = points(o)
        area = np.linalg.norm(np.cross(p[v[:, 1]] - p[v[:, 0]], p[v[:, 2]] - p[v[:, 0]]), axis=1)
        a = np.empty(n * 6, "f4")
        me.uv_layers["game"].uv.foreach_get("vector", a)
        a = a.reshape(n, 3, 2)
        e, f = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]
        flat = np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0])
        size[o] = area.sum() / 2, flat.sum() / 2, a
    was, real = (size[game][1], size[game][0]) if game else (0, 0)
    want = was / real if real > 0 and was > 0 else 1.0
    room = sum(size[o][0] for o in new) * want
    if was > 0 and room > 1.2 * was:                         # a dragon on a broom must not leave the broom three dots
        want *= 1.2 * was / room
    for k, o in enumerate(new):                              # side by side: pieces that lie on each other would be packed as one
        area, flat, a = size[o]
        a = a * math.sqrt(max(want * area / max(flat, 1e-9), 1e-9))
        a += (10 + 10 * k, 10) - a.reshape(-1, 2).min(0)
        o.data.uv_layers["game"].uv.foreach_set("vector", a.astype("f4").ravel())
    islands = lambda: bpy.ops.uv.pack_islands(rotate=True, rotate_method="CARDINAL", scale=True, merge_overlap=True, margin_method="FRACTION", margin=3 / SIZE, shape_method="AABB")
    edit(obs, lambda: bpy.ops.uv.select_all(action="SELECT"), islands)


# ================================================================ painting
def paint(obs, out):
    from shade import Channels
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device, sc.cycles.use_denoising = "CPU", False
    sc.render.threads_mode, sc.render.threads = "FIXED", max(2, min(12, (os.cpu_count() or 8) // 3))
    bake = sc.render.bake
    bake.use_clear, bake.margin, bake.use_selected_to_active, bake.target = True, 0, False, "IMAGE_TEXTURES"
    mats = []
    for o in obs:
        for m in o.data.materials:
            if m not in mats:
                mats.append(m)
    ch = [Channels(m) for m in mats]
    im = bpy.data.images.new("sheet", SIZE, SIZE, float_buffer=True, alpha=True)
    im.colorspace_settings.name = "Non-Color"
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]

    def run(kind, samples, what=None):
        for i, c in enumerate(ch):
            c.show(what[i] if isinstance(what, list) else what, im)
        sc.cycles.samples = samples
        if kind == "NORMAL":
            bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", normal_r="POS_X", normal_g="POS_Y", normal_b="POS_Z")
        else:
            bpy.ops.object.bake(type=kind)
        a = np.empty(SIZE * SIZE * 4, "f4")
        im.pixels.foreach_get(a)
        return a.reshape(SIZE, SIZE, 4)[::-1].copy()
    say("step", "Painting: colours")
    P = dict(D=run("EMIT", 8, "D"))
    ids = run("EMIT", 1, [((i + 1) / 255, float(c.own), 0.0) for i, c in enumerate(ch)])
    say("step", "Painting: metal, roughness and glow")
    P["MRA"], P["E"] = run("EMIT", 4, "MRA"), run("EMIT", 4, "E")
    P["O"] = run("EMIT", 4, "O")
    say("step", "Painting: bumps and shade")
    P["N"] = run("NORMAL", 4)
    w = bpy.data.worlds.new("w")
    sc.world, w.light_settings.distance = w, .16
    shade = run("AO", 12)[..., 0]
    seen = ids[..., 3] > .5
    which = np.where(seen, np.rint(ids[..., 0] * 255).astype(int) - 1, 255).astype("u1")
    own = seen & (ids[..., 1] > .5)
    soft = shade.copy()
    for ax in (0, 1):                                        # twelve samples are grainy
        k = seen.astype("f4")
        num, den = soft * k, k
        num, den = np.roll(num, 1, ax) + 2 * num + np.roll(num, -1, ax), np.roll(den, 1, ax) + 2 * den + np.roll(den, -1, ax)
        soft = np.where(seen, num / np.maximum(den, 1e-6), 1)
    n = P["N"][..., :3] * 2 - 1
    flat = ~seen | (np.linalg.norm(n, axis=-1) < .3) | (n[..., 2] < .05)
    n[flat] = (0, 0, 1)
    n = unit(n) * (1, -1, 1)                                 # the game counts green downwards
    np.savez(os.path.join(out, "paint.npz"), D=np.clip(P["D"][..., :3], 0, 1).astype("f2"), E=np.clip(P["E"][..., :3], 0, 1000).astype("f2"), M=np.clip(P["MRA"][..., 0], 0, 1).astype("f2"), R=np.clip(P["MRA"][..., 1], 0, 1).astype("f2"),
             A=np.clip(P["MRA"][..., 2], 0, 1).astype("f2"), O=np.where(own, np.clip(P["O"][..., 0], 0, 1), .25 + .75 * soft).astype("f2"), N=(n * .5 + .5).astype("f2"), id=which)
    parts = []
    for i, (m, c) in enumerate(zip(mats, ch)):
        k = which == i
        if not k.any():
            continue
        D, E = P["D"][k][:, :3], P["E"][k][:, :3]
        parts.append(dict(id=i, name=re.sub(r"\.\d+$", "", m.name), game=is_game(m), colour=np.clip(D.mean(0), 0, 1).tolist(), glow=float(np.percentile(E.max(1), 99)), light=(E.sum(0) / max(E.sum(0).max(), 1e-6)).tolist(), share=float(k.sum() / seen.sum())))
        if P["MRA"][k][:, 2].mean() < .9:
            say("note", "\"%s\" is see-through in Blender. The game shows it solid." % m.name)
        elif "glass" in c.notes:
            say("note", "\"%s\" is glass in Blender. The game shows it solid." % m.name)
    for c in ch:
        c.show(None, im)
    return parts, mats


# ================================================================ detail levels
def pieces(p, t):
    """number of the connected piece each face belongs to; points in the same place count as one"""
    _, same = np.unique(np.round(p * 2e4).astype(np.int64), axis=0, return_inverse=True)
    f = same.ravel()[t]
    lab = np.arange(f.max() + 1)
    while True:
        low = lab[f].min(1)
        new = lab.copy()
        for k in range(3):
            np.minimum.at(new, f[:, k], low)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    _, piece = np.unique(lab[f[:, 0]], return_inverse=True)
    return piece.ravel(), f


def open_faces(f, piece):
    """faces of pieces with holes in them: seen from behind they would not be there"""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    _, k, n = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    lone = (n[k.ravel()] == 1).reshape(3, -1).sum(0)
    share = np.bincount(piece, lone) / np.maximum(np.bincount(piece) * 3, 1)
    return share[piece] > .02


def corners(ob):
    """one row for every corner of every triangle: place, direction, tangent and its side, spot on the sheet, material, new or not"""
    me = ob.data
    n = len(me.loops)
    me.calc_tangents(uvmap="game")
    get = lambda col, attr, k: (lambda a: (col.foreach_get(attr, a), a.reshape(-1, k) if k > 1 else a)[1])(np.empty(n * k, "f4"))
    vi = np.empty(n, "i4"); me.loops.foreach_get("vertex_index", vi)
    N, T, S = get(me.loops, "normal", 3), get(me.loops, "tangent", 3), get(me.loops, "bitangent_sign", 1)
    U = get(me.uv_layers["game"].uv, "vector", 2)
    m = np.array(ob.matrix_world)[:3, :3]
    N, T = unit(N @ np.linalg.inv(m)), unit(T @ m.T)
    me.free_tangents()
    return points(ob)[vi], N, T, S, U, vi


def weigh(p, t, piece, fresh, base, tree):
    """What each point moves with. Points of the game's broom keep what the game gave them; new things move with the spot they sit on."""
    B = base["w"]
    W = np.zeros((len(p), B.shape[1]))
    used = np.unique(base["i"])
    place, back = np.unique(np.round(p * 1e5).astype(np.int64), axis=0, return_index=True, return_inverse=True)[1:]
    back = back.ravel()
    near, far = np.empty((len(place), 6), int), np.empty((len(place), 6))
    for k, i in enumerate(place):
        l = tree.find_n(p[i], 6)
        near[k], far[k] = [used[x[1]] for x in l], [x[2] for x in l]
    k = 1 / (far + .004) ** 2                                # a soft hand-over between neighbours
    k = np.where((far[:, :1] < NEAR), np.eye(6)[0], k)
    w = (B[near] * (k / k.sum(1, keepdims=True))[..., None]).sum(1)
    W = w[back]
    near_by = far[back, 0]
    of = np.zeros(len(p), int)
    of[t.ravel()] = np.repeat(piece, 3)
    new_piece = np.bincount(piece, fresh, minlength=piece.max() + 1) / np.maximum(np.bincount(piece, minlength=piece.max() + 1), 1) > .5
    order = np.argsort(of, kind="stable")
    ends = np.searchsorted(of[order], np.arange(piece.max() + 2))
    for q in np.where(new_piece)[0]:
        i = order[ends[q]:ends[q + 1]]
        if len(i) and np.linalg.norm(np.ptp(p[i], axis=0)) < .30:       # small things are stiff: all of it moves like the spot it sits on
            W[i] = W[i[np.argsort(near_by[i])[:12]]].mean(0)
    return W


def write(ob, base, tree, out, level, fresh_index):
    P, N, T, S, U, vi = corners(ob)
    me = ob.data
    t = np.arange(len(P)).reshape(-1, 3)
    face = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
    wrong = (N[t].sum(1) * face).sum(1) < 0                  # shading that points into the face
    N[t[wrong]] *= -1
    mi = np.empty(len(me.polygons), "i4"); me.polygons.foreach_get("material_index", mi)
    fresh = np.isin(mi, fresh_index)
    area = np.linalg.norm(np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]), axis=1)
    ok = area > 1e-11
    t, fresh = t[ok], fresh[ok]
    piece, f = pieces(P, t)
    both = open_faces(f, piece) & fresh
    W = weigh(P, t, piece, fresh, base, tree)
    if both.any():                                           # thin sheets get a back of their own
        b = t[both]
        k = len(P)
        i = b.ravel()
        P, N, T, S, U, W = (np.concatenate([a, a[i]]) for a in (P, N, T, S, U, W))
        P[k:] -= N[k:] * .0005                               # half a millimetre behind the front, or the two flicker
        N[k:] *= -1
        S[k:] *= -1
        t = np.concatenate([t, np.arange(k, k + len(i)).reshape(-1, 3)[:, ::-1]])
    # Blender to game: mirrored, so faces turn round. Texture rows run down, so the side of the tangent flips twice: once for the mirror, once for the picture
    G = C.to_game(P).astype("<f4")
    n8 = np.c_[np.rint(unit(C.turn_over(N)) * 127), np.where(S > 0, 127, -127)].astype("i1")
    t8 = np.c_[np.rint(unit(C.turn_over(T)) * 127), np.full(len(T), 127)].astype("i1")
    uv = np.c_[U[:, 0], 1 - U[:, 1]].astype("<f2")
    top = np.argsort(-W, axis=1)[:, 4:]
    np.put_along_axis(W, top, 0, 1)
    q = np.floor(W / np.maximum(W.sum(1, keepdims=True), 1e-9) * 255 + 1e-6).astype(int)
    q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
    row = np.concatenate([np.round(G * 500).astype("<i4").view("u1").reshape(len(G), -1), (n8 // 3).view("u1"), (t8 // 8).view("u1"), uv.view("u1").reshape(len(G), -1), q.astype("u1")], 1)
    row = np.ascontiguousarray(row)
    _, first, back = np.unique(row.view(np.dtype((np.void, row.shape[1]))).ravel(), return_index=True, return_inverse=True)
    I = back.ravel()[t][:, ::-1]
    used, I2 = np.unique(I, return_inverse=True)
    I, first = I2.reshape(-1, 3), first[used]
    G, n8, t8, uv, q = G[first], n8[first], t8[first], uv[first], q[first]
    e1, e2 = G[I[:, 1]] - G[I[:, 0]], G[I[:, 2]] - G[I[:, 0]]
    u = uv.astype(float)
    u1, u2 = u[I[:, 1]] - u[I[:, 0]], u[I[:, 2]] - u[I[:, 0]]
    dens = float(np.sqrt(np.linalg.norm(np.cross(e1, e2), axis=1).sum() / max(1e-9, np.abs(u1[:, 0] * u2[:, 1] - u2[:, 0] * u1[:, 1]).sum())))
    return dict(p=G, n=n8, t=t8, uv=uv, w=q.astype("u1"), i=I.astype("<u4")), dict(verts=len(G), tris=len(I), density=dens, lo=G.min(0).tolist(), hi=G.max(0).tolist())


# ================================================================ the whole way
def make(file, folder, out, shrink=False):
    os.makedirs(out, exist_ok=True)
    base = C.base(folder)
    say("step", "Reading your model")
    load(file)
    find_pictures()
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    obs = gather()
    if not obs:
        stop("There is nothing to see in this file. Objects that are hidden, or switched off for renders, stay out.")
    if sum(len(o.data.polygons) for o in obs) > 6_000_000:
        stop("This model has more than six million faces. Thin it out in Blender first (Decimate).")
    found = line_up(obs, base)
    if found < .25:
        say("note", "The game's broom itself was not found in this file. What you made is used as it stands, so check that it sits under the rider.")
    used = np.unique(base["i"])
    tree = tree_of(base["p"][used])
    say("found", json.dumps(dict(broom=round(float(found), 3), objects=[dict(name=re.sub(r"\.\d+$", "", o.name), faces=count(o)) for o in obs])))

    # ---- faces: the game's own stay as they are, new things share what is left
    clock("read")
    say("step", "Counting faces")
    if not file.lower().endswith((".blend", ".glb", ".gltf")):
        repaint(obs, folder, base)
    for o in obs:
        whole_again(o)
    parts = split(obs)
    for o, _ in parts:
        once(o)
    parts = [(o, g) for o, g in parts if len(o.data.polygons)]
    old, new = [o for o, g in parts if g], [o for o, g in parts if not g]
    big = too_big(new, tree, shrink)
    if big:
        say("big", json.dumps(big))
        if not shrink and any(max(b["size"]) > 600 for b in big):
            stop("Something in this file is more than 6 metres long, so the pictures would come out blurred. Shrink it, or press \"Shrink it for me\".")
    way = in_the_way(new)
    if way:
        say("way", json.dumps(way))
    for o in new:
        edit([o], lambda: bpy.ops.mesh.normals_make_consistent(inside=False))
    for o in old + new:
        triangles(o)
    own, more = sum(count(o) for o in old), sum(count(o) for o in new)
    if own > C.FACES:
        for o in old:
            thin(o, C.FACES / own)
            soften(o)
        own = C.FACES
    room = max(C.FACES - own, C.ROOM)
    if more > room:
        most = fair([count(o) for o in new], room)
        for o in new:
            if count(o) > most:
                thin(o, most / count(o))
                soften(o)
        say("heavy", json.dumps(dict(faces=more, limit=room, over=more - room, used=sum(count(o) for o in new))))
    for _ in range(4):                                       # the game counts points too, 65 535 at most
        over = [spots(o) for o in new]
        free = 62000 - sum(spots(o) for o in old)
        if not new or sum(over) <= max(free, 9000):
            break
        most = fair(over, max(free, 9000))
        for o, n in zip(new, over):
            if n > most:
                if n > 1.2 * count(o):                       # every face stands alone: smooth shading costs a third
                    soften(o)
                if spots(o) > most:
                    thin(o, .97 * most / spots(o))
                    soften(o)
    game = join(old, "game") if old else None
    single = [o for o in new if any(m.node_tree and needs_own_object(m.node_tree) for m in o.data.materials)]
    simple = [o for o in new if o not in single]
    obs = ([game] if game else []) + ([join(simple, "simple")] if simple else []) + single
    clock("sorted")

    say("step", "Laying out the pictures")
    spread(obs, game)
    clock("laid out")
    parts, mats = paint(obs, out)
    clock("painted")

    # ---- one mesh, five sizes
    say("step", "Making the detail levels")
    for o in obs:
        for l in [l.name for l in o.data.uv_layers if l.name != "game"]:
            o.data.uv_layers.remove(o.data.uv_layers[l])
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    whole = obs[0]
    bpy.context.view_layer.objects.active = whole
    if len(obs) > 1:
        bpy.ops.object.join()
    whole.data.uv_layers.active = whole.data.uv_layers["game"]
    fresh_index = [i for i, m in enumerate(whole.data.materials) if not is_game(m)]
    levels, first = [], count(whole)
    for i, share in enumerate(SHARES):
        ob = whole
        if i:
            ob = bpy.data.objects.new("level", whole.data.copy())
            ob.matrix_world = whole.matrix_world
            bpy.context.scene.collection.objects.link(ob)
            thin(ob, share * min(1, C.FACES / first))
            soften(ob)
        for _ in range(4):
            arrays, info = write(ob, base, tree, out, i, fresh_index)
            if info["verts"] <= 65000:
                break
            thin(ob, .85 * 65000 / info["verts"])
        levels.append(info)
        for k, a in arrays.items():
            a.tofile(os.path.join(out, "lod%d.%s" % (i, k)))
    names = [b["name"] for b in base["bones"]]
    lo, hi = np.min([l["lo"] for l in levels], 0), np.max([l["hi"] for l in levels], 0)
    json.dump(dict(item=base["item"], bones=names, lods=levels, pivots={}, parts=parts, found=float(found), size=[lo.tolist(), hi.tolist()]), open(os.path.join(out, "mesh.json"), "w"))
    clock("detail levels")
    show(whole, out, mats, parts)
    say("done", json.dumps(dict(points=levels[0]["verts"], faces=levels[0]["tris"], parts=parts, seconds=round(time.time() - started, 1))))


def show(ob, out, mats, parts):
    """broom.glb: what the page draws. The same points and pictures the game gets, one material for each part so the page can try colours"""
    z = np.load(os.path.join(out, "paint.npz"))
    from bc import fill, half
    from lines import kept
    seen = (z["id"] != 255)[..., None].astype("f4")
    srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.clip(l, 1e-9, None) ** (1 / 2.4) - .055)
    top = float(max(1.0, z["E"].max()))
    where, rich = kept(out, z)
    glow = z["E"].astype("f4") / top
    for p in parts:                                          # a part with no light of its own carries the places where it could glow. The page knows it by "lines"
        p["lines"] = p["glow"] <= .02 and p["id"] in rich
        if p["glow"] <= .02:
            glow[z["id"] == p["id"]] = where[z["id"] == p["id"]][:, None] if p["lines"] else 0

    def picture(name, a, colour):
        a = half(fill(a.astype("f4"), seen))
        im = bpy.data.images.new("show " + name, SIZE // 2, SIZE // 2)
        im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        px = np.ones((SIZE // 2, SIZE // 2, 4), "f4")
        px[..., :3] = np.clip(srgb(a) if colour else a, 0, 1)[::-1]
        im.pixels.foreach_set(px.ravel())
        im.pack()
        return im
    f = lambda k: z[k].astype("f4")
    n = f("N")
    n[..., 1] = 1 - n[..., 1]
    pics = dict(D=picture("colour", f("D"), True), ORM=picture("shine", np.stack([f("O"), f("R"), f("M")], -1), False), N=picture("bumps", n, False), E=picture("glow", glow, True))
    index = {m.name: i for i, m in enumerate(mats)}
    for i, old in enumerate(ob.data.materials):
        m = bpy.data.materials.new("part %d" % index.get(old.name, 0))
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]

        def tex(k):
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = pics[k]
            return t.outputs[0]
        nt.links.new(tex("D"), b.inputs["Base Color"])
        s = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex("ORM"), s.inputs[0])
        nt.links.new(s.outputs[1], b.inputs["Roughness"])
        nt.links.new(s.outputs[2], b.inputs["Metallic"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tex("N"), nm.inputs["Color"])
        nt.links.new(nm.outputs[0], b.inputs["Normal"])
        nt.links.new(tex("E"), b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = top
        m.use_backface_culling = False
        ob.data.materials[i] = m
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, "broom.glb"), use_selection=True, export_format="GLB", export_image_format="WEBP", export_image_quality=90, export_tangents=False, export_animations=False, export_skins=False, export_morph=False, export_vertex_color="NONE", export_attributes=False)


if ARGS[0] == "look":
    load(ARGS[1])
    say("mark", mark() or "-")
else:
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "engine"))
    make(*ARGS[1:4], shrink="fit" in ARGS[4:])
