# TensorQR Embedded

[Compare the classifiers](https://kantoyamamoto.github.io/TensorQR/embedded.html) · [Model bytes and test results](../docs/embedded/models.json) · [Dataset and limitations](../training/compact.md#food-and-drink)

These five C implementations classify a 32 × 32 photo as Curry, Beef bowl, Cappuccino or Ramen. Each QR holds a model. The device supplies the corresponding inference code. The browser runs the same C code compiled to WebAssembly.

## Choosing a format

All sizes are in bytes. Flash includes the linked Cortex-M4F code, constants and **one decoded model** stored contiguously. All QR codes use error correction M.

| Format | QR | Model | Code | Flash | Stack | Correct |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [F5 · current](current.c) | V5 | 79 | 1,239 | 1,318 | 592 | 106/140 |
| [U · variable length](unary/predict.c) | V5 | 80 | 936 | 1,016 | 292 | 106/140 |
| [P3 · three bits per weight](packed/predict.c) | V6 | 104 | 828 | 932 | 288 | 106/140 |
| [B8 · precomputed transforms](folded/predict.c) | V10 | 202 | 532 | 734 | 76 | 106/140 |
| [I · integer only](tiny/predict.c) | V5 | 66 | 234 | 300 | 32 | 73/140 |

- **U** fits V5 by giving frequent weights shorter codes. **P3** spends more model bytes to simplify decoding. Both use the F5 weights and [54 image features](features.h). All three agreed on all 972 training, validation and test photos.
- **B8** moves color and crop transformations into the weights. It matched F5 on the test set but differed on three training photos and one of six demo photos.
- **I** uses nine integer features and reads the image once per output row. It needs the least Flash and has lower test accuracy.

The test photos cover only four categories. Cappuccinos came from a different source than the other dishes. The classifiers always pick one label for a valid input, including unrelated photos. The matrices in [models.json](../docs/embedded/models.json) use actual labels as rows and predictions as columns.

## Use the C interface

Compile one implementation at a time. Each exports the same entry point.

```c
int tq_predict(const unsigned char *model, unsigned length, const unsigned char *rgb);
```

Pass the decoded `model` bytes from the matching entry in [models.json](../docs/embedded/models.json), where they are stored in Base64. Pass the byte count and 3,072 interleaved RGB bytes in row order. The result is 0–3 in the label order above, with ties going to the first label. A rejected input returns −1. The caller must supply the full image buffer.

The main TensorQR app reads F5 as `TQV:` followed by Base44. To accept that exact QR text, compile [transport.c](transport.c) by itself and pass the text length without a trailing NUL. This build uses 1,456 bytes of code and constants and 704 bytes of stack. Storing the 120-character code takes the Flash total to 1,576 bytes. U, P3, B8 and I use raw QR byte segments that can contain zeros.

## Measure Cortex-M4F size

Run from the repository root with Python 3, Clang with Arm support, `llvm-nm`, `llvm-objdump` and an ELF linker such as `ld.lld`. The table uses Apple Clang 21, `-Oz`, hard-float and LLD 9.0.7. Compiler and linker versions can affect sizes.

```sh
for src in embedded/current.c embedded/*/predict.c embedded/transport.c; do
    python3 embedded/measure.py "$src"
done
```

[measure.py](measure.py) reports the linked Flash span including alignment gaps, excluding the model. Check `linked` and `unresolved` before comparing. If linking fails, the script estimates the footprint from object sections. It estimates stack use by summing compiler frame sizes along the longest direct call chain. All five builds use zero static RAM and allocate no heap memory.

Add 3,072 bytes of RAM for a buffered image. If the model lives in RAM, add its size there and count only the code in Flash. For U that gives 3,444 bytes of RAM and 936 bytes of Flash. Budget separately for camera and QR handling, resizing, startup, callers, interrupts and device-specific storage alignment. These figures describe compiled code and estimated stack use. Runtime and energy consumption on hardware remain unmeasured.

## Rebuild the browser modules

Use Clang with the `wasm32` target and `wasm-ld` or LLD with WebAssembly support. No Python packages are required.

```sh
python3 -B embedded/wasm.py
```

This writes `current.wasm`, `unary.wasm`, `packed.wasm`, `folded.wasm` and `tiny.wasm` under `docs/embedded/`. Use `--out DIRECTORY` for a separate build. WebAssembly file sizes differ from the Arm Flash measurements.

## Check a local prediction

[check.c](check.c) reads a one-byte model length, the model, then records of one label byte and 3,072 RGB bytes. It writes one predicted index per record. This example uses a gray image with a placeholder label to exercise the interface.

```sh
python3 - <<'PY'
import base64, json, subprocess, tempfile
from pathlib import Path

models = json.loads(Path("docs/embedded/models.json").read_text())
model = base64.b64decode(next(row["model"] for row in models if row["id"] == "unary"))
sample = bytes([len(model)]) + model + bytes([0]) + bytes([128]) * 3072
with tempfile.TemporaryDirectory() as directory:
    exe = Path(directory) / "check"
    subprocess.run(["clang", "-Oz", "-fno-math-errno", "embedded/unary/predict.c",
                    "embedded/check.c", "-o", exe], check=True)
    print(subprocess.check_output([exe], input=sample)[0])
PY
```
