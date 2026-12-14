# -*- coding: utf-8 -*-
"""Turn the Doubao art hand-off into engine-ready files.

Source : ../博物馆潜行_美术/处理_切片
Output : public/assets/{materials,atlases}  +  src/data/props_meta.json
"""
from pathlib import Path
import json
import shutil
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT.parent / "博物馆潜行_美术" / "处理_切片"
OUT_MAT = ROOT / "public" / "assets" / "materials"
OUT_ATLAS = ROOT / "public" / "assets" / "atlases"
OLD_ART = Path(r"C:\Users\HUAWEI\Doubao\chats\2026-12-14\new-chat\角色设计\道具")

OUT_MAT.mkdir(parents=True, exist_ok=True)
OUT_ATLAS.mkdir(parents=True, exist_ok=True)

THEMES = [
    # key, floor file, wall file, face crop top (64px tall), wall-top base colour
    ("public",   "M01_公共区_地面.png",   "M02_公共区_墙面.png",     110, "#0c1322"),
    ("ancient",  "M03_东方古物馆_地面.png", "M04_东方古物馆_墙面.png",  62, "#170d12"),
    ("clock",    "M05_钟表机械馆_地面.png", "M06_钟表机械馆_墙面.png",  76, "#0c1416"),
    ("gallery",  "M07_画馆长廊_地面.png",  "M08_画馆长廊_墙面.png",    136, "#170d15"),
    ("astro",    "M09_天文宝石馆_地面.png", "M10_天文宝石馆_墙面.png",  48, "#080d1c"),
    ("service",  "M11_后勤区_地面.png",    "M12_后勤区_墙面.png",     100, "#0b1220"),
    ("vent",     "M13_通风管道_地面.png",  "M14_通风管道_墙面.png",    96, "#0a111c"),
]


def mirror_floor(src: Image.Image) -> Image.Image:
    """2x2 mirror tile -> seamless 512px period, less visible repetition."""
    w, h = src.size
    out = Image.new("RGBA", (w * 2, h * 2))
    out.paste(src, (0, 0))
    out.paste(src.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (w, 0))
    out.paste(src.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (0, h))
    out.paste(src.transpose(Image.Transpose.ROTATE_180), (w, h))
    return out


def wall_face(wall: Image.Image, top: int) -> Image.Image:
    """64px tall slice of the wall swatch, mirrored horizontally to 512 wide."""
    face = wall.crop((0, top, 256, top + 64))
    out = Image.new("RGBA", (512, 64))
    out.paste(face, (0, 0))
    out.paste(face.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (256, 0))
    return out


def main() -> None:
    for key, floor_name, wall_name, face_top, _ in THEMES:
        floor = Image.open(SRC / "材质_256" / floor_name).convert("RGBA")
        wall = Image.open(SRC / "材质_256" / wall_name).convert("RGBA")
        mirror_floor(floor).save(OUT_MAT / f"{key}_floor.png")
        wall.save(OUT_MAT / f"{key}_wall.png")
        wall_face(wall, face_top).save(OUT_MAT / f"{key}_face.png")

    # atlases (96x96 cells, 4 cols x 3 rows)
    for i in range(1, 9):
        name = f"P0{i}_atlas_96.png"
        img = Image.open(SRC / "图集_atlas96" / name).convert("RGBA")
        if i == 2:
            # P02-03 red pillar had a stray vertical copper line at the right edge.
            cell = img.crop((192, 0, 288, 96))
            px = cell.load()
            for y in range(cell.height):
                for x in range(74, cell.width):
                    r, g, b, a = px[x, y]
                    px[x, y] = (r, g, b, 0)
            img.paste(cell, (192, 0))
        img.save(OUT_ATLAS / f"p0{i}.png")

    # reuse the existing camera/prop atlases (still 96px scale, same style)
    shutil.copyfile(OLD_ART / "摄像头" / "摄像头_atlas_96px.png", OUT_ATLAS / "camera.png")
    shutil.copyfile(OLD_ART / "宝物" / "宝物_atlas_96px.png", OUT_ATLAS / "treasures.png")

    # actor pack v2: P-07 Mk-II (robot) and G-02 (guard) 4x3 atlases + skill icons
    actor_src = ROOT.parent / "角色_v2" / "处理_切片"
    for src_name, dst_name in [
        ("P07m2_A_atlas_96.png", "p07m2_a.png"),
        ("P07m2_B_atlas_96.png", "p07m2_b.png"),
        ("P07m2_C_atlas_96.png", "p07m2_c.png"),
        ("G02_A_atlas_96.png", "g02_a.png"),
        ("G02_B_atlas_96.png", "g02_b.png"),
    ]:
        shutil.copyfile(actor_src / "atlas96" / src_name, OUT_ATLAS / dst_name)

    out_ui = OUT_ATLAS.parent / "ui"
    out_ui.mkdir(parents=True, exist_ok=True)
    for src_name, dst_name in [
        ("icon_1_hook.png", "skill_hook.png"),
        ("icon_2_fold.png", "skill_fold.png"),
        ("icon_3_pulse.png", "skill_pulse.png"),
    ]:
        shutil.copyfile(actor_src / "帧" / src_name, out_ui / dst_name)

    # compact metadata for collider sizing
    manifest = json.loads((SRC / "素材清单.json").read_text(encoding="utf-8"))
    meta = {}
    for atk, atv in manifest["atlases"].items():
        for cell in atv["cells"]:
            meta[f"{atk.lower()}_{cell['index']:02d}"] = {
                "name": cell["name"],
                "w": cell["content_w"],
                "h": cell["content_h"],
            }
    (ROOT / "src" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "src" / "data" / "props_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print("prepared materials:")
    for p in sorted(OUT_MAT.glob("*.png")):
        print(" ", p.name)
    print("prepared atlases:")
    for p in sorted(OUT_ATLAS.glob("*.png")):
        print(" ", p.name)
    print("props metadata entries:", len(meta))


if __name__ == "__main__":
    main()
