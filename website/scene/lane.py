"""The hero scene of runespike.alexplatret.com, built from nothing: a river lane at dusk with the Runespike mark
standing in the water as a real object. The camera starts at the waterline and climbs to the view you play from.

  blender --background --factory-startup --python-exit-code 1 --python scene/lane.py -- <job> <out> [options]

Jobs: still (one frame, --t 0..1), climb (the scroll sequence), loop (the idle film at t=0), save (.blend only)
Everything here is original geometry. No game assets.
"""
import argparse
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
ap = argparse.ArgumentParser()
ap.add_argument("job", choices=["still", "climb", "loop", "save"])
ap.add_argument("out")
ap.add_argument("--t", type=float, default=0.0)
ap.add_argument("--size", default="1920x1080")
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--frames", type=int, default=96)
ap.add_argument("--start", type=int, default=0)
ap.add_argument("--end", type=int, default=-1)
ap.add_argument("--tall", action="store_true", help="portrait framing for phones")
ap.add_argument("--night", action="store_true", help="the closing scene")
ap.add_argument("--grid", type=int, default=1100)
A = ap.parse_args(argv)

rng = np.random.default_rng(7)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1.0,)


# ---------------------------------------------------------------- noise and ground

def value_noise(x, y, seed=0):
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    xf, yf = x - xi, y - yi
    u, v = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf)

    def h(a, b):
        n = (a * 374761393 + b * 668265263 + seed * 1442695041) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v


def fbm(x, y, octaves=5, seed=0):
    s, a, f = 0, .5, 1
    for i in range(octaves):
        s = s + a * value_noise(x * f, y * f, seed + i * 17)
        a, f = a * .5, f * 2.03
    return s


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


R2 = math.sqrt(.5)


def layout(x, y):
    """Distances from the river's and the lane's middle line, both a little crooked."""
    river = (x + y) * R2 + 1.6 * np.sin((x - y) * R2 * .16) + (fbm(x * .22, y * .22, 3, 3) - .5) * 3.0
    lane = (x - y) * R2 + 1.1 * np.sin((x + y) * R2 * .13 + 1.0) + (fbm(x * .3, y * .3, 3, 9) - .5) * 1.6
    return np.abs(river), np.abs(lane)


def voronoi(x, y, scale, seed):
    """F1 and F2 of jittered cells, plus a random number per cell."""
    px, py = x * scale, y * scale
    xi, yi = np.floor(px).astype(np.int64), np.floor(py).astype(np.int64)
    f1 = np.full(x.shape, 9.0)
    f2 = np.full(x.shape, 9.0)
    idv = np.zeros(x.shape)

    def h(a, b, s):
        n = (a * 73856093 ^ b * 19349663 ^ (s + seed) * 83492791) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            a, b = xi + dx, yi + dy
            d = np.hypot(a + .15 + .7 * h(a, b, 1) - px, b + .15 + .7 * h(a, b, 2) - py)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            idv = np.where(near, h(a, b, 3), idv)
            f1 = np.where(near, d, f1)
    return f1, f2, idv


def ground(x, y):
    river, lane = layout(x, y)
    bank = smooth(4.6, 7.4, river)
    wall = smooth(4.6, 6.2, lane) * smooth(6.4, 9.2, river)
    base = -.95 + bank * 1.25 - .5 * (1 - smooth(0, 5.5, river)) * smooth(2.5, 5, lane)
    base += (fbm(x * .5, y * .5, 5, 21) - .5) * (.35 + .5 * wall)
    cliff = wall * (2.3 + 1.6 * fbm(x * .13, y * .13, 3, 5))
    f1, f2, idv = voronoi(x, y, .55, 4)
    cliff += wall * (1 - smooth(.55, 1, wall)) * (idv - .5) * 1.4
    # flagstones on the lane, a broken ford through the river
    on_lane = 1 - smooth(2.2, 3.4, lane + (fbm(x * .9, y * .9, 3, 31) - .5) * 1.6)
    s1, s2, sid = voronoi(x, y, .95, 12)
    edge = smooth(.03, .16, s2 - s1)
    keep = (sid > .16) * 1.0
    stone = on_lane * keep * edge
    slab = stone * (.13 + .10 * sid)
    in_river = 1 - smooth(4.2, 6.6, river)
    slab += stone * in_river * (sid > .36) * (.93 + .20 * sid)
    # pebbles in the shallows
    p1, p2, pid = voronoi(x, y, 1.35, 40)
    pebble = smooth(.02, .3, p2 - p1) * (1 - smooth(4.5, 7.5, river)) * (1 - stone) * (.03 + .17 * pid ** 2)
    z = base + cliff + slab + pebble
    return z, stone * 1.0, wall, river, lane, sid


N = A.grid
SPAN = 46.0
xs = np.linspace(-SPAN, SPAN, N)
# denser in the middle, where the camera is close
xs = np.sign(xs) * (np.abs(xs) / SPAN) ** 1.45 * SPAN
X, Y = np.meshgrid(xs, xs)
Z, STONE, WALL, RIV, LANE, SID = ground(X, Y)


