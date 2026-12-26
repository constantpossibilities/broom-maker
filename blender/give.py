"""Makes the Blender file people add things to.   blender -b --factory-startup -P give.py -- <folder from extract.js> <file.blend> [<picture.png>]"""
import math
import os
import sys
import bpy
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import common as C

A = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT, PNG = A[0], A[1], A[2] if len(A) > 2 else None
J = C.base(SRC)
scene = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
for m in list(bpy.data.materials) + list(bpy.data.meshes):
    (bpy.data.materials if isinstance(m, bpy.types.Material) else bpy.data.meshes).remove(m)
mine = bpy.data.collections.new("BROOM - add your things here")
guide = bpy.data.collections.new(C.GUIDE)
scene.collection.children.link(mine)
scene.collection.children.link(guide)

# ---------------------------------------------------------------- the materials
images = {}


def image(name):
    if name not in images:
        a = C.picture(SRC, name)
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


def material(name, pics):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.location, nt.nodes["Material Output"].location = (300, 200), (620, 200)

    def tex(kind, y):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image, t.location, t.label = image(pics[kind]), (-500, y), {"D": "Colour", "MRO": "Metal, roughness, shade", "N": "Bumps", "E": "Glow"}[kind]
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


# ---------------------------------------------------------------- the broom, in one piece again: the game cuts it up along every seam
def weld(p, n):
    """One point for all that share a place and face about the same way (the two sides of a thin leaf stay apart)."""
    order = np.lexsort(np.round(p * 1e5).astype(np.int64).T)
    q = np.round(p[order] * 1e5).astype(np.int64)
    new = np.r_[True, (q[1:] != q[:-1]).any(1)]
    group = np.empty(len(p), int)
    count, starts = 0, np.r_[np.where(new)[0], len(p)]
    for a, b in zip(starts, starts[1:]):
        ids, heads = order[a:b], []
        for i in ids:
            for k, h in heads:
                if n[i] @ h > -.2:
                    group[i] = k
                    break
            else:
                heads.append((count, n[i]))
                group[i] = count
                count += 1
    return group, count


used = np.unique(J["i"])
back = np.full(len(J["p"]), -1)
back[used] = np.arange(len(used))
P, N, UV, W, I = J["p"][used], J["n"][used], J["uv"][used], J["w"][used], back[J["i"]]
group, count = weld(P, N)
first = np.zeros(count, int)
first[group] = np.arange(len(group))
F = group[I]
fine = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])
_, once = np.unique(np.sort(F, 1), axis=0, return_index=True)
fine &= np.isin(np.arange(len(F)), once)
F, I, slot = F[fine], I[fine], J["face"][fine]
me = bpy.data.meshes.new("Broom")
me.vertices.add(count)
me.vertices.foreach_set("co", P[first].astype("f4").ravel())
me.loops.add(F.size)
me.loops.foreach_set("vertex_index", F.ravel().astype("i4"))
me.polygons.add(len(F))
me.polygons.foreach_set("loop_start", np.arange(0, F.size, 3, dtype="i4"))
uv = me.uv_layers.new(name="UVMap")
a = UV[I.ravel()].copy()
a[:, 1] = 1 - a[:, 1]
uv.data.foreach_set("uv", a.astype("f4").ravel())
names = [b["name"] for b in J["bones"]]
tail = W[first][:, [i for i, b in enumerate(names) if "ristle" in b]].sum(1)[F].mean(1) > .5
kinds, mats = {}, []
which = np.zeros(len(F), "i4")
for s in np.unique(slot):
    for t in (False, True):
        k = (slot == s) & (tail == t)
        pics = J["pictures"][J["slots"][s]]
        key = (pics["D"], t)
        if not k.any():
            continue
        if key not in kinds:
            title = "Broom tail" if t else "Broom handle"
            kinds[key] = len(mats)
            mats.append(material(title + (" %d" % (1 + sum(m.name.startswith(title) for m in mats)) if any(m.name == title for m in mats) else ""), pics))
        which[k] = kinds[key]
for m in mats:
    me.materials.append(m)
me.polygons.foreach_set("material_index", which)
me.update(calc_edges=True)
me.shade_smooth()
me.normals_split_custom_set(N[I.ravel()].tolist())
broom = bpy.data.objects.new("Broom", me)
broom[C.ITEM] = J["item"]
scene[C.ITEM] = J["item"]
mine.objects.link(broom)

# ---------------------------------------------------------------- the guide: who sits where, and where the hands go. From the game's own riding pose
def plain(name, colour, alpha):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Alpha"].default_value = alpha
    b.inputs["Roughness"].default_value = .8
    m.diffuse_color = (*colour, alpha)
    m.surface_render_method = "BLENDED"
    m.use_transparency_overlap = False
    return m


grey, green = plain("Guide rider", (.35, .42, .55), .28), plain("Guide hands", (.15, .8, .35), .3)
POSE = dict(hips=(0, -16, 29), chest=(0, 14, 40), head=(0, 36, 51), lh=(0, 47.8, 15), rh=(0, 38.7, 16), le=(23, 24, 15), re=(-23, 22, 15), lf=(19, -36, -13), rf=(-16, -67, -4), lt=(16, -39, -19), rt=(-9, -81, -17), lk=(17, 14, 4), rk=(-17, 2, -6))
at = {k: Vector(C.to_blender(v)) for k, v in POSE.items()}


