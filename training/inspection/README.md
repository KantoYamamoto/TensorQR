# Visual inspection with a model QR

Try [Crack](https://kantoyamamoto.github.io/TensorQR/playground.html#crack) on a close-up of concrete or [Hex bolt](https://kantoyamamoto.github.io/TensorQR/playground.html#bolt) on a single fastener head viewed from above. Each task has a CNN that works in the main app and Embedded, plus seven smaller models for [Embedded](../../embedded/README.md#visual-inspection). All run locally on 32 × 32 RGB crops.

These demos classify the whole crop. They cannot locate or measure a crack, assess structural safety, count parts or check whether a bolt is tight. Review the photos yourself and evaluate on images from the intended camera, site and lighting before using a classifier in a workflow.

**New site results differ sharply.** See the [field test protocol and external checks](field.md) for the limits of the published models. The table below uses the original crops only.

## Test results

Each group of eight uses identical test crops with Maybe off. Balanced accuracy gives equal weight to finding targets and rejecting other images. A miss means the model rejected a target. A false alarm means it marked another image as the target.

| Target | Model | QR | Correct | Accuracy | Balanced accuracy | Misses | False alarms |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Crack | CNN | 75 B · V5-M | 7,389/7,485 | 98.72% | 98.70% | 39/3,931 | 57/3,554 |
| Crack | Edges | 38 B · V3-M | 7,442/7,485 | 99.43% | 99.43% | 27/3,931 | 16/3,554 |
| Crack | Lines | 11 B · V1-M | 7,451/7,485 | 99.55% | 99.55% | 20/3,931 | 14/3,554 |
| Crack | Diagonal | 8 B · V1-M | 7,437/7,485 | 99.36% | 99.35% | 21/3,931 | 27/3,554 |
| Crack | Bands | 11 B · V1-M | 7,292/7,485 | 97.42% | 97.48% | 141/3,931 | 52/3,554 |
| Crack | Slant | 8 B · V1-M | 7,360/7,485 | 98.33% | 98.32% | 60/3,931 | 65/3,554 |
| Crack | Recall | 8 B · V1-M | 7,337/7,485 | 98.02% | 97.95% | 25/3,931 | 123/3,554 |
| Crack | Center | 4 B · V1-M | 7,153/7,485 | 95.56% | 95.70% | 276/3,931 | 56/3,554 |
| Hex bolt | CNN | 78 B · V5-M | 88/95 | 92.6% | 87.3% | 5/22 | 2/73 |
| Hex bolt | Edges | 41 B · V3-M | 91/95 | 95.8% | 95.7% | 1/22 | 3/73 |
| Hex bolt | Rings | 26 B · V2-M | 93/95 | 97.9% | 98.6% | 0/22 | 2/73 |
| Hex bolt | Strips | 13 B · V1-M | 91/95 | 95.8% | 97.3% | 0/22 | 4/73 |
| Hex bolt | Bands | 11 B · V1-M | 80/95 | 84.2% | 81.8% | 5/22 | 10/73 |
| Hex bolt | Tint | 11 B · V1-M | 91/95 | 95.8% | 97.3% | 0/22 | 4/73 |
| Hex bolt | Axis | 11 B · V1-M | 90/95 | 94.7% | 96.6% | 0/22 | 5/73 |
| Hex bolt | Center | 4 B · V1-M | 76/95 | 80.0% | 79.0% | 5/22 | 14/73 |

Lines made nine fewer errors than Edges, including seven fewer misses. Rings made two fewer errors than Edges. Only 22 test crops contain hex bolts, so one miss changes recall by about 4.5 percentage points. The thumbnails are separate from these tests. The CNN, Edges and Recall detect the fine crack in the third Crack thumbnail. Bands misses both demo hex bolts and Center misses the second. See [Flash costs including inference code](../../embedded/README.md#visual-inspection).

These are exploratory comparisons on reused test sets. We also tried a shared four-region classifier (7,442/7,485 and 89/95) and an earlier ring classifier (91/95). The final ring filter came from a separate search using grouped training folds. None of the test crops entered fitting. See the [image audit and sensitivity tests](audit.md) for photo counts, near matches to training inputs and the effect of a 90° rotation. A new site or production line would provide a stronger test of generalization.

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

## Lines

The [line classifier](../../embedded/inspection-lines/predict.c) scans each row and each column of the green channel. A dark dip relative to the line mean increases its vote. A bright peak and rapid brightness fluctuations reduce it. Clipping both the adjacent pixel differences and the total contribution of any one line helps reject isolated spots. The stronger of the two axis totals must exceed the threshold.

The byte-mode QR holds ASCII `L`, five printable label bytes and five unsigned bytes. In order these encode the glare penalty, roughness penalty, difference cap, vote cap in units of 128 and decision threshold in units of 256. The [trainer](../../embedded/inspection-lines/train.cpp) searches an integer grid. It gives validation errors three times the weight of training errors and penalizes the gap between misses and false alarms. Validation gave 15 misses and 21 false alarms on 5,616 crops.

## Rings

The [ring classifier](../../embedded/inspection-rings/predict.c) uses five concentric regions with boundaries at radii 5, 7, 11 and 13 pixels. At each interior pixel it takes the absolute radial and tangential projections of the green-channel gradient. It caps them at 1,024 and 512 to reduce the influence of reflections. Each region has three signed weights for blue intensity multiplied by eight and the two projections. The code accumulates the score as it reads the image.

The byte-mode QR holds ASCII `G`, eight printable label bytes, a signed 16-bit little-endian threshold in units of 1,024 and 15 signed bytes. The [trainer](../../embedded/inspection-rings/train.cpp) fits class-balanced logistic regression on standardized features and chooses an integer scale that minimizes squared deviation from its training scores. We used five folds grouped by source photograph to compare features and regularization. All crops from a given photo stay together. The quantized model scored 799/842 across the training folds (seed 1423) and 205/216 on the separate validation set after refitting on all 842 training crops.

## Diagonal

[Diagonal](../../embedded/inspection-diagonal/predict.c) walks the blue channel at strides of 31 and 33 pixels, wrapping around the 1,024-pixel buffer. Each odd stride visits every pixel once. The groups follow approximate diagonals, with some groups crossing a row or image boundary. In each group of eight, a vote requires twice the mean minus the minimum and maximum to exceed a learned cutoff. Both directions contribute to one count.

The eight bytes are ASCII `Z`, the five bytes of `Crack`, contrast cutoff 14 and vote threshold 24. More than 24 votes means Crack. We compared channels, strides and group lengths on training and validation data. For the selected geometry, the [trainer](../../embedded/inspection-diagonal/train.cpp) searches 64 contrast cutoffs and 256 vote thresholds. It weights validation errors three times as heavily as training errors and penalizes the gap between misses and false alarms. Validation gave 40 misses and 30 false alarms on 5,616 crops.

## Strips

[Strips](../../embedded/inspection-strips/predict.c) measures three vertical strips on rows 8–23 of a centered head. It sums blue intensity on columns 18–25, red on columns 4–11 and absolute two-row differences in blue on columns 10–17. The score is 33 times the blue sum minus 16 times the red sum and 119 times the difference sum. A score above 13 × 1,024 predicts Hex bolt. The model can pick up the color of the hardware or lighting. Check the results under different illumination and part orientations.

The 13 bytes are ASCII `Q`, eight target bytes, a signed threshold in units of 1,024 and three unsigned weight magnitudes. The [trainer](../../embedded/inspection-strips/train.cpp) uses the same [class-balanced logistic fit](../../embedded/inspection-fit.h) and source-photo grouping as Rings. Five-fold training predictions gave 754/842 correct. After refitting on all training crops, validation gave 197/216 correct.

## Bands

[Bands](../../embedded/inspection-bands/predict.c) splits the 32 × 32 image into four horizontal bands of eight rows. It sums green brightness in each band and counts rises above a learned contrast cutoff over a four-pixel distance. The comparison follows flat raster order across row boundaries and skips the final four pixels. The score combines the four brightness sums and four counts, with each count scaled by 128.

Each 11-byte QR carries one target ID (`X` for Crack or `Y` for Hex bolt), a signed threshold in units of 4,096, the unsigned contrast cutoff, four signed count weights and four signed brightness weights. The [trainer](../../embedded/inspection-bands/train.cpp) fits balanced logistic regression and chooses a contrast cutoff from 20 to 64 in steps of four by the sum of training and validation balanced accuracies. Validation gave 5,399/5,616 correct for Crack and 176/216 for Hex bolt.

## Slant

[Slant](../../embedded/inspection-slant/predict.c) applies the dark-dip vote from Diagonal to the central 2,048 **bytes** of interleaved RGB. It advances 101 bytes at a time, wrapping within that region. This changes color channels on each step and visits every byte in the region exactly once. The 256 groups of eight can miss a crack near the top or bottom of the photo.

The QR holds ASCII `D`, the five bytes of `Crack`, contrast cutoff 17 and vote threshold 20. Each group votes when its sum exceeds four times the sum of its minimum, maximum and contrast cutoff. A positive prediction requires more than 20 votes. The [trainer](../../embedded/inspection-slant/train.cpp) searches a 64 × 256 grid with a penalty for uneven error counts. Validation gave 56 misses and 47 false alarms on 5,616 crops.

### Recall

The same D predictor accepts contrast cutoff 13 and vote threshold 22. The `--recall` option minimizes the largest of four values on the training and validation splits. For each split it divides the miss rate by 1% and the false alarm rate by 5%. The fitted model made 24 misses and 112 false alarms on validation. No external crop enters this search.

## Tint

[Tint](../../embedded/inspection-tint/predict.c) compares two overlapping strips on rows 8–23. For each red sample at columns 9–16, it uses blue five columns to the right. Texture is the absolute difference between this blue sample and blue one column left and two rows down from it. Each position contributes `2 × blue − red − 5 × texture` to the score.

The QR holds ASCII `T`, the eight bytes of `Hex bolt`, threshold 71 in units of 32 and texture weight 5. The [trainer](../../embedded/inspection-tint/train.cpp) fits class-balanced logistic regression with a fixed ratio of two parts blue to one part red. We compared strip positions, heights and texture offsets using five training folds grouped by source photo. The selected geometry scored 740/842 across the folds and 192/216 on validation after refitting. It can depend on lighting, orientation and part color.

## Axis

[Axis](../../embedded/inspection-axis/predict.c) uses the central eight columns (12–19) on rows 8–21. Each position contributes twice blue minus red, less six times the absolute change in blue two rows down. The QR holds ASCII `A`, the eight bytes of `Hex bolt`, a threshold of 5 in units of 64 and a texture weight of 6.

The [trainer](../../embedded/inspection-axis/train.cpp) checks weights 1–33 and thresholds 0–255. It balances classes and combines two parts of the fraction of crops failing any of the 132 stress conditions with one part average error across those conditions. We used source-photo folds in training and compared three geometries on validation. In validation Axis missed 2 bolts and flagged 23 other heads. It classified 163/216 crops correctly under every transform, compared with 144/216 for Tint.

## Center

[Center](../../embedded/inspection-center/predict.c) uses the same program for both tasks. In rows 10–21 it sums twice blue minus red and counts drops of more than 44 in blue over three pixels. The scan follows flat raster order, crossing row boundaries and skipping the last three positions. Each drop adds 256 to the second feature. This narrow region reduces the influence of backgrounds but can miss off-center targets.

The four QR bytes are the target ID, signed threshold in units of 8,192 and two signed weights. The weighted sum must exceed the threshold. Crack uses `V, 1, −3, 109` and Hex bolt uses `W, 105, 53, −118`. We compared channels, strip sizes, offsets and cutoffs using training and validation crops. For the fixed geometry, the [trainer](../../embedded/inspection-center/train.cpp) fits a separate balanced logistic regression per task on training data. Validation gave 5,308/5,616 correct for Crack and 172/216 for Hex bolt.

## Rebuild and evaluate

Run from the repository root with Python 3, Pillow and a C/C++17 toolchain. Save the concrete ZIP mirror as `.work/cracks.zip`. The fastener script downloads its source images on the first run. Each record in the prepared files holds a binary label followed by 3,072 RGB bytes in row order.

```sh
python3 training/inspection/cracks.py .work/cracks.zip .work/cracks
python3 training/inspection/bolts/prepare.py .work/bolts --download
python3 training/inspection/evaluate.py .work/cracks .work/bolts
```

The evaluation script tests all published inspection models against the stored confusion matrices. To train new models from the prepared splits, run the following commands.

```sh
clang++ -O3 -std=c++17 -ffp-contract=off training/inspection/train.cpp -o .work/fit
.work/fit .work/cracks Crack 2400 .work/crack-cnn.bin
.work/fit .work/bolts 'Hex bolt' 1600 .work/bolt-cnn.bin
c++ -O2 -std=c++17 embedded/inspection-edge/train.cpp -o .work/fit-edge
.work/fit-edge Crack .work/cracks/train32.bin .work/cracks/val32.bin > .work/crack-edge.bin
.work/fit-edge 'Hex bolt' .work/bolts/train32.bin .work/bolts/val32.bin > .work/bolt-edge.bin
c++ -O3 -std=c++17 embedded/inspection-lines/train.cpp -o .work/fit-lines
.work/fit-lines .work/cracks/train32.bin .work/cracks/val32.bin > .work/crack-lines.bin
python3 embedded/inspection-rings/groups.py .work/bolts > .work/folds.txt
clang++ -O2 -std=c++17 embedded/inspection-rings/train.cpp -o .work/fit-rings
.work/fit-rings 'Hex bolt' .work/bolts/train32.bin .work/folds.txt > .work/bolt-rings.bin
clang++ -O3 -std=c++17 embedded/inspection-diagonal/train.cpp -o .work/fit-diagonal
.work/fit-diagonal .work/cracks/train32.bin .work/cracks/val32.bin > .work/crack-diagonal.bin
clang++ -O3 -std=c++17 -ffp-contract=off embedded/inspection-strips/train.cpp -o .work/fit-strips
.work/fit-strips 'Hex bolt' .work/bolts/train32.bin .work/folds.txt > .work/bolt-strips.bin
clang++ -O3 -std=c++17 -ffp-contract=off embedded/inspection-bands/train.cpp -o .work/fit-bands
.work/fit-bands Crack .work/cracks/train32.bin .work/cracks/val32.bin > .work/crack-bands.bin
.work/fit-bands 'Hex bolt' .work/bolts/train32.bin .work/bolts/val32.bin > .work/bolt-bands.bin
clang++ -O3 -std=c++17 embedded/inspection-slant/train.cpp -o .work/fit-slant
.work/fit-slant .work/cracks/train32.bin .work/cracks/val32.bin > .work/crack-slant.bin
.work/fit-slant .work/cracks/train32.bin .work/cracks/val32.bin --recall > .work/crack-recall.bin
clang++ -O3 -std=c++17 -ffp-contract=off embedded/inspection-tint/train.cpp -o .work/fit-tint
.work/fit-tint 'Hex bolt' .work/bolts/train32.bin .work/folds.txt > .work/bolt-tint.bin
clang++ -O3 -std=c++17 embedded/inspection-axis/train.cpp -o .work/fit-axis
.work/fit-axis .work/bolts/train32.bin .work/folds.txt > .work/bolt-axis.bin
clang++ -O3 -std=c++17 -ffp-contract=off embedded/inspection-center/train.cpp -o .work/fit-center
.work/fit-center Crack .work/cracks/train32.bin > .work/crack-center.bin
.work/fit-center 'Hex bolt' .work/bolts/train32.bin > .work/bolt-center.bin
python3 training/inspection/evaluate.py .work/cracks .work/bolts --models .work
```
