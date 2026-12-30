"""Prepare independent training, validation and test sets for the four-output CNN."""

import csv
import hashlib
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

LABELS = ["Curry", "Beef bowl", "Cappuccino", "Ramen"]
DATA = Path("UECFOOD256")
VIEWS = 24
SAMPLES = Path(__file__).resolve().parents[1] / "docs/assets"


def boxes():
    records = {}
    for category, label in [(6, 0), (83, 0), (92, 1), (23, 3)]:
        folder = DATA / str(category)
        for number, x1, y1, x2, y2 in np.loadtxt(folder / "bb_info.txt", dtype=int, skiprows=1):
            path = folder / f"{number}.jpg"
            area = (x2 - x1) * (y2 - y1)
            if path not in records or area > records[path][0]:
                records[path] = (area, label, (x1, y1, x2, y2))
    for path in sorted(records):
        area, label, box = records[path]
        with Image.open(path) as im:
            if area < 0.2 * im.width * im.height:
                continue
        yield path, label, box
    with Path(__file__).with_name("cappuccino.csv").open(encoding="utf-8", newline="") as manifest:
        for row in csv.DictReader(manifest):
            path = Path("cappuccino") / row["filename"]
            if hashlib.sha256(path.read_bytes()).hexdigest() != row["sha256"]:
                raise ValueError(f"Unexpected image contents in {path}")
            yield path, 2, None


def square(path):
    with Image.open(path) as im:
        return ImageOps.fit(ImageOps.exif_transpose(im).convert("RGB"), (480, 480), Image.Resampling.LANCZOS)


def thumbnail(path):
    return np.asarray(square(path).resize((16, 16), Image.Resampling.BOX), np.float32).ravel()


def split():
    # Reject duplicate and visually near-identical center crops before splitting.
    # The web app's sample photos also stay out of all three splits.
    samples = [thumbnail(p) for p in sorted(SAMPLES.glob("*.jpg"))]
    records = list(boxes())
    tiny = np.empty((len(samples) + len(records), 16 * 16 * 3), np.float32)
    tiny[:len(samples)] = samples
    n = len(samples)
    groups = defaultdict(list)
    for path, label, box in records:
        t = thumbnail(path)
        if np.any(np.mean((tiny[:n] - t) ** 2, axis=1) < 100):
            continue
        tiny[n] = t
        n += 1
        groups[label].append((path, box))

    rng = np.random.default_rng(732)
    splits = {"train": [], "validation": [], "test": []}
    for label in range(4):
        rows = groups[label]
        if len(rows) < 40:
            raise ValueError(f"Too few images for {LABELS[label]} ({len(rows)})")
        rng.shuffle(rows)
        test = min(40, len(rows) // 5)
        val = min(25, len(rows) // 8)
        splits["test"].append(rows[:test])
        splits["validation"].append(rows[test:test+val])
        splits["train"].append(rows[test+val:])
    return splits


def resized(image):
    return image.resize((32, 32), Image.Resampling.BOX)


def views(path, box, rng):
    center = square(path)
    yield np.asarray(resized(center))
    # Keep the photo and the object crop together. Never augment a held-out image.
    if box is None:
        subject = center
    else:
        with Image.open(path) as im:
            subject = ImageOps.fit(im.convert("RGB").crop(box), (128, 128), Image.Resampling.LANCZOS)
    sources = [s.resize((96, 96), Image.Resampling.BOX) for s in (center, subject)]
    for j in range(VIEWS - 1):
        side = int(rng.integers(68, 97))
        x, y = rng.integers(0, 97 - side, size=2)
        image = sources[j % 2].crop((x, y, x + side, y + side))
        rgb = np.asarray(resized(image), np.float32)
        if rng.random() < .5:
            rgb = rgb[:, ::-1]
        rgb = rgb * rng.uniform(.8, 1.2) * rng.uniform(.92, 1.08, size=3) + rng.uniform(-8, 8)
        yield np.clip(rgb.round(), 0, 255).astype("uint8")


if __name__ == "__main__":
    splits = split()
    # Require the selected model to demonstrate each class on the existing UI photos.
    # These are a separate acceptance check, never part of the reported test score.
    splits["examples"] = [
        [(SAMPLES / f"sample-{number}.jpg", None) for number in ids]
        for ids in [("03", "04", "05c"), ("07",), ("13",), ("10",)]
    ]
    rng = np.random.default_rng(43)
    for name, groups in splits.items():
        print(name, [len(rows) for rows in groups], flush=True)
        with open(f"food-{name}.bin", "wb") as out:
            if name == "train":
                np.array([len(rows) * VIEWS for rows in groups], np.uint32).tofile(out)
            for label, rows in enumerate(groups):
                for path, box in rows:
                    if name == "train":
                        for view in views(path, box, rng):
                            out.write(view.transpose(2, 0, 1).tobytes())
                    else:
                        # Label byte followed by interleaved RGB, ready for model.js.
                        out.write(bytes([label]))
                        out.write(resized(square(path)).tobytes())
