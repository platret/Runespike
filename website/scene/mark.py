"""The Runespike mark as a real object: satin gold with polished edges and a cut teal crystal in a photo studio, on a transparent ground.

  blender --background --factory-startup --python-exit-code 1 --python scene/mark.py -- <job> <out> [options]

Jobs
  still   one PNG of the mark (--turn in degrees)
  turn    half a turn as PNGs; it looks the same from behind, so 60 pictures are a full circle
  shadow  the light and shadow each of those pictures throws on the paper, and the empty paper (16 bit)
  slab    the shadow of a flat panel, for the app's captures (--slab WIDTHxHEIGHT in metres)
  sheet   the mark's shadow alone, seen from above
  save    the .blend file

scene/pictures.py turns the results into the files the page loads.
"""
import argparse
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("job", choices=["still", "turn", "save", "shadow", "slab", "sheet"])
ap.add_argument("out")
ap.add_argument("--turn", type=float, default=-24)
ap.add_argument("--size", default="1200x1200")
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--slab", default="1x1")
ap.add_argument("--only", default="")
ap.add_argument("--frames", type=int, default=60)
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
UNIT = 1 / 100  # the logo's 256 box is 2.56 m tall


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1.0,)


def material(name, **inputs):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for k, v in inputs.items():
        p.inputs[k.replace("_", " ")].default_value = v
    return m, m.node_tree, p


root = bpy.data.objects.new("mark", None)
scene.collection.objects.link(root)
root.rotation_euler.z = math.radians(A.turn)


def P(x, y, d=0.0):
    """A point of the logo (256 box, y down) as x, depth, z."""
    return ((x - 128) * UNIT, d * UNIT, (128 - y) * UNIT)


# the gold: how far each face is domed along and across the bar, the depth of the brushing, the width of the chamfers
DOME_U, DOME_V, BRUSH, BEVEL = .22, 1.3, .06, .013
# the crystal: its colour through the body and at the surface, the polish on its edges, its second row of cuts (radius, y)
DENSITY, ABSORB, TINT, EDGE = 2.9, (.0, .90, .88, 1), (.80, .985, .975, 1), .005
CUTS = ((13.3, 60), (13.1, 184))


