"""Writes the share QR code and the app icons into web/site/. Run again only if the address
or the icon changes.

Needs: pip install segno pillow
"""
from pathlib import Path

import segno
from PIL import Image, ImageDraw

SITE = Path(__file__).resolve().parent.parent / "site"
URL = "https://barcode-pages-cm7.pages.dev/"

segno.make(URL, error="m").save(SITE / "qr.svg", scale=10, border=4, dark="#000", light="#fff")

# The launcher icon from ic_launcher_foreground.xml, on the app's background color, in its
# 108-unit grid. Its bars sit inside the 72-unit safe zone, so the same image works as maskable.
BG = "#1B1917"
RULE = ("#7BAFA9", (29, 78, 50, 3))
BARS = [(33, 3), (38, 1.5), (41.5, 4), (47.5, 1.5), (51, 3), (56, 1.5), (59.5, 4.5), (66, 1.5), (69.5, 3), (74, 1.5)]

svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><rect width="108" height="108" rx="20" fill="{BG}"/>']
svg += [f'<rect x="{x}" y="34" width="{w}" height="40" fill="#BFE0DA"/>' for x, w in BARS]
svg.append(f'<rect x="29" y="78" width="50" height="3" fill="{RULE[0]}"/></svg>')
(SITE / "icon.svg").write_text("".join(svg) + "\n")

for size in (192, 512):
    big = size * 4
    s = big / 108
    img = Image.new("RGB", (big, big), BG)
    d = ImageDraw.Draw(img)
    for x, w in BARS:
        d.rectangle([x * s, 34 * s, (x + w) * s - 1, 74 * s - 1], fill="#BFE0DA")
    x, y, w, h = RULE[1]
    d.rectangle([x * s, y * s, (x + w) * s - 1, (y + h) * s - 1], fill=RULE[0])
    img.resize((size, size), Image.LANCZOS).save(SITE / f"icon-{size}.png", optimize=True)
