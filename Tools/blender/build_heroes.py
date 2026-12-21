"""Modela los héroes 3D de Calama City en Blender 5.3 y exporta GLB web.

Uso headless (desde la raíz del repo):
  blender -b --factory-startup --python Tools/blender/build_heroes.py

Convenciones: 1 unidad = 1 metro, Z-up de Blender, frente hacia -Y,
suelo en Z=0. Al exportar a glTF (Y-up) el frente queda en +Z; el loader
web normaliza y rota según corresponda. Sin texturas externas: materiales
Principled con color base (se exportan como materiales glTF).
"""
import math
import os
import tempfile
from pathlib import Path

import bpy


def lin(hex_color):
    h = hex_color.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (r ** 2.2, g ** 2.2, b ** 2.2, 1.0)


MATS = {}


def mat(name, hex_color, roughness=0.85, metallic=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = lin(hex_color)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    MATS[name] = m
    return m


def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]


def box(name, dims, loc, material, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material:
        ob.data.materials.append(material)
    if bevel > 0:
        mod = ob.modifiers.new('bev', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
    return ob


def cyl(name, radius, depth, loc, material, rot=(0, 0, 0), verts=20):
    bpy.ops.mesh.primitive_cylinder_add(
        radius=radius, depth=depth, location=loc, rotation=rot, vertices=verts)
    ob = bpy.context.active_object
    ob.name = name
    if material:
        ob.data.materials.append(material)
    return ob


def cone(name, r1, r2, depth, loc, material, rot=(0, 0, 0), verts=4):
    bpy.ops.mesh.primitive_cone_add(
        radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=verts)
    ob = bpy.context.active_object
    ob.name = name
    if material:
        ob.data.materials.append(material)
    return ob


def build_caex():
    yellow = mat('M_CAEX_Yellow', '#F2B705', 0.55, 0.15)
    dark = mat('M_SteelDark', '#23262B', 0.7, 0.3)
    tire = mat('M_Tire', '#15171A', 0.95)
    glass = mat('M_GlassDark', '#1C3144', 0.25, 0.1)
    parts = []
    for sx in (-1, 1):
        for sy, wy in ((-1, -4.2), (1, 3.6)):
            parts.append(cyl(f'CAEX_Wheel_{sx}_{sy}', 2.0, 1.6,
                             (sx * 3.7, wy, 2.0), tire, rot=(0, math.pi / 2, 0), verts=18))
    parts.append(box('CAEX_Chassis', (7.8, 12.4, 1.7), (0, 0, 3.4), dark, bevel=0.08))
    parts.append(box('CAEX_Tray', (8.4, 9.6, 4.4), (0, 1.7, 6.0), yellow, bevel=0.12))
    parts.append(box('CAEX_TrayInner', (7.5, 8.7, 0.4), (0, 1.7, 8.15), dark))
    parts.append(box('CAEX_Cab', (3.6, 3.2, 3.1), (-1.9, -4.5, 5.7), yellow, bevel=0.08))
    parts.append(box('CAEX_CabGlass', (3.3, 0.3, 1.5), (-1.9, -6.15, 6.1), glass))
    parts.append(box('CAEX_Grille', (7.0, 0.9, 1.7), (0, -6.2, 4.3), dark))
    parts.append(cyl('CAEX_Exhaust', 0.32, 3.4, (2.6, -3.4, 8.2), dark, verts=10))
    return parts


def build_excavadora():
    yellow = mat('M_CAEX_Yellow', '#F2B705', 0.55, 0.15)
    dark = mat('M_SteelDark', '#23262B', 0.7, 0.3)
    steel = mat('M_BucketSteel', '#4A4438', 0.8, 0.2)
    glass = mat('M_GlassDark', '#1C3144', 0.25, 0.1)
    parts = []
    for sx in (-1, 1):
        parts.append(box(f'EX_Track_{sx}', (4.5, 14, 4.2), (sx * 5.5, 0, 2.1), dark, bevel=0.2))
    parts.append(box('EX_Frame', (15, 11, 3), (0, 0, 5.6), dark))
    parts.append(box('EX_House', (11, 10, 7.5), (0, 1.5, 10.8), yellow, bevel=0.15))
    parts.append(box('EX_Cab', (4.2, 4.5, 4.5), (-4.4, -3.2, 13.6), glass, bevel=0.08))
    parts.append(box('EX_Counterweight', (10, 3.5, 6.5), (0, 7.2, 10.2), dark))
    parts.append(box('EX_Boom', (3.4, 21, 3.4), (0, -9.5, 16.5), yellow, rot=(2.35, 0, 0), bevel=0.1))
    parts.append(box('EX_Stick', (2.6, 16, 2.6), (0, -17.5, 10.5), yellow, rot=(1.13, 0, 0), bevel=0.08))
    parts.append(box('EX_Bucket', (9.5, 5.5, 4.5), (0, -24.5, 3.8), steel, rot=(0.4, 0, 0), bevel=0.15))
    return parts


def build_bus():
    white = mat('M_BusWhite', '#EEF1F4', 0.5, 0.05)
    orange = mat('M_BusStripe', '#E07A24', 0.55)
    glass = mat('M_GlassDark', '#1C3144', 0.25, 0.1)
    tire = mat('M_Tire', '#15171A', 0.95)
    grey = mat('M_BusRoof', '#C9CFD6', 0.6)
    parts = [
        box('BUS_Body', (2.6, 12.5, 2.6), (0, 0, 1.95), white, bevel=0.12),
        box('BUS_Roof', (2.45, 12.3, 0.35), (0, 0, 3.4), grey),
        box('BUS_Stripe', (2.68, 12.52, 0.55), (0, 0, 1.25), orange),
        box('BUS_Windshield', (2.3, 0.25, 1.15), (0, -6.28, 2.45), glass),
    ]
    for sx in (-1, 1):
        parts.append(box(f'BUS_Windows_{sx}', (0.08, 10.5, 1.0), (sx * 1.32, 0.3, 2.5), glass))
        for sy in (-4.2, 4.2):
            parts.append(cyl(f'BUS_Wheel_{sx}_{sy}', 0.55, 0.35,
                             (sx * 1.25, sy, 0.55), tire, rot=(0, math.pi / 2, 0), verts=14))
    return parts


def build_catedral():
    stone = mat('M_SillarStone', '#C2B299', 0.95)
    cream = mat('M_CreamWall', '#F2ECE1', 0.9)
    trim = mat('M_TerracottaTrim', '#C98C82', 0.85)
    roof = mat('M_RoofDark', '#3B3D42', 0.9)
    wood = mat('M_DarkWood', '#3A261A', 0.9)
    glass = mat('M_StainedGlass', '#2F6398', 0.35)
    gold = mat('M_GoldCross', '#D4AF37', 0.4, 0.6)
    parts = [
        box('CAT_Base', (15.6, 33.5, 2.2), (0, 0, 1.1), stone),
        box('CAT_Nave', (10.4, 31.5, 11.5), (0, -0.25, 7.95), cream),
        box('CAT_Aisles', (15.0, 30.5, 8.2), (0, -0.25, 6.3), cream),
        box('CAT_RoofL', (6.4, 32.2, 0.45), (-2.8, -0.25, 14.8), roof, rot=(0, -0.42, 0)),
        box('CAT_RoofR', (6.4, 32.2, 0.45), (2.8, -0.25, 14.8), roof, rot=(0, 0.42, 0)),
        box('CAT_FacadeLow', (15.2, 0.9, 8.8), (0, -15.8, 6.6), cream),
        box('CAT_FacadeUp', (10.2, 0.9, 6.2), (0, -15.8, 12.8), trim),
        box('CAT_PedimentL', (6.2, 1.15, 0.65), (-2.5, -16.0, 15.7), trim, rot=(0, -0.45, 0)),
        box('CAT_PedimentR', (6.2, 1.15, 0.65), (2.5, -16.0, 15.7), trim, rot=(0, 0.45, 0)),
        box('CAT_Portal', (4.5, 1.3, 6.4), (0, -16.1, 3.4), trim),
        box('CAT_Door', (3.3, 0.3, 5.2), (0, -16.82, 2.8), wood),
        cyl('CAT_RoseFrame', 2.05, 0.55, (0, -16.25, 11.4), trim, rot=(math.pi / 2, 0, 0), verts=24),
        cyl('CAT_RoseGlass', 1.65, 0.7, (0, -16.32, 11.4), glass, rot=(math.pi / 2, 0, 0), verts=24),
        box('CAT_Tower', (5.0, 5.0, 7.5), (0, -13.8, 19.2), cream),
        box('CAT_TowerCornice', (5.4, 5.4, 0.6), (0, -13.8, 22.9), trim),
        box('CAT_BelfryX', (2.4, 5.2, 3.6), (0, -13.8, 20.0), wood),
        box('CAT_BelfryZ', (5.2, 2.4, 3.6), (0, -13.8, 20.0), wood),
        cone('CAT_Spire', 3.1, 0.01, 6.8, (0, -13.8, 26.5), roof, rot=(0, 0, math.pi / 4)),
        box('CAT_CrossV', (0.22, 0.22, 1.8), (0, -13.8, 30.5), gold),
        box('CAT_CrossH', (1.0, 0.22, 0.22), (0, -13.8, 30.8), gold),
    ]
    for px in (-7.3, -3.8, 3.8, 7.3):
        ph = 15.2 if abs(px) < 5 else 10.6
        parts.append(box(f'CAT_Pilaster_{px}', (0.75, 1.25, ph), (px, -16.05, ph * 0.5 + 0.2), trim))
    for sx in (-3.8, 3.8):
        parts.append(box(f'CAT_Turret_{sx}', (1.4, 1.4, 3.6), (sx, -15.8, 17.2), cream))
        parts.append(cone(f'CAT_TurretSpire_{sx}', 0.95, 0.01, 2.8, (sx, -15.8, 20.4), roof, rot=(0, 0, math.pi / 4)))
    for sx in (-7.3, 7.3):
        parts.append(box(f'CAT_Pin_{sx}', (1.15, 1.15, 2.6), (sx, -15.8, 12.1), cream))
        parts.append(cone(f'CAT_PinSpire_{sx}', 0.8, 0.01, 2.2, (sx, -15.8, 14.5), roof, rot=(0, 0, math.pi / 4)))
    return parts


def export_asset(name, objs, out_path):
    select_only(objs)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        use_selection=True,
        export_yup=True,
    )
    tris = 0
    dims = []
    for ob in objs:
        if ob.type == 'MESH':
            tris += len(ob.data.polygons)
            dims.append(tuple(round(v, 2) for v in ob.dimensions))
    print(f'EXPORTED {name} -> {out_path} objects={len(objs)} polygons={tris} size={out_path.stat().st_size}')


def main():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for block in (bpy.data.meshes, bpy.data.cameras, bpy.data.lights):
        for item in list(block):
            block.remove(item)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0

    try:
        root = Path(__file__).resolve().parents[2]
    except Exception:
        root = Path.cwd()
    out_dir = root / 'web' / 'assets' / 'models'
    out_dir.mkdir(parents=True, exist_ok=True)

    builders = [
        ('caex', build_caex, out_dir / 'caex.glb'),
        ('excavadora', build_excavadora, out_dir / 'excavadora.glb'),
        ('bus_minero', build_bus, out_dir / 'bus_minero.glb'),
        ('catedral_calama', build_catedral, out_dir / 'catedral_calama.glb'),
    ]
    for name, fn, path in builders:
        objs = fn()
        bpy.context.view_layer.update()
        for ob in objs:
            print(f'  {name}: {ob.name} dims={tuple(round(v,2) for v in ob.dimensions)} loc={tuple(round(v,2) for v in ob.location)}')
        export_asset(name, objs, path)

    blend_path = Path(tempfile.gettempdir()) / 'calama_heroes.blend'
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), copy=True)
    print(f'SAVED_BLEND {blend_path}')


if __name__ == '__main__':
    main()
