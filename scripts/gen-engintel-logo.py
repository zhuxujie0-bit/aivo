#!/usr/bin/env python3
"""
ENGINTEL logo asset extractor.

Produces production-ready, transparent-background logo variants from the official
registered company mark at public/brand/engintel-logo-source.jpg (white bg, orange
atom mark + black "Engintel" wordmark + gray Chinese company name).

This does NOT redesign the logo. It extracts the existing geometry, knocks out the
white background with an anti-aliased alpha ramp, decontaminates orange edges (kills
white fringe on dark UI), and recolors ONLY the wordmark/Chinese text for dark/light
surfaces. The orange mark keeps its exact source color (253,116,19).

Method: numpy + PIL threshold extraction (deterministic, lossless edges). The source
jpg is opened read-only and never modified.

Run:  python3 scripts/gen-engintel-logo.py
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "public", "brand", "engintel-logo-source.jpg")
OUT = os.path.join(ROOT, "public", "brand")

ORANGE = (253, 116, 19)          # exact source mark color (flat, std < 12)
WHITE_INK = (255, 255, 255)      # wordmark recolor for dark UI
DARK_INK = (26, 26, 46)          # #1A1A2E — wordmark recolor for light UI

# Alpha ramp: anything at/below INK_FULL min-channel is fully opaque; white (>=BG_LO)
# is transparent; linear anti-aliased ramp between. Chinese ink min-channel ~57, so
# INK_FULL=95 keeps it solid instead of semi-transparent.
INK_FULL = 95
BG_LO = 236

# Orangeness split: r-b > this => mark pixel (keep orange), else text pixel (recolor).
ORANGE_RB = 55

# Chinese line lives below this source y (used to drop it from the no-CN lockups).
CN_Y = 442


def load():
    im = Image.open(SRC).convert("RGB")
    return np.asarray(im).astype(np.int16)


def alpha_ramp(minc):
    a = (BG_LO - minc).astype(np.float32) / float(BG_LO - INK_FULL)
    return np.clip(a, 0.0, 1.0)


def render(a, ink_color, drop_cn=False):
    """Full-image RGBA. orange->ORANGE const, text->ink_color, white->transparent."""
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    minc = a.min(axis=2)
    alpha = alpha_ramp(minc)
    H, W, _ = a.shape

    is_orange = (r - b) > ORANGE_RB

    out = np.zeros((H, W, 4), dtype=np.uint8)
    # default: text color
    out[:, :, 0] = ink_color[0]
    out[:, :, 1] = ink_color[1]
    out[:, :, 2] = ink_color[2]
    # orange pixels -> flat orange (edge decontam: constant color at partial alpha
    # means no white halo on any background)
    out[is_orange, 0] = ORANGE[0]
    out[is_orange, 1] = ORANGE[1]
    out[is_orange, 2] = ORANGE[2]
    out[:, :, 3] = (alpha * 255).astype(np.uint8)

    if drop_cn:
        # blank the Chinese line: text pixels (non-orange) below CN_Y on the right
        ys = np.arange(H)[:, None]
        cn = (~is_orange) & (ys >= CN_Y) & (np.arange(W)[None, :] > 600)
        out[cn, 3] = 0
    return out


def content_bbox(rgba, pad=6, x_range=None, y_range=None):
    al = rgba[:, :, 3]
    m = al > 8
    if x_range:
        m2 = np.zeros_like(m)
        m2[:, x_range[0]:x_range[1]] = m[:, x_range[0]:x_range[1]]
        m = m2
    if y_range:
        m2 = np.zeros_like(m)
        m2[y_range[0]:y_range[1], :] = m[y_range[0]:y_range[1], :]
        m = m2
    ys, xs = np.where(m)
    x0, x1 = xs.min() - pad, xs.max() + 1 + pad
    y0, y1 = ys.min() - pad, ys.max() + 1 + pad
    H, W = al.shape
    return max(0, x0), max(0, y0), min(W, x1), min(H, y1)


def save(rgba, x0, y0, x1, y1, name, square=False):
    crop = rgba[y0:y1, x0:x1]
    if square:
        h, w = crop.shape[:2]
        s = max(h, w)
        canvas = np.zeros((s, s, 4), dtype=np.uint8)
        oy, ox = (s - h) // 2, (s - w) // 2
        canvas[oy:oy + h, ox:ox + w] = crop
        crop = canvas
    Image.fromarray(crop, "RGBA").save(os.path.join(OUT, name))
    print(f"  {name:32s} {crop.shape[1]}x{crop.shape[0]}")
    return crop


def recompose(mark, word, gap, name, pad=12):
    """Compose mark (full height) + wordmark (vertically centered to mark), source gap."""
    mh, mw = mark.shape[:2]
    wh, ww = word.shape[:2]
    H = mh + 2 * pad
    W = pad + mw + gap + ww + pad
    canvas = np.zeros((H, W, 4), dtype=np.uint8)
    canvas[pad:pad + mh, pad:pad + mw] = mark
    wy = pad + (mh - wh) // 2
    wx = pad + mw + gap
    canvas[wy:wy + wh, wx:wx + ww] = word
    Image.fromarray(canvas, "RGBA").save(os.path.join(OUT, name))
    print(f"  {name:32s} {W}x{H} (recomposed, gap={gap})")


def main():
    a = load()
    dark = render(a, WHITE_INK)           # wordmark+cn white
    light = render(a, DARK_INK)           # wordmark+cn #1A1A2E
    dark_nocn = render(a, WHITE_INK, drop_cn=True)
    light_nocn = render(a, DARK_INK, drop_cn=True)

    print("Writing assets to public/brand/:")

    # 1. MARK only (orange) — square. Use mark x-region (left of wordmark).
    mb = content_bbox(dark, pad=10, x_range=(0, 620))
    save(dark, *mb, "engintel-mark.png", square=True)

    # 2. Wordmark (Engintel only) — right of mark, above Chinese.
    wb = content_bbox(dark_nocn, pad=8, x_range=(600, a.shape[1]), y_range=(0, CN_Y))
    save(dark, *wb, "engintel-wordmark-dark.png")
    save(light, *wb, "engintel-wordmark-light.png")

    # 3. Full lockup mark+wordmark (no Chinese).
    # NOTE: the source vertically centers the mark against the wordmark+Chinese
    # two-line block, so a plain crop of the no-Chinese lockup leaves the wordmark
    # floating ~14% high. We recompose: mark at full height, wordmark vertically
    # centered to the mark, preserving the EXACT source horizontal gap (edge-to-edge
    # measured from source coords — spacing fidelity kept, only vertical position is
    # the legitimate sub-lockup derivation). The CN lockup (§4) is balanced — left as a crop.
    mtx0, mty0, mtx1, mty1 = content_bbox(dark, pad=0, x_range=(0, 620))           # mark tight
    wtx0, wty0, wtx1, wty1 = content_bbox(dark_nocn, pad=0, x_range=(600, a.shape[1]), y_range=(0, CN_Y))  # wordmark tight
    gap = wtx0 - mtx1  # exact source edge-to-edge gap
    for src, name in ((dark, "engintel-logo-dark.png"), (light, "engintel-logo-light.png")):
        mark = src[mty0:mty1, mtx0:mtx1]
        word = src[wty0:wty1, wtx0:wtx1]
        recompose(mark, word, gap, name)

    # 4. Full lockup with Chinese company name.
    cb = content_bbox(dark, pad=14)
    save(dark, *cb, "engintel-lockup-cn-dark.png")
    save(light, *cb, "engintel-lockup-cn-light.png")

    # QA contact sheet: each asset composited on #0d0d1a, #111118, white.
    qa(["engintel-mark.png", "engintel-logo-dark.png", "engintel-logo-light.png",
        "engintel-wordmark-dark.png", "engintel-wordmark-light.png",
        "engintel-lockup-cn-dark.png", "engintel-lockup-cn-light.png"])


def qa(names):
    bgs = [(13, 13, 26), (17, 17, 24), (255, 255, 255)]
    pad = 30
    tw = 520
    rows = []
    for n in names:
        im = Image.open(os.path.join(OUT, n)).convert("RGBA")
        scale = min(1.0, (tw - 2 * pad) / im.width)
        if scale < 1.0:
            im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
        ch = im.height + 2 * pad
        strip = Image.new("RGBA", (tw * 3, ch))
        for i, bg in enumerate(bgs):
            cell = Image.new("RGBA", (tw, ch), bg + (255,))
            cell.alpha_composite(im, (pad, pad))
            strip.alpha_composite(cell, (i * tw, 0))
        rows.append(strip)
    H = sum(r.height for r in rows)
    sheet = Image.new("RGBA", (tw * 3, H), (40, 40, 40, 255))
    y = 0
    for r in rows:
        sheet.alpha_composite(r, (0, y))
        y += r.height
    p = os.path.join(ROOT, "qa-engintel-logo-contactsheet.png")
    sheet.convert("RGB").save(p)
    print(f"QA contact sheet: {p}")


if __name__ == "__main__":
    main()