def grid_mesh(name, X, Y, Z):
    n = X.shape[0]
    me = bpy.data.meshes.new(name)
    v = np.stack([X, Y, Z], -1).reshape(-1, 3).astype(np.float32)
    i = np.arange(n * n).reshape(n, n)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.ravel())
    me.loops.add(q.size)
    me.loops.foreach_set("vertex_index", q.ravel().astype(np.int32))
    me.polygons.add(len(q))
    me.polygons.foreach_set("loop_start", np.arange(0, q.size, 4, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set("use_smooth", np.ones(len(q), dtype=bool))
    return me


def nodes(mat):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    return nt, nt.nodes, nt.links


def principled(name, color, rough=.6, metal=0.0, **kw):
    m = bpy.data.materials.new(name)
    nt, n, l = nodes(m)
    o = n.new("ShaderNodeOutputMaterial")
    p = n.new("ShaderNodeBsdfPrincipled")
    p.inputs["Base Color"].default_value = color
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    for k, v in kw.items():
        p.inputs[k.replace("_", " ")].default_value = v
    l.new(p.outputs[0], o.inputs[0])
    return m, nt, p


me = grid_mesh("ground", X, Y, Z)
for name, data in (("stone", STONE), ("wall", WALL), ("wet", 1 - smooth(-.05, .30, Z)), ("sid", SID),
                   ("moss", fbm(X * .7, Y * .7, 4, 77))):
    at = me.attributes.new(name, "FLOAT", "POINT")
    at.data.foreach_set("value", data.ravel().astype(np.float32))
gob = bpy.data.objects.new("ground", me)
col.objects.link(gob)

gm = bpy.data.materials.new("ground")
nt, n, l = nodes(gm)
out = n.new("ShaderNodeOutputMaterial")
bs = n.new("ShaderNodeBsdfPrincipled")


def attr(name):
    a = n.new("ShaderNodeAttribute")
    a.attribute_name = name
    return a.outputs["Fac"]


def mix(fac, a, b):
    m = n.new("ShaderNodeMix")
    m.data_type = "RGBA"
    for s, v in ((0, fac), (6, a), (7, b)):
        if hasattr(v, "links"):
            l.new(v, m.inputs[s])
        else:
            m.inputs[s].default_value = v
    return m.outputs[2]


def math_node(op, a, b=0.0, c=0.0):
    m = n.new("ShaderNodeMath")
    m.operation = op
    for i, v in enumerate((a, b, c)):
        if hasattr(v, "links"):
            l.new(v, m.inputs[i])
        else:
            m.inputs[i].default_value = v
    return m.outputs[0]


def ramp(fac, stops):
    r = n.new("ShaderNodeValToRGB")
    e = r.color_ramp.elements
    while len(e) < len(stops):
        e.new(.5)
    for i, (p, c) in enumerate(stops):
        e[i].position = p
        e[i].color = c
    l.new(fac, r.inputs[0])
    return r.outputs[0]


tc = n.new("ShaderNodeNewGeometry")
noi = n.new("ShaderNodeTexNoise")
noi.inputs["Scale"].default_value = 3.2
noi.inputs["Detail"].default_value = 9
noi.inputs["Roughness"].default_value = .68
l.new(tc.outputs["Position"], noi.inputs["Vector"])
earth = ramp(noi.outputs[0], [(.3, srgb("#2b241b")), (.62, srgb("#5b4a33"))])
grass = ramp(noi.outputs[0], [(.3, srgb("#1c2f22")), (.68, srgb("#47603a"))])
rock = ramp(noi.outputs[0], [(.28, srgb("#3a3f42")), (.7, srgb("#8d8a80"))])
sep = n.new("ShaderNodeSeparateXYZ")
l.new(tc.outputs["Normal"], sep.inputs[0])
flat = math_node("SMOOTHSTEP" if False else "MULTIPLY", 1.0, sep.outputs[2])
up = ramp(sep.outputs[2], [(.62, (0, 0, 0, 1)), (.86, (1, 1, 1, 1))])
mossy = math_node("GREATER_THAN", attr("moss"), .43)
soil = mix(math_node("MULTIPLY", up, math_node("MULTIPLY_ADD", attr("moss"), 1.6, -.25)), earth, grass)
cliffc = mix(attr("wall"), soil, mix(up, rock, grass))
stonec = mix(attr("sid"), mix(.5, rock, srgb("#6d675c")), mix(.45, rock, srgb("#a59a85")))
c = mix(attr("stone"), cliffc, stonec)
wetc = mix(attr("wet"), c, mix(.62, c, srgb("#123c50")))
l.new(wetc, bs.inputs["Base Color"])
rg = math_node("MULTIPLY_ADD", attr("wet"), -.55, .82)
l.new(rg, bs.inputs["Roughness"])
bmp = n.new("ShaderNodeBump")
bmp.inputs["Strength"].default_value = .55
bmp.inputs["Distance"].default_value = .06
l.new(noi.outputs[0], bmp.inputs["Height"])
l.new(bmp.outputs[0], bs.inputs["Normal"])
l.new(bs.outputs[0], out.inputs[0])
me.materials.append(gm)

# ---------------------------------------------------------------- water

wm = bpy.data.meshes.new("water")
wm.from_pydata([(-220, -60, 0), (220, -60, 0), (220, 220, 0), (-220, 220, 0)], [], [(0, 1, 2, 3)])
wob = bpy.data.objects.new("water", wm)
col.objects.link(wob)
m = bpy.data.materials.new("water")
nt, n, l = nodes(m)
out = n.new("ShaderNodeOutputMaterial")
g = n.new("ShaderNodeBsdfPrincipled")
g.inputs["Base Color"].default_value = srgb("#62b9cc")
g.inputs["Roughness"].default_value = .045
g.inputs["IOR"].default_value = 1.33
g.inputs["Transmission Weight"].default_value = 1.0
tr = n.new("ShaderNodeBsdfTransparent")
tr.inputs[0].default_value = srgb("#8fd0c6")
lp = n.new("ShaderNodeLightPath")
mx = n.new("ShaderNodeMixShader")
l.new(lp.outputs["Is Shadow Ray"], mx.inputs[0])
l.new(g.outputs[0], mx.inputs[1])
l.new(tr.outputs[0], mx.inputs[2])
l.new(mx.outputs[0], out.inputs[0])
va = n.new("ShaderNodeVolumeAbsorption")
va.inputs["Color"].default_value = srgb("#2aa6a0")
va.inputs["Density"].default_value = .9
geo = n.new("ShaderNodeNewGeometry")
mp = n.new("ShaderNodeMapping")
l.new(geo.outputs["Position"], mp.inputs["Vector"])
mp.inputs["Rotation"].default_value = (0, 0, math.radians(45))
mp.inputs["Scale"].default_value = (.55, 1.5, 1)
WATER_MAP = mp
w1 = n.new("ShaderNodeTexNoise")
w1.noise_dimensions = "4D"
w1.inputs["Scale"].default_value = 1.6
w1.inputs["Detail"].default_value = 4
WATER_NOISE = w1
l.new(mp.outputs[0], w1.inputs["Vector"])
b = n.new("ShaderNodeBump")
b.inputs["Strength"].default_value = .16
b.inputs["Distance"].default_value = .16
l.new(w1.outputs[0], b.inputs["Height"])
l.new(b.outputs[0], g.inputs["Normal"])
wm.materials.append(m)

# ---------------------------------------------------------------- the mark, as an object

UNIT = 7.6 / 256  # the spike is 7.6 m tall
root = bpy.data.objects.new("mark", None)
col.objects.link(root)
MARK_Z = 4.55


def P(x, y, d=0.0):
    """A point of the logo (256 box, y down) as x, depth, z."""
    return ((x - 128) * UNIT, d * UNIT, (128 - y) * UNIT)


def solid(name, verts, faces, mat, bevel=0.0, seg=2):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    ob.parent = root
    me.materials.append(mat)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if bevel:
        b = ob.modifiers.new("b", "BEVEL")
        b.width = bevel
        b.segments = seg
        b.limit_method = "ANGLE"
        b.angle_limit = math.radians(12)
        b.harden_normals = False
    return ob


crystal = bpy.data.materials.new("crystal")
nt, n, l = nodes(crystal)
out = n.new("ShaderNodeOutputMaterial")
g = n.new("ShaderNodeBsdfPrincipled")
g.inputs["Base Color"].default_value = srgb("#5fe9dc")
g.inputs["Roughness"].default_value = .03
g.inputs["IOR"].default_value = 1.62
g.inputs["Transmission Weight"].default_value = 1.0
g.inputs["Emission Color"].default_value = srgb("#19d3c5")
g.inputs["Emission Strength"].default_value = .16 if not A.night else .5
va = n.new("ShaderNodeVolumeAbsorption")
va.inputs["Color"].default_value = srgb("#27c9bd")
va.inputs["Density"].default_value = 1.15
l.new(g.outputs[0], out.inputs[0])
l.new(va.outputs[0], out.inputs[1])

core = bpy.data.materials.new("core")
nt, n, l = nodes(core)
out = n.new("ShaderNodeOutputMaterial")
e = n.new("ShaderNodeEmission")
e.inputs[0].default_value = srgb("#35e8d8")
e.inputs[1].default_value = 4.2 if not A.night else 9
l.new(e.outputs[0], out.inputs[0])
CORE = e

gold, nt, p = principled("gold", srgb("#ffc65c"), .21, 1.0)
n, l = nt.nodes, nt.links
no = n.new("ShaderNodeTexNoise")
no.inputs["Scale"].default_value = 5
no.inputs["Detail"].default_value = 8
tcg = n.new("ShaderNodeTexCoord")
l.new(tcg.outputs["Object"], no.inputs["Vector"])
rr = n.new("ShaderNodeMapRange")
rr.inputs[3].default_value = .16
rr.inputs[4].default_value = .34
l.new(no.outputs[0], rr.inputs[0])
l.new(rr.outputs[0], p.inputs["Roughness"])
bp = n.new("ShaderNodeBump")
bp.inputs["Strength"].default_value = .12
bp.inputs["Distance"].default_value = .03
l.new(no.outputs[0], bp.inputs["Height"])
l.new(bp.outputs[0], p.inputs["Normal"])

# spike: eight sides, waist where the logo has it
D = 27
waist = []
for k in range(8):
    a = math.radians(45 * k)
    r = 27 if k % 2 == 0 else 21.5
    yy = 107.5 if k % 2 == 0 else 126.8
    waist.append(P(128 + r * math.cos(a), yy, r * math.sin(a)))
v = [P(128, 0), P(128, 256)] + waist
f = []
for k in range(8):
    a, b_ = 2 + k, 2 + (k + 1) % 8
    f += [(0, a, b_), (1, b_, a)]
solid("spike", v, f, crystal, .018, 2)
s = .22
v2 = [tuple(c * (s if i != 2 else .74) for i, c in enumerate(p_)) for p_ in v]
solid("spike-core", v2, f, core)


# the gold square, two halves, each a ridge with two slopes per face
def half(name, side):
    def q(x, y, d=0):
        return P(x if side < 0 else 256 - x, y, d)
    dp = 11.5
    O = [(114.1, 20.44), (6.54, 128), (115.99, 237.45)]
    M = [(105.57, 54.43), (32, 128), (110.33, 206.33)]
    I = [(97.03, 88.43), (57.46, 128), (104.67, 175.21)]
    # keep clear of the spike
    vs, fs = [], []
    for ring, d in ((O, 0), (M, -dp), (I, 0), (M, dp)):
        for (x, y) in ring:
            vs.append(q(x, y, d))
    for r in range(4):
        r2 = (r + 1) % 4
        for s_ in range(2):
            fs.append((r * 3 + s_, r * 3 + s_ + 1, r2 * 3 + s_ + 1, r2 * 3 + s_))
    fs.append((0, 3, 6, 9))
    fs.append((2, 5, 8, 11))
    return solid(name, vs, fs, gold, .022, 3)


half("gold-left", -1)
half("gold-right", 1)

lamp = bpy.data.lights.new("spike-light", "POINT")
lamp.color = srgb("#46ffe6")[:3]
lamp.energy = 520 if not A.night else 2200
lamp.shadow_soft_size = .5
lo = bpy.data.objects.new("spike-light", lamp)
lo.location = (0, 0, 1.15)
col.objects.link(lo)

# ---------------------------------------------------------------- growing things

lib = bpy.data.collections.new("lib")


def leaf_material(name, a, b):
    m = bpy.data.materials.new(name)
    nt, n, l = nodes(m)
    out = n.new("ShaderNodeOutputMaterial")
    oi = n.new("ShaderNodeObjectInfo")
    gi = n.new("ShaderNodeNewGeometry")
    mxr = n.new("ShaderNodeMix")
    mxr.data_type = "RGBA"
    mxr.inputs[6].default_value = a
    mxr.inputs[7].default_value = b
    ad = n.new("ShaderNodeMath")
    ad.operation = "MULTIPLY_ADD"
    ad.inputs[1].default_value = .55
    l.new(oi.outputs["Random"], ad.inputs[0])
    mu = n.new("ShaderNodeMath")
    mu.operation = "MULTIPLY"
    mu.inputs[1].default_value = .45
    l.new(gi.outputs["Random Per Island"], mu.inputs[0])
    l.new(mu.outputs[0], ad.inputs[2])
    l.new(ad.outputs[0], mxr.inputs[0])
    p = n.new("ShaderNodeBsdfPrincipled")
    p.inputs["Roughness"].default_value = .55
    l.new(mxr.outputs[2], p.inputs["Base Color"])
    t = n.new("ShaderNodeBsdfTranslucent")
    l.new(mxr.outputs[2], t.inputs[0])
    ms = n.new("ShaderNodeMixShader")
    ms.inputs[0].default_value = .38
    l.new(p.outputs[0], ms.inputs[1])
    l.new(t.outputs[0], ms.inputs[2])
    l.new(ms.outputs[0], out.inputs[0])
    return m


bark, _, _ = principled("bark", srgb("#3b2c20"), .9)
LEAF = [leaf_material("leaf-a", srgb("#1f4a37"), srgb("#5f8f45")),
        leaf_material("leaf-b", srgb("#1c4644"), srgb("#3f8a72")),
        leaf_material("leaf-c", srgb("#7a4a1c"), srgb("#d99a3a"))]


def tree(i, leafmat):
    r = np.random.default_rng(100 + i)
    verts, faces, mats = [], [], []
    # trunk
    h = 2.6 + r.random() * 1.2
    seg = 7
    lean = (r.random(2) - .5) * .7
    for k in range(6):
        t = k / 5
        rad = .26 * (1 - .65 * t) + (.16 if k == 0 else 0)
        for s_ in range(seg):
            a = 2 * math.pi * s_ / seg
            verts.append((lean[0] * t * t + rad * math.cos(a), lean[1] * t * t + rad * math.sin(a), h * t - .3))
    for k in range(5):
        for s_ in range(seg):
            a, b_ = k * seg + s_, k * seg + (s_ + 1) % seg
            faces.append((a, b_, b_ + seg, a + seg))
            mats.append(0)
    # crowns: clumps, each a shell of leaves
    clumps = [(lean[0], lean[1], h + .5, 1.35 + .3 * r.random())]
    for k in range(6 + r.integers(3)):
        a = 2 * math.pi * k / 7 + r.random()
        d = .9 + .8 * r.random()
        clumps.append((lean[0] + d * math.cos(a), lean[1] + d * math.sin(a), h - .3 + r.random() * 1.1, .75 + .5 * r.random()))
    for (cx, cy, cz, cr) in clumps:
        cnt = int(2100 * cr * cr)
        u = r.normal(size=(cnt, 3))
        u /= np.linalg.norm(u, axis=1)[:, None]
        rad = cr * (.78 + .3 * r.random(cnt))
        pos = u * rad[:, None] * np.array([1, 1, .74]) + np.array([cx, cy, cz])
        for q_ in range(cnt):
            nrm = u[q_] + r.normal(size=3) * .45
            nrm /= np.linalg.norm(nrm)
            t1 = np.cross(nrm, [0.1, 0.3, 1.0])
            t1 /= np.linalg.norm(t1) + 1e-6
            t2 = np.cross(nrm, t1)
            ang = r.random() * 6.28
            d1 = math.cos(ang) * t1 + math.sin(ang) * t2
            d2 = np.cross(nrm, d1)
            sz = .072 + .055 * r.random()
            b0 = len(verts)
            c_ = pos[q_]
            verts += [tuple(c_ - d1 * sz), tuple(c_ + d2 * sz * .5 + nrm * .02), tuple(c_ + d1 * sz), tuple(c_ - d2 * sz * .5 + nrm * .02)]
            faces.append((b0, b0 + 1, b0 + 2, b0 + 3))
            mats.append(1)
    me = bpy.data.meshes.new(f"tree{i}")
    me.from_pydata(verts, [], faces)
    me.materials.append(bark)
    me.materials.append(leafmat)
    me.polygons.foreach_set("material_index", mats)
    me.update()
    return me


TREES = [tree(0, LEAF[0]), tree(1, LEAF[0]), tree(2, LEAF[1]), tree(3, LEAF[1]), tree(4, LEAF[2])]


def tuft(i, mat, blades=26, hgt=.42):
    r = np.random.default_rng(200 + i)
    v, f = [], []
    for _ in range(blades):
        a, d = r.random() * 6.28, .16 * math.sqrt(r.random())
        x, y = d * math.cos(a), d * math.sin(a)
        b_ = r.random() * 6.28
        lean = .1 + .2 * r.random()
        hh = hgt * (.5 + .7 * r.random())
        w = .012 + .010 * r.random()
        px, py = -math.sin(b_) * w, math.cos(b_) * w
        k = len(v)
        v += [(x - px, y - py, -.05), (x + px, y + py, -.05),
              (x + math.cos(b_) * lean * .4 + px * .7, y + math.sin(b_) * lean * .4 + py * .7, hh * .6),
              (x + math.cos(b_) * lean * .4 - px * .7, y + math.sin(b_) * lean * .4 - py * .7, hh * .6),
              (x + math.cos(b_) * lean, y + math.sin(b_) * lean, hh)]
        f += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 4)]
    me = bpy.data.meshes.new(f"tuft{i}")
    me.from_pydata(v, [], f)
    me.materials.append(mat)
    return me


