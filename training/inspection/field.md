# Checking inspection accuracy on a new site

**Neither task has met the field requirements.** The two current defaults fit the Flash budget individually. Their errors depend heavily on the camera, surface and part. Keep human review in the workflow. A negative prediction cannot rule out a crack or certify a structure.

| Test set | Model | Cortex-M4F Flash | Misses | False alarms |
| --- | --- | ---: | ---: | ---: |
| METU concrete | Recall | 96 B | 25/3,931 (0.64%) | 123/3,554 (3.46%) |
| SDNET2018 concrete | Recall | 96 B | 5,692/8,484 (67.09%) | 11,444/47,608 (24.04%) |
| RF100-VL fasteners | Axis | 97 B | 0/22 | 5/73 (6.85%) |
| Steel beam series | Axis | 97 B | 0/72 | No negatives |
| Monochrome housing images | Axis | 97 B | No positives | 310/310 provisional negatives |

These are observed counts. METU and RF100-VL have been used repeatedly for comparisons. Crops from the same photo are related. The [original data audit](audit.md) found 1,017 close matches to training inputs among 7,485 METU test patches. Only 12 original RF100-VL test photos show hex bolts. These counts do not support a field confidence claim.

The external sets deliberately probe different conditions. We kept the original Slant and Tint models fixed. Recall uses only METU training and validation for threshold fitting. We introduced it after observing Slant's external failure, so treat this comparison as exploratory. The two [fastener sources](bolts/external.md) have different cameras and each contributes only one provisional class. The source annotations identify bolts or screws without confirming the exact subtype. Pooling these sources would confound camera and label. A classifier that calls every crop a bolt gets all 72 beam examples right.

## Run a field test

