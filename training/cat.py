"""Prepare cat, dog, object and food photos for the Cat CNN.

Run from training/work/cat after downloading the archives listed in
the Cat and Mug section of training/README.md.
"""

from collections import Counter
from io import BytesIO
import json
from pathlib import Path
import tarfile
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageOps

from sushi import VIEWS, planar, random_view


def pets(rng):
    selected = {}
    with tarfile.open("annotations.tar.gz") as archive:
        splits = [
            ("trainval", (2, 1), [(1000, 188), (1600, 93)]),
            ("test", (0,), [(1183,), (600,)]),
        ]
        for split, folds, counts in splits:
            manifest = archive.extractfile(f"annotations/{split}.txt")
            rows = [line.split() for line in manifest.read().decode().splitlines()]
            for species, group, sizes in zip(("1", "2"), ("cat", "dog"), counts):
                names = [name for name, _, kind, _ in rows if kind == species]
                rng.shuffle(names)
                for fold, size in zip(folds, sizes):
                    assert len(names) >= size
                    for name in names[:size]:
                        selected[f"images/{name}.jpg"] = fold, group
                    names = names[size:]
    with tarfile.open("images.tar.gz", "r|gz") as archive:
        for member in archive:
            if member.name in selected:
                with Image.open(BytesIO(archive.extractfile(member).read())) as image:
                    fold, group = selected.pop(member.name)
                    yield fold, group, image.convert("RGB")
    assert not selected


def objects(rng):
    with tarfile.open("cifar-100-binary.tar.gz") as archive:
        for split in ("train", "test"):
            data = archive.extractfile(f"cifar-100-binary/{split}.bin").read()
            rows = np.frombuffer(data, np.uint8).reshape(-1, 3074)
            # Exclude large carnivores (including lions, leopards and tigers).
            rows = rows[rows[:, 0] != 8]
            for j, category in enumerate(rng.permutation(np.unique(rows[:, 1]))):
                indices = rng.permutation(np.flatnonzero(rows[:, 1] == category))
                # Spread 76 validation examples over distinct categories.
                if split == "train":
                    folds = [2] * 15 + ([1] if j < 76 else [])
                else:
                    folds = [0] * 5
                for i, fold in zip(indices, folds):
                    rgb = rows[i, 2:].reshape(3, 32, 32).transpose(1, 2, 0)
                    yield fold, "object", Image.fromarray(rgb)


def foods(rng):
    with ZipFile("foods.zip") as archive:
        for split, folds in [("train", [2] * 479 + [1] * 19), ("test", [0] * 108)]:
            names = sorted(n for n in archive.namelist() if n.startswith(f"seefood/{split}/"))
            rng.shuffle(names)
            for name, fold in zip(names, folds):
                with Image.open(BytesIO(archive.read(name))) as image:
                    yield fold, "food", image.convert("RGB")


def deduplicate(metadata):
    # Exclude lookalikes shared by different splits, including flipped copies.
    # Keep test data intact. Compare 8 x 8 thumbnails with an RGB RMSE under 10.
    pixels = np.fromfile("clean.bin", np.uint8)
    thumbs = pixels.reshape(-1, 3, 8, 4, 8, 4).mean(axis=(3, 5)).reshape(-1, 192)
    folds = np.array([fold for fold, _ in metadata])
    keep = np.ones(len(folds), bool)
    for fold in (1, 2):
        images = thumbs[folds == fold]
        held = thumbs[folds < fold]
        norm = (images**2).mean(1)[:, None] + (held**2).mean(1)
        mirrored = images.reshape(-1, 3, 8, 8)[:, :, :, ::-1].reshape(-1, 192)
        for view in (images, mirrored):
            distances = norm - 2 * (view @ held.T) / 192
            keep[folds == fold] &= distances.min(1) >= 10**2
    for path in ("clean.bin", "aug.bin"):
        rows = np.memmap(path, np.uint8, mode="r").reshape(len(folds), -1)
        selected = rows[keep]
        del rows
        selected.tofile(path)
    return [row for i, row in enumerate(metadata) if keep[i]]


def prepare():
    # The tiny-curry trainer assigns 2 to training, 1 to validation and 0 to test.
    metadata = []
    rng = np.random.default_rng(32)
    with open("clean.bin", "wb") as clean, open("aug.bin", "wb") as aug:
        for dataset in (pets, objects, foods):
            for fold, group, image in dataset(rng):
                metadata.append((fold, group))
                if image.size != (32, 32):
                    image = ImageOps.fit(image, (480, 480), Image.Resampling.LANCZOS)
                center = planar(image.resize((32, 32), Image.Resampling.BOX))
                clean.write(center)
                if fold != 2:
                    aug.write(bytes(VIEWS * len(center)))
                    continue
                aug.write(center)
                source = image.resize((96, 96), Image.Resampling.BOX)
                for _ in range(VIEWS - 1):
                    aug.write(random_view(source, rng))
            print(dataset.__name__, len(metadata), flush=True)
    metadata = deduplicate(metadata)
    folds, groups = zip(*metadata)
    labels = np.array(groups) == "cat"
    counts = Counter(metadata)
    if max(Counter(labels[np.array(folds) == 2]).values()) > 6000:
        raise ValueError("The training split exceeds the trainer's limit of 6,000 images per class.")
    with open("hd.bin", "wb") as header:
        np.array([len(metadata), VIEWS, *folds, *labels], np.int32).tofile(header)
        np.tile(labels, 2).astype(np.float32).tofile(header)
    Path("metadata.json").write_text(json.dumps(metadata))
    print(counts)


if __name__ == "__main__":
    prepare()
