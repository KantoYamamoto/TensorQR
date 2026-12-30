"""Select and calibrate on the training split only. Export a TensorQR model."""

import json
from pathlib import Path

import numpy as np

hd = np.fromfile("hd.bin", dtype=np.int32)
n = hd[0]
train, label = hd[2 : n + 2].astype(bool), hd[n + 2 : 2 * n + 2].astype(bool)
runs = {
    s: np.fromfile(f"r_full_{s}.bin", dtype=np.float32) for s in (301, 511, 701, 911)
}
seed = max(
    runs, key=lambda s: np.sum((runs[s][451:][train] > runs[s][450]) == label[train])
)
data = runs[seed]
weights, original, scores = data[:450], data[450], data[451:]
threshold = max(
    (i / 100 for i in range(-99, 100)),
    key=lambda t: (np.sum((scores[train] > t) == label[train]), -abs(t - original)),
)
assert np.array_equal(weights, np.round(weights * 8) / 8)
a, b = np.round((weights + 0.5) * 8).astype(int).reshape(-1, 2).T
# One printable byte carries two base-9 digits. Adding 81 preserves both.
packed = "".join(chr(c + 81 if c < 32 or c == 34 else c) for c in a * 9 + b)
model = {
    "kind": "conv9",
    "name": "Hot dog",
    "labels": ["Not a hot dog", "Hot dog"],
    "threshold": threshold,
    "weights": packed,
}
np.save("hotdog.npy", weights)
Path("hotdog.json").write_text(json.dumps(model, ensure_ascii=False, indent=2) + "\n")
print("seed", seed, "threshold", threshold)
for name, subset in [("train", train), ("test", ~train)]:
    y = label[subset]
    pred = scores[subset] > threshold
    print(
        name,
        "correct",
        sum(y == pred),
        "of",
        len(y),
        "TP",
        sum(y & pred),
        "TN",
        sum(~y & ~pred),
    )
