"""Decodes the barcode and QR screenshots from screens.mjs and checks each reads back exactly.

Run: python decode_screens.py [outDir]   (needs: pip install zxing-cpp pillow)
"""
import json
import sys
from pathlib import Path

import zxingcpp
from PIL import Image

out = Path(sys.argv[1] if len(sys.argv) > 1 else "screens")
fails = 0
items = json.loads((out / "expected.json").read_text())
for item in items:
    fmt = getattr(zxingcpp.BarcodeFormat, item.get("format", "Code128"))
    found = zxingcpp.read_barcodes(Image.open(out / item["file"]), formats=fmt)
    got = [r.text for r in found]
    if item["text"] not in got:
        print("FAIL", item["file"], repr(item["text"]), "->", got)
        fails += 1
print(f"{len(items) - fails} of {len(items)} decoded exactly")
sys.exit(1 if fails else 0)
