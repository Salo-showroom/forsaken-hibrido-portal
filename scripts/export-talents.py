"""Export playable talents from the installed panel and matching definitions."""
import hashlib
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, r"H:\FW_Hibrido\Web\python-libs")
from PIL import Image
from client_talent_panels import read_panels, save_panel_art

ROOT = Path(__file__).resolve().parents[1]
DONOR = Path(r"I:\FW_Hibrido_Trabajo\Donantes\FWFree_v289")
CLIENT = Path(r"I:\FW_Hibrido_Trabajo\Pruebas\Cliente")
L2 = Path(r"H:\FW_Hibrido\Correcciones_20261114\Ertheia\Fuentes")
NATIVE = Path(r"I:\FW_Hibrido_Trabajo\Fuentes_Razas\Cliente\SMElementSkill")
FORMATS = Path(r"H:\FW_Hibrido\Trabajo_C\Hibrido\Informe_Habilidades_20261024\Formatos_nativos.json")
sys.path.insert(0, str(DONOR / "Herramientas"))
from clases_paquetes import parse_pack, unpack

L2_PROFILES = {
    17: (10, 5), 18: (11, 1), 19: (14, 1), 20: (11, 6), 21: (13, 3), 22: (13, 4),
    23: (14, 5), 24: (14, 8), 25: (10, 3), 26: (8, 1), 27: (8, 3), 28: (8, 5),
    29: (8, 6), 30: (9, 1), 31: (9, 6), 32: (9, 8), 33: (10, 6), 34: (11, 5),
    35: (12, 4), 36: (13, 1),
}
L2_RACES = {
    8: ("Humano L2", "L2 Human"), 9: ("Elfo L2", "L2 Elf"),
    10: ("Elfo oscuro", "Dark Elf"), 11: ("Orco", "Orc"), 12: ("Enano", "Dwarf"),
    13: ("Kamael", "Kamael"), 14: ("Ertheia", "Ertheia"),
}
# The old web grouped 16 distinct native screens under 9 keys.
FW_PROFESSIONS = [1, 1, 2, 3, 3, 4, 7, 8, 5, 5, 6, 6, 6, 3, 9, 9]
FW_RACES = ["Humano", "Elfo", "Hombre de piedra", "Humano", "Hermandad", "Enano", "Hermandad",
            "Elfo", "Humano", "Hermandad", "Humano", "Elfo", "Licántropo", "Licántropo", "Hermandad", "Licántropo"]
EXTRA_RULES = {
    37: "Modulo_24_Integracion/Cliente/FW06Rules.h",
    38: "Modulo_24_Integracion/Cliente/FW07Rules.h",
    39: "Modulo_24_Integracion/Cliente/FW08Rules.h",
    40: "Modulo_24_Integracion/DLL/FW13DRules.h",
    41: "Modulo_24_Integracion/DLL/FW13JRules.h",
    42: "Modulo_24_Integracion/DLL/FW13SRules.h",
    43: "Modulo_22_Warden/Runtime/FW22Rules.h",
    44: "Modulo_23_Elfos/Runtime/Ranger/FW23RRules.h",
    45: "Modulo_23_Elfos/Runtime/Marksman/FW23MRules.h",
}
EXTRA_ICON_PREFIXES = ["fw06", "fw07", "fw08", "fw13", "fw13", "fw13", "fw22", "fw23r", "fw23m"]
EXTRA_RACES = ["Demonio", "Demonio", "Hombre de piedra", "Humano", "Humano",
               "Humano", "Elfo / Licántropo", "Elfo", "Elfo"]
DONOR_CATALOGS = (
    "Modulo_03/Habilidades/Integracion_habilidades.json",
    "Modulo_08/Runtime/Catalogo_runtime.json",
    "Modulo_23_Elfos/Catalogo.json",
    "Modulo_24_Integracion/Descripciones/Habilidades_corregidas_ES.json",
    "Modulo_06/Runtime/TalentDescriptions.json",
)


def wide(text):
    return re.sub(r"\\x([0-9a-fA-F]{4})", lambda match: chr(int(match[1], 16)), text)


