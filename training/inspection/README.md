# Visual inspection with a model QR

Try [Crack](https://kantoyamamoto.github.io/TensorQR/playground.html#crack) on a close-up of concrete or [Hex bolt](https://kantoyamamoto.github.io/TensorQR/playground.html#bolt) on a single fastener head viewed from above. Each task has a CNN that works in the main app and Embedded, plus a smaller edge classifier for [Embedded](../../embedded/README.md#visual-inspection). Both run locally on 32 × 32 RGB crops.

These demos classify the whole crop. They cannot locate or measure a crack, assess structural safety, count parts or check whether a bolt is tight. Review the photos yourself and evaluate on images from the intended camera, site and lighting before using a classifier in a workflow.

## Test results

Each pair uses identical test crops with Maybe off. Balanced accuracy gives equal weight to finding targets and rejecting other images. A miss means the model rejected a target. A false alarm means it marked another image as the target.

| Target | Model | QR | Correct | Accuracy | Balanced accuracy | Misses | False alarms |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Crack | CNN | 75 B · V5-M | 7,389/7,485 | 98.7% | 98.7% | 39/3,931 | 57/3,554 |
| Crack | Edges | 38 B · V3-M | 7,442/7,485 | 99.4% | 99.4% | 27/3,931 | 16/3,554 |
| Hex bolt | CNN | 78 B · V5-M | 88/95 | 92.6% | 87.3% | 5/22 | 2/73 |
| Hex bolt | Edges | 41 B · V3-M | 91/95 | 95.8% | 95.7% | 1/22 | 3/73 |

The edge classifier missed fewer targets in both tests. It also mislabeled one more screw as a hex bolt. Only 22 test crops contain hex bolts, so one extra miss changes recall by about 4.5 percentage points. The thumbnails are demonstration photos separate from the test sets.

## Concrete

Çağlar Fırat Özgenel (2019), [Concrete Crack Images for Classification, version 2](https://data.mendeley.com/datasets/5y9wdsg2zt/2), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We used the [Surface Crack Detection ZIP mirror](https://www.kaggle.com/datasets/arunrk7/surface-crack-detection). The 40,000 JPEG patches measure 227 × 227 pixels and come from 458 photos of buildings at Middle East Technical University.

[cracks.py](cracks.py) groups consecutive filenames within each class into blocks of 1,000, numbered from zero. Block 0 is reserved for demos. Blocks 4, 9, 14 and 19 go to testing, 5, 10 and 15 to validation and the rest to training. Pillow resizes patches to 32 × 32 RGB with a box filter. We discarded 1,598 exact duplicate inputs, keeping the first occurrence in demo, training, validation and test order. The filenames do not identify the original building or photo. Related patches may appear on both sides of a split. Results on new buildings may differ.

| Split | Cracked | Uncracked |
| --- | ---: | ---: |
| Training | 11,854 | 11,454 |
| Validation | 2,899 | 2,717 |
| Test | 3,931 | 3,554 |

The four published JPEGs are unchanged copies from the reserved block.

| File | Source |
| --- | --- |
| [crack-1.jpg](../../docs/assets/crack-1.jpg) | Positive/00001.jpg |
| [crack-2.jpg](../../docs/assets/crack-2.jpg) | Positive/00215.jpg |
| [plain-1.jpg](../../docs/assets/plain-1.jpg) | Negative/00048.jpg |
| [plain-2.jpg](../../docs/assets/plain-2.jpg) | Negative/00452.jpg |

Related publications cited by the dataset author

- Ç. F. Özgenel and A. Gönenç Sorguç, *Performance Comparison of Pretrained Convolutional Neural Networks on Crack Detection in Buildings*, ISARC 2018, Berlin.
- L. Zhang, F. Yang, Y. D. Zhang and Y. J. Zhu, [Road Crack Detection Using Deep Convolutional Neural Network](https://doi.org/10.1109/ICIP.2016.7533052), ICIP 2016.

## Fasteners

[Roboflow 100-VL ScrewDetectClassification](bolts) provides labeled fastener heads. The positive class is Hexagonal Bolt. The other four types include screws with a hex washer. We kept the original photo splits and reserved four training photos for demos. We checked the CNN output when choosing the second example bolt. The 95 test crops come from 37 photos, with similar lighting and parts to those used for training. See [photo credits, license, crop geometry and split counts](bolts).

## CNN

C1 uses the [single-target R header](../compact.md#single-target), then byte `0xC1` and 64 signed bytes. Each byte represents a parameter divided by 32. The default codes have a zero Maybe gap. A score strictly above the threshold gives a positive result.

1. Compute grayscale as `(R + 2G + B) >> 2`. For each valid 3 × 3 patch, use the eight differences from its center divided by 16. Use the center brightness minus 128 divided by 64 at the middle position.
2. Apply four filters, each with nine row-major weights and a bias. Clip to [0, 6], round to multiples of 1/32 and take a 2 × 2 maximum with stride two. This gives 15 × 15 × 4 activations.
3. Mix the channels using three 1 × 1 filters, each with four weights and a bias. Clip and round as above.
4. Compute three full-image means, three central 5 × 5 means and three full-image maxima in that order. The last nine weights turn these into one score.

[train.cpp](train.cpp) trains with binary cross-entropy, drawing 16 crops per class with replacement per step. Augmentation uses flips, transposition, brightness shifts and contrast changes. The second half of training quantizes the weights and activations. At ten checkpoints we evaluate quantized parameters on validation crops. The threshold and checkpoint maximize balanced accuracy minus 0.1 times the absolute difference between the two class recalls. Seed 734 fixes the random engine. C++ standard libraries can implement normal sampling differently.

[JavaScript](../../docs/inspection.js) and [C](../../embedded/inspection-cnn/predict.c) use integer arithmetic through the final weighted sum. The C implementation computes one pooling window at a time. It accepts a printable ASCII target and a zero Maybe gap. The main app also supports UTF-8 and Maybe.

## Edges

The [C implementation](../../embedded/inspection-edge/predict.c) measures brightness and first and second differences in the green channel. It computes seven values in each of four concentric regions. The [trainer](../../embedded/inspection-edge/train.cpp) fits class-balanced ridge regression and compares regularization and threshold choices by validation balanced accuracy. The byte-mode QR holds ASCII `E`, a one-byte name length, the ASCII name, a signed 24-bit little-endian threshold and 28 signed byte weights.

## Rebuild and evaluate

Run from the repository root with Python 3, Pillow and a C/C++17 toolchain. Save the concrete ZIP mirror as `.work/cracks.zip`. The fastener script downloads its source images on the first run. Each record in the prepared files holds a binary label followed by 3,072 RGB bytes in row order.

```sh
python3 training/inspection/cracks.py .work/cracks.zip .work/cracks
python3 training/inspection/bolts/prepare.py .work/bolts --download
python3 training/inspection/evaluate.py .work/cracks .work/bolts
```

The evaluation script tests the four published models against the stored confusion matrices. To train new models from the prepared splits, run the following commands.

```sh
clang++ -O3 -std=c++17 -ffp-contract=off training/inspection/train.cpp -o .work/fit
.work/fit .work/cracks Crack 2400 .work/crack-cnn.bin
.work/fit .work/bolts 'Hex bolt' 1600 .work/bolt-cnn.bin
c++ -O2 -std=c++17 embedded/inspection-edge/train.cpp -o .work/fit-edge
.work/fit-edge Crack .work/cracks/train32.bin .work/cracks/val32.bin > .work/crack-edge.bin
.work/fit-edge 'Hex bolt' .work/bolts/train32.bin .work/bolts/val32.bin > .work/bolt-edge.bin
python3 training/inspection/evaluate.py .work/cracks .work/bolts --models .work
```
