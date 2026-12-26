"""Turns any Blender material into the few plain channels a game broom has: colour, metal, roughness, glow and see-through.

A value is either a socket to plug in or a plain number or colour."""
import bpy

BLACK = (0.0, 0.0, 0.0)
NONE = dict(D=BLACK, M=0.0, R=.8, E=BLACK, A=1.0, O=1.0)


def value(sock):
    if sock.links:
        return follow(sock.links[0].from_socket)
    v = sock.default_value
    return tuple(v)[:3] if hasattr(v, "__len__") else float(v)


def follow(sock):
    while sock.node.type == "REROUTE" and sock.node.inputs[0].links:
        sock = sock.node.inputs[0].links[0].from_socket
    return sock


is_sock = lambda v: isinstance(v, bpy.types.NodeSocket)


def plug(nt, v, into):
    if is_sock(v):
        nt.links.new(v, into)
        return
    colour = hasattr(into.default_value, "__len__")
    n = len(into.default_value) if colour else 0
    v = v if hasattr(v, "__len__") else (v,) * 3
    into.default_value = (tuple(v) + (1.0,))[:n] if colour else sum(v[:3]) / 3


def mix(nt, f, a, b, kind="MIX"):
    """a towards b by f (or a times/plus b)"""
    flat = lambda v: v if hasattr(v, "__len__") else (v,) * 3
    if not is_sock(a) and not is_sock(b) and not is_sock(f):
        A, B = flat(a), flat(b)
        r = {"MIX": lambda x, y: x + (y - x) * f, "MULTIPLY": lambda x, y: x * (1 + (y - 1) * f), "ADD": lambda x, y: x + y * f}[kind]
        out = tuple(r(x, y) for x, y in zip(A, B))
        return out if hasattr(a, "__len__") or hasattr(b, "__len__") else out[0]
    n = nt.nodes.new("ShaderNodeMix")
    n.data_type, n.blend_type, n.clamp_factor = "RGBA", kind, True
    plug(nt, f, n.inputs[0])
    plug(nt, a, n.inputs[6])
    plug(nt, b, n.inputs[7])
    return n.outputs[2]


def shader(nt, into, notes):
    """The channels of whatever is plugged into a shader socket."""
    if not into.links:
        return dict(NONE, A=0.0)
    out = follow(into.links[0].from_socket)
    node, kind = out.node, out.node.type
    has = lambda name, other: value(node.inputs[name]) if name in node.inputs else other
    if kind == "BSDF_PRINCIPLED":
        s = has("Emission Strength", 0.0)
        r = dict(NONE, D=has("Base Color", BLACK), M=has("Metallic", 0.0), R=has("Roughness", .5), A=has("Alpha", 1.0), E=BLACK if s == 0 else mix(nt, 1.0, has("Emission Color", BLACK), s, "MULTIPLY"))
        if has("Transmission Weight", 0.0) != 0:
            notes.add("glass")
        return r
    if kind == "EMISSION":
        c = has("Color", BLACK)
        return dict(NONE, D=mix(nt, 1.0, c, .4, "MULTIPLY"), E=mix(nt, 1.0, c, has("Strength", 1.0), "MULTIPLY"))
    if kind == "BSDF_TRANSPARENT":
        return dict(NONE, A=0.0)
    if kind in ("MIX_SHADER", "ADD_SHADER"):
        first = 1 if kind == "MIX_SHADER" else 0
        a, b = shader(nt, node.inputs[first], notes), shader(nt, node.inputs[first + 1], notes)
        if kind == "ADD_SHADER":
            return dict(a, D=mix(nt, 1.0, a["D"], b["D"], "ADD"), E=mix(nt, 1.0, a["E"], b["E"], "ADD"))
        f = value(node.inputs[0])
        if a["A"] == 0.0 or b["A"] == 0.0:                   # mixed with nothing at all: that is a cut-out, not a colour
            seen = b if a["A"] == 0.0 else a
            return dict(seen, A=mix(nt, f, a["A"], b["A"]))
        return {k: mix(nt, f, a[k], b[k]) for k in a}
    if kind == "GROUP" and node.node_tree:
        if node.node_tree.users > 1:
            node.node_tree = node.node_tree.copy()
        tree = node.node_tree
        end = next((n for n in tree.nodes if n.type == "GROUP_OUTPUT" and n.is_active_output), None)
        if end:
            inner = shader(tree, end.inputs[list(node.outputs).index(out)], notes)
            for k, v in inner.items():
                if is_sock(v):
                    tree.interface.new_socket("broom " + k, in_out="OUTPUT", socket_type="NodeSocketColor")
                    tree.links.new(v, end.inputs["broom " + k])
                    inner[k] = node.outputs["broom " + k]
            return inner
    if kind in ("BSDF_GLASS", "BSDF_REFRACTION"):
        notes.add("glass")
    return dict(NONE, D=has("Color", has("Base Color", (.5, .5, .5))), M=1.0 if kind in ("BSDF_GLOSSY", "BSDF_ANISOTROPIC", "BSDF_METALLIC") else 0.0, R=has("Roughness", .8) if kind != "BSDF_DIFFUSE" else .9)


class Channels:
    """One material, ready to show any of its channels as plain light."""

    def __init__(self, m):
        self.m, self.notes = m, set()
        if not m.use_nodes:
            c, metal, rough = tuple(m.diffuse_color)[:3], m.metallic, m.roughness
            m.use_nodes = True
            b = m.node_tree.nodes["Principled BSDF"]
            b.inputs["Base Color"].default_value, b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = (*c, 1), metal, rough
        nt = self.nt = m.node_tree
        outs = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"]
        self.out = next((n for n in outs if n.is_active_output and n.target in ("ALL", "CYCLES")), outs[0] if outs else nt.nodes.new("ShaderNodeOutputMaterial"))
        self.c = shader(nt, self.out.inputs["Surface"], self.notes)
        old = nt.nodes.get("Broom shade")                    # the game's own shade, kept in the third channel
        self.own = bool(old and old.type == "SEPARATE_COLOR")
        if self.own:
            self.c["O"] = old.outputs[2]
        self.was = self.out.inputs["Surface"].links[0].from_socket if self.out.inputs["Surface"].links else None
        self.light = nt.nodes.new("ShaderNodeEmission")
        three = nt.nodes.new("ShaderNodeCombineColor")
        for k, i in (("M", 0), ("R", 1), ("A", 2)):
            plug(nt, self.c[k], three.inputs[i])
        self.c["MRA"] = three.outputs[0]
        self.target = nt.nodes.new("ShaderNodeTexImage")
        for n in nt.nodes:
            n.select = False
        nt.nodes.active, self.target.select = self.target, True

    def show(self, what, image):
        """what: a channel, a plain colour, or None for the material as it is"""
        self.target.image = image
        surface = self.out.inputs["Surface"]
        for l in list(surface.links):
            self.nt.links.remove(l)
        if what is None:
            if self.was:
                self.nt.links.new(self.was, surface)
            return
        c = self.light.inputs["Color"]
        for l in list(c.links):
            self.nt.links.remove(l)
        plug(self.nt, self.c[what] if isinstance(what, str) else what, c)
        self.nt.links.new(self.light.outputs[0], surface)
