"""Evaluate hotdog.json using the central 480-to-32 crop on the D2L test split."""

import json
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageOps


def unpack(model):
    digit = np.array(list(model["weights"].encode("ascii")), np.float32)
    K = (
        np.stack([np.floor(digit / 9) % 9, digit % 9], axis=-1).reshape(25, 6, 3) / 8
        - 0.5
    )
    return K


def score(K, img):
    x = np.tile(np.array(img, np.float32).transpose(2, 0, 1) / 255, (2, 1, 1))
    for i in range(0, 25, 6):
        t = np.lib.stride_tricks.sliding_window_view(
            np.pad(x, ((0, 0), (0, 0), (1, 1))), 3, axis=-1
        )
        y = np.einsum("cijk,ock->oij", t, K[i : i + 6])
        n = y.shape[1] // 2
        x = np.sin(y.reshape(len(y), n, 2, n, 2).max(axis=(2, 4))).swapaxes(1, 2)
    return x.item()


with ZipFile("hotdog.zip") as z:
    paths = sorted(
        x for x in z.namelist() if x.startswith("hotdog/test/") and x.endswith(".png")
    )
    images = [
        ImageOps.fit(
            Image.open(BytesIO(z.read(p))).convert("RGB"),
            (480, 480),
            method=Image.Resampling.LANCZOS,
        ).resize((32, 32), Image.Resampling.BOX)
        for p in paths
    ]
targets = np.array([name.split("/")[2] == "hotdog" for name in paths])
assert len(targets) == 800 and targets.sum() == 400
model = json.loads(Path("hotdog.json").read_text())
kernel = unpack(model)
scores = np.array([score(kernel, im) for im in images])
pred = scores > model["threshold"]
print(
    "correct",
    np.sum(pred == targets),
    "TP",
    np.sum(pred & targets),
    "TN",
    np.sum(~pred & ~targets),
)
