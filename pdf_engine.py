"""
Renders a Program (see lib/types.ts) into either the branded PDF or a zip
of standalone PNGs — same pages, same pixels, two packagings.

This is the single source of truth for the rendering logic — both
`scripts/generate_pdf.py` (local CLI, for `npm run dev`), `api/generate-pdf.py`,
and `api/generate-images.py` (the Vercel Python Functions used in production)
import from here instead of keeping their own copies.

Ported from the h2o-gym-program-builder skill's scripts/pdf_theme_template.py —
keep the two in sync if the design changes.
"""

from __future__ import annotations

import contextlib
import os
import re
import tempfile
import urllib.error
import urllib.request
from io import BytesIO

from PIL import Image, ImageDraw, ImageFont

# Fonts are bundled in the repo (assets/fonts) so rendering is identical and
# portable across local dev, CI, and Vercel's Python runtime — no reliance on
# system font paths like /usr/share/fonts/truetype/dejavu that may not exist
# in a serverless environment.
_HERE = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.path.join(_HERE, "assets", "fonts")
if not os.path.isdir(FONT_DIR):
    FONT_DIR = None  # falls back to Pillow's built-in bitmap font


def font(name, size):
    if FONT_DIR is None:
        return ImageFont.load_default()
    return ImageFont.truetype(os.path.join(FONT_DIR, name), size)


F_TITLE = font("DejaVuSans-Bold.ttf", 62)
F_SUB = font("DejaVuSans-Bold.ttf", 28)
F_GROUP = font("DejaVuSans-Bold.ttf", 32)
F_NAME = font("DejaVuSans-Bold.ttf", 30)
F_META = font("DejaVuSans.ttf", 22)
F_SEQ = font("DejaVuSans-Bold.ttf", 28)
F_CHIP = font("DejaVuSans-Bold.ttf", 20)
F_SMALL = font("DejaVuSans.ttf", 19)
F_FOOT = font("DejaVuSans.ttf", 19)
F_BIG_NUM = font("DejaVuSans-Bold.ttf", 34)

# Black & white — no hue, pure grayscale. Training-day and cardio/rest
# pages used to be distinguished by purple vs. green; that distinction is
# now typographic/layout only (matches the app's black-and-white theme).
BG = (18, 18, 18)
PANEL = (32, 32, 32)
ROW_A = (26, 26, 26)
ROW_B = (20, 20, 20)
HEADER_BG = (8, 8, 8)
GROUP_BG = (235, 235, 235)
ACCENT = (245, 245, 245)
ACCENT_TEXT = (18, 18, 18)
TEXT = (245, 245, 245)
SUBTEXT = (170, 170, 170)
DIVIDER = (55, 55, 55)
CHIP_BG = (42, 42, 42)
FW_BG = ACCENT
FW_TEXT = ACCENT_TEXT

W = 1500
PAD = 56
THUMB = 176
ROW_H = 224
GROUP_H = 74
HEADER_H = 260
FOOT_H = 100


def square_thumb(path, size):
    """Raises on a bad/corrupt file — callers are expected to catch this and
    fall back to blank_thumb(); it deliberately doesn't swallow errors
    itself so a caller that *can* still tell the difference (e.g. to log
    which exercise's thumbnail failed) is able to."""
    im = Image.open(path).convert("RGB")
    w, h = im.size
    s = min(w, h)
    im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
    im = im.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size, size], radius=22, fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def blank_thumb(size):
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    d.rounded_rectangle([0, 0, size, size], radius=22, fill=(64, 64, 64, 255))
    return out


# How long to wait on a single remote thumbnail before giving up on it and
# falling back to the placeholder — generous enough for a normal CDN
# response, short enough that one dead link can't stall an entire
# multi-page PDF/image batch.
_REMOTE_THUMB_TIMEOUT_SECONDS = 6