def solid(name, verts, faces, mats, bevel, marks=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in mats:
        me.materials.append(m)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for key, values in (marks or {}).items():  # one vector for each face
        layer = me.attributes.new(key, "FLOAT_VECTOR", "FACE")
        for i, v in enumerate(values):
            layer.data[i].vector = v
    ob = bpy.data.objects.new(name, me)
    ob.parent = root
    scene.collection.objects.link(ob)
    if bevel:
        me.shade_smooth()
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, 4, "ANGLE", math.radians(5)
        b.harden_normals, b.material = True, len(mats) - 1
    return ob


def wire(tree, kind, **inputs):
    """A node with its inputs set: a value, or another node's output."""
    n = tree.nodes.new(kind)
    for k, v in inputs.items():
        socket = n.inputs[int(k[1:]) if k[0] == "i" and k[1:].isdigit() else k.replace("_", " ")]
        if isinstance(v, bpy.types.NodeSocket):
            tree.links.new(v, socket)
        else:
            socket.default_value = v
    return n


def vector(tree, op, *args):
    n = wire(tree, "ShaderNodeVectorMath")
    n.operation = op
    for i, v in enumerate(args):
        socket = n.inputs["Scale"] if op == "SCALE" and i == 1 else n.inputs[i]
        if isinstance(v, bpy.types.NodeSocket):
            tree.links.new(v, socket)
        else:
            socket.default_value = v
    return n.outputs["Value"] if op == "DOT_PRODUCT" else n.outputs["Vector"]


def number(tree, op, *args):
    n = wire(tree, "ShaderNodeMath")
    n.operation = op
    for i, v in enumerate(args):
        if isinstance(v, bpy.types.NodeSocket):
            tree.links.new(v, n.inputs[i])
        else:
            n.inputs[i].default_value = v
    return n.outputs[0]


GOLD = srgb("#ecc67c")
# satin faces: brushed along each bar and very slightly domed, so every face carries a soft gradient
satin, st, sp = material("satin", Base_Color=GOLD, Metallic=1.0, Roughness=.24, Anisotropic=.6)


def mark_of(key):
    n = st.nodes.new("ShaderNodeAttribute")
    n.attribute_name = key
    return n.outputs["Vector"]


def to_world(v):
    n = wire(st, "ShaderNodeVectorTransform", Vector=v)
    n.vector_type, n.convert_from, n.convert_to = "VECTOR", "OBJECT", "WORLD"
    return n.outputs[0]


grain, across, centre = (mark_of(k) for k in ("grain", "across", "centre"))
place = vector(st, "SUBTRACT", wire(st, "ShaderNodeTexCoord").outputs["Object"], centre)
u, v = vector(st, "DOT_PRODUCT", place, grain), vector(st, "DOT_PRODUCT", place, across)
at = wire(st, "ShaderNodeCombineXYZ", X=number(st, "MULTIPLY", u, 1.6), Y=number(st, "MULTIPLY", v, 150.0), Z=vector(st, "DOT_PRODUCT", centre, (31.0, 17.0, 23.0)))
brush = wire(st, "ShaderNodeTexNoise", Vector=at.outputs[0], Scale=1.0, Detail=3.0, Roughness=.65)
hair = number(st, "SUBTRACT", brush.outputs[0], .5)
lean = number(st, "ADD", number(st, "MULTIPLY", v, DOME_V), number(st, "MULTIPLY", hair, BRUSH))
bend = vector(st, "ADD", vector(st, "SCALE", grain, number(st, "MULTIPLY", u, DOME_U)), vector(st, "SCALE", across, lean))
face_normal = wire(st, "ShaderNodeNewGeometry").outputs["Normal"]
st.links.new(vector(st, "NORMALIZE", vector(st, "ADD", face_normal, to_world(bend))), sp.inputs["Normal"])
st.links.new(to_world(across), sp.inputs["Tangent"])
st.links.new(number(st, "ADD", .24, number(st, "MULTIPLY", hair, .12)), sp.inputs["Roughness"])
# the chamfers are polished to a mirror
polish, _, _ = material("polish", Base_Color=srgb("#f6dc9c"), Metallic=1.0, Roughness=.07)

glass, nt, body = material("glass", Roughness=.0, IOR=1.52, Transmission_Weight=1.0, Base_Color=TINT)
absorb = nt.nodes.new("ShaderNodeVolumeAbsorption")
absorb.inputs["Color"].default_value = ABSORB
absorb.inputs["Density"].default_value = DENSITY
end = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
nt.links.new(absorb.outputs[0], end.inputs["Volume"])
# gold mirroring teal turns green: rays that bounce off the gold pass straight through the spike
path, clear, both, off = (nt.nodes.new(t) for t in ("ShaderNodeLightPath", "ShaderNodeBsdfTransparent", "ShaderNodeMixShader", "ShaderNodeMath"))
off.operation = "SUBTRACT"
off.use_clamp = True
nt.links.new(path.outputs["Is Glossy Ray"], off.inputs[0])
nt.links.new(path.outputs["Transmission Depth"], off.inputs[1])
passing = number(nt, "MAXIMUM", off.outputs[0], path.outputs["Is Shadow Ray"])
nt.links.new(passing, both.inputs[0])
nt.links.new(number(nt, "MULTIPLY", number(nt, "SUBTRACT", 1.0, passing), DENSITY), absorb.inputs["Density"])
nt.links.new(body.outputs[0], both.inputs[1])
nt.links.new(clear.outputs[0], both.inputs[2])
nt.links.new(both.outputs[0], end.inputs["Surface"])

# the spike: its waist where the logo has it, and a second row of cuts halfway to each point
points = [P(128, 0), P(128, 256)]
for k in range(8):
    a, r, y = math.radians(45 * k), (27 if k % 2 == 0 else 23), (107.5 if k % 2 == 0 else 126.8)
    points.append(P(128 + r * math.cos(a), y, r * math.sin(a)))
    a += math.radians(22.5)
    for r, y in CUTS:
        points.append(P(128 + r * math.cos(a), y, r * math.sin(a)))
bm = bmesh.new()
for p in points:
    bm.verts.new(p)
bmesh.ops.convex_hull(bm, input=bm.verts)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(.5), verts=bm.verts, edges=bm.edges)
bm.verts.index_update()
spike = solid("spike", [v.co[:] for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], [glass], 0)
bm.free()
# a hair of polish on the edges catches the light; the points stay sharp
weight = spike.data.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
ends = {v.index for v in spike.data.vertices if abs(v.co.z) > 1.27}
for e in spike.data.edges:
    weight.data[e.index].value = 0 if ends & set(e.vertices) else 1
