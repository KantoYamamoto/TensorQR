"""Prepare the full SDNET2018 benchmark from its Kaggle ZIP mirror.

Source and license https://digitalcommons.usu.edu/all_datasets/48/
Mirror https://www.kaggle.com/datasets/aniruddhsharma/structural-defects-network-concrete-crack-images
"""
import argparse
import csv
import hashlib
import io
import re
import zipfile
from collections import Counter
from pathlib import Path

from PIL import Image

ARCHIVE_SHA256 = "337dda8b2fc247727c8001fbe8b12972fc7a6f6a37574aeaa98ebde3c9070b07"
SURFACES = {"Decks": "deck", "Pavements": "pavement", "Walls": "wall"}
LABELS = {"Non-cracked": 0, "Cracked": 1}


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def previous_inputs(metu):
    """Hash image bytes only. The labels may disagree across datasets."""
    known = set()
    for split in ("train", "val", "test", "demo"):
        with (metu / (split + "32.bin")).open("rb") as inputs:
            while record := inputs.read(3073):
                if len(record) != 3073 or record[0] > 1:
                    raise ValueError("Invalid labeled METU record")
                known.add(hashlib.sha256(record[1:]).digest())
    if len(known) != 38402:
        raise ValueError("Expected all four deduplicated METU splits")
    return known


def prepare(archive, output, metu=None):
    if digest(archive) != ARCHIVE_SHA256:
        raise ValueError("Expected the pinned SDNET2018 Kaggle ZIP. Check its SHA-256.")
    output.mkdir(parents=True, exist_ok=True)
    records, index = output / "test32.bin", output / "test.csv"
    seen, photos, counts = set(), set(), Counter()
    known = previous_inputs(metu) if metu else set()
    fingerprints = {}
    overlap = conflicts = cross_photo = 0
    with zipfile.ZipFile(archive) as source, records.open("wb") as data, \
            index.open("w", encoding="utf-8", newline="") as manifest:
        writer = csv.writer(manifest, lineterminator="\n")
        writer.writerow(["surface", "photo", "patch", "label", "path"])
        for path in sorted(source.namelist()):
            folder, category, name = path.split("/")
            surface, label = SURFACES[folder], LABELS[category]
            match = re.fullmatch(r"([0-9]+)-([0-9]+(?:_2)?)\.jpg", name)
            if not match:
                raise ValueError("Unexpected filename " + path)
            number, patch = match.groups()
            photo = surface + "-" + number
            if (photo, patch) in seen:
                raise ValueError("Duplicate patch ID " + path)
            seen.add((photo, patch))
            photos.add(photo)
            counts[surface, label] += 1
            with Image.open(io.BytesIO(source.read(path))) as image:
                if image.size != (256, 256) or image.mode != "RGB":
                    raise ValueError("Expected a 256 × 256 RGB patch in " + path)
                rgb = image.resize((32, 32), Image.Resampling.BOX).tobytes()
            key = hashlib.sha256(rgb).digest()
            overlap += key in known
            if key in fingerprints:
                previous_photo, previous_label = fingerprints[key]
                cross_photo += photo != previous_photo
                conflicts += label != previous_label
            else:
                fingerprints[key] = (photo, label)
            data.write(bytes([label]) + rgb)
            writer.writerow([surface, photo, patch, label, path])
    print(len(seen), "patches from", len(photos), "filename groups")
    for surface in SURFACES.values():
        print(surface, counts[surface, 1], "cracked,", counts[surface, 0], "clear")
    print(len(fingerprints), "distinct RGB inputs,", len(seen) - len(fingerprints), "repeats,",
          conflicts, "conflicting labels,", cross_photo, "cross-photo repeats")
    if metu:
        print(overlap, "exact RGB matches against", len(known), "METU images")
    for path in (records, index):
        print(digest(path), path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--metu", type=Path, help="Compare with the four prepared METU splits")
    args = parser.parse_args()
    prepare(args.archive, args.output, args.metu)
