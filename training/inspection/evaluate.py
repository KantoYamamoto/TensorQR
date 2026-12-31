"""Run the C classifiers on prepared test crops and report confusion matrices."""
import argparse
import base64
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RECORD = 1 + 32 * 32 * 3


def evaluate(program, model, data):
    if not data or len(data) % RECORD or max(data[::RECORD]) > 1:
        raise ValueError("Expected records of one binary label and 3,072 RGB bytes")
    predictions = subprocess.check_output([program], input=bytes([len(model)]) + model + data)
    if len(predictions) != len(data) // RECORD or max(predictions) > 1:
        raise ValueError("Expected one binary prediction per record")
    matrix = [[0, 0], [0, 0]]
    for label, prediction in zip(data[::RECORD], predictions):
        matrix[label][prediction] += 1
    return matrix


def rotate_clockwise(data):
    """Reorder RGB triplets without interpolation or label changes."""
    rotated = bytearray(data)
    for start in range(1, len(data), RECORD):
        for channel in range(3):
            for x in range(32):
                src = start + 3*x + channel
                dst = start + 96*x + channel
                rotated[dst:dst+96:3] = data[src:start+3072:96][::-1]
    return rotated


def report(name, matrix):
    hits = matrix[0][0] + matrix[1][1]
    total = sum(map(sum, matrix))
    print(name, matrix, f"{hits}/{total} correct ({hits / total:.2%})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cracks", type=Path)
    parser.add_argument("bolts", type=Path)
    parser.add_argument("--models", type=Path, help="Evaluate locally trained .bin files instead")
    parser.add_argument("--rotate", action="store_true", help="Also test a 90 degree clockwise rotation")
    parser.add_argument("--filtered", type=Path, help="Also test the concrete subset from distance.cpp")
    args = parser.parse_args()
    crops = {"crack": args.cracks, "bolt": args.bolts}
    original = {task: (directory / "test32.bin").read_bytes() for task, directory in crops.items()}
    rotated = {task: rotate_clockwise(data) for task, data in original.items()} if args.rotate else {}
    filtered = args.filtered.read_bytes() if args.filtered else None
    rows = json.loads((ROOT / "docs/embedded/models.json").read_text())
    with tempfile.TemporaryDirectory() as tmp:
        for engine in sorted({r["engine"] for r in rows if r["task"] in crops}):
            program = Path(tmp) / engine
            source = ROOT / "embedded" / engine / "predict.c"
            subprocess.run(["cc", "-O2", source, ROOT / "embedded/check.c", "-o", program], check=True)
            for row in rows:
                if row.get("engine") != engine:
                    continue
                name = row["id"]
                model = ((args.models / (name + ".bin")).read_bytes() if args.models
                         else base64.b64decode(row["model"]))
                task = row["task"]
                matrix = evaluate(program, model, original[task])
                report(name, matrix)
                if args.rotate:
                    report(name + " rotated", evaluate(program, model, rotated[task]))
                if task == "crack" and filtered is not None:
                    report(name + " filtered", evaluate(program, model, filtered))
                if not args.models and matrix != row["matrix"]:
                    raise SystemExit(f"{name} differs from the published test results")


if __name__ == "__main__":
    main()