def _download_remote_thumbnail(url: str) -> str | None:
    """Downloads a remote (http/https) exercise thumbnail to a temp file and
    verifies it's actually a decodable image before handing the path back.

    Returns the temp file path on success, or None on *any* failure — bad
    HTTP status, network timeout, DNS failure, or bytes that Pillow can't
    decode as an image. This function never raises: a single broken/renamed
    CDN file must not crash PDF or image generation for the rest of the
    program, it should just fall back to the blank placeholder for that one
    row (see _draw_exercise_row). The caller is responsible for deleting
    the returned temp file once it's done reading from it.
    """
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "gymapp-pdf-engine/1.0"})
        with urllib.request.urlopen(req, timeout=_REMOTE_THUMB_TIMEOUT_SECONDS) as resp:
            if resp.status != 200:
                return None
            data = resp.read()
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError, ValueError):
        return None

    if not data:
        return None

    suffix = os.path.splitext(url.split("?")[0])[1] or ".img"
    fd, tmp_path = tempfile.mkstemp(prefix="gymapp-thumb-", suffix=suffix)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        # Validate before handing back: Image.verify() confirms the bytes
        # actually decode as an image (catches truncated downloads, HTML
        # error pages served with a 200, etc.) without fully decoding pixel
        # data twice. verify() also leaves the file handle unusable
        # afterwards, so this is a throwaway check, not the real open.
        with Image.open(tmp_path) as check:
            check.verify()
    except Exception:
        with contextlib.suppress(OSError):
            os.remove(tmp_path)
        return None
    return tmp_path


def _text_w(draw, text, fnt):
    bbox = draw.textbbox((0, 0), text, font=fnt)
    return bbox[2] - bbox[0]


def draw_chip(draw, x, y, text, fnt, fg, bg, pad_x=14, pad_y=7, radius=13):
    tw = _text_w(draw, text, fnt)
    th = fnt.size if hasattr(fnt, "size") else 16
    draw.rounded_rectangle([x, y, x + tw + pad_x * 2, y + th + pad_y * 2], radius=radius, fill=bg)
    draw.text((x + pad_x, y + pad_y - 2), text, font=fnt, fill=fg)
    return tw + pad_x * 2


def sets_reps_label(ex):
    return f"{ex['sets']} sets x {ex['reps']} reps"


def weight_label(ex):
    w = ex["weight"]
    if w.get("kind") == "freeWeight":
        return "FREE WEIGHT"
    return f"{w['amount']} {w['unit']}"


def rest_label(seconds):
    if seconds and seconds % 60 == 0:
        return f"{seconds // 60} min"
    return f"{seconds}s"


# Mirrors lib/types.ts WARMUP_SUBGROUPS — fixed display order for the
# Warmup page's exercise groups.
WARMUP_SUBGROUPS = ("General Warm-up", "Lower Body", "Upper Body")


def _draw_exercise_row(draw, img, y, ex, thumb_dir, row_bg):
    """Draw one exercise row (thumbnail, seq badge, name, chips, detail
    line) at the given y; returns the y position after it (past the
    divider). Shared by build_training_day and build_cardio_page's warm-up
    section so a warm-up exercise and a training exercise render pixel-for-
    pixel the same way."""
    draw.rectangle([0, y, W, y + ROW_H], fill=row_bg)

    thumb_file = ex.get("thumbnailFile")
    thumb_url = ex.get("thumbnailUrl")
    thumb_path = os.path.join(thumb_dir, thumb_file) if thumb_file else None
    remote_tmp_path = None
    if not (thumb_path and os.path.exists(thumb_path)) and thumb_url and thumb_url.startswith(("http://", "https://")):
        # No local copy — this is a remote (e.g. Supabase-hosted) thumbnail,
        # so download+validate it into a temp file. `_download_remote_thumbnail`
        # already returns None instead of raising on any failure.
        remote_tmp_path = _download_remote_thumbnail(thumb_url)
        thumb_path = remote_tmp_path

    thumb = blank_thumb(THUMB)
    if thumb_path and os.path.exists(thumb_path):
        try:
            thumb = square_thumb(thumb_path, THUMB)
        except Exception:
            # Downloaded/validated fine but somehow still failed to decode
            # for cropping/resizing (or a local file on disk got corrupted)
            # — fall back to the placeholder rather than crash the page.
            thumb = blank_thumb(THUMB)
    if remote_tmp_path:
        with contextlib.suppress(OSError):
            os.remove(remote_tmp_path)

    ty = y + (ROW_H - THUMB) // 2
    img.paste(thumb, (PAD, ty), thumb)

    badge_r = 26
    bx, by = PAD - 10, ty - 10
    draw.ellipse([bx, by, bx + badge_r * 2, by + badge_r * 2], fill=ACCENT)
    seq_txt = str(ex["seq"])
    bbox = draw.textbbox((0, 0), seq_txt, font=F_SEQ)
    tw_, th_ = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text((bx + badge_r - tw_ / 2, by + badge_r - th_ / 2 - bbox[1]), seq_txt, font=F_SEQ, fill=ACCENT_TEXT)

    tx = PAD + THUMB + 40
    draw.text((tx, ty + 2), ex.get("machineName", "Exercise"), font=F_NAME, fill=TEXT)

    chip_y = ty + 46
    cx = tx
    cx += draw_chip(draw, cx, chip_y, sets_reps_label(ex), F_CHIP, TEXT, CHIP_BG) + 12
    is_fw = ex["weight"].get("kind") == "freeWeight"
    if is_fw:
        cx += draw_chip(draw, cx, chip_y, "FREE WEIGHT", F_CHIP, FW_TEXT, FW_BG) + 12

    chip_y2 = chip_y + 44
    if not is_fw:
        draw_chip(draw, tx, chip_y2, weight_label(ex), F_CHIP, TEXT, CHIP_BG)
    else:
        chip_y2 = chip_y  # no second chip row needed, pull the detail line up

    detail = f"Technique {ex.get('technique') or '-'} \u00b7 Rest {rest_label(ex.get('restSeconds', 0))}"
    draw.text((tx, chip_y2 + 46), detail, font=F_SMALL, fill=SUBTEXT)

    y += ROW_H
    draw.line([PAD, y, W - PAD, y], fill=DIVIDER, width=1)
    return y