fine = spike.modifiers.new("edges", "BEVEL")
fine.width, fine.segments, fine.limit_method = EDGE, 2, "WEIGHT"


def half(name, left):
    """One half of the gold square: a ridge with two slopes on each face."""
    depth = 13
    rings = (([(114.1, 20.44), (6.54, 128), (115.99, 237.45)], 0), ([(105.57, 54.43), (32, 128), (110.33, 206.33)], -depth),
             ([(97.03, 88.43), (57.46, 128), (104.67, 175.21)], 0), ([(105.57, 54.43), (32, 128), (110.33, 206.33)], depth))
    verts = [P(x if left else 256 - x, y, d) for ring, d in rings for x, y in ring]
    faces = [(r * 3 + s, r * 3 + s + 1, (r + 1) % 4 * 3 + s + 1, (r + 1) % 4 * 3 + s) for r in range(4) for s in range(2)]
    faces += [(0, 3, 6, 9), (2, 5, 8, 11)]
    marks = {"grain": [], "across": [], "centre": []}
    for f in faces:
        p = [Vector(verts[i]) for i in f]
        along = (p[1] - p[0] if len(marks["grain"]) < 8 else p[2] - p[0]).normalized()
        marks["grain"].append(along)
        marks["across"].append((p[1] - p[0]).cross(p[2] - p[0]).normalized().cross(along))
        marks["centre"].append(sum(p, Vector()) / 4)
    ob = solid(name, verts, faces, [satin, polish], BEVEL, marks)
    ob.visible_transmission = False  # olive smears inside the crystal otherwise


half("gold-left", True)
half("gold-right", False)

# The studio, painted as two pictures of a room: soft light with deep gaps for the gold, crisp windows for the crystal.
world = bpy.data.worlds.new("room")
scene.world = world
world.use_nodes = True
wn = world.node_tree
bg = next(n for n in wn.nodes if n.type == "BACKGROUND")
WIDE, TALL = 1024, 512
az = -((np.arange(WIDE) + .5) / WIDE - .5) * 2 * np.pi
el = ((np.arange(TALL) + .5) / TALL - .5) * np.pi
AZ, EL = np.meshgrid(az, el)
DIRECTION = np.stack([np.cos(AZ) * np.cos(EL), np.sin(AZ) * np.cos(EL), np.sin(EL)], -1)


def ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def box(turn, lift, wide, tall, soft):
    """A softbox: turn is degrees to the right of the camera's back, lift is degrees up; sizes and soft edge in degrees."""
    t, e = math.radians(turn), math.radians(lift)
    front = np.array([math.sin(t) * math.cos(e), -math.cos(t) * math.cos(e), math.sin(e)])
    right = np.array([math.cos(t), math.sin(t), 0])
    up = np.cross(right, front)
    up = up if up[2] >= 0 else -up
    f = DIRECTION @ front
    x, y = np.degrees(np.arctan2(DIRECTION @ right, f)), np.degrees(np.arcsin(np.clip(DIRECTION @ up, -1, 1)))
    return ease((wide / 2 + soft / 2 - np.abs(x)) / soft) * ease((tall / 2 + soft / 2 - np.abs(y)) / soft)


def picture(name, light):
    im = bpy.data.images.new(name, WIDE, TALL, float_buffer=True, is_data=True)
    im.pixels.foreach_set(np.dstack([light, np.ones((TALL, WIDE))]).astype(np.float32).ravel())
    im.pack()
    n = wn.nodes.new("ShaderNodeTexEnvironment")
    n.image = im
    return n.outputs[0]


