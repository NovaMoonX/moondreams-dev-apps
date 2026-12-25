#!/usr/bin/env python3
"""Reads pin-looks' pictures (.maestro/screens/pin-looks.yaml) and fails on a pin people would see drawn wrong.

Android draws map pins as pictures Maestro can't read (Nova's empty pin and the Mac's blank white discs, Dec 25), so
this looks at the pixels where the map puts the pins: the map centers one spot at 50% across and 27% down
(src/map/frame.ts), which is where a pile sits. Measures, in a box around that point:
  dark:  pixels darker than the map ever is (a pin's initial, a pile's count), at least a few hundred for a pin.
  white: the share of the pin's middle that is plain white (a blank disc is nearly all white).
  diff:  pixels that changed from the picture before (a photo arriving, a pile opening, the map zooming).
Prints every number so the limits can be set from real runs. Usage: checkPinPixels.py <screens dir> <mode>
"""
import glob
import os
import sys

from PIL import Image, ImageChops

out, mode = sys.argv[1], sys.argv[2]


def px(im):
    return im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata()


def shot(step):
    found = glob.glob(os.path.join(out, f"pin-looks--{step}-*--{mode}.png"))
    return Image.open(found[0]).convert("RGB") if found else None


def box(im, half_w=120, half_h=120):
    w, h = im.size
    cx, cy = int(w * 0.5), int(h * 0.27)
    s = w / 1080
    return im.crop((cx - int(half_w * s), cy - int(half_h * s), cx + int(half_w * s), cy + int(half_h * s)))


def dark(im):
    return sum(1 for r, g, b in px(im) if 0.299 * r + 0.587 * g + 0.114 * b < 80)


def white(im):
    middle = box(im, 30, 30)
    pixels = list(px(middle))
    return sum(1 for r, g, b in pixels if r >= 250 and g >= 250 and b >= 250) / len(pixels)


def diff(a, b):
    d = ImageChops.difference(box(a, 240, 240), box(b, 240, 240)).convert("L")
    return sum(1 for v in px(d) if v > 24)


problems = []
steps = {s: shot(s) for s in ["01", "02", "03", "04", "05", "06"]}
for step, im in steps.items():
    if im is None:
        problems.append(f"picture {step} is missing")
        continue
    print(f"pin-looks {step}: dark {dark(box(im))}, white middle {white(im):.2f}")
    if white(im) > 0.6:
        problems.append(f"picture {step}: the pin's middle is plain white, a blank pin")


def need(cond, text):
    if not cond:
        problems.append(text)


if steps["01"]:
    need(dark(box(steps["01"])) >= 700, "01: no initial and count where you and Kai share a spot")
if steps["01"] and steps["02"]:
    d = diff(steps["01"], steps["02"])
    print(f"pin-looks 01 to 02 (photos arrive): {d} pixels changed")
    need(d >= 1500, "02: the photo that arrived with the map open never showed on the pin")
if steps["02"] and steps["03"]:
    d = diff(steps["02"], steps["03"])
    print(f"pin-looks 02 to 03 (pile opened): {d} pixels changed")
    need(d >= 1500, "03: the pile didn't open when tapped")
if steps["04"]:
    need(dark(box(steps["04"])) >= 500, "04: no count where you and Kai are close together")
if steps["04"] and steps["05"]:
    d = diff(steps["04"], steps["05"])
    print(f"pin-looks 04 to 05 (zoomed apart): {d} pixels changed")
    need(d >= 1500, "05: the map didn't zoom the close pins apart")
if steps["06"]:
    need(dark(box(steps["06"])) >= 300 or white(steps["06"]) < 0.3, "06: the pins weren't drawn after a cold start")

for p in problems:
    print(f"::error::Pin pictures: {p} (a bug people would see).")
sys.exit(1 if problems else 0)