GRASS = [tuft(0, leaf_material("grass-a", srgb("#2c4f2c"), srgb("#83964a"))),
         tuft(1, leaf_material("grass-b", srgb("#244a3a"), srgb("#5d8c55"))),
         tuft(2, leaf_material("reed", srgb("#4a5a2c"), srgb("#b39a4e")), 18, 1.0)]

rockmat, nt, p = principled("rock", srgb("#6f6f69"), .78)
n, l = nt.nodes, nt.links
rn = n.new("ShaderNodeTexNoise")
rn.inputs["Scale"].default_value = 4
rn.inputs["Detail"].default_value = 10
rg_ = n.new("ShaderNodeValToRGB")
rg_.color_ramp.elements[0].position = .3
rg_.color_ramp.elements[0].color = srgb("#34393b")
rg_.color_ramp.elements[1].position = .7
rg_.color_ramp.elements[1].color = srgb("#97928a")
l.new(rn.outputs[0], rg_.inputs[0])
l.new(rg_.outputs[0], p.inputs["Base Color"])
rb = n.new("ShaderNodeBump")
rb.inputs["Distance"].default_value = .08
l.new(rn.outputs[0], rb.inputs["Height"])
l.new(rb.outputs[0], p.inputs["Normal"])


def rock_mesh(i):
    import bmesh
    r = np.random.default_rng(300 + i)
    bm = bmesh.new()
    pts = r.normal(size=(16, 3))
    pts /= np.linalg.norm(pts, axis=1)[:, None]
    pts *= (.75 + .35 * r.random(16))[:, None] * np.array([1, .8, .62])
    for q_ in pts:
        bm.verts.new(q_)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.05, segments=2, affect="EDGES")
    me = bpy.data.meshes.new(f"rock{i}")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(rockmat)
    return me


