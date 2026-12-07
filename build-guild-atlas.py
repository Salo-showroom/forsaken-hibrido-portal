#!/usr/bin/env python3
"""
Builds native Forsaken World IconList_Guild<ServerID>.dds (uncompressed A8R8G8B8)
and IconList_Guild<ServerID>.txt from approved guild & alliance emblems,
and normalizes uploaded images (PNG/JPG/BMP/WEBP, up to 5 MB) to crisp 32x32 RGBA PNGs.

Each atlas cell is W=68 x H=32 pixels (double native 16x16 size for crisp in-game icons):
  - Right 32x32 (x=36..67): Guild's own emblem
  - Left  32x32 (x=0..31):  Alliance emblem (if guild has an approved alliance emblem),
                            otherwise transparent alpha=0.
"""
import base64
import io
import json
import math
import os
import struct
import sys
import tempfile
from PIL import Image

Image.MAX_IMAGE_PIXELS = 25000000


def normalize_to_32x32_png_b64(raw_bytes):
    img = Image.open(io.BytesIO(raw_bytes)).convert("RGBA")
    w, h = img.size
    if w != h:
        side = min(w, h)
        left = (w - side) // 2
        top = (h - side) // 2
        img = img.crop((left, top, left + side, top + side))
    if img.size != (32, 32):
        img = img.resize((32, 32), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def write_dds_a8r8g8b8(rgba_img, out_path):
    w, h = rgba_img.size
    pixels = rgba_img.tobytes("raw", "BGRA")
    # 124-byte DDS_HEADER + 4-byte magic "DDS "
    DDSD_CAPS = 0x1
    DDSD_HEIGHT = 0x2
    DDSD_WIDTH = 0x4
    DDSD_PITCH = 0x8
    DDSD_PIXELFORMAT = 0x1000
    DDPF_ALPHAPIXELS = 0x1
    DDPF_RGB = 0x40
    DDSCAPS_TEXTURE = 0x1000

    flags = DDSD_CAPS | DDSD_HEIGHT | DDSD_WIDTH | DDSD_PITCH | DDSD_PIXELFORMAT
    pitch = w * 4
    header = struct.pack(
        "<4s7I44s8I5I",
        b"DDS ",
        124,
        flags,
        h,
        w,
        pitch,
        0,
        0,
        b"\x00" * 44,
        32,
        DDPF_RGB | DDPF_ALPHAPIXELS,
        0,
        32,
        0x00FF0000,  # R mask
        0x0000FF00,  # G mask
        0x000000FF,  # B mask
        0xFF000000,  # A mask
        DDSCAPS_TEXTURE,
        0,
        0,
        0,
        0,
    )
    parent = os.path.dirname(out_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".dds_", suffix=".tmp", dir=parent or ".")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(header)
            fh.write(pixels)
        os.replace(tmp, out_path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def next_pow2(v):
    p = 64
    while p < v:
        p *= 2
    return p


def build_atlas(payload):
    active_emblems = payload.get("active_emblems") or {}
    alliance_emblems = payload.get("alliance_emblems") or {}
    out_dirs = payload.get("out_dirs") or []
    server_ids = payload.get("server_ids") or [2, 1, 10]

    # Map kid -> alliance emblem image_b64 (if guild is part of an approved alliance emblem)
    alliance_by_kid = {}
    for _pk, ae in alliance_emblems.items():
        img_b64 = ae.get("image_b64") or ""
        if not img_b64:
            continue
        for k in ae.get("kids") or []:
            alliance_by_kid[str(int(k))] = img_b64

    entries = []
    for k_str in sorted(active_emblems.keys(), key=lambda x: int(x)):
        item = active_emblems[k_str]
        img_b64 = item.get("image_b64") or ""
        if not img_b64:
            continue
        entries.append((int(k_str), img_b64, alliance_by_kid.get(str(int(k_str)))))

    # Always reserve slot 0 for default transparent entry 0_0.dds, then all active guilds
    # Double size: 32x32 guild emblem + 4px gap + 32x32 alliance emblem = 68x32 per cell
    CELL_W = 68
    CELL_H = 32
    ICON_S = 32
    GAP_X = 4
    total_cells = max(1, len(entries) + 1)
    cols = 7
    rows = max(1, math.ceil(total_cells / cols))
    tex_w = next_pow2(cols * CELL_W)
    tex_h = next_pow2(rows * CELL_H)
    atlas = Image.new("RGBA", (tex_w, tex_h), (0, 0, 0, 0))

    for idx, (kid, g_b64, a_b64) in enumerate(entries, start=1):
        r = idx // cols
        c = idx % cols
        ox = c * CELL_W
        oy = r * CELL_H
        g_img = Image.open(io.BytesIO(base64.b64decode(g_b64))).convert("RGBA")
        if g_img.size != (ICON_S, ICON_S):
            g_img = g_img.resize((ICON_S, ICON_S), Image.Resampling.LANCZOS)
        # Right 32x32 = guild emblem (direct RGBA copy so anti-aliased edges keep full alpha)
        atlas.paste(g_img, (ox + ICON_S + GAP_X, oy))
        if a_b64:
            a_img = Image.open(io.BytesIO(base64.b64decode(a_b64))).convert("RGBA")
            if a_img.size != (ICON_S, ICON_S):
                a_img = a_img.resize((ICON_S, ICON_S), Image.Resampling.LANCZOS)
            # Left 32x32 = alliance emblem (just to the left of the guild emblem!)
            atlas.paste(a_img, (ox, oy))

    written = []
    for out_dir in out_dirs:
        if not out_dir:
            continue
        os.makedirs(out_dir, exist_ok=True)
        for sid in server_ids:
            dds_path = os.path.join(out_dir, f"IconList_Guild{sid}.dds")
            txt_path = os.path.join(out_dir, f"IconList_Guild{sid}.txt")
            write_dds_a8r8g8b8(atlas, dds_path)
            lines = [str(CELL_W), str(CELL_H), str(rows), str(cols), "0_0.dds"]
            for kid, _g, _a in entries:
                lines.append(f"{sid}_{kid}.dds")
            while len(lines) < 4 + rows * cols:
                lines.append("")
            fd, tmp_txt = tempfile.mkstemp(prefix=".txt_", suffix=".tmp", dir=out_dir)
            try:
                with os.fdopen(fd, "wb") as fh:
                    fh.write(("\r\n".join(lines) + "\r\n").encode("ascii"))
                os.replace(tmp_txt, txt_path)
            except Exception:
                try:
                    os.unlink(tmp_txt)
                except OSError:
                    pass
                raise
            written.append(dds_path)

    return {
        "ok": True,
        "guild_count": len(entries),
        "alliance_count": sum(1 for _, _, a in entries if a),
        "cell_size": [CELL_W, CELL_H],
        "texture_size": [tex_w, tex_h],
        "written": written,
    }


def main():
    raw = sys.stdin.read()
    payload = json.loads(raw) if raw.strip() else {}
    mode = payload.get("mode") or "build_atlas"
    if mode == "normalize":
        try:
            data_b64 = payload.get("image_b64") or ""
            raw_img = base64.b64decode(data_b64)
            out_b64 = normalize_to_32x32_png_b64(raw_img)
            sys.stdout.write(json.dumps({"ok": True, "image_b64": out_b64}) + "\n")
        except Exception:
            sys.stdout.write(json.dumps({"ok": False, "error": "INVALID_IMAGE"}) + "\n")
    elif mode == "build_atlas":
        res = build_atlas(payload)
        sys.stdout.write(json.dumps(res) + "\n")
    else:
        sys.stdout.write(json.dumps({"ok": False, "error": "UNKNOWN_MODE"}) + "\n")


if __name__ == "__main__":
    main()
