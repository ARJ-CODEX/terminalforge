#!/usr/bin/env python3
"""TerminalForge icon by A.R.J. Clean flat 2D, transparent outside the frame,
glossy black only inside, gold prompt chevron and underscore, vivid red cursor
block. No white or off-white anywhere. The frame occupies about 75% of the
canvas so circle, squircle, and rounded launcher masks never crop it."""
from PIL import Image, ImageDraw, ImageChops
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 4096
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
u = S / 512.0

def rr(box, r, **kw):
    d.rounded_rectangle([v * u for v in box], radius=r * u, **kw)

# Frame: glossy black rounded square with a gold rim, inset to ~75% (64..448).
rr([64, 64, 448, 448], 88, fill=(10, 10, 12, 255))
rr([64, 64, 448, 448], 88, outline=(212, 160, 32, 255), width=int(9 * u))
# Gloss sheen clipped strictly inside the frame.
sheen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(sheen).polygon(
    [(96 * u, 448 * u), (300 * u, 64 * u), (410 * u, 64 * u), (210 * u, 448 * u)],
    fill=(255, 205, 80, 14))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle(
    [72 * u, 72 * u, 440 * u, 440 * u], radius=82 * u, fill=255)
sheen.putalpha(ImageChops.multiply(sheen.getchannel("A"), mask))
img.alpha_composite(sheen)
d = ImageDraw.Draw(img)

# Terminal window outline inside the frame (dark gold, flat).
rr([118, 140, 394, 372], 26, outline=(150, 105, 20, 255), width=int(10 * u))
# Title bar dots: gold, gold, red.
for cx, color in [(152, (230, 178, 45, 255)), (188, (230, 178, 45, 255)),
                  (224, (216, 28, 40, 255))]:
    d.ellipse([(cx - 13) * u, 159 * u, (cx + 13) * u, 185 * u], fill=color)
d.line([118 * u, 204 * u, 394 * u, 204 * u], fill=(150, 105, 20, 255), width=int(8 * u))

# Prompt chevron ">" in glossy gold, bold flat strokes with round joints.
gold = (230, 178, 45, 255)
pts = [(168, 244), (228, 292), (168, 340)]
d.line([(x * u, y * u) for x, y in pts], fill=gold, width=int(34 * u), joint="curve")
for x, y in pts:
    d.ellipse([(x - 17) * u, (y - 17) * u, (x + 17) * u, (y + 17) * u], fill=gold)
# Underscore after the chevron.
rr([252, 322, 322, 348], 12, fill=gold)
# Vivid red cursor block.
rr([336, 322, 368, 348], 8, fill=(216, 28, 40, 255))

master = img.resize((1024, 1024), Image.LANCZOS)
master.save(os.path.join(ROOT, "icon-1024.png"))
for size, name in [(512, "icon-512.png"), (192, "icon-192.png"),
                   (180, "apple-touch-icon.png"), (512, "icon-maskable-512.png")]:
    master.resize((size, size), Image.LANCZOS).save(os.path.join(ROOT, name))
master.resize((64, 64), Image.LANCZOS).save(
    os.path.join(ROOT, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

sheet = Image.new("RGB", (1400, 900), (70, 70, 78))
sd = ImageDraw.Draw(sheet)

def masked(size, shape):
    im = master.resize((size, size), Image.LANCZOS)
    m = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(m)
    if shape == "circle":
        md.ellipse([0, 0, size, size], fill=255)
    elif shape == "squircle":
        md.rounded_rectangle([0, 0, size, size], radius=int(size * 0.36), fill=255)
    else:
        md.rounded_rectangle([0, 0, size, size], radius=int(size * 0.22), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, (0, 0), m)
    return out

x = 40
for shape in ["circle", "squircle", "rounded"]:
    sheet.paste(masked(300, shape), (x, 40), masked(300, shape))
    sd.text((x + 90, 355), shape, fill=(240, 220, 160))
    x += 340
x = 40
for size in [192, 128, 96, 64, 48, 32]:
    im = master.resize((size, size), Image.LANCZOS)
    sheet.paste(im, (x, 460), im)
    sd.text((x, 470 + size), f"{size}px", fill=(240, 220, 160))
    x += size + 60
sheet.save(os.path.join(ROOT, "icon-contact-sheet.png"))
print("icons written")
