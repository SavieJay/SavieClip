"""Draws the toolbar icons: the SavieClip mark (a play triangle on a rounded flame square, with a glow dot).

Run with any Python that has OpenCV and NumPy, e.g. the worker's: ../worker/.venv/bin/python scripts/make_icons.py
"""

from pathlib import Path

import cv2
import numpy as np

FLAME = (45, 84, 242)  # BGR for #f2542d
GLOW = (0, 212, 255)  # BGR for #ffd400
OUT = Path(__file__).resolve().parent.parent / "icons"


def draw(size: int) -> np.ndarray:
    s = 8  # draw large, then shrink for smooth edges
    n = size * s
    img = np.zeros((n, n, 4), np.uint8)
    pad, r = int(n * 0.04), int(n * 0.24)
    box = np.zeros((n, n), np.uint8)
    x0, y0, x1, y1 = pad, int(n * 0.12), n - int(n * 0.12), n - pad
    cv2.rectangle(box, (x0 + r, y0), (x1 - r, y1), 255, -1)
    cv2.rectangle(box, (x0, y0 + r), (x1, y1 - r), 255, -1)
    for cx, cy in [(x0 + r, y0 + r), (x1 - r, y0 + r), (x0 + r, y1 - r), (x1 - r, y1 - r)]:
        cv2.circle(box, (cx, cy), r, 255, -1)
    img[box > 0] = (*FLAME, 255)
    w, h = x1 - x0, y1 - y0
    tri = np.array([[x0 + w * 0.36, y0 + h * 0.25], [x0 + w * 0.36, y0 + h * 0.75], [x0 + w * 0.76, y0 + h * 0.5]], np.int32)
    cv2.fillPoly(img, [tri], (255, 255, 255, 255))
    cx, cy, gr = x1 - int(n * 0.06), y0 + int(n * 0.06), int(n * 0.12)
    cv2.circle(img, (cx, cy), int(gr * 1.35), (255, 255, 255, 255), -1)
    cv2.circle(img, (cx, cy), gr, (*GLOW, 255), -1)
    return cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for size in (16, 32, 48, 128):
        cv2.imwrite(str(OUT / f"{size}.png"), draw(size))
        print(f"icons/{size}.png")
