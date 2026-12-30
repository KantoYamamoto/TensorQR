"""Select and calibrate a TensorQR model without using its test split."""

import argparse
import json
from pathlib import Path

import numpy as np

parser = argparse.ArgumentParser(description=__doc__)
names = {"hotdog": "Hot dog", "sushi": "Sushi", "cat": "Cat", "mug": "Mug"}
parser.add_argument("target", nargs="?", choices=names, default="hotdog")
target = parser.parse_args().target
name = names[target]
mode = "full" if target == "hotdog" else "val"
hd = np.fromfile("hd.bin", dtype=np.int32)
n = hd[0]
fold, label = hd[2 : n + 2], hd[n + 2 : 2 * n + 2].astype(bool)
# Fold 1 is the validation set in val mode and the training set in full mode.
calibrate = fold == 1
assert (fold.max() == 2) == (mode == "val")
seeds = (301, 511, 701, 911)
trials = [(Path("."), s) for s in seeds]
if target == "cat":
    trials.extend((Path("."), s) for s in (1103, 1411))
if target in ("cat", "mug"):
    trials.extend((Path("long"), s) for s in seeds)
runs = {(folder, seed): np.fromfile(folder / f"r_{mode}_{seed}.bin", dtype=np.float32)
        for folder, seed in trials}


actual = label[calibrate]


def quality(run, threshold):
    correct = (run[451:][calibrate] > threshold) == actual
    if target in ("cat", "mug"):
        # Favor a useful result on both sides of the yes/no decision.
        return min(correct[actual].mean(), correct[~actual].mean()), correct.sum()
    return (correct.sum(),)


def cutoff(run):
    return max(
        (i / 100 for i in range(-99, 100)),
        key=lambda t: (quality(run, t), -abs(t - run[450])),
    )


def rank(run):
    threshold = cutoff(run) if mode == "val" else run[450]
    if target == "sushi":
        correct = (run[451:][calibrate] > threshold) == actual
        return correct.sum(), min(correct[actual].sum(), correct[~actual].sum())
    return quality(run, threshold)


folder, seed = max(runs, key=lambda key: rank(runs[key]))
data = runs[folder, seed]
weights, threshold, scores = data[:450], cutoff(data), data[451:]
assert np.array_equal(weights, np.round(weights * 8) / 8)
a, b = np.round((weights + 0.5) * 8).astype(int).reshape(-1, 2).T
# One printable byte carries two base-9 digits. Adding 81 preserves both.
packed = "".join(chr(c + 81 if c < 32 or c == 34 else c) for c in a * 9 + b)
model = {
    "kind": "conv9",
    "name": name,
    "labels": ["not " + name, name],
    "threshold": threshold,
    "weights": packed,
}
np.save(target + ".npy", weights)
Path(target + ".json").write_text(json.dumps(model, ensure_ascii=False, indent=2) + "\n")
print("run", folder, "seed", seed, "threshold", threshold)
splits = ["test", "validation", "train"] if mode == "val" else ["test", "train"]
for index, split in enumerate(splits):
    subset = fold == index
    y = label[subset]
    pred = scores[subset] > threshold
    print(
        split,
        "correct",
        sum(y == pred),
        "of",
        len(y),
        "TP",
        sum(y & pred),
        "TN",
        sum(~y & ~pred),
    )
