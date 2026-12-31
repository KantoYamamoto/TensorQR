"""Audit class balance, source-photo grouping and exact duplicates in prepared inspection crops."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

RECORD = 1 + 32 * 32 * 3
# Keep the same four demo photos aside as bolts/prepare.py.
DEMO_HEADS = {328, 73, 494, 184}


def audit_crops(directory, parts):
    seen = {}
    for part in parts:
        raw = (directory / (part + "32.bin")).read_bytes()
        if not raw or len(raw) % RECORD or max(raw[::RECORD]) > 1:
            raise ValueError("Expected labeled RGB crops")
        previous = Counter()
        for i in range(0, len(raw), RECORD):
            key = hashlib.sha256(raw[i + 1:i + RECORD]).digest()
            if key in seen:
                previous[seen[key]] += 1
            seen[key] = part
        labels = Counter(raw[::RECORD])
        print(f"{part:5} {labels[1]:5} positive, {labels[0]:5} negative, "
              f"{sum(previous.values())} repeated RGB crops")
        for source, count in previous.items():
            print(f"  {count} matching earlier crops in {source}")
    print(f"Found {len(seen)} distinct RGB crops")


def audit_photos(directory):
    seen = set()
    parts = {"train": "train", "valid": "val", "test": "test"}
    for split, part in parts.items():
        data = json.loads((directory / f"{split}-annotations.json").read_text())
        names = {c["id"]: c["name"] for c in data["categories"]}
        heads = defaultdict(list)
        for obj in data["annotations"]:
            heads[obj["image_id"]].append(obj)
        photos, objects = Counter(), Counter()
        labels = bytearray()
        groups = Counter()
        for img in data["images"]:
            name = img["file_name"]
            if Path(name).name != name or not name.endswith(".jpg"):
                raise ValueError("Expected JPEG file names")
            path = directory / split / name
            digest = hashlib.sha256(path.read_bytes()).digest()
            if digest in seen:
                raise ValueError("Repeated source photo")
            seen.add(digest)
            frame = heads[img["id"]]
            if split == "train" and any(obj["id"] in DEMO_HEADS for obj in frame):
                continue
            classes = [obj["category_id"] for obj in frame]
            objects.update(classes)
            photos.update(set(classes))
            labels.extend(c == 1 for c in classes)
            groups[(1 in classes, any(c != 1 for c in classes))] += 1
        if (directory / f"{part}32.bin").read_bytes()[::RECORD] != labels:
            raise ValueError("Prepared labels differ from the source annotations")
        pos = groups[True, False] + groups[True, True]
        neg = groups[False, True] + groups[True, True]
        print(f"{part} has {sum(groups.values())} photos, {pos} with bolts, {neg} with other "
              f"fasteners, {groups[True, True]} mixed, {groups[False, False]} empty")
        for k, name in names.items():
            print(f"  {name} has {objects[k]} objects in {photos[k]} distinct photos")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("concrete", type=Path)
    parser.add_argument("fasteners", type=Path)
    args = parser.parse_args()
    print("Concrete")
    audit_crops(args.concrete, ["demo", "train", "val", "test"])
    print("Fasteners")
    audit_crops(args.fasteners, ["train", "val", "test"])
    audit_photos(args.fasteners)