1. Select one model per task before collecting outcomes. Freeze its QR, camera, lighting range, placement, preprocessing, part mix and sample sizes. Record these choices separately. Use [Crack](https://kantoyamamoto.github.io/TensorQR/embedded.html#crack) or [Hex bolt](https://kantoyamamoto.github.io/TensorQR/embedded.html#bolt) and open **Test your photos**. The test is available for inspection models up to 100 B including one decoded model.
2. Collect independent, representative observations from that setup. Keep new buildings, batches and parts separate from development. Label the center square without seeing predictions. Use one image per independent unit. Count a burst, overlapping patches or multiple views of the same part only once. Include hard negatives such as stains, seams and hex washer screws.
3. Put the targets and other examples in their respective file pickers. A raw `.rgb` file is one 32 × 32 frame of 3,072 interleaved RGB888 bytes in row order, with no header or label. Prefer actual device input buffers when validating firmware. A 32 × 32 PNG keeps its native dimensions. Other photos use the browser's center crop and resize path. Decoders, firmware and sensor processing can differ.
4. Confirm independence only when the sampling plan holds. Run the fixed batch once. The browser rejects exact repeated crops and exact quarter-turn copies. It cannot identify all related photos or verify labels. Without confirmation it shows descriptive results only. No images are uploaded. The JSON report includes local file names, model bytes, errors and the first failing transform per image.
5. Require both upper limits to be within target for each task. Inconclusive means the evidence is insufficient. Changing the model, tuning on failures or repeatedly adding examples until a test passes invalidates the stated coverage. Plan a fresh independent evaluation after changes.

## Acceptance criteria

The miss rate is the fraction of targets rejected. The false alarm rate is the fraction of non-targets accepted. The limits are **1% missed** and **5% falsely flagged**. The primary decision uses the original captures. The separate stress test counts each input once if any of 132 variants fails.

For a fixed model and independent, identically distributed trials within each class, use a one-sided [exact binomial upper limit](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm) for each rate. A [Bonferroni allocation](https://www.itl.nist.gov/div898/handbook/prc/section4/prc473.htm) of 0.05 / 4 = 0.0125 per rate gives at least 95% simultaneous coverage for the two rates on both tasks. The browser solves P(X ≤ errors) = 0.0125 for the upper probability. With zero errors the limit is 1 − 0.0125^(1/n). The decision uses the unrounded bound. Display values round upwards.

| Errors allowed in that class | Minimum independent targets for 1% | Minimum independent non-targets for 5% |
| ---: | ---: | ---: |
| 0 | 437 | 86 |
| 1 | 636 | 125 |
| 2 | 810 | 160 |
| 3 | 971 | 192 |

Plan the two class counts separately **before testing**. Even assuming 22 independent trials, zero misses would give an upper bound of 18.06%. The 437 and 86 minima require zero errors. They do not guarantee that a future batch will pass. A favorable result applies only to the sampled operating conditions.

## Stress tests and limits of calibration

Each stress count includes the unmodified input and counts one failure if any quarter turn (0°, 90°, 180°, 270°) combined with any integer offset from −16 through +16 fails. We add the offset to every RGB channel after resizing and clip to 0–255. These transforms neither generate independent observations nor cover all camera conditions.

| Set | Model | Original misses | Stress misses | Original false alarms | Stress false alarms |
| --- | --- | ---: | ---: | ---: | ---: |
| METU | Slant | 60 | 120 | 65 | 114 |
| METU | Recall | 25 | 51 | 123 | 215 |
| METU | Center | 276 | 442 | 56 | 153 |
| SDNET2018 | Slant | 6,258 | 6,766 | 7,800 | 9,885 |
| SDNET2018 | Recall | 5,692 | 6,260 | 11,444 | 13,891 |
| SDNET2018 | Center | 7,140 | 7,597 | 6,228 | 9,190 |
| RF100-VL | Tint | 0 | 16 | 4 | 22 |
| RF100-VL | Axis | 0 | 3 | 5 | 21 |
| RF100-VL | Center | 5 | 19 | 14 | 35 |
| Beam | Tint | 0 | 3 | — | — |
| Beam | Axis | 0 | 1 | — | — |
| Beam | Center | 0 | 5 | — | — |
| Housing | Tint | — | — | 310 | 310 |
| Housing | Axis | — | — | 310 | 310 |
| Housing | Center | — | — | 272 | 310 |

As a separate diagnostic, [limits.cpp](limits.cpp) checks every pair of parameter bytes and only reports aggregate feasibility. At a 5% false alarm cap, all 65,536 settings of the Slant geometry (also used by Recall) miss at least 7,395 of the 8,484 cracked SDNET2018 patches. At a 1% miss cap they flag at least 46,080 of 47,608 clear patches. Changing those two thresholds cannot meet both targets on this set. This result says nothing about the limit of other algorithms with the same memory budget.

## Reproduce the checks

Prepare the [original datasets](README.md#rebuild-and-evaluate), [external concrete](#external-concrete-patches) and [fasteners](bolts/external.md). Run from the repository root. The checks use the packaged Wasm compiled from the C predictors. The offline tester, training tools, image processing and QR reader are outside the [linked inference Flash measurement](../../embedded/README.md#measure-cortex-m4f-size).

```sh
sed 1d .work/sdnet/test.csv | cut -d, -f2 > .work/sdnet/groups.txt
for model in crack-slant crack-recall crack-center; do
    node training/inspection/stress.mjs "$model" .work/cracks/test32.bin
    node training/inspection/stress.mjs "$model" .work/sdnet/test32.bin .work/sdnet/groups.txt
done
for model in bolt-tint bolt-axis bolt-center; do
    node training/inspection/stress.mjs "$model" .work/bolts/test32.bin
    for source in beam housing; do
        node training/inspection/stress.mjs "$model" ".work/$source/test32.bin" ".work/$source/groups.txt"
    done
done
c++ -O3 -std=c++17 training/inspection/limits.cpp -o .work/limits
.work/limits slant .work/sdnet/test32.bin
.work/limits axis .work/bolts/test32.bin
```

## External concrete patches

Marc Maguire, Sattar Dorafshan and Robert J. Thomas (2018), [SDNET2018](https://digitalcommons.usu.edu/all_datasets/48/), Utah State University, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We used [version 1 of the Kaggle mirror](https://www.kaggle.com/datasets/aniruddhsharma/structural-defects-network-concrete-crack-images/versions/1). This collection covers laboratory bridge decks, walls at one performance hall, and campus roads and sidewalks in Utah. The development data came from Middle East Technical University in Turkey.

We kept every labeled 256 × 256 JPEG, sorted by archive path, with no model-based selection. Each label refers to the presence of a crack within that patch. Pillow 13.0.0 resized the entire RGB patch to 32 × 32 using a box filter. For a given surface we grouped filenames by the number before the hyphen. The resulting counts agree with the authors' photo totals. These are inferred photo groups and may show the same physical surface. The 56,092 patches cannot be treated as independent trials.

| Surface | Photo groups | Groups with cracks | Cracked patches | Clear patches |
| --- | ---: | ---: | ---: | ---: |
| Bridge decks | 54 | 54 | 2,025 | 11,595 |
| Pavements | 104 | 99 | 2,608 | 21,726 |
| Walls | 72 | 72 | 3,851 | 14,287 |
| Total | 230 | 225 | 8,484 | 47,608 |

No 32 × 32 RGB input matched any of the 38,402 METU inputs byte for byte. SDNET2018 contains 13 repeated inputs, all within the same photo group. Two pairs have conflicting labels, in deck group 7039 and wall group 7074. We retained all labels for the full benchmark. Always predicting clear would get 84.87% correct and miss every crack.

### Rebuild

Run from the repository root after preparing the four METU splits. Allow about 530 MB for the ZIP and 176 MB for outputs. Omit `--metu` to skip the cross-dataset check. The script verifies the ZIP digest before processing. It writes a label byte followed by 3,072 RGB bytes per record in `test32.bin`. The corresponding rows in `test.csv` identify the surface, photo group, patch, label and archive path.

```sh
curl -fL 'https://www.kaggle.com/api/v1/datasets/download/aniruddhsharma/structural-defects-network-concrete-crack-images' -o .work/sdnet2018.zip
python3 training/inspection/sdnet.py .work/sdnet2018.zip .work/sdnet --metu .work/cracks
```

| File | SHA-256 |
| --- | --- |
| sdnet2018.zip | `337dda8b2fc247727c8001fbe8b12972fc7a6f6a37574aeaa98ebde3c9070b07` |
| test32.bin | `e39b1279aa36606b03713fce8f4faf70792fa305474a9a07728040cc2e386570` |
| test.csv | `944234a295b90a222dda021942406183808698610b1bb9759cc8c4c7abb84641` |
