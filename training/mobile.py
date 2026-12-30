"""Train a 2-bit TensorQR classifier on local photos with MobileNetV3 Small."""

import argparse
import base64
import hashlib
import json
import unicodedata
from contextlib import chdir
from pathlib import Path

import numpy as np
from ai_edge_litert.interpreter import Interpreter
from PIL import Image

import food

ROOT = Path(__file__).resolve().parent
MODEL = ROOT.parent / "docs/vendor/mobile/mobilenet_v3_small.tflite"
MODEL_SHA256 = "bbbb4c51a55a53905af1daec995ca1aae355046f8839bb8c9f5ce9271394bc40"


def check_name(value, limit):
    if not value or value != value.strip() or len(value.encode()) > limit or any(
        unicodedata.category(c) in {"Cc", "Cf", "Cs", "Zl", "Zp"} for c in value
    ):
        raise ValueError(f"Use a name of 1–{limit} UTF-8 bytes without extra spaces or controls ({value!r}).")


def threshold(value):
    if not np.isfinite(value) or abs(value) > float(np.finfo(np.float32).max):
        raise ValueError("Use a finite float32 threshold.")
    # Preserve the editor's decimal value. TensorQR rounds it for comparison.
    return value


def folders(args):
    dirs = sorted(p for p in args.photos.iterdir() if p.is_dir() and not p.name.startswith("."))
    if not 2 <= len(dirs) <= 4:
        raise ValueError("Provide two to four class folders.")
    names = [unicodedata.normalize("NFC", p.name) for p in dirs]
    if len(set(names)) != len(names):
        raise ValueError("Use distinct class names.")
    if args.target is not None:
        target = unicodedata.normalize("NFC", args.target)
        check_name(target, 32)
        if len(dirs) != 2 or target not in names:
            raise ValueError("--target requires two folders, one named exactly like the target.")
        if names[0] == target:
            dirs.reverse()  # Binary labels are negative first, positive second.
        settings = dict(name=target, labels=["not " + target, target], threshold=threshold(args.threshold or 0))
        if args.maybe_threshold is not None:
            settings["maybeThreshold"] = threshold(args.maybe_threshold)
            if np.float32(settings["maybeThreshold"]) >= np.float32(settings["threshold"]):
                raise ValueError("--maybe-threshold must be below --threshold.")
    else:
        settings = dict(name=args.name if args.name is not None else args.photos.resolve().name, labels=names)
        check_name(settings["name"], 60)
        for name in names:
            check_name(name, 36)

    splits = {"train": [], "validation": [], "test": []}
    seen = {}
    rng = np.random.default_rng(732)
    for folder in dirs:
        files = sorted(p for p in folder.iterdir() if p.is_file() and not p.name.startswith(".")
                       and p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"})
        if len(files) < 3:
            raise ValueError(f"Need at least three images for training, validation and testing in {folder}.")
        for path in files:
            digest = hashlib.sha256(path.read_bytes()).digest()
            if digest in seen:
                raise ValueError(f"Remove duplicate photos {seen[digest]} and {path}.")
            seen[digest] = path
        rng.shuffle(files)
        n = max(1, len(files) // 5)
        splits["test"].append(files[:n])
        splits["validation"].append(files[n:2 * n])
        splits["train"].append(files[2 * n:])
    return settings, splits


def food_example():
    # Reuse the Tiny CNN's exact image split without its augmented crops.
    with chdir(ROOT / "work/food"):
        splits = {fold: [[path.resolve() for path, _ in rows] for rows in groups]
                  for fold, groups in food.split().items()}
    return dict(name="Food & drink", labels=food.LABELS), splits


def extract(net, groups):
    source = net.get_input_details()[0]["index"]
    output = net.get_output_details()[0]["index"]
    features, labels = [], []
    for label, paths in enumerate(groups):
        for path in paths:
            image = food.square(path).resize((224, 224), Image.Resampling.BILINEAR)
            net.set_tensor(source, np.asarray(image, np.float32)[None] / 255)
            net.invoke()
            row = net.get_tensor(output)[0]
            norm = np.linalg.norm(row)
            if not np.isfinite(norm) or norm == 0:
                raise ValueError(f"No usable features for {path}.")
            features.append(row / norm)
            labels.append(label)
    return np.asarray(features, np.float64), np.array(labels)


def quantize(w, mean, binary):
    # Multiclass scores use the last label as zero. Binary scores measure the
    # target relative to the negative class, with a configurable cutoff.
    delta = (w[:, 1:] - w[:, :1] if binary else w[:, :-1] - w[:, -1:]).T
    scales = np.max(abs(delta), axis=1, keepdims=True) / 1.5
    if np.any(scales == 0):
        raise ValueError("These images yield identical class scores. Add more varied photos.")
    for _ in range(16):
        # Alternate between assigning a two-bit code and minimizing squared error.
        codes = np.clip(np.rint(delta / scales + 1.5), 0, 3)
        signed = codes - 1.5
        scales = np.sum(signed * delta, axis=1, keepdims=True) / np.sum(signed**2, axis=1, keepdims=True)
    biases = -(signed * scales) @ mean
    return codes.astype(np.uint8), scales.ravel().astype(np.float32), biases.astype(np.float32)


def evaluate(head, data, settings):
    codes, scales, biases = head
    x, y = data
    scores = x @ ((codes - 1.5) * scales[:, None]).T + biases
    if "threshold" in settings:
        pred = (scores[:, 0] > np.float32(settings["threshold"])).astype(int)
    else:
        pred = np.column_stack((scores, np.zeros(len(x)))).argmax(axis=1)
    correct = pred == y
    balanced = np.mean([correct[y == i].mean() for i in range(len(settings["labels"]))])
    return (balanced, correct.sum()), scores


def train(data, validation, settings):
    x, y = data
    # Class-balanced ridge regression with an unpenalized intercept. Choose
    # the smaller linear system so large photo sets need no N by N matrix.
    count = len(settings["labels"])
    p = len(y) / count / np.bincount(y)[y]
    mean = np.average(x, axis=0, weights=p)
    u = (x - mean) * np.sqrt(p[:, None])
    v = (np.eye(count)[y] - 1 / count) * np.sqrt(p[:, None])
    dual = len(x) < x.shape[1]
    gram, rhs = (u @ u.T, v) if dual else (u.T @ u, u.T @ v)
    best = None
    for penalty in (.01, .03, .1, .3, 1, 3, 10, 30, 100):
        solution = np.linalg.solve(gram + penalty * np.eye(len(gram)), rhs)
        head = quantize(u.T @ solution if dual else solution, mean, "threshold" in settings)
        rank, _ = evaluate(head, validation, settings)
        if best is None or rank > best[0]:
            best = rank, head
    return best[1]


def export(head, settings):
    codes, scales, biases = head
    packed = np.packbits(((codes.ravel()[:, None] >> [1, 0]) & 1).astype(np.uint8)).tobytes()
    header = json.dumps(dict(arch="mp3s1", bits=2, **settings), ensure_ascii=False, separators=(",", ":"))
    size = 2 + len(header.encode()) + scales.nbytes + biases.nbytes + len(packed)
    if len("TQR4:") + 4 * ((size + 2) // 3) > 1500:
        raise ValueError("The QR exceeds 1,500 bytes. Shorten the model name or labels.")
    return dict(kind="mobile", **settings, weights=base64.b64encode(packed).decode(),
                scales=scales.tolist(), biases=biases.tolist())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("photos", nargs="?", type=Path, help="Folder containing one subfolder per class")
    source.add_argument("--food", action="store_true", help="Reproduce Food & drink from work/food")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--name", help="Model name for a two- to four-class choice")
    mode.add_argument("--target", help="Name of the positive folder for a yes/no decision")
    parser.add_argument("--threshold", type=float, help="Positive cutoff for --target (default 0)")
    parser.add_argument("--maybe-threshold", type=float, help="Optional lower cutoff for --target")
    parser.add_argument("--output", type=Path, required=True, help="JSON file for Create QR")
    args = parser.parse_args()
    if args.output.suffix.lower() != ".json":
        parser.error("Use a .json output path.")
    if args.food and (args.name is not None or args.target is not None):
        parser.error("--food uses its own name and labels.")
    if args.target is None and (args.threshold is not None or args.maybe_threshold is not None):
        parser.error("Thresholds require --target.")
    try:
        settings, splits = food_example() if args.food else folders(args)
        if hashlib.sha256(MODEL.read_bytes()).hexdigest() != MODEL_SHA256:
            raise ValueError("Expected TensorQR's mp3s1 MobileNetV3 Small model.")
        net = Interpreter(model_path=str(MODEL), num_threads=2)
        net.allocate_tensors()
        print("Labels:", settings["labels"])
        for fold, groups in splits.items():
            print(fold, [len(paths) for paths in groups], flush=True)
        head = train(extract(net, splits["train"]), extract(net, splits["validation"]), settings)
        test = extract(net, splits["test"])
        (balanced, correct), scores = evaluate(head, test, settings)
        total = len(test[1])
        label = "Test before Maybe" if "maybeThreshold" in settings else "Test"
        print(f"{label}: {correct}/{total} ({correct/total:.1%}), balanced {balanced:.1%}")
        if "maybeThreshold" in settings:
            maybe = (scores > np.float32(settings["maybeThreshold"])) & (scores <= np.float32(settings["threshold"]))
            print(f"Maybe: {maybe.sum()}/{total}")
        output = json.dumps(export(head, settings), indent=2, ensure_ascii=False, allow_nan=False)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(output + "\n", encoding="utf-8")
        print(f"Saved {args.output}")
    except (OSError, ValueError) as e:
        parser.error(str(e))


if __name__ == "__main__":
    main()
