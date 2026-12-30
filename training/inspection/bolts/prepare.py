"""Prepare 32 × 32 RGB records and independent demo crops from RF100-VL."""

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

from PIL import Image


SOURCE = ("https://huggingface.co/datasets/gatilin/rf100-vl/resolve/"
          "60613c753d60c3525b0f67757a96875b9eebefbd/screwdetectclassification/")
# Annotation IDs within the original train split. Hold out the entire parent
# photo even if it contains additional fasteners.
DEMOS = {328: "bolt-1.jpg", 73: "bolt-2.jpg", 494: "other-1.jpg", 184: "other-2.jpg"}
SPLITS = {"train": "train", "valid": "val", "test": "test"}


def fetch(path, remote):
    if not path.is_file():
        with urlopen(SOURCE + remote, timeout=60) as response:
            data = response.read()
        path.write_bytes(data)


def square(image, box):
    x, y, w, h = box
    side = round(1.25 * max(w, h))
    left, top = round(x + (w - side) / 2), round(y + (h - side) / 2)
    return image.crop((left, top, left + side, top + side))


def prepare(directory, download):
    directory.mkdir(parents=True, exist_ok=True)
    seen = set()
    for split, output in SPLITS.items():
        annotations = directory / (split + "-annotations.json")
        if download:
            fetch(annotations, split + "/_annotations.coco.json")
        data = json.loads(annotations.read_bytes())
        by_image = defaultdict(list)
        for head in data["annotations"]:
            by_image[head["image_id"]].append(head)
        names = [item["file_name"] for item in data["images"]]
        if any(Path(name).name != name or not name.endswith(".jpg") for name in names):
            raise ValueError("Expected JPEG file names")
        images = directory / split
        if download:
            images.mkdir(exist_ok=True)
            with ThreadPoolExecutor(max_workers=4) as pool:
                jobs = [pool.submit(fetch, images / name, split + "/" + name) for name in names]
                for job in jobs:
                    job.result()

        labels = Counter()
        with (directory / (output + "32.bin")).open("wb") as records:
            for item in data["images"]:
                path = images / item["file_name"]
                digest = hashlib.sha256(path.read_bytes()).digest()
                if digest in seen:
                    raise ValueError(f"Duplicate source photo: {path}")
                seen.add(digest)
                heads = by_image[item["id"]]
                demo = split == "train" and any(h["id"] in DEMOS for h in heads)
                with Image.open(path) as frame:
                    rgb = frame.convert("RGB")
                    for head in heads:
                        crop = square(rgb, head["bbox"])
                        if demo:
                            if head["id"] in DEMOS:
                                name = DEMOS[head["id"]]
                                print(name, path.name, head["id"], head["bbox"])
                                crop.save(directory / name, quality=98, subsampling=0)
                            continue
                        label = int(head["category_id"] == 1)
                        labels[label] += 1
                        records.write(bytes([label]))
                        records.write(crop.resize((32, 32), Image.Resampling.BILINEAR).tobytes())
        print(f"{output}: {labels[1]} hex bolts and {labels[0]} other fasteners")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Source cache and output directory")
    parser.add_argument("--download", action="store_true", help="Fetch any missing source files")
    args = parser.parse_args()
    prepare(args.directory, args.download)
