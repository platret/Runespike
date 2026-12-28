"""The Runespike mark as a real object: polished gold and cut teal glass in a bright photo studio, on a transparent ground.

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


def solid(name, verts, faces, mat, bevel):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.parent = root
    scene.collection.objects.link(ob)
    b = ob.modifiers.new("bevel", "BEVEL")
    b.width, b.segments, b.limit_method, b.angle_limit = bevel, 3, "ANGLE", math.radians(12)
    return ob


gold, _, _ = material("gold", Base_Color=srgb("#fbc062"), Metallic=1.0, Roughness=.2)
glass, nt, body = material("glass", Roughness=.0, IOR=1.5, Transmission_Weight=.93, Emission_Color=srgb("#19d3c5"), Emission_Strength=.05)
facet = nt.nodes.new("ShaderNodeAttribute")  # each cut has its own tone, as in the drawn logo
facet.attribute_name = "facet"
nt.links.new(facet.outputs["Color"], body.inputs["Base Color"])
absorb = nt.nodes.new("ShaderNodeVolumeAbsorption")
absorb.inputs["Color"].default_value = srgb("#22d8ca")
absorb.inputs["Density"].default_value = .8
end = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
nt.links.new(absorb.outputs[0], end.inputs["Volume"])
# gold mirroring teal turns green: rays that bounce off the gold pass straight through the spike
path, clear, both, off = (nt.nodes.new(t) for t in ("ShaderNodeLightPath", "ShaderNodeBsdfTransparent", "ShaderNodeMixShader", "ShaderNodeMath"))
off.operation = "SUBTRACT"
off.use_clamp = True
nt.links.new(path.outputs["Is Glossy Ray"], off.inputs[0])
nt.links.new(path.outputs["Transmission Depth"], off.inputs[1])
nt.links.new(off.outputs[0], both.inputs[0])
nt.links.new(body.outputs[0], both.inputs[1])
nt.links.new(clear.outputs[0], both.inputs[2])
nt.links.new(both.outputs[0], end.inputs["Surface"])

# the spike: eight sides, its waist where the logo has it
waist = []
for k in range(8):
    a, r, y = math.radians(45 * k), (27 if k % 2 == 0 else 23), (107.5 if k % 2 == 0 else 126.8)
    waist.append(P(128 + r * math.cos(a), y, r * math.sin(a)))
sides = [f for k in range(8) for f in ((0, 2 + k, 2 + (k + 1) % 8), (1, 2 + (k + 1) % 8, 2 + k))]
spike = solid("spike", [P(128, 0), P(128, 256)] + waist, sides, glass, 0)
tones = ["#5ff0e4", "#a5fbf2", "#2fdccf", "#3fe3d6", "#c4fff8", "#22c9bd", "#5ff0e4", "#f1fffd",
         "#2fdccf", "#c4fff8", "#1fc0b5", "#5ff0e4", "#27cfc3", "#a5fbf2", "#2fdccf", "#dcfffb"]
tone = spike.data.attributes.new("facet", "FLOAT_COLOR", "FACE")
for i, c in enumerate(tones):
    tone.data[i].color = srgb(c)


def half(name, left):
    """One half of the gold square: a ridge with two slopes on each face."""
    depth = 13
    rings = (([(114.1, 20.44), (6.54, 128), (115.99, 237.45)], 0), ([(105.57, 54.43), (32, 128), (110.33, 206.33)], -depth),
             ([(97.03, 88.43), (57.46, 128), (104.67, 175.21)], 0), ([(105.57, 54.43), (32, 128), (110.33, 206.33)], depth))
    verts = [P(x if left else 256 - x, y, d) for ring, d in rings for x, y in ring]
    faces = [(r * 3 + s, r * 3 + s + 1, (r + 1) % 4 * 3 + s + 1, (r + 1) % 4 * 3 + s) for r in range(4) for s in range(2)]
    solid(name, verts, faces + [(0, 3, 6, 9), (2, 5, 8, 11)], gold, .008)


half("gold-left", True)
half("gold-right", False)

# The studio: a bright room, softboxes for the gold to mirror, and black cards so the edges read on a pale page.
world = bpy.data.worlds.new("room")
scene.world = world
world.use_nodes = True
wn = world.node_tree
bg = next(n for n in wn.nodes if n.type == "BACKGROUND")
# white above, a warm grey floor: every flat face of the gold gets its own gradient
where, split, ramp = wn.nodes.new("ShaderNodeTexCoord"), wn.nodes.new("ShaderNodeSeparateXYZ"), wn.nodes.new("ShaderNodeValToRGB")
wn.links.new(where.outputs["Generated"], split.inputs[0])
half_up = wn.nodes.new("ShaderNodeMapRange")
half_up.inputs[1].default_value = -1
wn.links.new(split.outputs[2], half_up.inputs[0])
wn.links.new(half_up.outputs[0], ramp.inputs[0])
ramp.color_ramp.elements[0].color = srgb("#a88a5c")
ramp.color_ramp.elements[1].color = srgb("#ffffff")
for at, colour in ((.36, "#d9c4a0"), (.52, "#f3ece0"), (.70, "#f8faf9")):
    ramp.color_ramp.elements.new(at).color = srgb(colour)
wn.links.new(ramp.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = .8


def card(name, loc, w, h, strength, color="#ffffff"):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree
    n.nodes.clear()
    e, o = n.nodes.new("ShaderNodeEmission"), n.nodes.new("ShaderNodeOutputMaterial")
    e.inputs[0].default_value, e.inputs[1].default_value = srgb(color), strength
    # brightest along one edge, so a flat face that mirrors the card shades from light to deep
    c, x, k = (n.nodes.new(t) for t in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeMapRange"))
    k.interpolation_type = "SMOOTHSTEP"
    k.inputs[3].default_value, k.inputs[4].default_value = strength * .12, strength
    n.links.new(c.outputs["Generated"], x.inputs[0])
    n.links.new(x.outputs[1], k.inputs[0])
    n.links.new(k.outputs[0], e.inputs[1])
    n.links.new(e.outputs[0], o.inputs[0])
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    ob.visible_camera = False
    scene.collection.objects.link(ob)


card("key", (-3.6, -4.8, 4.2), 6.0, 5.0, 2.0, "#fff3dc")
card("strip-right", (5.0, -3.0, 1.2), 1.6, 6, 3.2, "#fffaf0")
card("under", (1.5, -5.0, -4.6), 7, 4.5, 1.1, "#ffd9a0")
card("top", (0, .5, 6), 4, 3, 2.4)
card("back", (0, 6.5, .2), 9, 8, 1.7)
card("dark-left", (-6.4, -.6, -1), 1.6, 6, .03, "#4a300c")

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
c.samples, c.use_denoising, c.transmission_bounces, c.max_bounces = A.samples, True, 16, 20
c.sample_clamp_indirect = 8
scene.view_settings.view_transform = "Standard"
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
    for i in range(A.frames):
        root.rotation_euler.z = math.radians(A.turn + 180 * i / A.frames)
        r.filepath = os.path.join(os.path.abspath(A.out), f"{i:03d}.png")
        bpy.ops.render.render(write_still=True)
