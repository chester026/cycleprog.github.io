"""BikeLab login loop — Blender scene, built and rendered headless.

Everything repeats along +Y with PERIOD, and the rider covers exactly one
period in the clip, so the last frame runs into the first.
"""
import math, os, pickle, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
FPS, SECONDS = 30, 17.5
FRAMES = int(FPS * SECONDS)
PERIOD = 136.0
TILES = range(-1, 4)
TAU = 2 * math.pi


def rgb(h, a=1.0):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (a,)


PAL = dict(
    zenith="#1534B4", sky="#3B66EE", horizon="#8C9BF0", glow="#CF9FDC",
    hill="#2F57E0", hill_line="#6E90FF", road="#101B55", paint="#EAF0FF", verge="#2447C4",
    tree="#16309C", trunk="#101B55",
    jersey="#FF4B1F", bibs="#0B1030", skin="#E9A98A", white="#F6F8FF", tyre="#0A0E24",
    rim="#141A3A", frame="#F6F8FF", metal="#9FB0E8",
)

# Rider looks to choose from: body kind (rider.py), clothes, bike.
SPINE = (.835, 0, .551)                 # up the back; the hem is at .50, the collar at .95
KITS = dict(
    tail=dict(kind="tail", jersey=[(.0, "#FF3D1F"), (.62, "#FF5A33"), (.95, "#FF9A62")], bands=[(.735, .016, "#FFF6EE"), (.695, .007, "#FFF6EE")],
              bibs="#0A1138", helmet="#FFF8F2", stripe="#FF4B26", hair="#F0A24E", tie="#FF4B26", skin="#F2B08E", socks="#FFF8F2", shoes="#FF4B26",
              gloves="#101A4E", visor="#FF7A3D", frame="#FFF4EC", rim="#101A4E", bottle="#FF5A33"),
    short=dict(kind="short", jersey=[(0, "#FFF3E4"), (1, "#FFF3E4")], bands=[(.790, .030, "#FF4B26"), (.735, .025, "#FFB02E"), (.685, .025, "#2F5BFF")],
              bibs="#0A1138", helmet="#FF4B26", stripe="#FF4B26", hair="#2A1B2E", tie="#FF4B26", skin="#D98E68", socks="#FFF3E4", shoes="#FF4B26",
              gloves="#FFF3E4", visor="#101A4E", frame="#FF4B26", rim="#101A4E", bottle="#FFF3E4"),
    suit=dict(kind="suit", jersey=[(.0, "#0B1444"), (.36, "#1A1E72"), (.54, "#6B2FC0"), (.72, "#FF4A5E"), (.95, "#FFA25E")], bands=[],
              bibs=None, helmet="#FFF8F2", stripe="#FFF8F2", hair="#2A1B2E", tie="#FF4B26", skin="#EBA583", socks="#FFF8F2", shoes="#FF4A5E",
              gloves="#FFF8F2", visor="#FF6A4A", frame="#FFF4EC", rim="#101A4E", bottle="#FF4A5E"),
)

# ── Road ────────────────────────────────────────────────────────────────────
ROAD_HALF = 3.0


def road_x(y):
    a = TAU * y / PERIOD
    return 10.5 * np.sin(a) + 1.7 * np.sin(2 * a + 0.6)


def road_z(y):
    a = TAU * y / PERIOD
    return 1.2 * np.sin(a + 0.9)


_y = np.linspace(0, PERIOD, 8001)
_s = np.concatenate([[0], np.cumsum(np.sqrt(np.diff(_y) ** 2 + np.diff(road_x(_y)) ** 2 + np.diff(road_z(_y)) ** 2))])
ARC = _s[-1]
SPEED = ARC / SECONDS


def y_at(s):
    n = math.floor(s / ARC)
    return float(np.interp(s - n * ARC, _s, _y)) + n * PERIOD


def frame_at(s):
    """Position, heading and curvature of the road at arc length s."""
    y, e = y_at(s), 0.05
    dx = (road_x(y + e) - road_x(y - e)) / (2 * e)
    ddx = (road_x(y + e) - 2 * road_x(y) + road_x(y - e)) / e ** 2
    dz = (road_z(y + e) - road_z(y - e)) / (2 * e)
    # Heading of local +X, seen from above; left turns have positive curvature.
    head = math.atan2(1.0, dx)
    kappa = -ddx / (1 + dx * dx) ** 1.5
    return Vector((road_x(y), y, road_z(y))), head, kappa, math.atan(dz / math.sqrt(1 + dx * dx))


# ── Terrain ─────────────────────────────────────────────────────────────────
def hills(x, y):
    a = TAU * y / PERIOD
    h = 3.4 * np.sin(x / 15.0 + 1.2 * np.sin(a) + 0.4) * np.cos(a * 2 + x / 34.0)
    h += 1.5 * np.sin(x / 7.6 - 3 * a + 1.0)
    h += 0.0052 * np.clip(np.abs(x) - 14, 0, None) ** 1.75
    return h - 0.6


def terrain(x, y):
    rx, rz = road_x(y), road_z(y)
    slope = (road_x(y + 0.05) - road_x(y - 0.05)) / 0.1
    d = np.abs(x - rx) / np.sqrt(1 + slope ** 2)
    t = np.clip((d - ROAD_HALF - 0.5) / 13.0, 0, 1)
    t = t * t * (3 - 2 * t)
    return (rz - 0.10) * (1 - t) + hills(x, y) * t


# ── Materials ───────────────────────────────────────────────────────────────
def sky_group():
    """Sky colour by view direction: used by the world and by the haze."""
    g = bpy.data.node_groups.new("Sky", "ShaderNodeTree")
    g.interface.new_socket("Dir", in_out="INPUT", socket_type="NodeSocketVector")
    g.interface.new_socket("Color", in_out="OUTPUT", socket_type="NodeSocketColor")
    n, l = g.nodes, g.links
    i, o = n.new("NodeGroupInput"), n.new("NodeGroupOutput")
    sep = n.new("ShaderNodeSeparateXYZ")
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, rgb(PAL["horizon"])
    e[1].position, e[1].color = 0.50, rgb(PAL["zenith"])
    m = e.new(0.16); m.color = rgb(PAL["sky"])
    l.new(i.outputs[0], sep.inputs[0]); l.new(sep.outputs["Z"], ramp.inputs[0])
    dot = n.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = SUN_GLOW
    l.new(i.outputs[0], dot.inputs[0])
    p = n.new("ShaderNodeMath"); p.operation = "POWER"; p.use_clamp = True
    cl = n.new("ShaderNodeClamp")
    l.new(dot.outputs["Value"], cl.inputs[0]); l.new(cl.outputs[0], p.inputs[0]); p.inputs[1].default_value = 16
    s = n.new("ShaderNodeMath"); s.operation = "MULTIPLY"; s.inputs[1].default_value = 0.45
    l.new(p.outputs[0], s.inputs[0])
    mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"
    # Keep the glow on the horizon: white type sits on the sky above it.
    fall = n.new("ShaderNodeMapRange"); fall.interpolation_type = "SMOOTHSTEP"
    l.new(sep.outputs["Z"], fall.inputs["Value"])
    fall.inputs["From Min"].default_value, fall.inputs["From Max"].default_value = .02, .25
    fall.inputs["To Min"].default_value, fall.inputs["To Max"].default_value = 1.0, 0.0
    k = n.new("ShaderNodeMath"); k.operation = "MULTIPLY"
    l.new(s.outputs[0], k.inputs[0]); l.new(fall.outputs[0], k.inputs[1])
    l.new(k.outputs[0], mix.inputs["Factor"])
    l.new(ramp.outputs[0], mix.inputs["A"]); mix.inputs["B"].default_value = rgb(PAL["glow"])
    l.new(mix.outputs["Result"], o.inputs[0])
    return g


SUN_AZ, SUN_EL = math.radians(99), math.radians(12)   # ahead of the riders: they ride into it   # azimuth from +X towards +Y
SUN_DIR = Vector((math.cos(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_EL)))
SUN_GLOW = Vector((math.cos(SUN_AZ), math.sin(SUN_AZ), .03)).normalized()
DISC_EL, DISC_R = math.radians(3.3), math.radians(1.35)   # the sun as drawn: lower and larger than the light


