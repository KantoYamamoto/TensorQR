#!/usr/bin/env python3
"""Rebuild the TensorQR Embedded classifiers for the browser."""

import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

from measure import find_linker


HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parent / "docs" / "embedded"
MODELS = ("current", "unary", "packed", "folded", "tiny",
          "banana-web", "banana-linear", "banana-int", "banana-one",
          "inspection-cnn", "inspection-edge", "inspection-lines", "inspection-rings",
          "inspection-diagonal", "inspection-strips", "inspection-bands",
          "inspection-slant", "inspection-tint", "inspection-center", "inspection-axis", "inspection-stream")


def build(output):
    linker = find_linker("wasm")
    if not linker:
        raise SystemExit("Add wasm-ld or lld to PATH to link WebAssembly.")
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        for name in MODELS:
            source = HERE / ("current.c" if name == "current" else name + "/predict.c")
            obj = folder / (name + ".o")
            subprocess.run(["clang", "--target=wasm32", "-Oz", "-ffreestanding",
                            "-fno-math-errno", "-c", source, "-o", obj], check=True)
            subprocess.run([*linker, "--no-entry", "--export=tq_predict", "--export=__heap_base",
                            "--strip-all", "-o", folder / (name + ".wasm"), obj], check=True)

        # Keep the deployed set intact until all builds have succeeded.
        output.mkdir(parents=True, exist_ok=True)
        for name in MODELS:
            module = name + ".wasm"
            shutil.copyfile(folder / module, output / module)
            print(output / module)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUTPUT, help="Output directory (default: docs/embedded)")
    build(parser.parse_args().out)
