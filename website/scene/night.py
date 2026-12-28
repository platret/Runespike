"""The Runespike mark in the dark: the crystal is the only lamp. This is the scene at the end of the page.

  blender --background --factory-startup --python-exit-code 1 --python scene/night.py -- end night.png --turn 0 --size 2560x1600 --samples 128
  blender ... --python scene/night.py -- endphone night-tall.png --turn 0 --size 780x1688 --samples 128

scene/pictures.py turns the results into the files the page loads.
"""
import argparse, math, os, sys
import bmesh, bpy
from mathutils import Vector
ap = argparse.ArgumentParser()
ap.add_argument("shot", choices=["hero","phone","macro","end","endphone"])
ap.add_argument("out")
ap.add_argument("--turn", type=float, default=-24)
ap.add_argument("--to", type=float, default=None)
ap.add_argument("--size", default="960x600")
ap.add_argument("--samples", type=int, default=64)
ap.add_argument("--frames", type=int, default=1)
ap.add_argument("--start", type=int, default=0)
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
UNIT = 1 / 100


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



gold, _, _ = material("gold", Base_Color=srgb("#e38f5e"), Metallic=1.0, Roughness=.27)
glass, nt, body = material("glass", Roughness=.0, IOR=1.45, Transmission_Weight=1.0, Emission_Color=srgb("#19d3c5"), Emission_Strength=.05)
facet = nt.nodes.new("ShaderNodeAttribute")
facet.attribute_name = "facet"
nt.links.new(facet.outputs["Color"], body.inputs["Base Color"])
absorb = nt.nodes.new("ShaderNodeVolumeAbsorption")
absorb.inputs["Color"].default_value = srgb("#22d8ca")
absorb.inputs["Density"].default_value = .75
end = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
nt.links.new(absorb.outputs[0], end.inputs["Volume"])
# the lamp inside shines out unbent: shadow, diffuse and glossy rays pass the glass
path, clear, both, m1, m2 = (nt.nodes.new(t) for t in ("ShaderNodeLightPath", "ShaderNodeBsdfTransparent", "ShaderNodeMixShader", "ShaderNodeMath", "ShaderNodeMath"))
m1.operation = m2.operation = "MAXIMUM"
nt.links.new(path.outputs["Is Shadow Ray"], m1.inputs[0])
nt.links.new(path.outputs["Is Diffuse Ray"], m1.inputs[1])
nt.links.new(m1.outputs[0], m2.inputs[0]); 
outside = nt.nodes.new("ShaderNodeMath"); outside.operation = "SUBTRACT"; outside.use_clamp = True
nt.links.new(path.outputs["Is Glossy Ray"], outside.inputs[0]); nt.links.new(path.outputs["Transmission Depth"], outside.inputs[1])
nt.links.new(outside.outputs[0], m2.inputs[1])
nt.links.new(m2.outputs[0], both.inputs[0])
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


# the lamp: a slim core along the spike's axis
def emitter(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n = m.node_tree; n.nodes.clear()
    e, o = n.nodes.new("ShaderNodeEmission"), n.nodes.new("ShaderNodeOutputMaterial")
    e.inputs[0].default_value, e.inputs[1].default_value = srgb(color), strength
    # seen through the glass it is a calm teal glow, brightest at the waist; what it throws on the room is stronger and whiter
    lp, tc, sep, mr, mx, mc, ad = (n.nodes.new(t) for t in ("ShaderNodeLightPath","ShaderNodeTexCoord","ShaderNodeSeparateXYZ","ShaderNodeValToRGB","ShaderNodeMix","ShaderNodeMix","ShaderNodeMath"))
    n.links.new(tc.outputs["Generated"], sep.inputs[0]); n.links.new(sep.outputs[2], mr.inputs[0])
    cr = mr.color_ramp; cr.interpolation = "EASE"
    cr.elements[0].position, cr.elements[0].color = 0, (.02,)*3+(1,)
    cr.elements[1].position, cr.elements[1].color = 1, (.02,)*3+(1,)
    x = cr.elements.new(.50); x.color = (1,1,1,1)
    ad.operation = "MULTIPLY"; ad.inputs[1].default_value = SEEN
    n.links.new(mr.outputs[0], ad.inputs[0])
    # inside the glass: camera ray, or any ray that already passed through glass
    seen, d = n.nodes.new("ShaderNodeMath"), n.nodes.new("ShaderNodeMath")
    seen.operation = "MINIMUM"; seen.inputs[1].default_value = 1
    n.links.new(lp.outputs["Transmission Depth"], seen.inputs[0])
    mx.data_type = "FLOAT"; mx.inputs[2].default_value = strength
    n.links.new(seen.outputs[0], mx.inputs[0]); n.links.new(ad.outputs[0], mx.inputs[3]); n.links.new(mx.outputs[0], e.inputs[1])
    mc.data_type = "RGBA"; mc.inputs[6].default_value = srgb(color); mc.inputs[7].default_value = srgb("#7df0e2")
    n.links.new(seen.outputs[0], mc.inputs[0]); n.links.new(mc.outputs[2], e.inputs[0])
    n.links.new(e.outputs[0], o.inputs[0])
    return m
SEEN = 4.2
CORE = .24
cw = [(CORE*v[0], CORE*v[1], v[2]*.8) for v in waist]
core = solid("core", [(0,0,1.28*.80),(0,0,-1.28*.80)]+cw, sides, emitter("lamp", "#c4fff4", 14.0), 0)

world = bpy.data.worlds.new("night"); scene.world = world; world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.0011, 0.0019, 0.0019, 1); bg.inputs[1].default_value = 1

