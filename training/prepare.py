"""Prepare D2L's hotdog.zip for mattn/tiny-curry's train/train.c (no teacher)."""

from io import BytesIO
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageOps

rng = np.random.default_rng(32)
K = 16
with ZipFile("hotdog.zip") as z:
    names = sorted(path for path in z.namelist() if path.endswith(".png"))
    train = np.array(["/train/" in path for path in names], np.int32)
    labels = np.array([path.split("/")[2] == "hotdog" for path in names], np.int32)
    assert sum(train & labels) == sum(train & (1 - labels)) == 1000
    assert len(names) == 2800 and sum(labels) == 1400
    with open("clean.bin", "wb") as f, open("aug.bin", "wb") as a:
        for path in names:
            image = Image.open(BytesIO(z.read(path))).convert("RGB")
            clean = ImageOps.fit(image, (32, 32), Image.Resampling.BOX)
            clean = np.asarray(clean).transpose(2, 0, 1)
            f.write(clean.tobytes())
            if "/test/" in path:
                # train.c indexes crops by the original image number, including test slots.
                a.write(bytes(K * 3072))
                continue
            a.write(clean.tobytes())
            small = np.asarray(ImageOps.fit(image, (64, 64), Image.Resampling.BOX))
            source = Image.fromarray(
                np.pad(small, ((16, 16), (16, 16), (0, 0)), mode="reflect")
            )
            for j in range(K - 1):
                size = int(rng.integers(47, 72))
                x, y = 48 - size // 2 + rng.integers(-7, 8, size=2)
                crop = source.crop((x, y, x + size, y + size)).resize(
                    (32, 32), Image.Resampling.BOX
                )
                crop = np.array(crop, dtype=np.float32)
                if rng.random() < 0.5:
                    crop = crop[:, ::-1]
                crop = crop * rng.uniform(0.87, 1.12) * rng.uniform(
                    0.94, 1.06, size=3
                ) + rng.uniform(-8, 8)
                a.write(
                    np.clip(crop.round(), 0, 255)
                    .astype("uint8")
                    .transpose(2, 0, 1)
                    .tobytes()
                )

with open("hd.bin", "wb") as hd:
    hd.writelines(
        np.int32(values).tobytes() for values in [[len(names), K], train, labels]
    )
    # train.c expects two teacher vectors. Hard labels in both disable distillation.
    hd.write(np.tile(labels, 2).astype(np.float32).tobytes())