ROCKS = [rock_mesh(i) for i in range(5)]


def place(me, x, y, z, s, rz, tilt=0.0):
    ob = bpy.data.objects.new(me.name, me)
    ob.location = (x, y, z)
    ob.rotation_euler = (tilt * (random.random() - .5), tilt * (random.random() - .5), rz)
    ob.scale = (s, s, s * (.9 + .25 * random.random()))
    col.objects.link(ob)
    return ob


def at(x, y):
    r_ = ground(np.array([x]), np.array([y]))
    return [float(np.ravel(q_)[0]) for q_ in r_]


# trees: only on the high ground, never between the camera and the mark
put = []
tries = 0
while len(put) < 210 and tries < 9000:
    tries += 1
    x, y = rng.uniform(-44, 44), rng.uniform(-30, 44)
    z, st, wall, riv, lane, sid = at(x, y)
    if wall < .93 or any((x - a) ** 2 + (y - b_) ** 2 < 5.5 for a, b_ in put):
        continue
    if y < -4 and abs(x) < 6.5 + (-y) * .55:
        continue
    put.append((x, y))
    warm = rng.random() < .13
    place(TREES[4] if warm else TREES[rng.integers(4)], x, y, z - .1, rng.uniform(.85, 1.55), rng.uniform(0, 6.28), .16)