def l2_records():
    arrays = {name: list(map(int, re.findall(r"\d+", values))) for name, values in
              re.findall(r"(?:static )?const int (\w+)\[\]\s*=\{([^}]+)\}", (L2 / "L2TreeAM.h").read_text())}
    gates = {int(id): (int(points), arrays[pool]) for id, points, pool in
             re.findall(r"\{(\d+),(\d+),(\w+),\d+\}", (L2 / "L2TreeAM.h").read_text())}
    parents = {int(id): int(parent) for id, parent in
               re.findall(r"case (\d+):return (\d+);", (L2 / "L2Precedencias.h").read_text())}
    records = (L2 / "L2V2Records.h").read_text().splitlines()
    icons = {int(match[1]): match[2] for line in records
             if (match := re.match(r'^\{(\d+),[^"]+,"([^"]+)"', line))}
    rows = {}
    for line in records:
        if not re.match(r"^\{\d+,", line):
            continue
        fields, icon = line.split(',"', 1)
        prefix = fields[1:].split(",")
        if len(prefix) != 25:
            continue
        values = list(map(int, prefix[:20]))
        id, race, profession, branch, level, predecessor = values[0], *values[2:7]
        if values[17] or (race, profession) not in L2_PROFILES.values() or id >= 32560:
            continue
        name, desc = [wide(x) for x in re.findall(r'L"([^"]*)"', line)[:2]]
        size = values[18]
        power = 18880 <= id <= 18888 or 23700 <= id <= 23750
        levels = [60 + 30 * rank if id == 23800 else level + (5 if power else 2) * rank for rank in range(size)]
        minimum, pool = gates.get(id, (1, [predecessor]) if predecessor else (0, []))
        rows[id] = dict(id=id, name=name, description=desc, branch=branch, max=size, cost=1, levels=levels,
                        parent=parents.get(id, 0), parentPoints=1, minimum=minimum, pool=pool,
                        icon=icons.get(values[19], icon.split('"', 1)[0]) if race == 14 else icon.split('"', 1)[0])
    return rows


def integer_array(values):
    return list(map(int, re.findall(r"\d+", values)))


def native_node(id, node_branch, formats):
    src = (NATIVE / f"skill_{id}.h").read_text("gb18030")
    maximum = int(re.search(r"\bmaxlearn\s*=\s*(\d+);", src)[1])
    if maximum < 1 or not re.search(r"\borigintype\s*=\s*2;", src):
        raise ValueError(f"Skill {id} is not a ranked talent")
    native_name = re.search(r'\bname\s*=\s*L"([^"]*)"', src)[1]

    def scalar(method, default=0):
        value = re.search(rf"\b{method}\([^)]*\)[^{{]*\{{\s*return\s+(\d+)\s*;", src)
        return int(value[1]) if value else default

    def array(method):
        value = re.search(rf"\b{method}\([^)]*\)[^{{]*\{{\s*static int array\[\d+\]\s*=\s*\{{([^}}]+)\}}", src)
        return integer_array(value[1]) if value else []

    name, desc = formats.get(str(id), (native_name, ""))[:2]
    levels = array("GetTalentRequiredLevel") or [scalar("GetTalentRequiredLevel")] * maximum
    return dict(id=id, name=name, description=desc, branch=scalar("GetTalentBranch", node_branch + 1) - 1,
                max=maximum, cost=max(1, scalar("GetTalentSp", 1)), levels=levels,
                parent=0, parents=array("GetTalentList2"), parentPoints=scalar("GetTalentSum2"),
                minimum=scalar("GetTalentSum"), pool=array("GetTalentList"),
                icon=re.search(r'\bicon\s*=\s*"([^"]*)"', src)[1])


def extra_rules(path):
    source = path.read_text("utf-8")
    arrays = {key: integer_array(values) for key, values in re.findall(
        r"static const (?:int|unsigned) (\w+)\[\]\s*=\s*\{([^}]+)\}", source)}
    rules = {}
    block = re.search(r"static const Rule Rules\[\]\s*=\s*\{(.*?)\};", source, re.S)[1]
    for row in re.findall(r"\{([^}]+)\}", block):
        id, _, _, _, maximum, levels, pool, pool_count, points, parents, parent_count, needed = (
            part.strip() for part in row.split(",")
        )
        rules[int(id)] = dict(max=int(maximum), cost=1, levels=arrays[levels],
                              parent=0, parents=arrays.get(parents, [])[:int(parent_count)], parentPoints=int(needed),
                              minimum=int(points), pool=arrays.get(pool, [])[:int(pool_count)])
    return rules


def read_json(path):
    return json.loads(path.read_text("utf-8-sig"))


