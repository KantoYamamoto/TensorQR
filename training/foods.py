"""Use additional negative training pictures from Kaggle's hot-dog-not-hot-dog subset."""

from io import BytesIO
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageOps

rng = np.random.default_rng(42)
hd = np.fromfile("hd.bin", np.int32)
n, k = hd[:2]
train, label = hd[2 : n + 2], hd[n + 2 : 2 * n + 2]
aug = np.memmap("aug.bin", dtype=np.uint8, mode="r+", shape=(n, k, 3, 32, 32))
with ZipFile("foods.zip") as data:
    names = sorted(
        name
        for name in data.namelist()
        if name.startswith("seefood/train/not_hot_dog/") and name.endswith(".jpg")
    )
    assert len(names) == 249
    indices = np.where((train == 1) & (label == 0))[0]
    # Replace six of sixteen views per D2L negative. Keep its unmodified view.
    for i, path in enumerate(names):
        image = Image.open(BytesIO(data.read(path))).convert("RGB")
        center = ImageOps.fit(image, (96, 96), Image.Resampling.BOX)
        for index in indices[i :: len(names)]:
            for j in range(6):
                if j == 0:
                    patch = center
                else:
                    side = int(rng.integers(68, 97))
                    x, y = rng.integers(0, 97 - side, size=2)
                    patch = center.crop((x, y, x + side, y + side))
                a = np.array(patch.resize((32, 32), Image.Resampling.BOX))
                if j and rng.random() < 0.5:
                    a = a[:, ::-1]
                aug[index, -1 - j] = a.transpose(2, 0, 1)
aug.flush()