# grass and reeds
gx = rng.uniform(-26, 26, 60000)
gy = rng.uniform(-19, 26, 60000)
gz, gst, gwall, griv, glane, gsid = ground(gx, gy)
dist = np.hypot(gx, gy + 8)
ok = (gz > .12) & (gst < .1) & (rng.random(60000) < np.clip(1.25 - dist / 34, .12, 1) * (.25 + .75 * smooth(.40, .56, fbm(gx * .7, gy * .7, 4, 77))))
idx = np.nonzero(ok)[0][:17000]
for k in idx:
    near = gz[k] < .42 and rng.random() < .10
    place(GRASS[2] if near else GRASS[int(rng.integers(2))], gx[k], gy[k], gz[k], rng.uniform(.6, 1.15), rng.uniform(0, 6.28), .3)

# rocks along the water
cnt = 0
while cnt < 330:
    x, y = rng.uniform(-30, 30), rng.uniform(-18, 32)
    z, st, wall, riv, lane, sid = at(x, y)
    if riv > 9.5 or st > .3 or math.hypot(x, y) < 2.2:
        continue
    if y < -9 and abs(x) < 3.2:
        continue
    s_ = .12 + .55 * rng.random() ** 3 + (.55 if riv > 5 and rng.random() < .12 else 0)
    place(ROCKS[rng.integers(5)], x, y, z + s_ * .12, s_, rng.uniform(0, 6.28), .8)
    cnt += 1