def export():
    panels, inputs = read_panels(CLIENT, parse_pack, unpack)
    panel_art = ROOT / "public/talent-panel"
    surface_pack, atlas_text, atlas = save_panel_art(CLIENT, panels, panel_art, parse_pack, unpack, Image)
    inputs.append(surface_pack)
    l2 = l2_records()
    inputs += [FORMATS, *(L2 / name for name in ("L2V2Records.h", "L2TreeAM.h", "L2Precedencias.h"))]
    formats = read_json(FORMATS)
    donor_paths = [DONOR / file for file in DONOR_CATALOGS]
    inputs += donor_paths
    base_catalog, juggernaut, elves, spanish, tormentor = map(read_json, donor_paths)
    donor = {}
    for entry in base_catalog["records"] + juggernaut + elves["skills"]:
        if entry.get("origin") == 2:
            donor[entry["id_candidate"]] = entry
    descriptions = {entry["id"]: entry["es"] for entry in reversed(spanish["rows"]) if entry["rank"] == 1}
    descriptions.update({int(id): text for id, text in tormentor.items()})

    lines = atlas_text.decode("gb18030").splitlines()
    width, height, _, columns = map(int, lines[:4])
    atlas_names = {Path(name.replace("\\", "/")).name.casefold(): index for index, name in enumerate(lines[4:])}
    loose = {path.name.casefold(): path for path in (CLIENT / "surfaces/Hibrido").rglob("*.dds")}
    loose_list = CLIENT / "surfaces/IconSet/IconList_Skill.txt"
    loose_image = CLIENT / "surfaces/IconSet/IconList_skill.dds"
    local_lines = loose_list.read_text("gb18030").splitlines()
    local_w, local_h, _, local_cols = map(int, local_lines[:4])
    local_names = {name.casefold(): index for index, name in enumerate(local_lines[4:])}
    local_atlas = Image.open(loose_image)
    inputs += [loose_list, loose_image]
    dest = ROOT / "public/icons"
    dest.mkdir(exist_ok=True)
    images = {}

    def save_icon(id, icon):
        key = Path(icon.replace("\\", "/")).name.casefold()
        if key not in images:
            if key in loose:
                with Image.open(loose[key]) as art:
                    cropped = art.convert("RGBA")
            elif key in atlas_names:
                index = atlas_names[key]
                x, y = index % columns * width, index // columns * height
                cropped = atlas.crop((x, y, x + width, y + height)).convert("RGBA")
            elif key in local_names:
                index = local_names[key]
                x, y = index % local_cols * local_w, index // local_cols * local_h
                cropped = local_atlas.crop((x, y, x + local_w, y + local_h)).convert("RGBA")
            else:
                images[key] = None
                return None
            if cropped.getchannel("A").getbbox() is None:
                images[key] = None
                return None
            file = dest / f"{id}.png"
            cropped.resize((48, 48), Image.Resampling.LANCZOS).save(file)
            images[key] = f"/icons/{file.name}?v=panel-1"
        return images[key]

    profiles = []
    legacy = set()
    for page, panel in panels.items():
        rule_path = DONOR / EXTRA_RULES[page] if page in EXTRA_RULES else None
        extras = extra_rules(rule_path) if rule_path else {}
        if rule_path:
            inputs.append(rule_path)
        family = "Lineage II" if page in L2_PROFILES else "Forsaken World"
        legacy_key = None
        if page in L2_PROFILES:
            race_id, profession = L2_PROFILES[page]
            race, race_en = L2_RACES[race_id]
            key = f"l2-{race_id}-{profession}"
        elif page <= len(FW_PROFESSIONS):
            legacy_key = f"fw-{FW_PROFESSIONS[page - 1]}"
            key = legacy_key if legacy_key not in legacy else f"fw-panel-{page:02d}"
            legacy.add(legacy_key)
            race = FW_RACES[page - 1]
            race_en = race
        else:
            key = f"fw-panel-{page:02d}"
            race = EXTRA_RACES[page - 37]
            race_en = race

        label = {lang: f"{race if lang == 'es' else race_en} · {title}" if family == "Lineage II" else title
                 for lang, title in panel["title"].items()}
        nodes = []
        labels = panel.pop("labels")
        for id, rect in panel.pop("nodes").items():
            # Some imported item names use the same numeric prefix for two columns.
            # The on-screen column comes from its position. Learning gates come from code.
            center = rect[0] + rect[2] / 2
            column = min(2, int(center / (panel["width"] / 3)))
            if id in l2 and family == "Lineage II":
                node = dict(l2[id])
            elif rule_path:
                row = donor[id]
                desc = descriptions.get(id, row.get("description_template", ""))
                desc = re.sub(r"%s", "", desc).replace("%%", "%")
                prefix = EXTRA_ICON_PREFIXES[page - 37]
                aliases = (f"{prefix}_skill_{id}.dds", f"fw13d_skill_{id}.dds",
                           f"fw13j_skill_{id}.dds", f"fw13s_skill_{id}.dds")
                icon = next((name for name in aliases if name in atlas_names), row["icon"])
                node = dict(id=id, name=row["name"], description=desc, branch=column, icon=icon, **extras[id])
            else:
                node = native_node(id, column, formats)

            node["box"] = rect
            if id in labels["es"] or id in labels["en"]:
                node["captions"] = {lang: content[id] for lang, content in labels.items() if id in content}
            if source_image := save_icon(id, node.pop("icon")):
                node["image"] = source_image
            nodes.append(node)

        profile = dict(key=key, race=race, name=panel["title"]["es"], label=label["es"], labels=label,
                       family=family, nodes=nodes, panel=panel)
        if legacy_key:
            profile["legacyKey"] = legacy_key
        profiles.append(profile)

    result = dict(level=90, budget=71, profiles=profiles, version="2026-11-14", panelRevision=1)
    temp = ROOT / "public/talents.json.next"
    temp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), "utf-8")
    temp.replace(ROOT / "public/talents.json")
    hashes = {}
    for path in inputs:
        with path.open("rb") as source:
            hashes[str(path)] = hashlib.file_digest(source, "sha256").hexdigest()
    (ROOT / "data/talent-sources.json").write_text(json.dumps(hashes, indent=2), "utf-8")
    print("Panels:", len(profiles), "nodes:", sum(len(p["nodes"]) for p in profiles),
          "arrows and sections:", sum(len(p["panel"]["arrows"]) for p in profiles),
          "nodes with icons:", sum("image" in node for p in profiles for node in p["nodes"]))


if __name__ == "__main__":
    export()
