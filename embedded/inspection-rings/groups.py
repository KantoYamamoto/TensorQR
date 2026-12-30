"""Match prepare.py record order and assign whole training photos to five folds."""
import argparse
import json
import random
from collections import defaultdict
from pathlib import Path

HELD_OUT_IDS = {328, 73, 494, 184}


def make_folds(directory, seed):
    data = json.loads((directory / "train-annotations.json").read_bytes())
    by_image = defaultdict(list)
    for head in data["annotations"]:
        by_image[head["image_id"]].append(head)
    groups = []
    for item in data["images"]:
        heads = by_image[item["id"]]
        if heads and not any(h["id"] in HELD_OUT_IDS for h in heads):
            groups.append(heads)
    order = list(range(len(groups)))
    random.Random(seed).shuffle(order)
    with (directory / "train32.bin").open("rb") as records:
        for index, heads in zip(order, groups):
            for head in heads:
                record = records.read(3073)
                if len(record) != 3073 or record[0] != (head["category_id"] == 1):
                    raise ValueError("Training records and annotation order differ")
                yield index % 5, head["category_id"]
        if records.read(1):
            raise ValueError("Unexpected training records")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--seed", type=int, default=1423)
    args = parser.parse_args()
    for fold, category in make_folds(args.directory, args.seed):
        print(fold, category)