# ---------------------------------------------------------------- two waves of carved pieces, meeting

stone_w, _, _ = principled("carved", srgb("#c9c0ac"), .62)


def piece_mesh():
    prof = [(0, 0), (.34, 0), (.36, .05), (.30, .12), (.20, .2), (.17, .42), (.24, .5), (.24, .55), (.12, .58)]
    seg = 24
    v, f = [], []
    for (r_, z_) in prof[1:]:
        for s_ in range(seg):
            a = 6.28319 * s_ / seg
            v.append((r_ * math.cos(a), r_ * math.sin(a), z_))
    for k in range(len(prof) - 2):
        for s_ in range(seg):
            a, b_ = k * seg + s_, k * seg + (s_ + 1) % seg
            f.append((a, b_, b_ + seg, a + seg))
    f.append(tuple(range((len(prof) - 2) * seg, (len(prof) - 1) * seg)))
    me = bpy.data.meshes.new("piece")
    me.from_pydata(v, [], f)
    me.materials.append(stone_w)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return me


def gem_mesh(name, color, power):
    m = bpy.data.materials.new(name)
    nt, n, l = nodes(m)
    out = n.new("ShaderNodeOutputMaterial")
    e = n.new("ShaderNodeEmission")
    e.inputs[0].default_value = color
    e.inputs[1].default_value = power
    l.new(e.outputs[0], out.inputs[0])
    v = [(0, 0, .30), (0, 0, -.18), (.15, 0, 0), (0, .15, 0), (-.15, 0, 0), (0, -.15, 0)]
    f = [(0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 2), (1, 3, 2), (1, 4, 3), (1, 5, 4), (1, 2, 5)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.materials.append(m)
    return me


PIECE = piece_mesh()
BLUE = gem_mesh("gem-blue", srgb("#0a55ff"), 2.3)
RED = gem_mesh("gem-red", srgb("#ff1a0a"), 1.9)
WAVES = []
for sign, gem, rgb in ((-1, BLUE, "#3f9cff"), (1, RED, "#ff4a3d")):
    for k in range(6):
        along = 6.9 + (k // 3) * 2.1 + rng.uniform(-.25, .25)
        side = (k % 3 - 1) * 1.25 + rng.uniform(-.2, .2)
        # the lane runs along (1, 1); its middle line is crooked, so follow it
        x = sign * along * R2 + side * R2
        y = sign * along * R2 - side * R2
        for _ in range(8):
            off = (x - y) * R2 + 1.1 * math.sin((x + y) * R2 * .13 + 1.0)
            x -= (off - side) * R2 * .5
            y += (off - side) * R2 * .5
        z = at(x, y)[0]
        big = 1.45 if k == 4 else 1.05
        a = place(PIECE, x, y, z - .02, big, 0)
        a.scale = (big,) * 3
        gm_ = place(gem, x, y, z + .86 * big, big, .5)
        gm_.scale = (big,) * 3
        WAVES.append((gm_, z + .86 * big, rng.random() * 6.28))
        ld = bpy.data.lights.new("gem", "POINT")
        ld.color = srgb(rgb)[:3]
        ld.energy = 34 * big
        ld.shadow_soft_size = .15
        lob = bpy.data.objects.new("gem", ld)
        lob.location = (x, y, z + 1.0 * big)
        col.objects.link(lob)

# ---------------------------------------------------------------- air and light

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
nt = world.node_tree
n, l = nt.nodes, nt.links
n.clear()
wo = n.new("ShaderNodeOutputWorld")
bg = n.new("ShaderNodeBackground")
geo = n.new("ShaderNodeTexCoord")
sx = n.new("ShaderNodeSeparateXYZ")
l.new(geo.outputs["Generated"], sx.inputs[0])
cr = n.new("ShaderNodeValToRGB")
e = cr.color_ramp.elements
if A.night:
    stops = [(0.0, "#0b2230"), (.50, "#11394a"), (.56, "#0c2a3c"), (.72, "#071826"), (1.0, "#040d17")]
else:
    stops = [(0.0, "#1d3b41"), (.497, "#ffc46a"), (.518, "#f0a34e"), (.553, "#b5714a"), (.60, "#5b5a5c"), (.66, "#24505a"), (.78, "#123c49"), (1.0, "#0a2733")]
while len(e) < len(stops):
    e.new(.5)
for i, (p_, c_) in enumerate(stops):
    e[i].position = p_
    e[i].color = srgb(c_)
mr = n.new("ShaderNodeMapRange")
mr.inputs[1].default_value = -1
mr.inputs[2].default_value = 1
l.new(sx.outputs[2], mr.inputs[0])
# clouds: long, thin, lit from below
cm = n.new("ShaderNodeMapping")
cm.inputs["Scale"].default_value = (1.1, 1.1, 7.5)
l.new(geo.outputs["Generated"], cm.inputs[0])
cn = n.new("ShaderNodeTexNoise")
cn.inputs["Scale"].default_value = 2.1
cn.inputs["Detail"].default_value = 8
cn.inputs["Roughness"].default_value = .58
l.new(cm.outputs[0], cn.inputs[0])
ad = n.new("ShaderNodeMath")
ad.operation = "MULTIPLY_ADD"
ad.inputs[1].default_value = .07
sb = n.new("ShaderNodeMath")
sb.operation = "SUBTRACT"
sb.inputs[1].default_value = .5
l.new(cn.outputs[0], sb.inputs[0])
l.new(sb.outputs[0], ad.inputs[0])
l.new(mr.outputs[0], ad.inputs[2])
l.new(ad.outputs[0], cr.inputs[0])
l.new(cr.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = .85 if not A.night else .5
l.new(bg.outputs[0], wo.inputs[0])

sun = bpy.data.lights.new("sun", "SUN")
sun.energy = 5.2 if not A.night else .55
sun.color = srgb("#ffc27a")[:3] if not A.night else srgb("#8fc7ff")[:3]
sun.angle = math.radians(5)
so = bpy.data.objects.new("sun", sun)
so.rotation_euler = Vector((.5, -.9, -.6)).to_track_quat("-Z", "Y").to_euler()
# low, from behind the mark and to the right: gold rims, long shadows towards the camera
col.objects.link(so)

fill = bpy.data.lights.new("fill", "AREA")
fill.energy = 1500 if not A.night else 350
fill.size = 16
fill.color = srgb("#9fd8ea")[:3]
fo = bpy.data.objects.new("fill", fill)
fo.location = (-9, -20, 13)
fo.rotation_euler = (Vector((0, 0, 3)) - fo.location).to_track_quat("-Z", "Y").to_euler()
fo.visible_glossy = False
col.objects.link(fo)

# a warm card behind the camera, so the gold has something to mirror
card = bpy.data.lights.new("card", "AREA")
card.energy = 2300 if not A.night else 260
card.shape = "RECTANGLE"
card.size = 5
card.size_y = 14
card.color = srgb("#ffe0a8")[:3]
co = bpy.data.objects.new("card", card)
co.location = (-7, -15, 9)
co.rotation_euler = (Vector((0, 0, 4)) - co.location).to_track_quat("-Z", "Y").to_euler()
col.objects.link(co)

gold_only = bpy.data.collections.new("gold-only")
for ob_ in col.objects:
    if ob_.name.startswith("gold"):
        gold_only.objects.link(ob_)
SOFT = []
for name, loc, sx_, sy_, en, c_ in (("soft-front", (-5, -15, 8.5), 13, 9, 1500, "#ffe2b0"), ("soft-low", (6, -13, .5), 12, 4, 420, "#ffb765"),
                                    ("soft-top", (1, -3, 17), 12, 8, 900, "#fff0d2")):
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = "RECTANGLE"
    ld.size, ld.size_y = sx_, sy_
    ld.energy = en if not A.night else en * .42
    ld.color = srgb(c_)[:3]
    lob = bpy.data.objects.new(name, ld)
    lob.location = loc
    lob.rotation_euler = (Vector((0, 0, MARK_Z)) - lob.location).to_track_quat("-Z", "Y").to_euler()
    lob.visible_camera = False
    lob.light_linking.receiver_collection = gold_only
    col.objects.link(lob)
# and the crystal's own light stays off the gold's face, or it turns green
not_gold = bpy.data.collections.new("not-gold")
for ob_ in list(col.objects):
    if ob_.type == "MESH" and not ob_.name.startswith("gold"):
        not_gold.objects.link(ob_)

fog = bpy.data.meshes.new("fog")
x0, x1, y0, y1, z0, z1 = -60, 60, -9, 64, .02, 12
fog.from_pydata([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [],
                [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
fgo = bpy.data.objects.new("fog", fog)
col.objects.link(fgo)
fm = bpy.data.materials.new("fog")
nt, n, l = nodes(fm)
out = n.new("ShaderNodeOutputMaterial")
vs = n.new("ShaderNodeVolumeScatter")
vs.inputs["Color"].default_value = srgb("#f5e6cf") if not A.night else srgb("#bfe6ee")
vs.inputs["Density"].default_value = .012
vs.inputs["Anisotropy"].default_value = .45
fg = n.new("ShaderNodeNewGeometry")
fz = n.new("ShaderNodeSeparateXYZ")
l.new(fg.outputs["Position"], fz.inputs[0])
fe = n.new("ShaderNodeMath")
fe.operation = "MULTIPLY"
fe.inputs[1].default_value = -.62
l.new(fz.outputs[2], fe.inputs[0])
fx = n.new("ShaderNodeMath")
fx.operation = "EXPONENT"
l.new(fe.outputs[0], fx.inputs[0])
fnz = n.new("ShaderNodeTexNoise")
fnz.inputs["Scale"].default_value = .11
l.new(fg.outputs["Position"], fnz.inputs[0])
fm2 = n.new("ShaderNodeMath")
fm2.operation = "MULTIPLY"
l.new(fx.outputs[0], fm2.inputs[0])
l.new(fnz.outputs[0], fm2.inputs[1])
fden = n.new("ShaderNodeMath")
fden.operation = "MULTIPLY"
l.new(fm2.outputs[0], fden.inputs[0])
l.new(fden.outputs[0], vs.inputs["Density"])
l.new(vs.outputs[0], out.inputs["Volume"])
fog.materials.append(fm)
not_gold.objects.link(fgo)
lo.light_linking.receiver_collection = not_gold
FOG = fden

# far hills, two layers, already half lost in the haze
for k, (dist_h, hgt, c_) in enumerate(((72, 15, "#3a4a49"), (112, 27, "#6d5a4c"))):
    m_ = 360
    ang = np.linspace(-1.25, 1.25, m_)
    hx, hy = np.sin(ang) * dist_h, np.cos(ang) * dist_h
    top = hgt * (.25 + 1.0 * fbm(ang * 5 + 3 * k, ang * 0 + 9 * k, 6, 60 + k)) * (.55 + .45 * np.abs(np.sin(ang * 1.7 + .9 * k + .5)))
    vv = [(hx[i], hy[i], -1.0) for i in range(m_)] + [(hx[i], hy[i], top[i]) for i in range(m_)]
    ff = [(i, i + 1, m_ + i + 1, m_ + i) for i in range(m_ - 1)]
    hm = bpy.data.meshes.new("hills")
    hm.from_pydata(vv, [], ff)
    hmat = bpy.data.materials.new("hills")
    nt, n, l = nodes(hmat)
    o_ = n.new("ShaderNodeOutputMaterial")
    e_h = n.new("ShaderNodeEmission")
    e_h.inputs[0].default_value = srgb(c_ if not A.night else ("#0a2029", "#0f2c38")[k])
    e_h.inputs[1].default_value = .55
    l.new(e_h.outputs[0], o_.inputs[0])
    hm.materials.append(hmat)
    col.objects.link(bpy.data.objects.new("hills", hm))

# ---------------------------------------------------------------- camera

cam = bpy.data.cameras.new("cam")
cob = bpy.data.objects.new("cam", cam)
col.objects.link(cob)
scene.camera = cob
W, H = (int(q_) for q_ in A.size.split("x"))
cam.sensor_fit = "VERTICAL"
cam.sensor_height = 24


def ease(t):
    return t * t * t * (t * (6 * t - 15) + 10)


def pose(t, clock):
    """t: how far the camera has climbed. clock: 0..1 of the idle loop."""
    e_ = ease(t)
    if A.tall:
        el = math.radians(3.2 + (56 - 3.2) * e_)
        dist_ = 16.6 + 9.4 * e_
        look = Vector((0, 1.0 * e_, 5.9 * (1 - e_) + .2 * e_))
        cam.lens = 18.5
    else:
        el = math.radians(4.0 + (56 - 4.0) * e_)
        dist_ = 16.2 + 11.3 * e_
        look = Vector((0, 1.0 * e_, 4.35 * (1 - e_) + .2 * e_))
        cam.lens = 29
    az = math.radians(-9 * math.sin(math.pi * e_))
    cob.location = look + Vector((dist_ * math.cos(el) * math.sin(az), -dist_ * math.cos(el) * math.cos(az), dist_ * math.sin(el)))
    if cob.location.z < .75:
        cob.location.z = .75
    cob.rotation_euler = (look - cob.location).to_track_quat("-Z", "Y").to_euler()
    a = 2 * math.pi * clock
    root.location = (0, 0, MARK_Z + .13 * math.sin(a))
    # the mark swings while idle; as the camera climbs it leans back to keep showing its face
    root.rotation_euler = Euler((math.radians(-30) * e_, 0, math.radians(-17 + 9 * math.sin(a) + 17 * e_)), "XYZ")
    for gm_, z_, ph in WAVES:
        gm_.location.z = z_ + .05 * math.sin(a + ph)
        gm_.rotation_euler.z = ph + 1.2 * math.sin(a + ph) * .3
    # water that comes back to where it started: walk a circle through the noise
    WATER_NOISE.inputs["W"].default_value = .35 * math.cos(a)
    WATER_MAP.inputs["Location"].default_value = (.22 * math.sin(a), .10 * math.cos(a), 0)
    if not A.night:
        so.rotation_euler = Vector((-.55 - .25 * e_, -1.0 + .25 * e_, -.34 - 1.0 * e_)).to_track_quat("-Z", "Y").to_euler()
        sun.energy = 5.6 - .6 * e_
        fill.energy = 1500 + 1500 * e_
        scene.view_settings.exposure = .1 + .55 * e_
    FOG.inputs[1].default_value = .036 * (1 - .8 * e_)


scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type != "CPU"
cy = scene.cycles
cy.device = "GPU"
cy.samples = A.samples
cy.use_adaptive_sampling = True
cy.adaptive_threshold = .02
cy.use_denoising = True
cy.denoiser = "OPENIMAGEDENOISE"
cy.max_bounces = 10
cy.transmission_bounces = 10
cy.transparent_max_bounces = 10
cy.volume_bounces = 0
cy.sample_clamp_indirect = 6
cy.caustics_reflective = False
cy.caustics_refractive = False
scene.render.use_persistent_data = True
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = .1 if not A.night else .45
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"

os.makedirs(os.path.dirname(os.path.abspath(A.out)) or ".", exist_ok=True)
if A.job == "still":
    pose(A.t, 0)
    scene.render.filepath = os.path.abspath(A.out)
    bpy.ops.render.render(write_still=True)
elif A.job in ("climb", "loop"):
    os.makedirs(A.out, exist_ok=True)
    end = A.frames if A.end < 0 else A.end
    for i in range(A.start, end):
        if A.job == "climb":
            pose(i / (A.frames - 1), (i / A.frames * .5) if False else 0)
        else:
            pose(0, i / A.frames)
        fp = os.path.join(os.path.abspath(A.out), f"{i:04d}.png")
        if os.path.exists(fp):
            continue
        scene.render.filepath = fp
        bpy.ops.render.render(write_still=True)
else:
    pose(0, 0)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A.out), compress=True)
print("DONE", A.job)
