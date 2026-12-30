"""Prepare METU concrete crops from the Surface Crack Detection ZIP mirror.

Use the original 227 × 227 JPEGs. Keep consecutive 1,000-file blocks together
because nearby patches can be similar. Source building IDs are unavailable.
"""
import argparse
from collections import Counter
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image


def split(index):
    block = (index - 1) // 1000
    if block == 0:
        return "demo"
    if block % 5 == 4:
        return "test"
    if block % 5 == 0:
        return "val"
    return "train"


def prepare(archive, output):
    output.mkdir(parents=True, exist_ok=True)
    seen = set()
    counts = Counter()
    with ZipFile(archive) as source:
        files = {}
        for name in source.namelist():
            folder, filename = name.split("/")[-2:]
            if folder in ("Negative", "Positive") and filename.endswith(".jpg"):
                label = int(folder == "Positive")
                files[label, int(filename[:5])] = name
        if len(files) != 40000:
            raise ValueError("Expected 20,000 positive and 20,000 negative patches.")
        for part in ("demo", "train", "val", "test"):
            with (output / (part + "32.bin")).open("wb") as f:
                for i in range(1, 20001):
                    if split(i) != part:
                        continue
                    for label in (0, 1):
                        data = source.read(files[label, i])
                        with Image.open(BytesIO(data)) as image:
                            rgb = image.convert("RGB").resize((32, 32), Image.Resampling.BOX).tobytes()
                        fingerprint = sha256(rgb).digest()
                        if fingerprint in seen:
                            counts["duplicates"] += 1
                            continue
                        seen.add(fingerprint)
                        f.write(bytes([label]) + rgb)
                        counts[part, label] += 1
    print(counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    prepare(args.archive, args.output)
