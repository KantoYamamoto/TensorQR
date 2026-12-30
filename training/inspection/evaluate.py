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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cracks", type=Path)
    parser.add_argument("bolts", type=Path)
    parser.add_argument("--models", type=Path, help="Evaluate locally trained .bin files instead")
    args = parser.parse_args()
    crops = {"crack": args.cracks, "bolt": args.bolts}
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
                data = (crops[row["task"]] / "test32.bin").read_bytes()
                matrix = evaluate(program, model, data)
                hits = matrix[0][0] + matrix[1][1]
                print(name, matrix, f"{hits}/{len(data) // RECORD} correct")
                if not args.models and matrix != row["matrix"]:
                    raise SystemExit(f"{name} differs from the published test results")


if __name__ == "__main__":
    main()