# polished dark stone
stone, sn, sp = material("stone", Base_Color=(.36,.40,.40,1), Roughness=.34)
sp.inputs["Specular IOR Level"].default_value = .5
noise, bump, rr, tc = (sn.nodes.new(t) for t in ("ShaderNodeTexNoise","ShaderNodeBump","ShaderNodeMapRange","ShaderNodeTexCoord"))
noise.inputs["Scale"].default_value = 1.6; noise.inputs["Detail"].default_value = 8
sn.links.new(tc.outputs["Object"], noise.inputs["Vector"])
rr.inputs[3].default_value, rr.inputs[4].default_value = .30, .5
sn.links.new(noise.outputs[0], rr.inputs[0]); sn.links.new(rr.outputs[0], sp.inputs["Roughness"])
me = bpy.data.meshes.new("ground"); G=60
me.from_pydata([(-G,-G,0),(G,-G,0),(G,G,0),(-G,G,0)],[],[(0,1,2,3)]); me.materials.append(stone)
ground = bpy.data.objects.new("ground", me); ground.location.z = -1.30; scene.collection.objects.link(ground)

# the faintest sky so the outer edges of the gold do not vanish
def area(loc, size, power, color):
    l = bpy.data.lights.new("a","AREA"); l.size=size; l.energy=power; l.color=color
    o = bpy.data.objects.new("a",l); o.location=loc; o.rotation_euler=(-Vector(loc)).to_track_quat("-Z","Y").to_euler()
    o.visible_camera=False; scene.collection.objects.link(o); return o
rim = area((-3.5,-3.0,5.5), 3.0, 9, (.86,1,.97))

cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
scene.collection.objects.link(cam); scene.camera = cam
def look(loc, at, lens, sx=0, sy=0):
    cam.location = loc; cam.data.lens = lens; cam.data.shift_x, cam.data.shift_y = sx, sy
    cam.rotation_euler = (Vector(at)-Vector(loc)).to_track_quat("-Z","Y").to_euler()
if A.shot == "hero": look((0,-9.2,1.15), (0,0,-.1), 54, -.195, -.055)
if A.shot == "phone": look((0,-9.2,1.15), (0,0,-.1), 60, 0, -.155)
if A.shot == "macro":
    look((-.9,-2.6,.35), (.0,0,-.02), 85, -.1, 0)
if A.shot == "end": look((0,-17,2.6), (0,0,-.2), 60, 0, .045)
if A.shot == "endphone": look((0,-17,2.6), (0,0,-.2), 72, 0, .02)

w, h = map(int, A.size.split("x"))
r = scene.render
r.engine, r.resolution_x, r.resolution_y = "CYCLES", w, h
r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGB", "16"
c = scene.cycles
c.samples, c.use_denoising, c.transmission_bounces, c.max_bounces = A.samples, True, 16, 20
c.sample_clamp_indirect = 6
c.caustics_refractive = False
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = .25
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"; prefs.get_devices()
for d in prefs.devices: d.use = d.type == "METAL"
c.device = "GPU"
for i in range(A.start, A.frames):
    t = A.turn if A.to is None else A.turn + (A.to-A.turn)*i/A.frames
    root.rotation_euler.z = math.radians(t)
    r.filepath = os.path.abspath(A.out if A.frames == 1 else os.path.join(A.out, f"{i:03d}.png"))
    bpy.ops.render.render(write_still=True)