def build_training_day(day, member, trainer, thumb_dir):
    groups = [g for g in day["groups"] if g["exercises"]]
    n_rows = sum(len(g["exercises"]) for g in groups)
    n_groups = len(groups)
    height = HEADER_H + n_groups * GROUP_H + n_rows * ROW_H + FOOT_H + PAD
    img = Image.new("RGB", (W, max(height, HEADER_H + FOOT_H + 200)), BG)
    draw = ImageDraw.Draw(img)

    draw.rectangle([0, 0, W, HEADER_H], fill=HEADER_BG)
    draw.rectangle([0, HEADER_H - 10, W, HEADER_H], fill=ACCENT)
    draw.text((PAD, 46), f"DAY {day['dayNumber']}", font=F_SUB, fill=ACCENT)
    draw.text((PAD, 88), day["label"] or "Training", font=F_TITLE, fill=TEXT)
    draw.text((PAD, 208), f"Member: {member}   |   Trainer: {trainer}", font=F_META, fill=SUBTEXT)

    y = HEADER_H + 20
    row_toggle = 0
    for g in groups:
        draw.rectangle([0, y, W, y + GROUP_H], fill=GROUP_BG)
        draw.text((PAD, y + 18), g["muscleGroup"].upper(), font=F_GROUP, fill=ACCENT_TEXT)
        y += GROUP_H

        for ex in g["exercises"]:
            row_bg = ROW_A if row_toggle % 2 == 0 else ROW_B
            row_toggle += 1
            y = _draw_exercise_row(draw, img, y, ex, thumb_dir, row_bg)

    draw.rectangle([0, img.height - FOOT_H, W, img.height], fill=PANEL)
    draw.text((PAD, img.height - FOOT_H + 20), "Ahmed Reda — Training Guide", font=F_FOOT, fill=SUBTEXT)
    return img


def build_rest_day(day, member, trainer):
    height = 620
    img = Image.new("RGB", (W, height), BG)
    draw = ImageDraw.Draw(img)

    draw.rectangle([0, 0, W, HEADER_H], fill=HEADER_BG)
    draw.rectangle([0, HEADER_H - 10, W, HEADER_H], fill=ACCENT)
    draw.text((PAD, 46), f"DAY {day['dayNumber']}", font=F_SUB, fill=ACCENT)
    draw.text((PAD, 88), "Rest Day", font=F_TITLE, fill=TEXT)
    draw.text((PAD, 208), f"Member: {member}   |   Trainer: {trainer}", font=F_META, fill=SUBTEXT)

    y = HEADER_H + 40
    draw.rounded_rectangle([PAD, y, W - PAD, y + 200], radius=18, fill=CHIP_BG)
    draw.text((PAD + 40, y + 40), "No training scheduled.", font=F_NAME, fill=TEXT)
    draw.text((PAD + 40, y + 90), "Focus on recovery: sleep, hydration, and light stretching.", font=F_META, fill=SUBTEXT)
    return img


