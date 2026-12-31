# TensorQR Embedded

[Compare the classifiers](https://kantoyamamoto.github.io/TensorQR/embedded.html) · [Model bytes and test results](../docs/embedded/models.json) · [Dataset and limitations](../training/compact.md#food-and-drink)

Choose [Food & drink](https://kantoyamamoto.github.io/TensorQR/embedded.html) for four-way classification or choose [Banana](https://kantoyamamoto.github.io/TensorQR/embedded.html#banana), [Crack](https://kantoyamamoto.github.io/TensorQR/embedded.html#crack) or [Hex bolt](https://kantoyamamoto.github.io/TensorQR/embedded.html#bolt) for a yes/no decision. All use 32 × 32 RGB images. Each QR holds a model. The device supplies the corresponding inference code. The browser runs the same C code compiled to WebAssembly.

## Comparing memory and accuracy

All sizes are in bytes. Flash includes the linked Cortex-M4F code, constants and **one decoded model** stored contiguously. All QR codes use error correction M.

### Food & drink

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

### Banana

| Format | QR | Model | Code | Flash | Stack | Banana | Other | Correct |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [R · Web](banana-web/predict.c) | V4 | 56 | 656 | 712 | 112 | 108/128 | 102/128 | 210/256 |
| [H · Edges](banana-linear/predict.c) | V5 | 82 | 644 | 726 | 220 | 100/128 | 104/128 | 204/256 |
| [O1 · Single](banana-one/predict.c) | V1 | 13 | 210 | 223 | 20 | 108/128 | 98/128 | 206/256 |
| [J · Color](banana-int/predict.c) | V1 | 13 | 170 | 183 | 36 | 96/128 | 105/128 | 201/256 |

- **R** uses 22 histogram counts from the [main app’s feature bank](../docs/research/legacy/hotdog/alt/vote.js) and 4-bit weights. This C implementation supports the subset of R used by this model. The QR also loads in the main app.
- **H** combines hue, brightness and edge statistics from the center and perimeter with 72 signed byte weights.
- **O1** reuses the [V1 Banana model from Research](https://kantoyamamoto.github.io/TensorQR/research.html#banana/first/20) byte for byte. It counts pixels in one color band within the center 18 × 18 square.
- **J** sums positive responses from one integer color filter over the center 16 × 16 square.

All four use the same [Open Images](https://storage.googleapis.com/openimages/web/download_v7.html) crops as the original Research experiment. We used 420 positive and 420 negative training images, 64 of each for validation and 128 of each for testing. Test negatives cover 32 categories equally. The results describe centered objects. Yellow backgrounds or objects can trigger false positives. The matrix order is `not Banana`, `Banana`. Model selection and threshold fitting used only training and validation images.

To refit the three new models, supply balanced `train32.bin` and `val32.bin` files in a directory named `crops`. Each record contains a single label byte (0 for other, 1 for banana) followed by 3,072 RGB bytes. Run the commands below from the repository root. The photos are not bundled. The published models can be used directly without training.

```sh
node embedded/banana-web/train.mjs crops banana-web.bin
node embedded/banana-int/fit.mjs crops banana-int.bin
cc -O2 embedded/banana-linear/train.c -lm -o fit-edges
./fit-edges crops/train32.bin crops/val32.bin > banana-linear.bin
```

### Visual inspection

| Task | Format | QR | Model | Code | Flash | Stack | Targets found | Others rejected | Correct |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Crack | [C1 · CNN](inspection-cnn/predict.c) | V5 | 75 | 644 | 719 | 164 | 3,892/3,931 | 3,497/3,554 | 7,389/7,485 |
| Crack | [E · Edges](inspection-edge/predict.c) | V3 | 38 | 466 | 504 | 192 | 3,904/3,931 | 3,538/3,554 | 7,442/7,485 |
| Crack | [L · Lines](inspection-lines/predict.c) | V1 | 11 | 238 | 249 | 56 | 3,911/3,931 | 3,540/3,554 | 7,451/7,485 |
| Crack | [Z · Diagonal](inspection-diagonal/predict.c) | V1 | 8 | 114 | 122 | 20 | 3,910/3,931 | 3,527/3,554 | 7,437/7,485 |
| Crack | [X · Bands](inspection-bands/predict.c) | V1 | 11 | 100 | 111 | 20 | 3,790/3,931 | 3,502/3,554 | 7,292/7,485 |
| Crack | [D · Slant](inspection-slant/predict.c) | V1 | 8 | 88 | 96 | 20 | 3,871/3,931 | 3,489/3,554 | 7,360/7,485 |
| Crack | [D · Recall](inspection-slant/predict.c) | V1 | 8 | 88 | 96 | 20 | 3,906/3,931 | 3,431/3,554 | 7,337/7,485 |
| Crack | [V · Center](inspection-center/predict.c) | V1 | 4 | 88 | 92 | 20 | 3,655/3,931 | 3,498/3,554 | 7,153/7,485 |
| Hex bolt | C1 · CNN | V5 | 78 | 644 | 722 | 164 | 17/22 | 71/73 | 88/95 |
| Hex bolt | E · Edges | V3 | 41 | 466 | 507 | 192 | 21/22 | 70/73 | 91/95 |
| Hex bolt | [G · Rings](inspection-rings/predict.c) | V2 | 26 | 270 | 296 | 48 | 22/22 | 71/73 | 93/95 |
| Hex bolt | [Q · Strips](inspection-strips/predict.c) | V1 | 13 | 108 | 121 | 20 | 22/22 | 69/73 | 91/95 |
| Hex bolt | [Y · Bands](inspection-bands/predict.c) | V1 | 11 | 100 | 111 | 20 | 17/22 | 63/73 | 80/95 |
| Hex bolt | [T · Tint](inspection-tint/predict.c) | V1 | 11 | 88 | 99 | 16 | 22/22 | 69/73 | 91/95 |
| Hex bolt | [A · Axis](inspection-axis/predict.c) | V1 | 11 | 86 | 97 | 16 | 22/22 | 68/73 | 90/95 |
| Hex bolt | [W · Center](inspection-center/predict.c) | V1 | 4 | 88 | 92 | 20 | 17/22 | 59/73 | 76/95 |

**External checks.** Recall and Axis are the defaults. Neither has established a miss rate of 1% or less and a false alarm rate of 5% or less in the field. Recall missed 5,692 of 8,484 cracked patches at another site. Axis classified all 310 provisional negatives from a monochrome camera as bolts. See the [full results, sample sizes and local testing instructions](../training/inspection/field.md).

**One target under 100 B.** Recall uses Slant’s code with different thresholds. It missed 35 fewer targets and flagged 58 more clear patches on the original set. Axis saved 2 B compared with Tint and missed fewer bolts across rotations and brightness changes. Slant and Tint carry a tag, the full target name and two decision parameters. Slant saves 26 B compared with Diagonal but missed 39 more cracks. Tint saves 22 B compared with Strips and had the same counts of misses and false alarms. Only 12 test photos contained hex bolts. After a quarter turn, Tint missed two of the 22 bolts. See the [image audit](../training/inspection/audit.md) for details. Lines and Rings had the highest test accuracy.

**Two targets under 100 B.** Select Center and set Stored models to 2 to see **88 + 4 + 4 = 96 B**. Both tasks use the same code. A target ID replaces the name in each QR. The device maps V to Crack and W to Hex bolt. Bands uses IDs X and Y and costs 26 B more for the pair. It made 139 fewer errors on concrete and four fewer on fasteners.

| Two targets on one device | Code | Models | Total Flash |
| --- | ---: | ---: | ---: |
| Center | 88 | 4 + 4 | 96 |
| Bands | 100 | 11 + 11 | 122 |
| Recall and Axis | 88 + 86 | 8 + 11 | 193 |
| Slant and Tint | 88 + 88 | 8 + 11 | 195 |
| Diagonal and Strips | 114 + 108 | 8 + 13 | 243 |
| Lines and Rings | 238 + 270 | 11 + 26 | 545 |
| Edges | 466 | 38 + 41 | 545 |
| CNN | 644 | 75 + 78 | 797 |

The figures sum the linked inference functions and payloads. Budget separately for model selection, display, alignment between programs, camera capture and QR decoding. The binary predictors check input pointers, tag and length. Z, Q, D, T and A treat the label as opaque bytes. A display should validate text separately. In the browser, scans must match a published payload byte for byte.

The test covers concrete patches and individual fastener heads in controlled framing. A missed crack or the wrong part can have serious consequences. Use these demos to explore photo sorting and review the results manually. See [preparation, training and limitations](../training/inspection).

## Use the C interface

Compile one implementation at a time. Each exports the same entry point.

```c
int tq_predict(const unsigned char *model, unsigned length, const unsigned char *rgb);
```

Pass the decoded `model` bytes from the matching entry in [models.json](../docs/embedded/models.json), where they are stored in Base64. Pass the byte count and 3,072 interleaved RGB bytes in row order. Food & drink returns 0–3 for Curry, Beef bowl, Cappuccino and Ramen, with ties going to the first label. A binary classifier returns 1 above the threshold and 0 otherwise. A rejected input returns −1. The caller must supply the full image buffer.

The main TensorQR app reads F5 and R as `TQV:` followed by Base44. To accept the F5 QR text directly, compile [transport.c](transport.c) by itself and pass the text length without a trailing NUL. This build uses 1,456 bytes of code and constants and 704 bytes of stack. Storing the 120-character code takes the Flash total to 1,576 bytes. For R (including C1), decode the [Base44 text](../docs/base44.js) first. The C1 build accepts printable ASCII labels with Maybe off. U, P3, B8, I, H, O1, J, E, L, G, Z, Q, X, Y, D, T, A, V and W use raw QR byte segments that can contain zeros.

## Measure Cortex-M4F size

Run from the repository root with Python 3, Clang with Arm support, `llvm-nm`, `llvm-objdump` and an ELF linker such as `ld.lld`. The table uses Apple Clang 21, `-Oz`, hard-float and LLD 9.0.7. Compiler and linker versions can affect sizes.

```sh
for src in embedded/current.c embedded/*/predict.c embedded/transport.c; do
    python3 embedded/measure.py "$src"
done
```

[measure.py](measure.py) reports the linked Flash span including alignment gaps, excluding the model. Check `linked` and `unresolved` before comparing. If linking fails, the script estimates the footprint from object sections. It estimates stack use by summing compiler frame sizes along the longest direct call chain. All classifier builds use zero static RAM and allocate no heap memory.

Add 3,072 bytes of RAM for a buffered image. If the model lives in RAM, add its size there and count only the code in Flash. For U that gives 3,444 bytes of RAM and 936 bytes of Flash. Budget separately for camera and QR handling, resizing, startup, callers, interrupts and device-specific storage alignment. These figures describe compiled code and estimated stack use. Runtime and energy consumption on hardware remain unmeasured.

## Rebuild the browser modules

Use Clang with the `wasm32` target and `wasm-ld` or LLD with WebAssembly support. No Python packages are required.

```sh
python3 -B embedded/wasm.py
```

This writes one `.wasm` file per implementation under `docs/embedded/`. Each model uses its `engine` field or its own ID if that field is absent. Use `--out DIRECTORY` for a separate build. WebAssembly file sizes differ from the Arm Flash measurements.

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
