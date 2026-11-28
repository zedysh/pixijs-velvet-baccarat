# Velvet Baccarat: the table as the studio camera sees it.
#
#   python3 blender/studio.py [out_dir] [samples] [scale]
#
# Runs headless with the `bpy` Python module (pip install bpy) or inside Blender.
#   studio.png   a burgundy baccarat table under a pool of light, with the card places printed
#                on the cloth, a shoe, a discard tray and an out-of-focus room behind.
#   layout.json  where each card place is in that picture: the four corners of every slot as
#                fractions of the image, taken from the same camera. The game draws its cards as
#                perspective quads on exactly those corners, so they sit on the printed boxes.
#
# One unit is one card width (a card is 1 x 1.4). Geometry and materials are procedural; the
# only file used is the Unbounded font (OFL) for the lettering on the cloth.
import bpy, json, math, os, sys, random
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

HERE = os.path.dirname(os.path.abspath(__file__))
args = [a for a in sys.argv[1:] if not a.startswith("-")] if "studio.py" in " ".join(sys.argv) else []
OUT = args[0] if len(args) > 0 else os.path.join(HERE, "..", "art")
SAMPLES = int(args[1]) if len(args) > 1 else 96
SCALE = int(args[2]) if len(args) > 2 else 100
FONT = os.path.join(HERE, "fonts", "Unbounded-900.ttf")
os.makedirs(OUT, exist_ok=True)

CARD_W, CARD_H = 1.0, 1.4
# Card places: centre x, centre y, rotation in degrees. Third cards lie sideways, outside the pair.
SLOTS = {
    "p1": (-3.10, 0.0, 0), "p2": (-1.95, 0.0, 0), "p3": (-4.62, 0.0, 90),
    "b1": (1.95, 0.0, 0), "b2": (3.10, 0.0, 0), "b3": (4.62, 0.0, -90),
}
SHOE = (5.3, 3.9, 0.9)       # where a card leaves the shoe
DISCARD = (-5.3, 4.0, 0.2)   # where cards go when the round is cleared


def lin(hex_color):
    out = []
    for shift in (16, 8, 0):
        c = ((hex_color >> shift) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def mat(name, color, metallic=0.0, rough=0.5, coat=0.0, emission=None, strength=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Sheen Weight"].default_value = sheen
    if emission is not None:
        b.inputs["Emission Color"].default_value = lin(emission)
        b.inputs["Emission Strength"].default_value = strength
    return m


def felt(color):
    """Velvet: soft sheen and a fine noise bump so the light breaks up on the nap."""
    m = mat("Felt", color, rough=0.92, sheen=0.9)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 260
    noise.inputs["Detail"].default_value = 3
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def add(ob, material, smooth=False):
    ob.data.materials.append(material)
    if smooth:
        for p in ob.data.polygons:
            p.use_smooth = True
    return ob


def box(material, size, loc, bevel=0.0, rot_z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=(0, 0, rot_z))
    ob = bpy.context.object
    ob.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = ob.modifiers.new("Bevel", "BEVEL")
        mod.width, mod.segments = bevel, 4
    return add(ob, material, smooth=bool(bevel))


def outline(material, cx, cy, w, h, t=0.035, z=0.004):
    """A printed rectangle: four thin strips lying on the cloth."""
    for (sx, sy, x, y) in ((w, t, cx, cy + h / 2), (w, t, cx, cy - h / 2), (t, h + t, cx - w / 2, cy), (t, h + t, cx + w / 2, cy)):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, z))
        ob = bpy.context.object
        ob.scale = (sx, sy, 1)
        add(ob, material)


def text(material, body, loc, size, spacing=1.08):
    curve = bpy.data.curves.new(body, "FONT")
    curve.body = body
    curve.font = bpy.data.fonts.load(FONT)
    curve.size = size
    curve.space_character = spacing
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    ob = bpy.data.objects.new(body, curve)
    ob.location = loc
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(material)
    return ob


def corners(cx, cy, deg):
    """A slot's corners in world space, in texture order: top-left, top-right, bottom-right, bottom-left."""
    a = math.radians(deg)
    out = []
    for lx, ly in ((-CARD_W / 2, CARD_H / 2), (CARD_W / 2, CARD_H / 2), (CARD_W / 2, -CARD_H / 2), (-CARD_W / 2, -CARD_H / 2)):
        out.append(Vector((cx + lx * math.cos(a) - ly * math.sin(a), cy + lx * math.sin(a) + ly * math.cos(a), 0.0)))
    return out


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "Medium High Contrast" if hasattr(scene.view_settings, "look") else scene.view_settings.look
scene.render.resolution_x, scene.render.resolution_y = 1536, 1024
scene.render.resolution_percentage = SCALE
scene.render.film_transparent = False
random.seed(7)

# ---------- table ----------
cloth = felt(0x74061A)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 1.0, 0))
table = bpy.context.object
table.scale = (30, 16, 1)
add(table, cloth)

gold = mat("Print gold", 0xC9A45A, rough=0.55)
ivory = mat("Print ivory", 0xEADFC8, rough=0.6)
blue = mat("Print blue", 0x4F9BFF, rough=0.6)
red = mat("Print red", 0xFF5C5C, rough=0.6)
PAD = 0.12
for side, sign, colour, label in (("p", -1, blue, "PLAYER"), ("b", 1, red, "BANKER")):
    x1, x2 = SLOTS[side + "1"][0], SLOTS[side + "2"][0]
    cx = (x1 + x2) / 2
    outline(gold, cx, 0, abs(x2 - x1) + CARD_W + PAD * 2, CARD_H + PAD * 2)          # the two-card box
    outline(gold, SLOTS[side + "3"][0], 0, CARD_H + PAD * 2, CARD_W + PAD * 2, t=0.028)  # the third card, sideways
    text(colour, label, (cx, 1.42, 0.004), 0.44)