def build_cardio_page(cardio, member, trainer, thumb_dir):
    warmup_exercises = cardio.get("warmupExercises", [])
    groups = [
        (sg, [ex for ex in warmup_exercises if ex.get("subgroup") == sg])
        for sg in WARMUP_SUBGROUPS
    ]
    groups = [(sg, exs) for sg, exs in groups if exs]
    n_rows = sum(len(exs) for _, exs in groups)
    n_groups = len(groups)

    schedule_h = GROUP_H + 40 + 130 + 40
    height = HEADER_H + schedule_h + n_groups * GROUP_H + n_rows * ROW_H + FOOT_H + PAD
    img = Image.new("RGB", (W, max(height, HEADER_H + schedule_h + FOOT_H + 100)), BG)
    draw = ImageDraw.Draw(img)

    draw.rectangle([0, 0, W, HEADER_H], fill=HEADER_BG)
    draw.rectangle([0, HEADER_H - 10, W, HEADER_H], fill=ACCENT)
    draw.text((PAD, 46), "EVERY TRAINING DAY", font=F_SUB, fill=ACCENT)
    draw.text((PAD, 88), "Warmup", font=F_TITLE, fill=TEXT)
    draw.text((PAD, 208), f"Member: {member}   |   Trainer: {trainer}", font=F_META, fill=SUBTEXT)

    y = HEADER_H + 30
    draw.rectangle([0, y, W, y + GROUP_H], fill=GROUP_BG)
    draw.text((PAD, y + 18), "SCHEDULE", font=F_GROUP, fill=ACCENT_TEXT)
    y += GROUP_H + 40

    items = [
        ("Cardio", f"{cardio.get('type') or 'Cardio'}"),
        ("Warm Up", f"{cardio.get('warmupMinutes', 0)} minutes"),
        ("Post Workout", f"{cardio.get('postWorkoutMinutes', 0)} minutes"),
        ("Rest Between Sets", f"{cardio.get('restBetweenSetsMinutes', 0)} minute(s)"),
    ]
    cx = PAD
    for label, val in items:
        chip_w = 320
        draw.rounded_rectangle([cx, y, cx + chip_w, y + 130], radius=18, fill=CHIP_BG)
        draw.text((cx + 24, y + 22), label, font=F_NAME, fill=TEXT)
        draw.text((cx + 24, y + 70), val, font=F_BIG_NUM, fill=ACCENT)
        cx += chip_w + 24
    y += 130 + 40

    row_toggle = 0
    for subgroup, exercises in groups:
        draw.rectangle([0, y, W, y + GROUP_H], fill=GROUP_BG)
        draw.text((PAD, y + 18), subgroup.upper(), font=F_GROUP, fill=ACCENT_TEXT)
        y += GROUP_H

        for ex in exercises:
            row_bg = ROW_A if row_toggle % 2 == 0 else ROW_B
            row_toggle += 1
            y = _draw_exercise_row(draw, img, y, ex, thumb_dir, row_bg)

    draw.rectangle([0, img.height - FOOT_H, W, img.height], fill=PANEL)
    draw.text((PAD, img.height - FOOT_H + 30), "Ahmed Reda — Training Guide", font=F_FOOT, fill=SUBTEXT)
    return img