def keep(o, name, mat):
    o.name = name
    for c in list(o.users_collection):
        c.objects.unlink(o)
    guide.objects.link(o)
    if mat:
        o.data.materials.clear()
        o.data.materials.append(mat)
    o.hide_select, o.hide_render = True, True
    return o


pieces = []


def limb(a, b, r1, r2):
    d = at[b] - at[a]
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=r1, radius2=r2, depth=d.length, location=(at[a] + at[b]) / 2)
    bpy.context.object.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    pieces.append(bpy.context.object)
    for p, r in ((at[a], r1), (at[b], r2)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=r, location=p)
        pieces.append(bpy.context.object)


limb("hips", "chest", .135, .15)
limb("chest", "head", .06, .10)
for s in "lr":
    limb("chest", s + "e", .055, .042)
    limb(s + "e", s + "h", .042, .035)
    limb("hips", s + "k", .08, .06)
    limb(s + "k", s + "f", .055, .04)
    limb(s + "f", s + "t", .04, .035)
bpy.ops.object.select_all(action="DESELECT")
for o in pieces:
    o.select_set(True)
bpy.context.view_layer.objects.active = pieces[0]
bpy.ops.object.join()
rider = keep(bpy.context.object, "Rider", grey)
rider.data.shade_smooth()
bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=.075, depth=.30, location=(0, .40, .165), rotation=(math.pi / 2, 0, 0))
keep(bpy.context.object, "Hands go here", green)
for text, y in (("FRONT", 1.35), ("BACK", -1.75)):
    curve = bpy.data.curves.new(text, "FONT")
    curve.body, curve.size, curve.align_x = text, .16, "CENTER"
    t = bpy.data.objects.new(text, curve)
    t.location = (0, y, -.35)
    guide.objects.link(t)
    t.hide_select, t.hide_render = True, True

note = bpy.data.texts.new("READ ME")
note.write("""BROOM MAKER

1. Add anything you like. Every object in this file becomes part of the broom.
2. The see-through rider, the green handle and the words FRONT and BACK are only a guide. They never go into the game.
3. Keep the green part free, or the hands go through your things.
4. Do not move, turn or resize the broom itself: the rider's hands would miss it. Changing its shape or paint is fine.
5. Save (Ctrl S), then drop this file on Broom Maker.
   A .glb or .fbx works too, but plain saving keeps the most.

Things behind the rider move along with the tail. Small things stay stiff.
""")

# ---------------------------------------------------------------- how the file opens
scene.unit_settings.system, scene.unit_settings.length_unit = "METRIC", "CENTIMETERS"
view = Vector((-1.0, -1.35, .75)).normalized()               # from behind, left and above
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    space.shading.type, space.clip_start, space.lens = "MATERIAL", .01, 50
                    r = space.region_3d
                    r.view_perspective, r.view_location, r.view_distance = "PERSP", (0, -.15, .15), 3.4
                    r.view_rotation = view.to_track_quat("Z", "Y")
bpy.ops.object.select_all(action="DESELECT")
broom.select_set(True)
bpy.context.view_layer.objects.active = broom
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), compress=True)
print("OUT saved %s: %d points, %d faces, %s" % (os.path.basename(OUT), count, len(F), ", ".join(m.name for m in mats)))

# ---------------------------------------------------------------- its picture for the list (processor only, so a game or another program keeps the graphics card)
if PNG:
    scene.render.engine = "CYCLES"
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = "CPU", 24, True
    scene.render.threads_mode, scene.render.threads = "FIXED", 8
    scene.render.resolution_x, scene.render.resolution_y, scene.render.film_transparent = 720, 405, True
    scene.view_settings.view_transform = "AgX"
    world = scene.world or bpy.data.worlds.new("w")
    scene.world, world.use_nodes = world, True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.75, .80, .95, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .55
    for loc, energy, size in (((-1.6, -2.4, 2.4), 150, 1.6), ((2.4, 1.0, 1.4), 90, 1.4), ((0, -2.4, -1.2), 25, 2)):
        light = bpy.data.lights.new("l", "AREA")
        light.energy, light.size = energy, size
        o = bpy.data.objects.new("l", light)
        o.location, o.rotation_euler = loc, (Vector((0, -.2, .15)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(o)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(cam)
    scene.camera, cam.data.lens = cam, 70
    corners = np.array([[P[:, k].min() if (i >> k) & 1 else P[:, k].max() for k in range(3)] for i in range(8)])
    middle = Vector((P.min(0) + P.max(0)) / 2)
    eye = Vector((-1.0, -.62, .42)).normalized()
    cam.rotation_euler = eye.to_track_quat("Z", "Y").to_euler()
    right, up = (cam.rotation_euler.to_matrix() @ Vector(v) for v in ((1, 0, 0), (0, 1, 0)))
    half = 18 / 70
    q = P - np.array(middle)
    side, high, near = np.abs(q @ np.array(right)), np.abs(q @ np.array(up)), q @ np.array(eye)
    cam.location = middle + eye * float(max((near + side / half).max(), (near + high / (half * 405 / 720)).max()) * 1.06)
    scene.render.filepath, scene.render.image_settings.file_format, scene.render.image_settings.color_mode = PNG, "WEBP", "RGBA"
    scene.render.image_settings.quality = 88
    bpy.ops.render.render(write_still=True)
    print("OUT picture", PNG)