def room(floor, wall, ceiling, lights):
    base = np.interp(EL[..., None].repeat(3, 2), [-1.2, 0, 1.2], [0, 1, 2])
    f, w, c = (np.array(srgb(x)[:3]) for x in (floor, wall, ceiling))
    total = np.where(base < 1, f + (w - f) * ease(base), w + (c - w) * ease(base - 1))
    for mask, strength, colour in lights:
        k = np.array(srgb(colour)[:3])
        total = total * (1 - mask[..., None]) + mask[..., None] * k * strength
    return total


# each light: turn, lift, width, height and soft edge in degrees, then its strength and colour
for_gold = picture("gold room", room("#664c24", "#7a6038", "#aca08c", [
    (box(-48, 40, 60, 44, 44), 2.7, "#fff9ee"),
    (box(-40, 44, 9, 46, 6), 9.0, "#ffffff"),
    (box(58, 34, 26, 90, 22), 3.0, "#fffcf6"),
    (box(56, 24, 7, 70, 5), 9.0, "#ffffff"),
    (box(35, -44, 70, 26, 34), 2.3, "#fff0d6"),
    (box(-62, -34, 30, 40, 34), 1.3, "#ffedcf"),
    (box(112, -34, 56, 40, 40), .62, "#ffe9c6"),
    (box(-112, -34, 56, 40, 40), .62, "#ffe9c6"),
    (box(0, 5, 150, 7, 9), 4.5, "#fffaf0"),
    (box(180, 5, 90, 60, 50), 1.2, "#fff8ea"),
]))
# what the crystal bends and shows: pale windows, and a deep teal between them for the core and the edges
for_glass = picture("glass room", room("#2a9d97", "#7fcfc9", "#eefaf9", [
    (box(180, 4, 100, 74, 34), .95, "#48d2ca"),
    (box(174, 4, 9, 80, 5), 1.5, "#d8fffb"),
    (box(-172, -8, 7, 80, 5), .45, "#1fa9a2"),
    (box(163, 14, 20, 50, 7), 1.45, "#ffffff"),
    (box(-163, 14, 20, 50, 7), 1.45, "#ffffff"),
    (box(180, -26, 40, 20, 10), 1.5, "#f2fffe"),
    (box(128, 0, 20, 120, 14), .5, "#23b0a8"),
    (box(-128, 0, 20, 120, 14), .5, "#23b0a8"),
    (box(-98, 10, 26, 90, 8), 2.8, "#ffffff"),
    (box(98, 10, 26, 90, 8), 2.8, "#ffffff"),
    (box(-50, 42, 40, 40, 8), 3.0, "#ffffff"),
    (box(62, 20, 24, 70, 8), 3.0, "#ffffff"),
]))
which = wire(wn, "ShaderNodeMix", Factor=wn.nodes.new("ShaderNodeLightPath").outputs["Is Transmission Ray"])
which.data_type = "RGBA"
wn.links.new(for_gold, which.inputs[6])
wn.links.new(for_glass, which.inputs[7])
wn.links.new(which.outputs[2], bg.inputs[0])
bg.inputs[1].default_value = 1.0


cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
cam.data.lens = 85
cam.location = (0, -7.6, .55)
cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(cam)
scene.camera = cam

w, h = map(int, A.size.split("x"))
r = scene.render
r.engine, r.resolution_x, r.resolution_y, r.film_transparent = "CYCLES", w, h, True
r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
c = scene.cycles
c.samples, c.use_denoising, c.transmission_bounces, c.max_bounces = A.samples, True, 14, 18
c.sample_clamp_indirect = 6
c.use_adaptive_sampling, c.adaptive_threshold = True, .012
c.denoising_use_gpu = True
c.glossy_bounces = 14  # light runs up and down inside the crystal
c.caustics_reflective = c.caustics_refractive = True
scene.view_settings.view_transform = "Khronos PBR Neutral"
scene.view_settings.exposure = 0
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "METAL"
c.device = "GPU"