def _slugify(text: str, fallback: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return slug or fallback


def _build_pages(program: dict, thumb_dir: str) -> list[tuple[str, Image.Image]]:
    """Build every page of the program as (filename_stub, PIL Image) pairs.

    Shared by `render_program_pdf` (assembles these into one PDF) and
    `render_program_images` (encodes each as a standalone PNG for the
    "Generate Images" zip) so the two outputs can never drift apart — same
    pixels either way, just packaged differently.
    """
    member = program.get("memberName") or "Member"
    trainer = program.get("trainerName") or "Trainer"

    pages = [("00-warmup", build_cardio_page(program.get("cardio", {}), member, trainer, thumb_dir))]
    for day in program.get("days", []):
        n = day.get("dayNumber", 0)
        stub = f"{n:02d}-day-{n}"
        if day.get("isRestDay"):
            pages.append((f"{stub}-rest", build_rest_day(day, member, trainer)))
        else:
            suffix = _slugify(day.get("label") or "", "training")
            pages.append((f"{stub}-{suffix}", build_training_day(day, member, trainer, thumb_dir)))
    return pages


def render_program_pdf(program: dict, thumb_dir: str) -> bytes:
    """Build the full multi-page PDF for a program and return it as bytes.

    `program` must already be "enriched": each exercise needs `machineName`
    and `thumbnailFile` (the basename of the thumbnail image inside
    `thumb_dir`, or None) set on it. See `enrich_program` in
    `api/generate-pdf.py` / `scripts/generate_pdf.py` for how that mapping
    gets applied from `data/machines.json`.
    """
    imgs = [img for _, img in _build_pages(program, thumb_dir)]

    buf = BytesIO()
    imgs[0].save(buf, format="PDF", save_all=True, append_images=imgs[1:])
    return buf.getvalue()


def render_program_images(program: dict, thumb_dir: str) -> list[tuple[str, bytes]]:
    """Same pages as `render_program_pdf`, each encoded as a standalone PNG.

    Returns (filename, png_bytes) pairs, sorted the same way the PDF pages
    are ordered (warm-up page first, then each day in order). The caller
    (`api/generate-images.py`) zips these — this function doesn't know
    anything about zip files, so it stays trivially testable/reusable.
    `program` must already be "enriched", same as `render_program_pdf`.
    """
    pages = _build_pages(program, thumb_dir)
    out: list[tuple[str, bytes]] = []
    for stub, img in pages:
        buf = BytesIO()
        img.save(buf, format="PNG")
        out.append((f"{stub}.png", buf.getvalue()))
    return out


def enrich_program(program: dict, machines_by_id: dict) -> dict:
    """Attach machineName / thumbnailFile to every exercise (including the
    Warmup card's, which also gets `subgroup` so build_cardio_page can group
    them into General Warm-up / Lower Body / Upper Body sections) — mirrors
    what the old Node route did with lib/machines-seed.ts. `machines_by_id`
    maps machine id -> {"name": ..., "thumbnailUrl": "/machines/...",
    "subgroup": ...} (see data/machines.json)."""

    def enrich_exercise(ex):
        m = machines_by_id.get(ex["machineId"])
        thumbnail_url = m.get("thumbnailUrl") if m else None
        # Keep any subdirectory (e.g. "frames/elliptical_trainer.jpg",
        # "icons/cat-cow.png") — not just the basename. thumbnailUrl is
        # always "/machines/<...>" (see data/machines.json), and thumb_dir
        # passed to render_program_pdf/_images is always ".../public/machines",
        # so stripping just that fixed "/machines/" prefix gives the right
        # path to join against thumb_dir. A bare basename() here silently
        # dropped every thumbnail that wasn't directly in public/machines/
        # (i.e. everything under frames/ or icons/) straight to the blank
        # placeholder — this was a real bug, not a hypothetical one.
        thumbnail_file = None
        if thumbnail_url and thumbnail_url.startswith("/machines/"):
            thumbnail_file = thumbnail_url[len("/machines/"):]
        return {
            **ex,
            "machineName": (m or {}).get("name", "Unknown machine"),
            "thumbnailFile": thumbnail_file,
            # Passed through raw (in addition to thumbnailFile above) so
            # _draw_exercise_row can fall back to downloading it when it's a
            # remote http(s) URL rather than a local "/machines/..." path —
            # see _download_remote_thumbnail.
            "thumbnailUrl": thumbnail_url,
            "subgroup": (m or {}).get("subgroup"),
        }

    cardio = program.get("cardio", {})

    return {
        **program,
        "cardio": {
            **cardio,
            "warmupExercises": [enrich_exercise(ex) for ex in cardio.get("warmupExercises", [])],
        },
        "days": [
            {
                **day,
                "groups": [
                    {**g, "exercises": [enrich_exercise(ex) for ex in g["exercises"]]}
                    for g in day["groups"]
                ],
            }
            for day in program.get("days", [])
        ],
    }