def material(name, color, rough=0.75, metal=0.0, coat=0.0, haze=True, lines=False, sheen=0.0, asphalt=False, ramp=None, bands=(), axis=SPINE, sss=0.0, spec=.5, glow=0.0, islands=None, thin=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    out, b = n.new("ShaderNodeOutputMaterial"), n.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = rgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Sheen Weight"].default_value = sheen
    b.inputs["Specular IOR Level"].default_value = spec
    if glow: b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = rgb(color), glow
    geo = n.new("ShaderNodeNewGeometry")
    cam = n.new("ShaderNodeCameraData")
    surf = b.outputs[0]
    if islands:
        # Foliage: every leaf takes one of a few tones.
        cr = n.new("ShaderNodeValToRGB"); cr.color_ramp.interpolation = "CONSTANT"; e = cr.color_ramp.elements
        e[0].position, e[0].color = 0, rgb(islands[0]); e[1].position, e[1].color = islands[1][0], rgb(islands[1][1])
        for p_, c_ in islands[2:]: e.new(p_).color = rgb(c_)
        l.new(geo.outputs["Random Per Island"], cr.inputs[0]); l.new(cr.outputs[0], b.inputs["Base Color"])
        if thin:
            # Light comes through a leaf: crowns glow at the edge against the sun.
            tr, ms = n.new("ShaderNodeBsdfTranslucent"), n.new("ShaderNodeMixShader")
            l.new(cr.outputs[0], tr.inputs[0]); ms.inputs[0].default_value = thin
            l.new(b.outputs[0], ms.inputs[1]); l.new(tr.outputs[0], ms.inputs[2]); surf = ms.outputs[0]

    def mth(op, *a, clamp=False):
        q = n.new("ShaderNodeMath"); q.operation = op; q.use_clamp = clamp
        for k, v in enumerate(a):
            if isinstance(v, (int, float)): q.inputs[k].default_value = v
            else: l.new(v, q.inputs[k])
        return q.outputs[0]

    sep = n.new("ShaderNodeSeparateXYZ"); l.new(geo.outputs["Position"], sep.inputs[0])
    dist = cam.outputs["View Distance"]
    if lines:
        # Contour lines: the map a rider reads, drawn on the land itself.
        z = mth("DIVIDE", sep.outputs["Z"], 0.8)
        tri = mth("ABSOLUTE", mth("SUBTRACT", mth("FRACT", z), 0.5))
        nz = n.new("ShaderNodeSeparateXYZ"); l.new(geo.outputs["Normal"], nz.inputs[0])
        tilt = mth("SQRT", mth("MAXIMUM", mth("SUBTRACT", 1.0, mth("MULTIPLY", nz.outputs["Z"], nz.outputs["Z"])), 0.0004))
        w = mth("MULTIPLY", tilt, mth("ADD", 0.10, mth("MULTIPLY", dist, 0.0030)))
        line = mth("SUBTRACT", 1.0, mth("DIVIDE", tri, w), clamp=True)
        line = mth("MULTIPLY", line, mth("SUBTRACT", 1.0, mth("DIVIDE", dist, 70.0), clamp=True))
        mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"
        l.new(mth("MULTIPLY", line, 0.35), mix.inputs["Factor"])
        mix.inputs["A"].default_value, mix.inputs["B"].default_value = rgb(color), rgb(PAL["hill_line"])
        # Meadow: broad, soft patches only. Anything finer than a few pixels
        # boils as the camera moves, so there is no grain and no relief here.
        tc = n.new("ShaderNodeTexCoord")
        def gnoise(scale, detail):
            mp, ns = n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise")
            mp.inputs["Scale"].default_value = (scale,) * 3; ns.inputs["Detail"].default_value = detail
            l.new(tc.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], ns.inputs["Vector"])
            return ns.outputs[0]
        patch, tuft = gnoise(.17, 2), gnoise(.62, 1)
        def soft(q, lo, hi):
            mr = n.new("ShaderNodeMapRange"); mr.interpolation_type = "SMOOTHSTEP"; l.new(q, mr.inputs["Value"])
            mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = lo, hi
            return mr.outputs[0]
        g1 = n.new("ShaderNodeMix"); g1.data_type = "RGBA"
        l.new(soft(patch, .36, .62), g1.inputs["Factor"])
        l.new(mix.outputs["Result"], g1.inputs["B"]); g1.inputs["A"].default_value = rgb("#1E3DBC")
        g2 = n.new("ShaderNodeMix"); g2.data_type = "RGBA"
        near = mth("SUBTRACT", 1.0, mth("DIVIDE", dist, 60.0), clamp=True)
        l.new(mth("MULTIPLY", mth("MULTIPLY", soft(tuft, .42, .66), near), .55), g2.inputs["Factor"])
        l.new(g1.outputs["Result"], g2.inputs["A"]); g2.inputs["B"].default_value = rgb("#5073F2")
        l.new(g2.outputs["Result"], b.inputs["Base Color"])
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value, b.inputs["Subsurface Scale"].default_value = (1, .35, .2), .035
    if ramp:
        # Cloth coloured along one direction: a gradient with crisp bands on it.
        tc, dp = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeVectorMath"); dp.operation = "DOT_PRODUCT"
        dp.inputs[1].default_value = axis; l.new(tc.outputs["Object"], dp.inputs[0])
        q = mth("ABSOLUTE", dp.outputs["Value"])
        if axis is SPINE:                               # carried by the mesh, so the pattern follows the back when it bends
            at = n.new("ShaderNodeAttribute"); at.attribute_name = "along"; q = at.outputs["Fac"]
        cr = n.new("ShaderNodeValToRGB"); cr.color_ramp.interpolation = "EASE"; e = cr.color_ramp.elements
        e[0].position, e[0].color = ramp[0][0], rgb(ramp[0][1] or color); e[1].position, e[1].color = ramp[-1][0], rgb(ramp[-1][1] or color)
        for p_, c_ in ramp[1:-1]: e.new(p_).color = rgb(c_)
        l.new(q, cr.inputs[0]); col = cr.outputs[0]
        for c0, hw, c_ in bands:
            on = mth("MULTIPLY", mth("SUBTRACT", hw, mth("ABSOLUTE", mth("SUBTRACT", q, c0))), 400.0, clamp=True)
            mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"; l.new(on, mix.inputs["Factor"])
            l.new(col, mix.inputs["A"]); mix.inputs["B"].default_value = rgb(c_); col = mix.outputs["Result"]
        l.new(col, b.inputs["Base Color"])
    if asphalt:
        # Grain, pale aggregate specks and worn patches; periodic because it
        # lives in the tile's own coordinates.
        tc = n.new("ShaderNodeTexCoord")
        def noise(scale, detail=2.0):
            mp, ns = n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise")
            mp.inputs["Scale"].default_value = (scale,) * 3; ns.inputs["Detail"].default_value = detail
            l.new(tc.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], ns.inputs["Vector"])
            return ns.outputs[0]
        grain, speck, patch = noise(9, 4), noise(26, 1), noise(.12, 3)
        mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"
        close = mth("SUBTRACT", 1.0, mth("DIVIDE", dist, 16.0), clamp=True)     # grain dissolves into the mean tone with distance
        l.new(mth("ADD", .47, mth("MULTIPLY", mth("SUBTRACT", mth("MULTIPLY", mth("SUBTRACT", grain, .32), 2.6, clamp=True), .47), close)), mix.inputs["Factor"])
        mix.inputs["A"].default_value, mix.inputs["B"].default_value = rgb("#081044"), rgb("#2336A0")
        m2 = n.new("ShaderNodeMix"); m2.data_type = "RGBA"
        l.new(mth("MULTIPLY", mth("MULTIPLY", mth("SUBTRACT", speck, .66), 6.0, clamp=True), mth("MULTIPLY", close, close)), m2.inputs["Factor"])
        l.new(mix.outputs["Result"], m2.inputs["A"]); m2.inputs["B"].default_value = rgb("#6072D8")
        m3 = n.new("ShaderNodeMix"); m3.data_type = "RGBA"; m3.blend_type = "MULTIPLY"
        m3.inputs["Factor"].default_value = 1.0
        l.new(m2.outputs["Result"], m3.inputs["A"])
        shade = n.new("ShaderNodeCombineColor"); v = mth("ADD", .72, mth("MULTIPLY", patch, .56))
        for k in range(3): l.new(v, shade.inputs[k])
        l.new(shade.outputs[0], m3.inputs["B"])
        l.new(m3.outputs["Result"], b.inputs["Base Color"])
    if not haze:
        l.new(surf, out.inputs[0]); return m
    neg = n.new("ShaderNodeVectorMath"); neg.operation = "SCALE"; neg.inputs["Scale"].default_value = -1
    l.new(geo.outputs["Incoming"], neg.inputs[0])
    sky = n.new("ShaderNodeGroup"); sky.node_tree = bpy.data.node_groups["Sky"]
    l.new(neg.outputs[0], sky.inputs[0])
    em = n.new("ShaderNodeEmission"); l.new(sky.outputs[0], em.inputs[0])
    # Distance haze, thicker in the hollows.
    low = mth("EXPONENT", mth("MULTIPLY", mth("SUBTRACT", sep.outputs["Z"], 0.0), -0.055))
    dens = mth("MULTIPLY", mth("MINIMUM", low, 2.2), 1 / 135)
    fac = mth("SUBTRACT", 1.0, mth("EXPONENT", mth("MULTIPLY", mth("POWER", mth("MULTIPLY", dist, dens), 1.5), -1.0)))
    lp = n.new("ShaderNodeLightPath")
    fac = mth("MULTIPLY", fac, lp.outputs["Is Camera Ray"], clamp=True)
    mx = n.new("ShaderNodeMixShader")
    l.new(fac, mx.inputs[0]); l.new(surf, mx.inputs[1]); l.new(em.outputs[0], mx.inputs[2])
    l.new(mx.outputs[0], out.inputs[0])
    return m


# ── Mesh helpers ────────────────────────────────────────────────────────────
def link(o, parent=None):
    bpy.context.scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o


def mesh_obj(name, v, f, mat, parent=None, smooth=True, normals=None, along=None):
    me = bpy.data.meshes.new(name)
    v, f = np.asarray(v, np.float32), np.asarray(f, np.int32)
    k = f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set("co", v.ravel())
    me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, k, dtype=np.int32))
    me.update(calc_edges=True)
    if smooth: me.shade_smooth()
    if normals is not None: me.normals_split_custom_set_from_vertices(normals)
    me.materials.append(mat)
    if along is not None: me.attributes.new("along", "FLOAT", "POINT").data.foreach_set("value", np.asarray(along, np.float32))
    o = link(bpy.data.objects.new(name, me), parent)
    if normals is not None:             # soft shadow edge on cloth and skin, no stepping
        o.cycles.shadow_terminator_offset, o.cycles.shadow_terminator_geometry_offset = .25, .3
    return o


