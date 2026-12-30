"""Prepare one labeled object per Open Images photo for the Mug CNN."""

import argparse
import csv
import hashlib
import io
import random
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

from sushi import VIEWS, planar, random_view

MUG = "/m/02jvh9"
# Include other vessels, familiar desktop objects, animals and food. Coffee cup
# overlaps with Mug in Open Images, so it isn't a reliable negative class.
OTHERS = (
    "Bottle", "Bowl", "Jug", "Kettle", "Teapot", "Wine glass", "Vase", "Flowerpot",
    "Plate", "Lamp", "Clock", "Bicycle", "Apple", "Teddy bear", "Flower", "Bird",
    "Camera", "Book", "Laptop", "Mobile phone", "Car", "Backpack", "Pizza", "Cake",
    "Hamburger", "Cat", "Dog", "Banana", "Ice cream", "Bread", "Computer mouse", "Candle",
)
IMAGES = Path("images")
FIELDS = ["image", "split", "fold", "label", "category", "left", "right", "top", "bottom"]


def examples(split, categories):
    # Keep the largest suitable box of each class. Exclude the whole photo from
    # negatives if any box is a mug, even if the mug is very small.
    positive, exclude, others = {}, set(), defaultdict(dict)
    with open(split + ".csv", "rb") as source:
        next(source)
        for line in source:
            key, _, code, _, coords = line.split(b",", 4)
            if code not in categories:
                continue
            if code == MUG.encode():
                exclude.add(key)
            x1, x2, y1, y2, _, _, group, depiction, inside, *_ = coords.rstrip().split(b",")
            if (group, depiction, inside) != (b"0", b"0", b"0"):
                continue
            area = (float(x2) - float(x1)) * (float(y2) - float(y1))
            if area < 0.008:
                continue
            boxes = positive if code == MUG.encode() else others[categories[code]]
            if key not in boxes or area > boxes[key][0]:
                boxes[key] = (area, [v.decode() for v in (x1, x2, y1, y2)])

    def ordered(keys):
        return sorted(keys, key=lambda key: hashlib.sha256(key).digest())

    def row(key, fold, label, name, box):
        return [key.decode(), split, fold, label, name, *box[1]]

    # 2 trains the network, 1 calibrates it, 0 is held out for the final test.
    positives = ordered(positive)
    validation = 101 if split == "train" else len(positives)
    for index, key in enumerate(positives):
        fold = 0 if split == "test" else (1 if index < validation else 2)
        yield row(key, fold, 1, "Mug", positive[key])

    candidates = {name: iter(ordered(others[name].keys() - exclude)) for name in OTHERS}
    count = 0
    goal = validation + 1600 if split == "train" else len(positives)
    while count < goal:
        before = count
        for name in OTHERS:
            key = next((k for k in candidates[name] if k not in exclude), None)
            if key is None:
                continue
            exclude.add(key)
            fold = 0 if split == "test" else (1 if count < validation else 2)
            yield row(key, fold, 0, name, others[name][key])
            count += 1
            if count == goal:
                break
        if count == before:
            raise ValueError(f"Not enough negative examples in {split}.csv")


def select():
    with open("boxable.csv") as source:
        labels = {code.encode(): name for code, name in csv.reader(source)
                  if name in OTHERS or code == MUG}
    assert set(labels.values()) == set(OTHERS) | {"Mug"}
    with open("objects.csv", "w", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(FIELDS)
        for split in ("validation", "test", "train"):
            rows = list(examples(split, labels))
            writer.writerows(rows)
            print(split, len(rows), flush=True)


def records():
    with open("objects.csv") as source:
        return list(csv.DictReader(source))


local = threading.local()


def download(row):
    import requests

    path = IMAGES / (row["image"] + ".jpg")
    if path.exists():
        return True
    if not hasattr(local, "session"):
        local.session = requests.Session()
    url = f"https://open-images-dataset.s3.amazonaws.com/{row['split']}/{path.name}"
    for attempt in range(3):
        try:
            response = local.session.get(url, timeout=25)
            response.raise_for_status()
            with Image.open(io.BytesIO(response.content)) as image:
                image.verify()
            path.write_bytes(response.content)
            return True
        except (requests.RequestException, OSError) as error:
            if attempt == 2:
                print(path, error, flush=True)
                return False
            time.sleep(attempt + 1)


def fetch(workers):
    IMAGES.mkdir(exist_ok=True)
    rows = records()
    random.Random(29).shuffle(rows)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        ok = 0
        for index, success in enumerate(pool.map(download, rows), 1):
            ok += int(success)
            if index % 250 == 0:
                print(index, "of", len(rows), flush=True)
    print(ok, "downloaded of", len(rows))
    if ok != len(rows):
        raise SystemExit("Rerun the fetch step to retry missing images.")


def crop(row):
    # Use the same framing for positive and negative objects. Keep some context
    # around the annotated box and stay within the original photo.
    with Image.open(IMAGES / (row["image"] + ".jpg")) as image:
        w, h = image.size
        left, right, top, bottom = (float(row[k]) for k in FIELDS[5:])
        width, height = (right - left) * w, (bottom - top) * h
        side = min(w, h, round(1.45 * max(width, height)))
        x = min(w - side, max(0, round(((left + right) * w - side) / 2)))
        y = min(h - side, max(0, round(((top + bottom) * h - side) / 2)))
        square = image.crop((x, y, x + side, y + side)).convert("RGB")
        return square.resize((480, 480), Image.Resampling.LANCZOS)


def prepare():
    rows = records()
    assert len(set(r["image"] for r in rows)) == len(rows)
    folds = np.array([int(r["fold"]) for r in rows], np.int32)
    labels = np.array([int(r["label"]) for r in rows], np.int32)
    for fold, counts in enumerate([(142, 142), (140, 140), (1600, 1406)]):
        assert tuple(np.bincount(labels[folds == fold])) == counts
    with open("hd.bin", "wb") as header:
        np.array([len(rows), VIEWS], np.int32).tofile(header)
        folds.tofile(header)
        labels.tofile(header)
        np.tile(labels, 2).astype(np.float32).tofile(header)

    rng = np.random.default_rng(32)
    with open("clean.bin", "wb") as clean, open("aug.bin", "wb") as aug:
        with ThreadPoolExecutor(max_workers=4) as pool:
            for square, fold in zip(pool.map(crop, rows), folds):
                center = planar(square.resize((32, 32), Image.Resampling.BOX))
                clean.write(center)
                if fold != 2:
                    aug.write(bytes(VIEWS * len(center)))
                    continue
                aug.write(center)
                source = square.resize((96, 96), Image.Resampling.BOX)
                for _ in range(VIEWS - 1):
                    aug.write(random_view(source, rng))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=["select", "fetch", "prepare"])
    parser.add_argument("--workers", type=int, default=8)
    options = parser.parse_args()
    if options.step == "select":
        select()
    elif options.step == "fetch":
        fetch(options.workers)
    else:
        prepare()
