"""Build tiny-curry inputs for a sushi classifier from an extracted Food-101 directory."""

from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path("food-101")
VIEWS = 16


def by_category(split):
    groups = defaultdict(list)
    for name in sorted((ROOT / "meta" / f"{split}.txt").read_text().splitlines()):
        groups[name.split("/")[0]].append(name)
    return groups


def examples():
    # train.c in val mode uses 2 for training, 1 for validation and 0 for test.
    train = by_category("train")
    test = by_category("test")
    for i, name in enumerate(train["sushi"]):
        yield name, 1 if i % 15 in (0, 7) else 2, 1
    for name in test["sushi"]:
        yield name, 0, 1
    for i, category in enumerate(sorted(set(train) - {"sushi"})):
        for j, name in enumerate(train[category][:20]):
            yield name, 1 if j == 0 else 2, 0
        for name in test[category][: 2 + i % 2]:
            yield name, 0, 0


def planar(image):
    return np.asarray(image).transpose(2, 0, 1).tobytes()


def random_view(source, rng):
    side = int(rng.integers(68, 97))
    x, y = rng.integers(0, 97 - side, size=2)
    patch = source.crop((x, y, x + side, y + side))
    rgb = np.array(patch.resize((32, 32), Image.Resampling.BOX), dtype=np.float32)
    if rng.random() < 0.5:
        rgb = rgb[:, ::-1]
    rgb = rgb * rng.uniform(0.8, 1.2) * rng.uniform(0.92, 1.08, size=3) + rng.uniform(-8, 8)
    return planar(np.clip(rgb.round(), 0, 255).astype("uint8"))


def prepare():
    names, folds, labels = zip(*examples())
    assert len(set(names)) == len(names) == 3250
    folds = np.array(folds, np.int32)
    labels = np.array(labels, np.int32)
    for fold, counts in enumerate([(250, 250), (100, 100), (1900, 650)]):
        assert tuple(np.bincount(labels[folds == fold])) == counts
    with open("hd.bin", "wb") as header:
        np.array([len(names), VIEWS], np.int32).tofile(header)
        folds.tofile(header)
        labels.tofile(header)
        np.tile(labels, 2).astype(np.float32).tofile(header)

    rng = np.random.default_rng(32)
    with open("clean.bin", "wb") as clean, open("aug.bin", "wb") as aug:
        for name, fold in zip(names, folds):
            with Image.open(ROOT / "images" / (name + ".jpg")) as image:
                square = ImageOps.fit(image.convert("RGB"), (480, 480), Image.Resampling.LANCZOS)
            center = planar(square.resize((32, 32), Image.Resampling.BOX))
            clean.write(center)
            if fold != 2:
                # The trainer indexes the views by the original image number.
                aug.write(bytes(VIEWS * len(center)))
                continue
            aug.write(center)
            source = square.resize((96, 96), Image.Resampling.BOX)
            for _ in range(VIEWS - 1):
                aug.write(random_view(source, rng))


if __name__ == "__main__":
    prepare()
