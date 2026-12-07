"""Read the Talent tab from both language packs of the installed game."""
import io
import mmap
import re
import xml.etree.ElementTree as ET
from pathlib import Path


def read_pack(path, parse_pack):
    raw = path.read_bytes()
    return raw, {entry["name"].casefold(): entry for entry in parse_pack(raw)[0]}


def geometry(element):
    return [int(element.get(k, "0")) for k in ("x", "y", "Width", "Height")]


def surface(element):
    return element.find("Resource/FrameImage").get("FileName").replace("\\", "/").casefold()


def string(element, child="Text"):
    return element.find(child).get("String", "").replace(r"\r", "\n").strip()


def read_panels(client, parse_pack, unpack):
    panels = {}
    paths = [client / f"Idiomas/{lang}/resources/interfaces.pck" for lang in ("es", "en")]
    for lang, path in zip(("es", "en"), paths):
        raw, entries = read_pack(path, parse_pack)

        def xml(name):
            data = unpack(raw, entries[name])
            if data.startswith((b"\xff\xfe", b"\xfe\xff")):
                source = data.decode("utf-16")
            elif data.startswith(b"\xef\xbb\xbf"):
                source = data.decode("utf-8-sig")
            else:
                source = data.decode("cp1252")
            return ET.fromstring(source.strip("\ufeff\0 \r\n"))

        for filename in sorted(entries):
            match = re.fullmatch(r"1talent(\d+)_new\.xml", filename)
            if not match:
                continue
            page = int(match[1])
            outer = xml(filename)
            content = xml(filename.replace(".xml", "_content.xml"))
            outer_by_name = {item.get("Name"): item for item in outer}
            branch_names = [string(outer_by_name[f"Lab_Name_{n}"]) for n in (1, 2, 3)]
            panel = panels.setdefault(page, {"title": {}, "branches": {}})
            panel["title"][lang] = string(outer_by_name["Title"])
            panel["branches"][lang] = branch_names

            items = {}
            arrows = []
            labels = {}
            for item in content:
                name = item.get("Name", "")
                if match := re.fullmatch(r"(\d+)_Skill_(\d+)", name):
                    id = int(match[2])
                    if id in items:
                        raise ValueError(f"Duplicate skill {id} in panel {page}")
                    items[id] = geometry(item)
                elif item.tag == "IMAGEPICTURE":
                    frame = item.find("Resource/FrameImage")
                    if frame is not None and "/arrow_" in surface(item):
                        arrows.append([surface(item), *geometry(item)])
                elif item.tag == "LABEL" and (match := re.fullmatch(r"L2_(Name|Detail|Benefit)_(\d+)", name)):
                    text = string(item)
                    if text:
                        labels.setdefault(int(match[2]), {})[match[1]] = text

            if lang == "es":
                viewport = outer.find("SUBDIALOG")
                panel.update(width=int(content.get("Width")), height=int(content.get("Height")),
                             viewport=int(viewport.get("Height")), nodes=items, arrows=arrows,
                             background=surface(outer_by_name["Img_Back1"]),
                             branchArt=[surface(outer_by_name[f"Img_{n}"]) for n in (1, 2, 3)],
                             labels={})
            elif items != panel["nodes"] or arrows != panel["arrows"]:
                raise ValueError(f"Different talent positions in language packs for panel {page}")
            panel["labels"][lang] = labels
    return panels, paths


def save_panel_art(client, panels, target, parse_pack, unpack, image):
    path = client / "resources/surfaces.pck"
    with path.open("rb") as source, mmap.mmap(source.fileno(), 0, access=mmap.ACCESS_READ) as raw:
        entries = {entry["name"].casefold(): entry for entry in parse_pack(raw)[0]}
        render_art(client, panels, target, unpack, image, raw, entries)
        atlas_text = unpack(raw, entries["iconset/iconlist_skill.txt"])
        with image.open(io.BytesIO(unpack(raw, entries["iconset/iconlist_skill.dds"]))) as sheet:
            atlas_image = sheet.convert("RGBA")
    return path, atlas_text, atlas_image


def render_art(client, panels, target, unpack, image, raw, entries):
    target.mkdir(parents=True, exist_ok=True)
    exported = {}

    def save(name, fallback=None):
        if name in exported:
            return exported[name]
        loose = client / "surfaces" / name
        if loose.is_file():
            source = loose
        elif name in entries:
            source = io.BytesIO(unpack(raw, entries[name]))
        elif fallback:
            return save(fallback)
        else:
            raise ValueError(f"Missing client texture: {name}")
        stem = Path(name).stem
        file = target / f"{stem}.png"
        with image.open(source) as bitmap:
            bitmap.convert("RGBA").save(file)
        exported[name] = f"/talent-panel/{file.name}"
        return exported[name]

    for panel in panels.values():
        game_background = panel["background"]
        game_heading = game_background.replace(".tga", "_title.tga")
        panel["background"] = save(game_background)
        panel["branchArt"] = [save(bitmap, game_heading) for bitmap in panel["branchArt"]]
        panel["arrows"] = [[save(bitmap), *rect] for bitmap, *rect in panel["arrows"]]
    for name in ("sm/smframe/talent_line.tga", "sm/smframe/titlepicture.tga",
                 "sm/smicon/iconback_gray.tga", "dg/button/treeplus_1.tga",
                 "dg/button/treeplus_3.tga", "sm/smwindow/dialog_small.tga"):
        save(name)