if A.job in ("shadow", "slab", "sheet"):
    # only the floor is seen, lit by one window high on the right; the glass lets teal light through
    for o in list(scene.collection.objects):
        if o.type == "MESH" and o.name not in ("spike", "gold-left", "gold-right"):
            bpy.data.objects.remove(o)
    bg.inputs[1].default_value = .8
    for l in list(bg.inputs[0].links): wn.links.remove(l)
    bg.inputs[0].default_value = (.80, .92, 1, 1)
    g = nt.nodes.new("ShaderNodeBsdfTransparent"); g.inputs[0].default_value = (.30, .86, .82, 1)
    nt.links.new(g.outputs[0], end.inputs["Surface"])
    for l in list(end.inputs["Volume"].links): nt.links.remove(l)
    FZ = -1.281
    me = bpy.data.meshes.new("floor"); me.from_pydata([(-40,-40,FZ),(40,-40,FZ),(40,60,FZ),(-40,60,FZ)],[],[(0,1,2,3)])
    fm, _, fp = material("paper", Base_Color=(.8,.8,.8,1), Roughness=1.0); me.materials.append(fm)
    scene.collection.objects.link(bpy.data.objects.new("floor", me))
    ld = bpy.data.lights.new("window", "AREA"); ld.shape = "DISK"; ld.size = 2.0; ld.energy = 1500; ld.color = (1, .97, .93)
    lo = bpy.data.objects.new("window", ld); lo.location = (6.2, 2.0, 6.6)
    lo.rotation_euler = (-lo.location).to_track_quat("-Z","Y").to_euler(); scene.collection.objects.link(lo)
    parts = [bpy.data.objects[n] for n in ("spike","gold-left","gold-right")]
    if A.job == "slab":
        for o in parts: bpy.data.objects.remove(o)
        sw, sh = map(float, A.slab.split("x"))
        me = bpy.data.meshes.new("slab"); d = .05
        v = [(x, y, z) for x in (-sw/2, sw/2) for y in (0, d) for z in (FZ+.004, FZ+sh)]
        me.from_pydata(v, [], [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(1,5,7,3),(0,2,6,4)])
        dm, _, _ = material("dark", Base_Color=(.01,.015,.02,1), Roughness=.5); me.materials.append(dm)
        s = bpy.data.objects.new("slab", me); scene.collection.objects.link(s); parts = [s]
    for o in parts: o.visible_camera = False
    cam.data.lens = 85 / 3
    r.resolution_x, r.resolution_y, r.film_transparent = 1500, 1500, False
    r.use_border, r.use_crop_to_border = True, True
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = 0, 1, .20, .56
    r.image_settings.color_mode, r.image_settings.color_depth = "RGB", "16"
    scene.view_settings.view_transform = "Raw"
    if A.job == "sheet":
        # from above: the mark stands just outside the picture and only its light falls on the sheet
        r.use_border = r.use_crop_to_border = False
        r.resolution_x, r.resolution_y = 1720, 1080
        cam.data.type = "ORTHO"; cam.data.ortho_scale = 8.6
        cam.location = (-3.6, -1.45, 12); cam.rotation_euler = (0, 0, 0)
        lo.location = (6.4, 3.9, 4.9); lo.rotation_euler = (-lo.location).to_track_quat("-Z","Y").to_euler(); ld.size = 1.1
    ks = [int(k) for k in A.only.split(",")] if A.only else range(A.frames)
    if A.job == "slab":
        r.filepath = os.path.abspath(A.out); bpy.ops.render.render(write_still=True)
    elif A.job == "sheet":
        r.filepath = os.path.abspath(A.out) + ".png"; bpy.ops.render.render(write_still=True)
        for o in parts: o.hide_render = True
        r.filepath = os.path.abspath(A.out) + "-empty.png"; bpy.ops.render.render(write_still=True)
    else:
        for k in ks:
            root.rotation_euler.z = math.radians(A.turn + 180 * k / 60)
            r.filepath = os.path.join(os.path.abspath(A.out), f"{k:03d}.png"); bpy.ops.render.render(write_still=True)
        for o in parts: o.hide_render = True
        r.filepath = os.path.join(os.path.abspath(A.out), "empty.png"); bpy.ops.render.render(write_still=True)
elif A.job == "save":
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A.out))
elif A.job == "still":
    r.filepath = os.path.abspath(A.out)
    bpy.ops.render.render(write_still=True)
else:
    for i in ([int(k) for k in A.only.split(",")] if A.only else range(A.frames)):
        root.rotation_euler.z = math.radians(A.turn + 180 * i / A.frames)
        r.filepath = os.path.join(os.path.abspath(A.out), f"{i:03d}.png")
        bpy.ops.render.render(write_still=True)
