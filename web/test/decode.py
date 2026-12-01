"""Decodes the module strings from modules.mjs with zxing-cpp and checks each scans back as typed.

Run: node modules.mjs <texts...> | python decode.py   (needs: pip install zxing-cpp pillow numpy)
"""
import json
import sys

import numpy as np
import zxingcpp

fails = 0
count = 0
for line in sys.stdin:
    item = json.loads(line)
    count += 1
    mods = item["modules"]
    if mods is None:
        print("NOT ENCODABLE", repr(item["text"]))
        fails += 1
        continue
    row = [255] * 20 + [0 if c == "1" else 255 for c in mods for _ in range(2)] + [255] * 20
    img = np.array([row] * 60, dtype=np.uint8)
    found = zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.Code128)
    got = found[0].text if found else None
    if got != item["text"]:
        print("FAIL", repr(item["text"]), "->", repr(got))
        fails += 1
print(f"{count - fails} of {count} decoded exactly")
sys.exit(1 if fails else 0)