# a thin line across the cloth in front of the cards, and the house mark in the middle
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -1.55, 0.004))
bpy.context.object.scale = (11.2, 0.02, 1)
add(bpy.context.object, gold)
text(ivory, "VELVET", (0, 0.28, 0.004), 0.3, spacing=1.5)
text(gold, "BACCARAT", (0, -0.22, 0.004), 0.2, spacing=1.6)

# ---------- far rail ----------
leather = mat("Leather", 0x1A0B0E, rough=0.42, coat=0.25)
brass = mat("Brass", 0xC9A45A, metallic=1.0, rough=0.28)
box(leather, (30, 1.1, 0.7), (0, 7.6, 0.2), bevel=0.3)
box(brass, (30, 0.06, 0.06), (0, 7.0, 0.1), bevel=0.02)

# ---------- shoe (back right) and discard tray (back left) ----------
acrylic = mat("Shoe", 0x0B0B0E, rough=0.12, coat=1.0)
box(acrylic, (1.5, 2.6, 1.15), (5.3, 5.0, 0.58), bevel=0.1, rot_z=math.radians(8))
box(brass, (1.56, 0.12, 0.5), (5.2, 3.72, 0.4), bevel=0.03, rot_z=math.radians(8))
box(mat("Card edge", 0xF3EEE2, rough=0.6), (1.02, 0.5, 0.42), (5.22, 3.62, 0.5), rot_z=math.radians(8))
box(brass, (1.5, 2.0, 0.34), (-5.3, 4.6, 0.17), bevel=0.06, rot_z=math.radians(-6))
box(mat("Discards", 0x7A1524, rough=0.5), (1.02, 1.42, 0.2), (-5.3, 4.6, 0.42), bevel=0.02, rot_z=math.radians(-6))

# ---------- the room: a dark wall and lights far out of focus ----------
box(mat("Wall", 0x090608, rough=0.9), (60, 0.5, 20), (0, 26, 6))
for i in range(80):
    colour = random.choice((0xFFB45A, 0xFFB45A, 0xFFD9A0, 0xFF5A4A, 0x6FA8FF, 0xFFC880))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=random.uniform(0.05, 0.12), location=(random.uniform(-15, 15), random.uniform(9.5, 16), random.uniform(0.0, 2.6)))
    add(bpy.context.object, mat(f"Bokeh{i}", 0x000000, emission=colour, strength=random.uniform(14, 70)))

# ---------- light ----------
def area(name, loc, size, energy, colour, target=(0, 0.6, 0)):
    data = bpy.data.lights.new(name, "AREA")
    data.shape, data.size, data.energy, data.color = "DISK", size, energy, lin(colour)[:3]
    ob = bpy.data.objects.new(name, data)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(ob)
    return ob

area("Key", (0, 0.6, 9.0), 4.0, 1050, 0xFFF1E0)          # the pool of light over the cards
area("Fill", (-9, -6, 6), 9.0, 160, 0xC9D8FF)
area("Rim", (6, 14, 5), 6.0, 700, 0xFFB46A, target=(2, 5, 0))  # catches the rail and the shoe
world = bpy.data.worlds.new("World")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = lin(0x060305)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
scene.world = world

# ---------- camera ----------
cam = bpy.data.cameras.new("Cam")
cam.lens = 31
cam.dof.use_dof, cam.dof.focus_distance, cam.dof.aperture_fstop = True, 11.4, 0.12
cam_ob = bpy.data.objects.new("Cam", cam)
cam_ob.location = (0, -8.6, 7.4)
cam_ob.rotation_euler = (Vector((0, 1.9, 0)) - Vector(cam_ob.location)).to_track_quat("-Z", "Y").to_euler()
bpy.context.collection.objects.link(cam_ob)
scene.camera = cam_ob
bpy.context.view_layer.update()


def project(point):
    v = world_to_camera_view(scene, cam_ob, Vector(point))
    return [round(v.x, 5), round(1 - v.y, 5)]  # fractions of the image, y down


layout = {
    "size": [1536, 1024],
    "slots": {name: [project(c) for c in corners(x, y, deg)] for name, (x, y, deg) in SLOTS.items()},
    # A card leaving the shoe starts small and tilted, on the shoe's lip.
    "shoe": [project((SHOE[0] + dx, SHOE[1] + dy, SHOE[2])) for dx, dy in ((-0.5, 0.25), (0.5, 0.25), (0.5, -0.25), (-0.5, -0.25))],
    "discard": [project((DISCARD[0] + dx, DISCARD[1] + dy, DISCARD[2])) for dx, dy in ((-0.5, 0.7), (0.5, 0.7), (0.5, -0.7), (-0.5, -0.7))],
    # Where each hand's total is shown, and the centre of each hand for effects.
    "totals": {"player": project((-2.52, -1.02, 0)), "banker": project((2.52, -1.02, 0))},
    "hands": {"player": project((-2.9, 0, 0)), "banker": project((2.9, 0, 0))},
    "focus": project((0, 0.2, 0)),
}
with open(os.path.join(OUT, "layout.json"), "w") as f:
    json.dump(layout, f, indent=1)

scene.render.filepath = os.path.join(OUT, "studio.png")
bpy.ops.render.render(write_still=True)
print("rendered", scene.render.filepath)