def tube(name, pts, r, mat, parent=None, cyclic=False, res=10, squash=None):
    """Curve tube; r is one radius or one per point."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = "3D", 1.0, res, True
    sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
    rs = r if hasattr(r, "__len__") else [r] * len(pts)
    for p, q, ri in zip(sp.points, pts, rs):
        p.co = (*q, 1); p.radius = ri
    sp.use_cyclic_u = cyclic; sp.use_smooth = True
    cu.materials.append(mat)
    o = link(bpy.data.objects.new(name, cu), parent)
    if squash: o.scale = squash
    return o


def smooth_path(ctrl, n=40):
    """Catmull-Rom through the control points."""
    c = [np.array(p, float) for p in ctrl]
    c = [2 * c[0] - c[1]] + c + [2 * c[-1] - c[-2]]
    out = []
    for i in range(1, len(c) - 2):
        for t in np.linspace(0, 1, n, endpoint=(i == len(c) - 3)):
            a, b, d, e = c[i - 1], c[i], c[i + 1], c[i + 2]
            out.append(0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t ** 2 + (3 * b - a - 3 * d + e) * t ** 3))
    return out


def lathe(profile, n=72, axis="Y"):
    """Revolve a closed (radius, offset) profile round Y."""
    P = np.array(profile); m = len(P)
    a = np.arange(n) * TAU / n
    v = np.stack([np.outer(np.cos(a), P[:, 0]), np.tile(P[:, 1], (n, 1)), np.outer(np.sin(a), P[:, 0])], -1).reshape(-1, 3)
    f = [(i * m + j, i * m + (j + 1) % m, ((i + 1) % n) * m + (j + 1) % m, ((i + 1) % n) * m + j) for i in range(n) for j in range(m)]
    return v, f


# ── Bike ────────────────────────────────────────────────────────────────────
WHEEL_R = 0.338


def build_wheel(root, x, M, rear):
    hub = link(bpy.data.objects.new("wheel", None), root); hub.location = (x, 0, WHEEL_R)
    t = np.linspace(0, TAU, 20, endpoint=False)
    tyre = [(WHEEL_R - 0.0185 + 0.0185 * math.cos(q), 0.0185 * math.sin(q)) for q in t]
    mesh_obj("tyre", *lathe(tyre, 128), M["tyre"], hub)
    rim = [(0.306, 0.0150), (0.290, 0.0175), (0.265, 0.0170), (0.243, 0.0105), (0.236, 0), (0.243, -0.0105), (0.265, -0.0170), (0.290, -0.0175), (0.306, -0.0150)]
    mesh_obj("rim", *lathe(rim, 128), M["rim"], hub)
    band = [(0.2930, 0.0185), (0.2840, 0.0185), (0.2840, -0.0185), (0.2930, -0.0185)]
    mesh_obj("rimband", *lathe(band, 128), M["accent"], hub, smooth=False)
    mesh_obj("hub", *lathe([(0.001, 0.045), (0.02, 0.045), (0.020, 0.03), (0.011, 0.02), (0.011, -0.02), (0.020, -0.03), (0.02, -0.045), (0.001, -0.045)], 32), M["metal"], hub)
    disc = [(0.070, 0.043), (0.045, 0.043), (0.045, 0.041), (0.070, 0.041)]
    mesh_obj("disc", *lathe(disc, 48), M["metal"], hub, smooth=False)
    for i in range(20):
        a = i * TAU / 20; b = a + (0.35 if i % 4 < 2 else -0.35); s = 1 if i % 2 else -1
        tube("spoke", [(0.019 * math.cos(b), 0.028 * s, 0.019 * math.sin(b)), (0.240 * math.cos(a), 0.002 * s, 0.240 * math.sin(a))], 0.0016, M["metal"], hub, res=1)
    if rear:
        for k in range(8):
            r = 0.022 + k * 0.0032
            mesh_obj("cog", *lathe([(r, -0.020 - 0.0036 * (8 - k)), (r, -0.0215 - 0.0036 * (8 - k)), (0.012, -0.0215 - 0.0036 * (8 - k)), (0.012, -0.020 - 0.0036 * (8 - k))], 40), M["metal"], hub, smooth=False)
    return hub


def build_bike(root, M):
    V = lambda *a: np.array(a, float)
    bb, rear, front = V(0, 0, .270), V(-.410, 0, WHEEL_R), V(.585, 0, WHEEL_R)
    seat, head_t, head_b = V(-.147, 0, .755), V(.388, 0, .825), V(.428, 0, .705)
    F, D = M["frame"], M["dark"]
    tube("down", [head_b + V(-.012, 0, .015), (head_b + bb) / 2, bb], [.032, .036, .037], F, root)
    tube("top", [seat + V(.004, 0, -.012), head_t + V(-.01, 0, -.018)], [.021, .026], F, root)
    tube("seat", [bb, seat], [.030, .0225], F, root)
    tube("head", [head_b, head_t], [.033, .028], F, root)
    tube("bbshell", [bb + V(0, .042, 0), bb - V(0, .042, 0)], .025, F, root)
    for s in (1, -1):
        tube("cs", smooth_path([bb + V(-.02, .030 * s, -.004), bb + V(-.14, .036 * s, .016), rear + V(.015, .062 * s, -.006)]), .0135, F, root)
        tube("ss", smooth_path([seat + V(.034, .012 * s, -.125), seat + V(-.045, .040 * s, -.215), rear + V(.0, .062 * s, .010)]), .0105, F, root)
        tube("fork", smooth_path([head_b + V(.004, .018 * s, -.004), head_b + V(.034, .046 * s, -.085), front + V(-.018, .053 * s, .06), front + V(0, .053 * s, 0)]), [*np.linspace(.0205, .0115, 121)], F, root)
        tube("dropout", [rear + V(0, .066 * s, 0), rear + V(0, .056 * s, 0)], .014, D, root)
    u = (seat - bb) / np.linalg.norm(seat - bb)
    tube("post", [seat - u * .02, seat + u * .205], .0165, D, root)
    sad = seat + u * .218
    # Saddle: a short lofted shell, wide at the back.
    rows = []
    for t in np.linspace(0, 1, 24):
        x = sad[0] - .135 + .265 * t
        w = .070 * (1 - t) ** .8 * min(1, (t + .04) * 9) + .020 * min(1, (1.02 - t) * 14)
        for a in np.linspace(0, TAU, 20, endpoint=False):
            rows.append((x, w * math.cos(a), sad[2] + .008 + .014 * (1 - t) ** 3 + (.013 if math.sin(a) > 0 else .020 * (1 - .5 * t)) * math.sin(a)))
    n = 20
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(23) for j in range(n)]
    mesh_obj("saddle", rows, f, D, root)
    # Rear light under the saddle: a single warm point facing the camera.
    # Tail light, in two states, with a soft bloom while it is lit.
    la, lb = seat + u * .115 + V(-.012, 0, 0), seat + u * .115 + V(-.028, 0, 0)
    tube("lamp_on", [la, lb], .0155, M["light"], root); tube("lamp_off", [la, lb], .0150, M["light_off"], root)
    gv, gf = ico(1.0, 3)
    mesh_obj("lamp_on", gv * .062 + lb, gf, M["light_glow"], root).visible_shadow = False
    # Cockpit.
    st, bar = head_t + V(-.008, 0, .024), V(.495, 0, .858)
    tube("spacer", [head_t, st + V(-.002, 0, .012)], .0175, D, root)
    tube("stem", [st, bar], [.022, .020], D, root)
    for s in (1, -1):
        pts = smooth_path([(.495, 0, .858), (.497, .11 * s, .860), (.510, .185 * s, .859), (.560, .207 * s, .855), (.590, .211 * s, .818), (.578, .214 * s, .768), (.530, .216 * s, .742), (.455, .218 * s, .738)], 16)
        tube("bar", pts, .0165, D, root)
        tube("hood", smooth_path([(.552, .206 * s, .868), (.595, .208 * s, .884), (.625, .208 * s, .922)], 12), [*np.linspace(.0165, .0125, 25)], D, root)
        tube("lever", smooth_path([(.622, .208 * s, .895), (.634, .212 * s, .845), (.612, .220 * s, .775)], 12), [*np.linspace(.0075, .0045, 25)], D, root)
    # Bottles.
    for a, b, k in ((bb, head_b, .36), (bb, seat, .34)):
        d = (b - a) / np.linalg.norm(b - a); nrm = V(-d[2], 0, d[0]) * (1 if a is bb and b is head_b else -1)
        c = a + (b - a) * k + nrm * .066
        tube("bottle", [c + d * q for q in (-.088, -.084, -.074, .050, .062, .072, .079, .084, .100, .104)], [.030, .036, .038, .038, .036, .031, .025, .021, .020, .015], M["bottle"], root)
    wheels = [build_wheel(root, -.410, M, True), build_wheel(root, .585, M, False)]
    crank = link(bpy.data.objects.new("crank", None), root); crank.location = bb
    ring = [(.102, -.047), (.102, -.0505), (.082, -.0505), (.082, -.047)]
    mesh_obj("ring", *lathe(ring, 80), D, crank, smooth=False)
    for i in range(4):
        a = i * TAU / 4 + .5
        tube("spider", [(0, -.052, 0), (.088 * math.cos(a), -.049, .088 * math.sin(a))], .009, D, crank)
    tube("armR", [(0, -.066, 0), (.1725, -.074, 0)], [.021, .015], D, crank)
    tube("armL", [(0, .066, 0), (-.1725, .074, 0)], [.021, .015], D, crank)
    for z in (1, -1):
        tube("chain", [(-.410, -.044, WHEEL_R + .036 * z), (0, -.049, .270 + .100 * z)], .0042, M["metal"], root, res=3)
    return wheels, crank


# ── World ───────────────────────────────────────────────────────────────────
def cypress(seed, M):
    rng = np.random.default_rng(seed)
    H, R = 1.0, 0.105
    nz, na = 64, 48
    ph = rng.uniform(0, TAU, 6)
    v = []
    for i in range(nz + 1):
        t = i / nz
        # Rounded skirt, widest a third of the way up, soft tip.
        r = R * (1 - (1 - min(t / .30, 1)) ** 2.4) ** .55 * (1 - max(t - .30, 0) ** 1.9 * 1.96) ** .62 + .0008
        for j in range(na):
            a = j * TAU / na
            k = 1 + .035 * math.sin(3 * a + 5 * t + ph[0]) + .05 * math.sin(7 * a - 9 * t + ph[1]) + .045 * math.sin(11 * a + 17 * t + ph[2]) + .018 * math.sin(4 * a + 31 * t + ph[3])
            v.append((r * k * math.cos(a), r * k * math.sin(a), .075 + H * t * .95))
    f = [(i * na + j, i * na + (j + 1) % na, (i + 1) * na + (j + 1) % na, (i + 1) * na + j) for i in range(nz) for j in range(na)]
    b = len(v)
    for z, rr in ((-.03, .017), (.12, .012)):
        v += [(rr * math.cos(j * TAU / na), rr * math.sin(j * TAU / na), z) for j in range(na)]
    f += [(b + j, b + (j + 1) % na, b + na + (j + 1) % na, b + na + j) for j in range(na)]
    v = np.array(v, np.float32); q = np.array(f); f = np.concatenate([q[:, (0, 1, 2)], q[:, (0, 2, 3)]])
    nr = v * (1, 1, 0) + (0, 0, .03); nr /= np.linalg.norm(nr, axis=1, keepdims=True) + 1e-9
    return leafy("cypress", v, f, nr.astype(np.float32), M["tree"], M["cypleaf"], rng, 3600, (.012, .026), upright=1.0, where=lambda p: p[:, 2] > .09)


def build_world(M):
    # Land: one period, instanced.
    nx, ny = 460, 350
    xs = np.concatenate([np.linspace(-150, -30, 90, endpoint=False), np.linspace(-30, 30, nx - 180, endpoint=False), np.linspace(30, 150, 90)])
    ys = np.linspace(0, PERIOD, ny + 1)
    X, Y = np.meshgrid(xs, ys)
    v = np.stack([X, Y, terrain(X, Y)], -1).reshape(-1, 3)
    w = len(xs); i, j = np.meshgrid(np.arange(ny), np.arange(w - 1), indexing="ij")
    f = np.stack([i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j], -1).reshape(-1, 4)
    land = mesh_obj("land", v, f, M["hill"])
    # Exact normals: smooth shading would otherwise crease at the tile edges.
    e = .05
    gx = (terrain(X + e, Y) - terrain(X - e, Y)) / (2 * e); gy = (terrain(X, Y + e) - terrain(X, Y - e)) / (2 * e)
    N = np.stack([-gx, -gy, np.ones_like(gx)], -1).reshape(-1, 3); N /= np.linalg.norm(N, axis=1, keepdims=True)
    land.data.normals_split_custom_set_from_vertices(N.tolist())

    def strip(name, off_a, off_b, z, mat, y0=0.0, y1=PERIOD, n=700):
        y = np.linspace(y0, y1, n + 1)
        s = (road_x(y + .05) - road_x(y - .05)) / .1
        k = 1 / np.sqrt(1 + s * s)
        rx, rz = road_x(y), road_z(y)
        a = np.stack([rx + off_a * k, y - off_a * s * k, rz + z], -1); b = np.stack([rx + off_b * k, y - off_b * s * k, rz + z], -1)
        vv = np.empty((2 * (n + 1), 3)); vv[0::2], vv[1::2] = a, b
        return mesh_obj(name, vv, [(2 * q, 2 * q + 1, 2 * q + 3, 2 * q + 2) for q in range(n)], mat)

    parts = [land,
             strip("road", -ROAD_HALF, ROAD_HALF, .010, M["road"]),
             strip("edgeL", -ROAD_HALF + .16, -ROAD_HALF + .30, .016, M["paint"]),
             strip("edgeR", ROAD_HALF - .30, ROAD_HALF - .16, .016, M["paint"])]
    dash = 20
    for d in range(dash):
        y0 = d * PERIOD / dash
        parts.append(strip("dash", -.065, .065, .016, M["paint"], y0, y0 + 3.0, 16))
    # Trees: cypresses on the outside of the bends, round trees and bushes
    # along both verges, mixed groups on the hills.
    kinds = dict(cypress=[cypress(q, M) for q in range(4)], round=[round_tree(q, M["leaf"], M["leaves"]) for q in range(4)],
                 bush=[bush(q, M) for q in range(4)])
    size = dict(cypress=(5.6, 8.5), round=(3.4, 5.6), bush=(.9, 2.0))
    rng = random.Random(11)
    spots = []
    def beside(y, off):
        sl = (road_x(y + .05) - road_x(y - .05)) / .1; k = 1 / math.sqrt(1 + sl * sl)
        return road_x(y) + off * k, y - off * sl * k
    for q in range(22):
        y = (q + .5) * PERIOD / 22
        if abs(road_x(y)) > 3.5 and rng.random() < .8: spots.append((*beside(y, (1 if road_x(y) > 0 else -1) * (ROAD_HALF + 2.4)), "cypress"))
    y = 0.0
    while y < PERIOD:
        y += rng.uniform(3.5, 9)
        k = rng.choice(("round", "round", "bush", "bush", "bush", "round"))
        spots.append((*beside(y % PERIOD, rng.choice((-1, 1)) * (ROAD_HALF + rng.uniform(3.2, 7.5) + (2 if k != "bush" else 0))), k))
    for _ in range(26):
        cx, cy = rng.choice((-1, 1)) * rng.uniform(20, 78), rng.uniform(0, PERIOD)
        mixk = rng.choice((("cypress",), ("round",), ("round", "round", "cypress"), ("round", "cypress")))
        for _ in range(rng.randint(3, 7)): spots.append((cx + rng.gauss(0, 4), (cy + rng.gauss(0, 3.2)) % PERIOD, rng.choice(mixk)))
    reach = dict(cypress=.13, round=.42, bush=.6)
    placed = []
    for x, y, kind in spots:
        h = rng.uniform(*size[kind]); wd = h * rng.uniform(.9, 1.15); r = reach[kind] * wd
        # Crowns keep clear of each other (also across the tile edge).
        if any(math.hypot(x - px, (y - py + PERIOD / 2) % PERIOD - PERIOD / 2) < (r + pr) * 1.1 for px, py, pr in placed): continue
        placed.append((x, y, r))
        o = link(bpy.data.objects.new("tree", rng.choice(kinds[kind])))
        o.location = (x, y, ground(x, y) - .1)
        o.scale = (wd, wd, h) if kind == "cypress" else (h, h, h); o.rotation_euler[2] = rng.uniform(0, TAU)
        parts.append(o)
    parts += build_houses(M, rng) + build_flowers(M) + [build_stones(M)]
    for t in TILES:
        if t == 0: continue
        for p in parts:
            o = link(p.copy()); o.location = p.location + Vector((0, t * PERIOD, 0))
            for ch in p.children_recursive: link(ch.copy(), o)


def ico(r, sub=1):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    v = np.array([q.co[:] for q in bm.verts]); f = np.array([[q.index for q in p.verts] for p in bm.faces]); bm.free()
    return v, f


def ground(x, y): return float(terrain(np.float64(x), np.float64(y % PERIOD)))


def build_houses(M, rng):
    """A few farmhouses on the slopes, a window or two already lit."""
    out = []
    for x, y, w, d, h, rot, tower in ((-34, 22, 8, 5.5, 4.2, .5, True), (40, 58, 7, 5, 3.8, -.4, False), (-52, 96, 9, 6, 4.4, 1.1, True), (64, 8, 7, 5, 3.6, .2, False), (36, 118, 8, 5.5, 4, .9, True), (-70, 60, 7, 5, 3.6, -.2, False)):
        z = min(ground(x + i, y + j) for i in (-4, 4) for j in (-3, 3)) - .3
        root = link(bpy.data.objects.new("house", None)); root.location, root.rotation_euler[2] = (x, y, z), rot
        def box(w, d, h, at, mat):
            v = [(sx * w / 2 + at[0], sy * d / 2 + at[1], sz * h + at[2]) for sz in (0, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            return mesh_obj("box", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], mat, root, smooth=False)
        def roof(w, d, h, at):
            e = .45
            v = [(-w / 2 - e + at[0], -d / 2 - e + at[1], at[2]), (w / 2 + e + at[0], -d / 2 - e + at[1], at[2]), (w / 2 + e + at[0], d / 2 + e + at[1], at[2]), (-w / 2 - e + at[0], d / 2 + e + at[1], at[2]),
                 (-w / 2 - e + at[0], at[1], at[2] + h), (w / 2 + e + at[0], at[1], at[2] + h)]
            mesh_obj("roof", v, [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5, 5), (3, 0, 4, 4)], M["roof"], root, smooth=False)
        box(w, d, h, (0, 0, 0), M["wall"]); roof(w, d, 1.5, (0, 0, h))
        if tower:
            box(3, 3, h + 2.6, (w / 2 - .6, 0, 0), M["wall"]); roof(3, 3, 1.1, (w / 2 - .6, 0, h + 2.6))
        for wx in (-w / 4, w / 8):                      # windows on both long sides
            for sy in (-1, 1):
                yy = sy * (d / 2 + .03)
                mesh_obj("win", [(wx - .45, yy, h * .45), (wx + .45, yy, h * .45), (wx + .45, yy, h * .45 + 1.2), (wx - .45, yy, h * .45 + 1.2)], [(0, 1, 2, 3)], M["window"], root, smooth=False)
        out.append(root)
    return out


def build_flowers(M):
    """Poppies, daisies and broom in drifts along the verge."""
    rng = np.random.default_rng(5)
    # One bloom: a shallow cup whose rim swells into five petals.
    sv, sf = ico(1.0, 2)
    th, rr = np.arctan2(sv[:, 1], sv[:, 0]), np.hypot(sv[:, 0], sv[:, 1])
    sv = np.stack([sv[:, 0] * (1 + .13 * rr * np.cos(5 * th)), sv[:, 1] * (1 + .13 * rr * np.cos(5 * th)), sv[:, 2] * .42 + .22 * rr ** 2 - .08], -1)
    hv, hf = ico(1.0, 1); hearts = ([], [])
    out = []
    spots = {"poppy": [], "daisy": [], "broom": []}
    for _ in range(78):                                 # drifts
        y0, sd = rng.uniform(0, PERIOD), rng.choice((-1, 1))
        kind = rng.choice(("poppy", "poppy", "poppy", "daisy", "broom"))
        for _ in range(int(rng.integers(14, 40))):
            y = (y0 + rng.normal(0, 1.8)) % PERIOD
            off = sd * (ROAD_HALF + .45 + abs(rng.normal(0, 1.5)))
            sl = (road_x(y + .05) - road_x(y - .05)) / .1; k = 1 / math.sqrt(1 + sl * sl)
            FLOWERS.append((road_x(y) + off * k, y - off * sl * k))
            spots[kind].append((road_x(y) + off * k, y - off * sl * k, rng.uniform(.18, .46), rng.uniform(.06, .10)))
    stems = []
    for kind, pts in spots.items():
        V_, F_ = [], []
        for x, y, hgt, r in pts:
            z = ground(x, y) + hgt
            F_.append(sf + len(V_) * len(sv)); tilt = np.array(Matrix.Rotation(rng.uniform(0, TAU), 3, "Z") @ Matrix.Rotation(rng.uniform(.1, .6), 3, "X") @ Matrix.Rotation(rng.uniform(0, TAU), 3, "Z"))
            V_.append(sv @ tilt.T * r + (x, y, z))
            hearts[1].append(hf + len(hearts[0]) * len(hv)); hearts[0].append((hv * .26 + (0, 0, .27)) @ tilt.T * r + (x, y, z))
            stems.append((x, y, z - hgt - .05, z))
        out.append(mesh_obj(kind, np.concatenate(V_), np.concatenate(F_), M[kind]))
    V_ = np.array([q for x, y, a, b in stems for q in ((x - .006, y, a), (x + .006, y, a), (x + .006, y, b), (x - .006, y, b), (x, y - .006, a), (x, y + .006, a), (x, y + .006, b), (x, y - .006, b))])
    F_ = np.arange(len(V_)).reshape(-1, 4)
    out.append(mesh_obj("hearts", np.concatenate(hearts[0]), np.concatenate(hearts[1]), M["heart"]))
    out.append(mesh_obj("stems", V_, F_, M["stem"], smooth=False))
    return out


def build_stones(M):
    """Stones and a few boulders along the verge."""
    rng = np.random.default_rng(21)
    sv, sf = ico(1.0, 2)
    V_, F_ = [], []
    for i in range(220):
        y = rng.uniform(0, PERIOD); big = i < 15
        off = rng.choice((-1, 1)) * (ROAD_HALF + (rng.uniform(2.5, 9) if big else .25 + abs(rng.normal(0, 1.1))))
        sl = (road_x(y + .05) - road_x(y - .05)) / .1; k = 1 / math.sqrt(1 + sl * sl)
        x, yy = road_x(y) + off * k, y - off * sl * k
        r = rng.uniform(.45, .85) if big else min(.05 + rng.exponential(.07), .32)
        ph = rng.uniform(0, TAU, 3); d = sv @ np.array([[1, .3, .2], [.2, 1, .4], [.3, .1, 1]])
        lump = 1 + .16 * np.sin(2.3 * d[:, 0] + ph[0]) + .13 * np.sin(3.1 * d[:, 1] + ph[1]) + .1 * np.sin(4.2 * d[:, 2] + ph[2])
        F_.append(sf + len(V_) * len(sv)); V_.append(sv * lump[:, None] * (r * rng.uniform(.8, 1.3), r * rng.uniform(.8, 1.3), r * .62) + (x, yy, ground(x, yy) + r * .18))
    return mesh_obj("stones", np.concatenate(V_), np.concatenate(F_), M["stone"])


def roundbox(P, c, b, r):
    q = np.abs(P - np.asarray(c, np.float32)) - (np.asarray(b, np.float32) - r)
    return (np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r).astype(np.float32)


def build_vehicle(kind, paint):
    """A small rounded car or a retro minibus. X forward, origin on the ground."""
    import rider as RD
    van = kind == "van"
    L, Wd, wr, wx = (2.35, .92, .36, 1.45) if van else (1.85, .80, .31, 1.18)
    if van:
        body = lambda P: roundbox(P, (0, 0, 1.14), (L, Wd, .80), .34)
        glass = lambda P: np.maximum(body(P) - .014, np.abs(P[..., 2] - 1.50) - .20)
        lo, hi = (-2.6, -1.1, .2), (2.6, 1.1, 2.1)
    elif kind == "pickup":
        L, Wd, wr, wx = 2.35, .86, .35, 1.45
        cab = lambda P: roundbox(P, (.38, 0, 1.22), (.78, .78, .36), .2)
        body = lambda P: np.maximum(RD.smin(roundbox(P, (0, 0, .74), (L, Wd, .36), .16), cab(P), .08), -roundbox(P, (-1.42, 0, 1.12), (.82, .72, .22), .04))
        glass = lambda P: np.maximum(cab(P) - .014, np.abs(P[..., 2] - 1.30) - .15)
        lo, hi = (-2.6, -1.05, .2), (2.6, 1.05, 1.75)
    else:
        cab = lambda P: roundbox(P, (-.22, 0, 1.06), (1.02, .72, .32), .26)
        body = lambda P: RD.smin(roundbox(P, (0, 0, .62), (L, Wd, .34), .22), cab(P), .10)
        glass = lambda P: np.maximum(cab(P) - .014, np.abs(P[..., 2] - 1.12) - .15)
        lo, hi = (-2.1, -1.0, .15), (2.1, 1.0, 1.55)
    root = link(bpy.data.objects.new("vehicle", None))
    mats = VEH
    def arches(P):                                      # room for the wheels
        d = np.full(P.shape[:-1], 9., np.float32)
        for sx in (1, -1): d = np.minimum(d, np.sqrt((P[..., 0] - sx * wx) ** 2 + (P[..., 2] - wr) ** 2) - wr - .075)
        return d
    pillars = (-1.45, -.55, .35, 1.25) if van else (.15,) if kind == "pickup" else (-.30,)
    def panes(P):
        d = glass(P)
        for xp in pillars: d = np.maximum(d, .04 - np.abs(P[..., 0] - xp))
        return d
    zb = wr + .08
    def trim(P):                                        # bumpers, sills and mirrors
        d = np.minimum(roundbox(P, (L - .02, 0, zb), (.10, Wd - .04, .085), .06), roundbox(P, (-L + .02, 0, zb), (.10, Wd - .04, .085), .06))
        d = np.minimum(d, roundbox(P, (0, 0, wr - .04), (wx - wr - .12, Wd + .012, .05), .03))
        mx, mz = (L - .75, 1.42) if van else (.95, 1.18) if kind == "pickup" else (.55, 1.0)
        for sy in (1, -1): d = np.minimum(d, RD.ell(P, (mx, sy * (Wd + .07), mz), (.05, .085, .06)))
        return d
    lo = (lo[0] - .12, lo[1] - .15, lo[2]); hi = (hi[0] + .12, hi[1] + .15, hi[2])
    for fn, m in ((lambda P: np.maximum(body(P), -arches(P)), paint), (panes, mats["glass"]), (trim, mats["trim"])):
        v, f, nr = RD.mesh(fn, lo, hi, .025)
        mesh_obj("body", v, f, m, root, normals=nr)
    prof = [(.001, .11), (wr - .05, .11), (wr, .07), (wr, -.07), (wr - .05, -.11), (.001, -.11)]
    wheels = WHEELS[root.name] = []
    for sx in (1, -1):
        for sy in (1, -1):
            hub = link(bpy.data.objects.new("hub", None), root); hub.location = (sx * wx, sy * (Wd - .08), wr); wheels.append((hub, wr))
            mesh_obj("wheel", *lathe(prof, 28), mats["tyre"], hub)
            mesh_obj("cap", *lathe([(.001, .118), (wr * .58, .118), (wr * .58, -.118), (.001, -.118)], 20), mats["cap"], hub)
            for k in range(5):                          # dark ports in the cap, so the spin shows
                a = k * TAU / 5; dv, df = ico(wr * .12, 1)
                mesh_obj("port", dv * (1, .2, 1) + (wr * .36 * math.cos(a), sy * .118, wr * .36 * math.sin(a)), df, mats["tyre"], hub)
    sv, sf = ico(1.0, 2)
    zl = 1.0 if van else .82 if kind == "pickup" else .68
    for sy in (1, -1):
        mesh_obj("head", sv * (.05, .12, .08) + (L - .03, sy * (Wd - .28), zl), sf, mats["head"], root)
        mesh_obj("tail", sv * (.06, .13, .08) + (-L + .03, sy * (Wd - .28), zl + .04), sf, mats["tail"], root)
    # Like the riders: a soft light of its own on the side the camera sees.
    only = bpy.data.collections.new("vehicle_only")
    for o in root.children_recursive: only.objects.link(o)
    fl = bpy.data.lights.new("vfill", "SUN"); fl.energy, fl.angle, fl.color = 2.2, math.radians(25), (1.0, .9, .82)
    fo = link(bpy.data.objects.new("vfill", fl), root); fo.rotation_euler = Vector((.7, .3, .6)).to_track_quat("Z", "Y").to_euler()
    fo.light_linking.receiver_collection = only
    return root


VEH = {}
WHEELS = {}


def vehicle_mats():
    VEH.update(glass=material("glass", "#0B1444", .1, coat=1.0), tyre=material("vtyre", "#0A0E24", .8), cap=material("cap", "#C9D3FF", .3, metal=.8),
               head=material("head", "#FFF1C8", .5, glow=3.2), tail=material("tail", "#FF2A1A", .5, glow=2.5), hazard=material("hazard", "#FF9A1F", .5, glow=14),
               trim=material("trim", "#141C4A", .6),
               grey=material("grey", "#8D97BE", .35, coat=.6), yellow=material("yellow", "#FFC233", .3, coat=.8),
               van=material("van", "#FFF3E4", .3, coat=.8, ramp=[(0, "#FFF3E4"), (1, "#FFF3E4")], bands=[(.62, .46, "#FF5A3C")], axis=(0, 0, 1)))


FLOWERS = []
TRUNK = dict(ramp=[(0, None), (1, None)], bands=[(.2, .21, "#14246E")], axis=(0, 0, 1))   # dark below the crown


def blobs(rng, centres, mat, sub=2):
    """A canopy: a few lumpy spheres run together."""
    sv, sf = ico(1.0, sub)
    V_, F_ = [], []
    for (x, y, z, r) in centres:
        ph = rng.uniform(0, TAU, 3)
        lump = 1 + .10 * np.sin(3 * sv[:, 0] + ph[0]) + .09 * np.sin(4 * sv[:, 1] + ph[1]) + .08 * np.sin(5 * sv[:, 2] + ph[2])
        F_.append(sf + len(V_) * len(sv)); V_.append(sv * lump[:, None] * (r, r, r * .88) + (x, y, z))
    return np.concatenate(V_), np.concatenate(F_)


def foliage(rng, pts, nrm, count, size, upright=0.0):
    """Leaf cards scattered over a crown. They are shaded with the crown's own
    normals, so the mass reads as one soft volume, not as loose flakes."""
    i = rng.choice(len(pts), count)
    n0 = nrm[i] / (np.linalg.norm(nrm[i], axis=1, keepdims=True) + 1e-9)
    n = n0 + .7 * rng.normal(size=(count, 3)); n /= np.linalg.norm(n, axis=1, keepdims=True)
    r = rng.normal(size=(count, 3)); r[:, 2] += upright * 3
    a = np.cross(n, r); a /= np.linalg.norm(a, axis=1, keepdims=True); a = np.cross(a, n); b = np.cross(n, a)
    sz = rng.uniform(size[0], size[1], (count, 1)); p = pts[i] + n0 * rng.uniform(-.2, .7, (count, 1)) * sz
    V_ = np.stack([p + a * sz, p + b * sz * .5, p - a * sz, p - b * sz * .5], 1).reshape(-1, 3)
    k = np.arange(count)[:, None] * 4
    F_ = np.concatenate([k + (0, 1, 2), k + (0, 2, 3)])
    N_ = np.repeat(.8 * n0 + .2 * n, 4, axis=0)
    return V_, F_, N_ / np.linalg.norm(N_, axis=1, keepdims=True)


def leafy(name, v, f, nr, core, leaf, rng, count, size, upright=0.0, where=None):
    """Mesh data: a solid core with leaf cards over it."""
    src = np.arange(len(v)) if where is None else np.flatnonzero(where(v))
    lv, lf, ln = foliage(rng, v[src], nr[src], count, size, upright)
    o = mesh_obj(name, np.concatenate([v, lv]), np.concatenate([f, lf + len(v)]), core, normals=np.concatenate([nr, ln]))
    o.data.materials.append(leaf)
    o.data.polygons.foreach_set("material_index", np.r_[np.zeros(len(f), np.int32), np.ones(len(lf), np.int32)])
    bpy.context.scene.collection.objects.unlink(o)
    return o.data


def round_tree(seed, mat, leaf):
    """Unit-high tree: a slim trunk under one soft, cloud-like crown."""
    import rider as RD
    rng = np.random.default_rng(100 + seed)
    puffs = [(0, 0, .73, .275)]                         # one round crown; the rest only soften its outline
    for k in range(3):
        a = rng.uniform(0, TAU)
        puffs.append((.09 * math.cos(a + k * 2.1), .09 * math.sin(a + k * 2.1), rng.uniform(.68, .80), rng.uniform(.19, .22)))
    def fn(P):
        d = np.full(P.shape[:-1], 9., np.float32)
        for x, y, z, r in puffs: d = RD.smin(d, RD.ell(P, (x, y, z), (r, r, r * .86)), .11)
        return np.minimum(d, RD.chain(P, [RD.V(0, 0, -.05), RD.V(0, 0, .55)], [.034, .020], smooth=False))
    v, f, nr = RD.mesh(fn, (-.5, -.5, -.06), (.5, .5, 1.12), .016)
    return leafy("round", v, f, nr, mat, leaf, rng, 4600, (.028, .054), where=lambda q: q[:, 2] > .47)


def bush(seed, M):
    import rider as RD
    rng = np.random.default_rng(200 + seed)
    puffs = [(0, 0, .26, .36)] + [(rng.uniform(-.14, .14), rng.uniform(-.14, .14), rng.uniform(.24, .32), rng.uniform(.24, .28)) for _ in range(2)]
    def fn(P):
        d = np.full(P.shape[:-1], 9., np.float32)
        for x, y, z, r in puffs: d = RD.smin(d, RD.ell(P, (x, y, z), (r, r, r * .8)), .12)
        return d
    v, f, nr = RD.mesh(fn, (-.8, -.8, -.1), (.8, .8, .75), .02)
    return leafy("bush", v, f, nr, M["bushm"], M["bushleaf"], rng, 1900, (.042, .078), where=lambda q: q[:, 2] > .06)


# ── Fox ─────────────────────────────────────────────────────────────────────
# A small figure out in the right-hand field: gallops past the riders, runs
# on ahead, eases off and lets them go by. Seconds; metres relative to the last rider.
FOX = dict(show=(2.0, 17.3), up=(2.2, 9.9), back=(10.2, 17.2), behind=-5.0, front=20.0, side=-5.5, stride=3.0, scale=1.2)


def fox_s(t):
    def ramp(a, b): u = min(max((t - a) / (b - a), 0), 1); return u * u * (3 - 2 * u)
    return SPEED * t + FOX["behind"] + (FOX["front"] - FOX["behind"]) * (ramp(*FOX["up"]) - ramp(*FOX["back"]))


def fox_xyz(t):
    p, head, _, _ = frame_at(fox_s(t))
    q = p + Vector((-math.sin(head), math.cos(head), 0)) * (FOX["side"] - CAM["lane"] + .95)
    return Vector((q.x, q.y, ground(q.x, q.y) + .01))


def build_fox():
    import rider as RD
    V = RD.V
    M = dict(fur=material("fur", "#FF6F24", .7, glow=.22, haze=False), white=material("fwhite", "#FFF6E8", .7, glow=.2, haze=False), dark=material("fdark", "#2A1B2E", .8, haze=False))
    root = link(bpy.data.objects.new("fox", None)); root.scale = (FOX["scale"],) * 3
    gait = []
    for ph in range(10):
        a = TAU * ph / 10
        bob, tw = .025 * math.sin(2 * a), .06 * math.sin(a + 1)
        legs = []
        for hx, hy, off in ((.20, .055, 0), (.20, -.055, .45), (-.24, .055, math.pi), (-.24, -.055, math.pi + .45)):
            th = .85 * math.sin(a + off); lift = .06 * max(math.cos(a + off), 0)
            hip = V(hx, hy, .34 + bob); knee = hip + V(.5 * .16 * math.sin(th) - .02, 0, -.16); foot = hip + V(.31 * math.sin(th), 0, -.31 * math.cos(th) * .96 + lift)
            legs.append((hip, knee, foot))
        def fur(P):
            d = RD.chain(P, [V(-.28, 0, .37 + bob), V(0, 0, .385 + bob), V(.25, 0, .41 + bob), V(.39, 0, .52 + bob)], [.082, .10, .088, .072])
            d = RD.smin(d, RD.chain(P, [V(.39, 0, .52 + bob), V(.53, 0, .485 + bob)], [.066, .022], smooth=False), .03)
            for sy in (1, -1): d = RD.smin(d, RD.chain(P, [V(.37, .048 * sy, .57 + bob), V(.355, .068 * sy, .69 + bob)], [.036, .004], smooth=False), .012)
            d = RD.smin(d, RD.chain(P, [V(-.30, 0, .38 + bob), V(-.50, tw * .5, .43 + bob), V(-.66, tw, .42)], [.045, .10, .075]), .03)
            for hip, knee, foot in legs: d = RD.smin(d, RD.chain(P, [hip, knee], [.045, .028], smooth=False), .02)
            return d
        def white(P): return RD.chain(P, [V(-.66, tw, .42), V(-.80, tw * 1.2, .40)], [.079, .018], smooth=False)
        def dark(P):
            d = np.full(P.shape[:-1], 9., np.float32)
            for hip, knee, foot in legs: d = np.minimum(d, RD.chain(P, [knee, foot], [.029, .02], smooth=False))
            return np.minimum(d, RD.chain(P, [V(.525, 0, .487 + bob), V(.545, 0, .484 + bob)], [.02, .016], smooth=False))
        objs = []
        for fn, m in ((fur, "fur"), (white, "white"), (dark, "dark")):
            v, f, nr = RD.mesh(fn, (-.95, -.3, -.02), (.65, .3, .8), .011)
            objs.append(mesh_obj("fox", v, f, M[m], root, normals=nr))
        gait.append(objs)
    return dict(root=root, gait=gait)


def build_butterflies(drift):
    """Butterflies over the flowers; four wing positions shown in turn."""
    rng = np.random.default_rng(31)
    m = bpy.data.materials.new("wing"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    geo, cr, b, o = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeValToRGB"), n.new("ShaderNodeBsdfPrincipled"), n.new("ShaderNodeOutputMaterial")
    cr.color_ramp.interpolation = "CONSTANT"; e = cr.color_ramp.elements
    e[0].position, e[0].color = 0, rgb("#FFF6E8"); e[1].position, e[1].color = .3, rgb("#FFD23D")
    for p, c in ((.55, "#FF8FB0"), (.78, "#8FD0FF")): e.new(p).color = rgb(c)
    at = n.new("ShaderNodeAttribute"); at.attribute_name = "along"
    l.new(at.outputs["Fac"], cr.inputs[0]); l.new(cr.outputs[0], b.inputs["Base Color"]); l.new(cr.outputs[0], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = .7; l.new(b.outputs[0], o.inputs[0])
    pick = rng.choice(len(FLOWERS), 72, replace=False)
    flaps = [[] for _ in range(4)]
    for g, e_ in enumerate(drift):
        mine = [(FLOWERS[i], rng.uniform(.35, 1.3), rng.uniform(0, TAU), int(rng.integers(0, 4)), rng.uniform(.8, 1.25), rng.uniform(0, 1)) for i in pick[g::len(drift)]]
        for ph in range(4):
            V_ = []
            for (x, y), z, psi, off, sc, _ in mine:
                al = (1.25, .7, .1, .7)[(ph + off) % 4]; cs, sn = math.cos(psi), math.sin(psi); z0 = ground(x, y) + z
                for sy in (1, -1):
                    for px, py, pz in ((-.035, 0, 0), (.04, 0, 0), (.06, .09 * math.cos(al), .09 * math.sin(al)), (-.055, .07 * math.cos(al), .07 * math.sin(al))):
                        px, py, pz = px * sc, py * sc * sy, pz * sc
                        V_.append((x + px * cs - py * sn, y + px * sn + py * cs, z0 + pz))
            base = mesh_obj("wings", V_, np.arange(len(V_)).reshape(-1, 4), m, e_, smooth=False, along=np.repeat([q[5] for q in mine], 8)); base.visible_shadow = False
            flaps[ph].append(base)
            for t in TILES:
                if t == 0: continue
                c = link(base.copy(), e_); c.location = (0, t * PERIOD, 0); flaps[ph].append(c)
    return flaps


def build_fireflies():
    """Drifting motes of light over the fields. Returns the empties that drift."""
    rng = np.random.default_rng(9)
    m = bpy.data.materials.new("mote"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    lw, em, tr, add, o = n.new("ShaderNodeLayerWeight"), n.new("ShaderNodeEmission"), n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeAddShader"), n.new("ShaderNodeOutputMaterial")
    lw.inputs["Blend"].default_value = .5
    p = n.new("ShaderNodeMath"); p.operation = "POWER"; p.inputs[1].default_value = 3.2
    inv = n.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1; l.new(lw.outputs["Facing"], inv.inputs[1]); l.new(inv.outputs[0], p.inputs[0])
    k = n.new("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = 2.4; l.new(p.outputs[0], k.inputs[0])
    cd, fd, kf = n.new("ShaderNodeCameraData"), n.new("ShaderNodeMapRange"), n.new("ShaderNodeMath"); kf.operation = "MULTIPLY"
    l.new(cd.outputs["View Distance"], fd.inputs["Value"]); fd.inputs["From Min"].default_value, fd.inputs["From Max"].default_value = 28, 55
    fd.inputs["To Min"].default_value, fd.inputs["To Max"].default_value = 1, 0
    l.new(k.outputs[0], kf.inputs[0]); l.new(fd.outputs[0], kf.inputs[1]); k = kf
    em.inputs[0].default_value = rgb("#FFC94A"); l.new(k.outputs[0], em.inputs[1])
    l.new(em.outputs[0], add.inputs[0]); l.new(tr.outputs[0], add.inputs[1]); l.new(add.outputs[0], o.inputs[0])
    sv, sf = ico(1.0, 2)
    drift = []
    for g in range(6):
        V_, F_ = [], []
        for _ in range(13):
            y = rng.uniform(0, PERIOD); off = rng.choice((-1, 1)) * rng.uniform(ROAD_HALF + 3.5, 20)
            x = road_x(y) + off
            F_.append(sf + len(V_) * len(sv)); V_.append(sv * rng.uniform(.035, .07) + (x, y, ground(x, y) + rng.uniform(.5, 3.2)))
        e = link(bpy.data.objects.new("drift", None)); drift.append(e)
        base = mesh_obj("motes", np.concatenate(V_), np.concatenate(F_), m, e)
        base.visible_shadow = False
        for t in TILES:
            if t == 0: continue
            c = link(base.copy(), e); c.location = (0, t * PERIOD, 0)
    return drift


def build_far(M, rig):
    """Far ridges ride with the camera: at their distance nothing would move."""
    for k, (dist, h, seed, mat) in enumerate(((330, 30, 3, "far1"), (420, 52, 8, "far2"), (520, 84, 5, "far3"))):
        rng = np.random.default_rng(seed); ph = rng.uniform(0, TAU, 5)
        a = np.linspace(math.radians(20), math.radians(160), 240)
        r = h * (.55 + .28 * np.sin(5 * a + ph[0]) + .16 * np.sin(11 * a + ph[1]) + .07 * np.sin(23 * a + ph[2]) + .03 * np.sin(47 * a + ph[3]))
        r = r * (1 - .86 * np.exp(-((a - SUN_AZ) / .16) ** 2))    # a pass in the hills for the sun
        v = np.empty((480, 3)); v[0::2] = np.stack([dist * np.cos(a), dist * np.sin(a), r], -1); v[1::2] = np.stack([dist * np.cos(a), dist * np.sin(a), 0 * a - 60], -1)
        mesh_obj("far", v, [(2 * q, 2 * q + 1, 2 * q + 3, 2 * q + 2) for q in range(239)], M[mat], rig)


# A small flock far off, crossing in front of the sun from right to left.
# `az` is degrees from the sun at the two ends of `show` (seconds).
# They take off from behind the fields and climb across.
BIRDS = dict(show=(4.2, 13.4), az=(-24.0, 21.0), el=(-1.2, 5.2), dist=(112.0, 124.0))


def bird_at(t):
    B = BIRDS; u = (t - B["show"][0]) / (B["show"][1] - B["show"][0])
    az, el = SUN_AZ + math.radians(B["az"][0] + (B["az"][1] - B["az"][0]) * u), math.radians(B["el"][0] + (B["el"][1] - B["el"][0]) * (1 - max(1 - u, 0) ** 2.6) + .2 * math.sin(6 * u))
    d = B["dist"][0] + (B["dist"][1] - B["dist"][0]) * u
    return Vector((d * math.cos(az) * math.cos(el), d * math.sin(az) * math.cos(el), CAM["up"] + d * math.sin(el)))


def build_birds(rig):
    rng = np.random.default_rng(12)
    mat = glow_mat("bird", "#34409C", .9)
    root = link(bpy.data.objects.new("birds", None), rig)
    a, b = bird_at(BIRDS["show"][0]), bird_at(BIRDS["show"][1])
    root.rotation_euler[2] = math.atan2(b.y - a.y, b.x - a.x) + math.radians(-34)     # quartering away: both wings show
    flock = [(0, 0, 0)]
    for k in range(1, 5):                               # a loose V, one arm longer
        flock.append((-1.9 * k + rng.normal(0, .3), 1.5 * k + rng.normal(0, .3), .42 * k + rng.normal(0, .15)))
        if k < 4: flock.append((-1.9 * k + rng.normal(0, .3), -1.6 * k + rng.normal(0, .3), -.36 * k + rng.normal(0, .15)))
    own = [(rng.uniform(0, TAU), rng.uniform(.85, 1.12)) for _ in flock]
    beat, n = [], 15
    for ph in range(n):
        V_, F_ = [], []
        for (x, y, z), (off, sc) in zip(flock, own):
            w = TAU * ph / n + off; up, tip = .62 * math.sin(w) + .12, .75 * math.sin(w - .9)
            k = len(V_)
            V_ += [(x + .42 * sc, y, z), (x, y - .05 * sc, z + .05 * sc), (x - .46 * sc, y, z), (x, y + .05 * sc, z - .06 * sc)]
            F_ += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
            for sy in (1, -1):
                mid = (.62 * math.cos(up), .62 * math.sin(up)); end = (mid[0] + .66 * math.cos(tip), mid[1] + .66 * math.sin(tip)); j = len(V_)
                V_ += [(x + .15 * sc, y, z), (x - .17 * sc, y, z), (x - .12 * sc, y + sy * mid[0] * sc, z + mid[1] * sc), (x + .20 * sc, y + sy * mid[0] * sc, z + mid[1] * sc), (x - .16 * sc, y + sy * end[0] * sc, z + end[1] * sc)]
                F_ += [(j, j + 1, j + 2), (j, j + 2, j + 3), (j + 3, j + 2, j + 4)]
        o = mesh_obj("birds", V_, F_, mat, root, smooth=False); o.visible_shadow = False; beat.append(o)
    return dict(root=root, beat=beat)


def build_rays(rig):
    """Shafts of light fanning out from the sun: a sheet of glowing air that
    stands between the far hills and the trees near the road."""
    D, Rr = 140.0, 78.0
    d = Vector((math.cos(SUN_AZ) * math.cos(DISC_EL), math.sin(SUN_AZ) * math.cos(DISC_EL), math.sin(DISC_EL)))
    m = bpy.data.materials.new("rays"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    def mth(op, *a, clamp=False):
        q = n.new("ShaderNodeMath"); q.operation = op; q.use_clamp = clamp
        for k, v in enumerate(a):
            if isinstance(v, (int, float)): q.inputs[k].default_value = v
            else: l.new(v, q.inputs[k])
        return q.outputs[0]
    tc, sep = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"); l.new(tc.outputs["Object"], sep.inputs[0])
    r = mth("SQRT", mth("ADD", mth("MULTIPLY", sep.outputs["X"], sep.outputs["X"]), mth("MULTIPLY", sep.outputs["Y"], sep.outputs["Y"])))
    ang = mth("ARCTAN2", sep.outputs["Y"], sep.outputs["X"])
    comb, ns = n.new("ShaderNodeCombineXYZ"), n.new("ShaderNodeTexNoise")
    l.new(mth("MULTIPLY", mth("COSINE", ang), 2.2), comb.inputs[0]); l.new(mth("MULTIPLY", mth("SINE", ang), 2.2), comb.inputs[1])
    ns.inputs["Scale"].default_value, ns.inputs["Detail"].default_value = 2.6, 1.0; l.new(comb.outputs[0], ns.inputs["Vector"])
    beam = mth("POWER", mth("MULTIPLY", mth("SUBTRACT", ns.outputs[0], .42), 3.4, clamp=True), 1.6)
    fade = mth("POWER", mth("SUBTRACT", 1.0, mth("DIVIDE", r, Rr), clamp=True), 1.7)
    start = mth("MULTIPLY", mth("SUBTRACT", r, 5.0), .12, clamp=True)
    em, tr, add, o = n.new("ShaderNodeEmission"), n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeAddShader"), n.new("ShaderNodeOutputMaterial")
    em.inputs[0].default_value = rgb("#FFDDB4"); l.new(mth("MULTIPLY", mth("MULTIPLY", beam, fade), mth("MULTIPLY", start, RAYS)), em.inputs[1])
    l.new(em.outputs[0], add.inputs[0]); l.new(tr.outputs[0], add.inputs[1]); l.new(add.outputs[0], o.inputs[0])
    sheet = mesh_obj("rays", [(-Rr, -Rr, 0), (Rr, -Rr, 0), (Rr, Rr, 0), (-Rr, Rr, 0)], [(0, 1, 2, 3)], m, rig, smooth=False)
    sheet.location = d * D; sheet.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    sheet.visible_shadow = sheet.visible_diffuse = sheet.visible_glossy = sheet.visible_transmission = False


RAYS = .02                             # how bright the shafts are


def ridge_mat(name, mix):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    geo = n.new("ShaderNodeNewGeometry"); neg = n.new("ShaderNodeVectorMath"); neg.operation = "SCALE"; neg.inputs["Scale"].default_value = -1
    l.new(geo.outputs["Incoming"], neg.inputs[0])
    sky = n.new("ShaderNodeGroup"); sky.node_tree = bpy.data.node_groups["Sky"]; l.new(neg.outputs[0], sky.inputs[0])
    c = n.new("ShaderNodeMix"); c.data_type = "RGBA"
    sep = n.new("ShaderNodeSeparateXYZ"); l.new(neg.outputs[0], sep.inputs[0])
    mr = n.new("ShaderNodeMapRange"); l.new(sep.outputs["Z"], mr.inputs["Value"])
    mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = -.01, .11
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = .04, mix
    l.new(mr.outputs[0], c.inputs["Factor"]); l.new(sky.outputs[0], c.inputs["A"]); c.inputs["B"].default_value = rgb("#2A52DE")
    e, o = n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial")
    l.new(c.outputs["Result"], e.inputs[0]); l.new(e.outputs[0], o.inputs[0])
    return m


def kit_materials(K):
    M = dict(
        jersey=material("jersey", "#ffffff", .7, sheen=.35, haze=False, ramp=K["jersey"], bands=K["bands"]),
        bibs=material("bibs", K["bibs"] or "#ffffff", .9, haze=False, ramp=None if K["bibs"] else K["jersey"]),
        skin_top=material("skin", K["skin"], .48, haze=False, sss=.25), socks=material("socks", K["socks"], .8, haze=False),
        shoes=material("shoes", K["shoes"], .60, haze=False), gloves=material("gloves", K["gloves"], .7, haze=False),
        helmet=material("helmet", K["helmet"], .62, haze=False),
        liner=material("liner", "#0B1030", .7, haze=False), visor=material("visor", K["visor"], .08, metal=.55, coat=1.0, haze=False),
        hair=material("hair", K["hair"], .42, haze=False, sheen=.4), tie=material("tie", K["tie"], .5, haze=False),
        tyre=material("tyre", PAL["tyre"], .7, haze=False), rim=material("rim", K["rim"], .55, haze=False),
        frame=material("frame", K["frame"], .50, coat=.15, haze=False), dark=material("dark", PAL["bibs"], .4, haze=False),
        metal=material("metal", PAL["metal"], .6, metal=.4, haze=False), accent=material("accent", K["stripe"], .4, haze=False),
        bottle=material("bottle", K["bottle"], .4, haze=False), light=glow_mat("light", "#FF3414", 9), light_off=material("light_off", "#5A1020", .3, coat=.6, haze=False), light_glow=bloom_mat("#FF3A1E", 1.5),
        soles=material("soles", "#141B45", .5, haze=False),
    )
    M["skin_legs"], M["ponytail"] = M["skin_top"], M["hair"]
    return M


def glow_mat(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; n.clear()
    e, o = n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial")
    e.inputs[0].default_value, e.inputs[1].default_value = rgb(color), strength
    m.node_tree.links.new(e.outputs[0], o.inputs[0])
    return m


def bloom_mat(color, strength):
    """A ball of light: bright in the middle, gone at the rim."""
    m = bpy.data.materials.new("bloom"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    lw, em, tr, add, o = n.new("ShaderNodeLayerWeight"), n.new("ShaderNodeEmission"), n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeAddShader"), n.new("ShaderNodeOutputMaterial")
    lw.inputs["Blend"].default_value = .5
    inv = n.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1; l.new(lw.outputs["Facing"], inv.inputs[1])
    p = n.new("ShaderNodeMath"); p.operation = "POWER"; p.inputs[1].default_value = 3.5; l.new(inv.outputs[0], p.inputs[0])
    k = n.new("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = strength; l.new(p.outputs[0], k.inputs[0])
    em.inputs[0].default_value = rgb(color); l.new(k.outputs[0], em.inputs[1])
    l.new(em.outputs[0], add.inputs[0]); l.new(tr.outputs[0], add.inputs[1]); l.new(add.outputs[0], o.inputs[0])
    return m


# Tail-light patterns, frame by frame. Each repeats a whole number of times in the loop.
LAMP = dict(suit=lambda f: True,                        # steady
            short=lambda f: f % 25 in (0, 1, 2, 3, 7, 8, 9, 10),    # double flash
            tail=lambda f: f % 35 < 17)                 # slow, half on, half off


def build_rider(kit):
    K = KITS[kit]; M = kit_materials(K)
    root = link(bpy.data.objects.new("rider", None))
    wheels, crank = build_bike(root, M)
    d = pickle.load(open(os.path.join(HERE, f"rider_{K['kind']}.pkl"), "rb"))
    upper = link(bpy.data.objects.new("upper", None), root)
    M["face"] = M["skin_top"]
    axis, hip = np.array(SPINE, np.float32), np.array((-.170, 0, 1.050), np.float32)
    top = []                                            # one entry, or the whole way down into the drops
    for t in d["top"]:
        objs = []
        for k in ("jersey", "skin_top", "gloves"):
            v, f, nr = t[k]
            objs.append(mesh_obj(k, v, f, M[k], upper, normals=nr, along=(v - hip) @ t["spine"].astype(np.float32) + hip @ axis if k == "jersey" else None))
        top.append(objs)
    # The head turns on the neck by itself: riders look into a bend before they lean.
    pv = np.asarray(d["pivot"], np.float32)
    head = link(bpy.data.objects.new("head", None), upper); head.location = pv
    head_at = [pv + t["head_at"] - d["top"][0]["head_at"] for t in d["top"]]
    for k, (v, f, nr) in d["head"].items(): mesh_obj(k, v - pv, f, M[k], head, normals=nr)
    legs = [[mesh_obj(k, v - (pv if k == "ponytail" else 0), f, M[k], head if k == "ponytail" else root, normals=nr, along=v @ axis if k == "bibs" else None) for k, (v, f, nr) in ph.items()] for ph in d["legs"]]
    # The riders face away from the sun, so each carries a soft light of their
    # own from the camera's side to keep the kit colours alive. Nothing else in
    # the scene receives it.
    only = bpy.data.collections.new("rider_only")
    for o in root.children_recursive:
        if o.type in ("MESH", "CURVE"): only.objects.link(o)
    fl = bpy.data.lights.new("fill", "SUN"); fl.energy, fl.angle, fl.color = 2.6, math.radians(25), (1.0, .88, .80)
    fo = link(bpy.data.objects.new("fill", fl), root); fo.rotation_euler = Vector((-.62, .45, .60)).to_track_quat("Z", "Y").to_euler()
    fo.light_linking.receiver_collection = only
    return dict(root=root, wheels=wheels, crank=crank, legs=legs, upper=upper, head=head, top=top, head_at=head_at, kit=kit, turn=d["turn"],
                lamp={n: [o for o in root.children if o.name.startswith(n)] for n in ("lamp_on", "lamp_off")})


# Who rides, in order from the back: kit, metres ahead of the last rider,
# metres to the left of the lane line, pedalling offset in frames.
GROUP = (("suit", 0.0, -1.5, 0), ("short", 2.1, -.75, 7), ("tail", 4.2, 0.0, 13))    # an echelon, open to the camera
# The turn on the front, in seconds. Lines change only while the bikes are a
# full length apart; the pass itself is run side by side, a metre between them.
PULL_OUT, PASS, TUCK_IN = (1.0, 3.4), (3.0, 7.1), (6.7, 8.6)
SWING_OFF, DROP, FALL_IN = (9.6, 11.4), (11.0, 15.0), (14.7, 17.3)
AERO = (.9, 7.4)                       # when he goes down into the drops for it, and when he comes back up


def aero_pose(f, n):
    """Which of the n poses between hoods and drops he is in at frame f."""
    f = f % FRAMES; a, b = round(AERO[0] * FPS), round(AERO[1] * FPS)
    return min(max(f - a, 0), n - 1) if f < b else max(n - 1 - (f - b), 0)


def formation(t):
    """(ahead, left) of each rider at clip time t in frames. The middle rider
    takes a turn on the front and gives it back, so the loop closes."""
    sec = (t / FPS) % SECONDS
    def ramp(span): u = min(max((sec - span[0]) / (span[1] - span[0]), 0), 1); return u * u * u * (u * (6 * u - 15) + 10)
    (_, a0, l0, _), (_, a1, l1, _), (_, a2, l2, _) = GROUP
    w = ramp(PASS) - ramp(DROP)                         # how far through the pass
    swap = ramp(PULL_OUT) - ramp(FALL_IN)               # who holds the outer line
    wide = ramp(PULL_OUT) - ramp(TUCK_IN) + ramp(SWING_OFF) - ramp(FALL_IN)     # extra room while alongside
    return [(a0, l0), (a1 + (a2 - a1) * w, l1 + (l2 - l1) * swap + .36 * wide), (a2 - (a2 - a1) * w, l2 + (l1 - l2) * swap + .12 * wide)]



def build(group=GROUP):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sky_group()
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links; n.clear()
    tc, sg, bg, o = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeGroup"), n.new("ShaderNodeBackground"), n.new("ShaderNodeOutputWorld")
    sg.node_tree = bpy.data.node_groups["Sky"]
    l.new(tc.outputs["Generated"], sg.inputs[0])
    # The sun's disc, only for the camera: soft-edged, with a wide halo.
    dot = n.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = (math.cos(SUN_AZ) * math.cos(DISC_EL), math.sin(SUN_AZ) * math.cos(DISC_EL), math.sin(DISC_EL))
    nrm = n.new("ShaderNodeVectorMath"); nrm.operation = "NORMALIZE"; l.new(tc.outputs["Generated"], nrm.inputs[0]); l.new(nrm.outputs[0], dot.inputs[0])
    disc = n.new("ShaderNodeMapRange"); disc.interpolation_type = "SMOOTHSTEP"; l.new(dot.outputs["Value"], disc.inputs["Value"])
    disc.inputs["From Min"].default_value, disc.inputs["From Max"].default_value = math.cos(DISC_R * 1.10), math.cos(DISC_R * .94)
    # Round the sun the sky grades evenly: cream, peach, a breath of rose,
    # then the blue. One ramp over the angle from the sun, fading as it goes.
    ang = n.new("ShaderNodeMath"); ang.operation = "ARCCOSINE"; l.new(dot.outputs["Value"], ang.inputs[0])
    far = n.new("ShaderNodeMath"); far.operation = "DIVIDE"; far.use_clamp = True; far.inputs[1].default_value = math.radians(21); l.new(ang.outputs[0], far.inputs[0])
    tint = n.new("ShaderNodeValToRGB"); tint.color_ramp.interpolation = "B_SPLINE"; e = tint.color_ramp.elements
    e[0].position, e[0].color = 0, rgb("#F3C9B4"); e[1].position, e[1].color = 1, rgb("#6F7FEE")
    for p_, c_ in ((.15, "#E9B4B8"), (.34, "#D09CD0"), (.62, "#A28CE4")): e.new(p_).color = rgb(c_)
    l.new(far.outputs[0], tint.inputs[0])
    inv = n.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1; l.new(far.outputs[0], inv.inputs[1])
    pw = n.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 1.25; l.new(inv.outputs[0], pw.inputs[0])
    amt = n.new("ShaderNodeMath"); amt.operation = "MULTIPLY"; amt.inputs[1].default_value = .6; l.new(pw.outputs[0], amt.inputs[0])
    m1 = n.new("ShaderNodeMix"); m1.data_type = "RGBA"; l.new(amt.outputs[0], m1.inputs["Factor"]); l.new(sg.outputs[0], m1.inputs["A"]); l.new(tint.outputs[0], m1.inputs["B"])
    m2 = n.new("ShaderNodeMix"); m2.data_type = "RGBA"; l.new(disc.outputs[0], m2.inputs["Factor"]); l.new(m1.outputs["Result"], m2.inputs["A"]); m2.inputs["B"].default_value = rgb("#F6D2AE")
    lp = n.new("ShaderNodeLightPath"); pick = n.new("ShaderNodeMix"); pick.data_type = "RGBA"
    l.new(lp.outputs["Is Camera Ray"], pick.inputs["Factor"]); l.new(sg.outputs[0], pick.inputs["A"]); l.new(m2.outputs["Result"], pick.inputs["B"])
    l.new(pick.outputs["Result"], bg.inputs[0]); l.new(bg.outputs[0], o.inputs[0])

    M = dict(
        hill=material("hill", PAL["hill"], 1.0, lines=True, spec=.5), road=material("road", PAL["road"], 1.0, asphalt=True, spec=.12),
        paint=material("paint", PAL["paint"], .6), tree=material("tree", PAL["tree"], .95),
        wall=material("wall", "#F3E3D6", .9), roof=material("roof", "#E8563A", .8), window=glow_mat("window", "#FFC46B", 9),
        poppy=material("poppy", "#FF4B32", .6, glow=.55), daisy=material("daisy", "#FFF6E8", .6, glow=.45), broom=material("broom", "#FFC83D", .6, glow=.5),
        stem=material("stem", "#1B3AA8", .9), heart=material("heart", "#2A1B4E", .8), stone=material("stone", "#98A4E0", .95), leaf=material("leaf", "#17339E", .95, **TRUNK),
        leaves=material("leaves", "#1B3CB4", .9, islands=["#1836A8", (.3, "#2146C8"), (.62, "#2F5BE6"), (.9, "#6388FF")], thin=.45),
        cypleaf=material("cypleaf", "#16309C", .9, islands=["#132A8C", (.4, "#1A38AC"), (.8, "#2A4FD0")], thin=.3),
        bushleaf=material("bushleaf", "#2549C8", .9, islands=["#1E40B8", (.35, "#2B52D6"), (.75, "#4470F2")], thin=.45),
        bushm=material("bush", "#2549C8", .95),
        far1=ridge_mat("far1", .62), far2=ridge_mat("far2", .42), far3=ridge_mat("far3", .26),
    )
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy, sun.angle, sun.color = 4.3, math.radians(3), (1.0, .80, .80)
    so = link(bpy.data.objects.new("sun", sun)); so.rotation_euler = SUN_DIR.to_track_quat("Z", "Y").to_euler()

    build_world(M)
    drift = build_fireflies()
    flaps = build_butterflies(drift)
    fox = build_fox()
    # Oncoming traffic: (vehicle, seconds into the clip when it passes the camera, m/s).
    # Each runs twice, a loop apart, so the clip's end hands over to its start.
    traffic = []
    vehicle_mats()
    for kind, paint, tp, v in (("van", "van", 2.2, 8.8), ("car", "yellow", 11.6, 10.6), ("pickup", "grey", 15.5, 9.8)):
        for nth in (0, 1): traffic.append((build_vehicle(kind, VEH[paint]), tp, v, nth))
    riders = [build_rider(k) for k, _, _, _ in group]
    cam = bpy.data.cameras.new("cam"); co = link(bpy.data.objects.new("cam", cam)); sc.camera = co
    cam.sensor_fit, cam.sensor_height, cam.lens, cam.clip_end = "VERTICAL", 36, LENS, 2000
    rig = link(bpy.data.objects.new("farrig", None)); build_far(M, rig); build_rays(rig)
    birds = build_birds(rig)
    return dict(sc=sc, riders=riders, group=group, cam=co, rig=rig, drift=drift, traffic=traffic,
                fox=fox, flaps=flaps, birds=birds)


# ── Motion ──────────────────────────────────────────────────────────────────
CAM = dict(back=9.0, up=2.2, side=1.35, look=5.0, lane=.95, w=0.0)
START = 0.0                            # where on the loop the clip (and so the poster) begins
LENS = 34
CONTACT_Y = .63                       # where the tyres meet the road, share of the frame height
TURN = dict(suit=25, short=21, tail=21)        # frames per pedal turn, 72 and 86 rpm (rider.py, CADENCE)


def steer(t, k):
    """Sideways speed and acceleration of rider k, m/s and m/s²."""
    a, b, c = (formation(t + d)[k][1] for d in (-2, 0, 2)); h = 2 / FPS
    return (c - a) / (2 * h), (c - 2 * b + a) / h ** 2


def rider_pose(t, ahead, left, turn=21, off=0, side_v=0.0, side_a=0.0):
    s = (t / FRAMES + START) * ARC + ahead
    p, head, _, grade = frame_at(s)
    # Average the lean over the bike's own length so it eases into bends.
    lean = sum(math.atan(SPEED ** 2 * frame_at(s + q)[2] / 9.81) for q in (-2, -1, 0, 1, 2, 3)) / 6
    side = Vector((-math.sin(head), math.cos(head), 0))
    # Changing line, a bike points where it is going and leans to get there.
    head += math.atan2(side_v, SPEED); lean += math.atan(side_a / 9.81)
    lean += .020 * math.sin(TAU * (t + off) / turn)     # the bike rocks under each pedal stroke
    pos = p + side * (left - CAM["lane"]) + Vector((0, 0, .011))
    return Matrix.Translation(pos) @ Matrix.Rotation(head, 4, "Z") @ Matrix.Rotation(-grade, 4, "Y") @ Matrix.Rotation(-lean, 4, "X"), lean


LOOK_AHEAD, LOOK_GAIN = 12.0, 1.25      # metres down the road the eyes rest on; how much of that turn is the neck's


def head_turn(t, ahead, lean):
    """Yaw into the coming bend, and enough counter-roll to keep the eyes level."""
    s = (t / FRAMES + START) * ARC + ahead
    look = sum(frame_at(s + LOOK_AHEAD + q)[1] for q in (-4, 0, 4)) / 3 - frame_at(s)[1]
    return max(-.62, min(.62, LOOK_GAIN * look)), .65 * lean


def pose(t, group=GROUP):
    """World matrices at clip time t, in frames: every rider, then the camera."""
    rms = [rider_pose(t, a, l, TURN[g[0]], g[3], *steer(t, k)) for k, ((a, l), g) in enumerate(zip(formation(t), GROUP))]
    s = (t / FRAMES + START) * ARC
    last, lean = rms[0][0].translation, rms[len(rms) // 2][1]
    mid = sum((m.translation for m, _ in rms), Vector()) / len(rms)
    pb, hb, _, _ = frame_at(s - CAM["back"])
    sideb = Vector((-math.sin(hb), math.cos(hb), 0))
    cp = pb + sideb * (CAM["side"] - CAM["lane"]) + Vector((0, 0, CAM["up"]))
    pf = frame_at(s + group[-1][1] + CAM["look"])[0]
    target = pf * CAM["w"] + mid * (1 - CAM["w"])
    # Aim so the last rider's wheels stay above the sign-in buttons in every bend.
    aim = (target - cp).normalized()
    to_contact = math.atan2(last.z - cp.z, math.hypot(last.x - cp.x, last.y - cp.y))
    pitch = to_contact - math.atan((1 - 2 * CONTACT_Y) * math.tan(math.atan(18 / LENS)))
    yaw = math.atan2(aim.y, aim.x)
    q = Vector((math.cos(yaw) * math.cos(pitch), math.sin(yaw) * math.cos(pitch), math.sin(pitch))).to_track_quat("-Z", "Y")
    cm = Matrix.Translation(cp) @ q.to_matrix().to_4x4() @ Matrix.Rotation(lean * .16, 4, "Z")
    return [m for m, _ in rms], cm


def animate(S):
    """Keys for every frame, one past each end so motion blur has neighbours."""
    roots = [r["root"] for r in S["riders"]]
    for o in (*roots, S["cam"]): o.rotation_mode = "QUATERNION"
    pq, roll = {}, round(ARC / (TAU * WHEEL_R))
    for f in range(-1, FRAMES + 2):
        rms, cm = pose(f, S["group"])
        for o, m in (*zip(roots, rms), (S["cam"], cm)):
            loc, q, _ = m.decompose()
            if o in pq and pq[o].dot(q) < 0: q.negate()
            pq[o] = q
            o.location, o.rotation_quaternion = loc, q
            o.keyframe_insert("location", frame=f); o.keyframe_insert("rotation_quaternion", frame=f)
        S["rig"].location = (cm.translation.x, cm.translation.y, 0); S["rig"].keyframe_insert("location", frame=f)
        for r, (_, _, _, off) in zip(S["riders"], S["group"]):
            a = TAU * (f + off) / r["turn"]
            r["crank"].rotation_euler[1] = a; r["crank"].keyframe_insert("rotation_euler", frame=f)
            for w in r["wheels"]:
                w.rotation_euler[1] = TAU * roll * f / FRAMES; w.keyframe_insert("rotation_euler", frame=f)
            r["upper"].rotation_euler = (.012 * math.sin(a), 0, .010 * math.sin(a + .6)); r["upper"].keyframe_insert("rotation_euler", frame=f)
        for k, (r, (ahead, left)) in enumerate(zip(S["riders"], formation(f))):
            yaw, roll_ = head_turn(f, ahead, rider_pose(f, ahead, left, 21, 0, *steer(f, k))[1])
            r["head"].rotation_euler = (roll_, 0, yaw); r["head"].keyframe_insert("rotation_euler", frame=f)
            r["head"].location = r["head_at"][aero_pose(f, len(r["top"]))]; r["head"].keyframe_insert("location", frame=f)
        S["birds"]["root"].location = bird_at(f / FPS); S["birds"]["root"].keyframe_insert("location", frame=f)
        for o, tp, v, nth in S["traffic"]:
            t = f / FPS
            for hub, wr in WHEELS[o.name]:
                hub.rotation_euler[1] = v * t / wr; hub.keyframe_insert("rotation_euler", frame=f)
            p, head, _, grade = frame_at(SPEED * tp - CAM["back"] - v * (t - tp) + nth * (ARC + v * SECONDS))
            o.location = p + Vector((-math.sin(head), math.cos(head), 0)) * 1.85
            o.rotation_euler = (0, grade, head + math.pi)
            o.keyframe_insert("location", frame=f); o.keyframe_insert("rotation_euler", frame=f)
        t = f / FPS; p0, p1 = fox_xyz(t - .03), fox_xyz(t + .03)
        S["fox"]["root"].location = (p0 + p1) / 2; S["fox"]["root"].rotation_euler[2] = math.atan2(p1.y - p0.y, p1.x - p0.x)
        S["fox"]["root"].keyframe_insert("location", frame=f); S["fox"]["root"].keyframe_insert("rotation_euler", frame=f)
        for k, o in enumerate(S["drift"]):
            a = TAU * f / FRAMES
            o.location = (.9 * math.sin(a * (1 + k % 2) + k), .7 * math.sin(a * (1 + (k + 1) % 2) + 2 * k), .45 * math.sin(a * 2 + 1.3 * k))
            o.keyframe_insert("location", frame=f)
    for ac in bpy.data.actions:
        for fc in (ac.fcurves if hasattr(ac, "fcurves") else [c for la in ac.layers for st in la.strips for b in st.channelbags for c in b.fcurves]):
            for k in fc.keyframe_points: k.interpolation = "LINEAR"


def show_legs(S, f):
    for r, (_, _, _, off) in zip(S["riders"], S["group"]):
        for i, objs in enumerate(r["legs"]):
            for o in objs: o.hide_render = i != (f + off) % len(r["legs"])
        for i, objs in enumerate(r["top"]):
            for o in objs: o.hide_render = i != aero_pose(f, len(r["top"]))
        lit = LAMP[r["kit"]](f)
        for o in r["lamp"]["lamp_on"]: o.hide_render = not lit
        for o in r["lamp"]["lamp_off"]: o.hide_render = lit
    for i, objs in enumerate(S["flaps"]):
        for o in objs: o.hide_render = i != (f // 2) % len(S["flaps"])
    for i, o in enumerate(S["birds"]["beat"]):
        o.hide_render = not BIRDS["show"][0] <= f / FPS <= BIRDS["show"][1] or i != f % len(S["birds"]["beat"])
    seen = FOX["show"][0] * FPS <= f <= FOX["show"][1] * FPS
    for i, objs in enumerate(S["fox"]["gait"]):
        for o in objs: o.hide_render = not seen or i != int(fox_s(f / FPS) / FOX["stride"] * len(S["fox"]["gait"])) % len(S["fox"]["gait"])


def setup_render(sc, w, h, spp, blur=True):
    sc.render.engine = "CYCLES"; c = sc.cycles
    c.device = "CPU"; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = .03; c.adaptive_min_samples = 4
    c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.denoising_prefilter = os.environ.get("PF", "FAST"); c.denoising_quality = os.environ.get("DQ", "BALANCED")
    c.use_light_tree = False; sc.world.cycles.sampling_method = "NONE"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 2, 2, 1, 0, 8
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 3
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.use_motion_blur = blur; sc.render.motion_blur_shutter = .5
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"; sc.render.image_settings.compression = 5
    sc.frame_start, sc.frame_end = 0, FRAMES - 1


def render(S, f, path):
    show_legs(S, f); S["sc"].frame_set(f); S["sc"].render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    import time
    a = sys.argv                       # width height samples folder frames|all [kit]
    w, h, spp, out = int(a[1]), int(a[2]), int(a[3]), a[4]
    S = build(); animate(S); setup_render(S["sc"], w, h, spp)
    os.makedirs(out, exist_ok=True)
    fr = range(FRAMES) if a[5] == "all" else [int(x) for x in a[5].split(",")]
    for f in fr:
        p = f"{out}/{f:04d}.png"
        if os.path.exists(p): continue
        t = time.time(); render(S, f, p + ".tmp.png"); os.replace(p + ".tmp.png", p); print("FRAME", f, round(time.time() - t, 1), flush=True)
