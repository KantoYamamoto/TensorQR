# Inspection image audit

The 22 hex bolts in the test set come from just 12 photos. Of 37 test photos, 11 show both bolts and other fasteners. Only two of the 73 negative crops show hex washer screws. The training and validation sets contain 267 bolts from 96 photos and 43 bolts from 17 photos, respectively.

All 1,153 fastener crops have distinct RGB bytes. The same holds for all 38,402 concrete crops, including demos. Some concrete test crops closely resemble training inputs.

| Test group | Crops | RMS < 1 | RMS < 2 | RMS < 5 | RMS < 10 |
| --- | --- | --- | --- | --- | --- |
| Cracked concrete | 3,931 | 861 | 1,048 | 1,048 | 1,083 |
| Clear concrete | 3,554 | 156 | 196 | 534 | 3,158 |
| Hex bolts | 22 | 0 | 0 | 1 | 6 |
| Other fasteners | 73 | 0 | 0 | 1 | 19 |

Each column counts test crops with at least one training crop below that root mean square difference. We compare all 3,072 RGB values on the 0–255 scale, ignoring labels. Flat surfaces can look similar across sites. The original concrete photo IDs are unavailable, so these counts cannot establish which crops share a source.

Removing the 1,017 concrete crops below RMS 1 leaves 3,070 cracked and 3,398 clear crops. Use this subset to check how sensitive a fixed model's results are to close matches. Testing on new buildings and new fastener photos would give stronger evidence of performance in the field.

## What changes when we alter the test set?

We kept all weights and thresholds fixed. The rotation column uses the original 32 × 32 inputs turned clockwise by 90° without interpolation. The last column excludes concrete patches with a training match below RMS 1 and keeps the original orientation. Neither check adds independent photos.

| Classifier | Original | Rotated | After excluding close matches |
| --- | ---: | ---: | ---: |
| Crack · Slant | 7,360/7,485 (98.33%) | 7,376/7,485 (98.54%) | 6,355/6,468 (98.25%) |
| Crack · Diagonal | 7,437/7,485 (99.36%) | 7,405/7,485 (98.93%) | 6,424/6,468 (99.32%) |
| Crack · Center | 7,153/7,485 (95.56%) | 7,311/7,485 (97.68%) | 6,156/6,468 (95.18%) |
| Hex bolt · Tint | 91/95 (95.79%) | 89/95 (93.68%) | No matches |
| Hex bolt · Strips | 91/95 (95.79%) | 85/95 (89.47%) | No matches |
| Hex bolt · Center | 76/95 (80.00%) | 76/95 (80.00%) | No matches |

Slant lost 0.08 percentage points after filtering. Other patches from the same buildings may still remain. Tint missed no bolts in the original test and two after rotation, with four false alarms in each orientation. The original 22 positives offer limited evidence about rare misses, especially since multiple heads share the same photo.

For a field test, keep whole sites or production batches separate from development. Include different cameras, lighting and surface finishes. Record fine cracks near frame edges, seams and stains, as well as off-center bolts and similar hex washer screws. Evaluate misses and false alarms separately on the new photos.

## Reproduce the counts

[Prepare the datasets](README.md#rebuild-and-evaluate) and run from the repository root. The Python audit checks crop hashes, source JPEG hashes for fasteners, and fastener labels against the annotations. The optional `--write-filtered` argument writes retained test records in their original order and refuses to overwrite an existing file.

```sh
python3 training/inspection/audit.py .work/cracks .work/bolts
c++ -O3 -std=c++17 training/inspection/distance.cpp -o .work/distance
.work/distance .work/bolts/train32.bin .work/bolts/test32.bin
mkdir -p .work/filtered
.work/distance .work/cracks/train32.bin .work/cracks/test32.bin --write-filtered .work/filtered/test32.bin
python3 training/inspection/evaluate.py .work/cracks .work/bolts --rotate --filtered .work/filtered/test32.bin
```
