# Hex bolt inspection data

To try the classifier, point the camera straight at **one fastener head**. Center the head and let it fill about 80% of the square. The demo distinguishes a hexagonal bolt from four other fastener types. It assumes that a fastener is present. It cannot check assembly completeness or tightness.

## Source and photo credits

The images and annotations come from [Roboflow 100-VL, ScrewDetectClassification](https://universe.roboflow.com/rf100-vl/screwdetectclassification-xrrbi-hkwlh-lybq). The [pinned dataset mirror](https://huggingface.co/datasets/gatilin/rf100-vl/tree/60613c753d60c3525b0f67757a96875b9eebefbd/screwdetectclassification) identifies the [MIT license](DATA-LICENSE.txt) in its dataset README and COCO annotations.

The four sample JPEGs are centered, square crops from the following training photos. All annotations from those four photos were held out of training, validation and testing. We checked CNN predictions when choosing which head to show from the second bolt photo. Use the separate test results to assess accuracy.

| Sample | Category | Source photo | COCO annotation |
| --- | --- | --- | ---: |
| bolt-1.jpg | Hexagonal bolt | [23_02_06_184](https://huggingface.co/datasets/gatilin/rf100-vl/blob/60613c753d60c3525b0f67757a96875b9eebefbd/screwdetectclassification/train/23_02_06_184_Color_png.rf.43161517db940f7a65394029b578d76b.jpg) | 328 |
| bolt-2.jpg | Hexagonal bolt | [23_02_06_263](https://huggingface.co/datasets/gatilin/rf100-vl/blob/60613c753d60c3525b0f67757a96875b9eebefbd/screwdetectclassification/train/23_02_06_263_Color_png.rf.ef8cb732f88d28b0f509a720f7ff88cb.jpg) | 73 |
| other-1.jpg | Phillips screw | [23_02_06_102](https://huggingface.co/datasets/gatilin/rf100-vl/blob/60613c753d60c3525b0f67757a96875b9eebefbd/screwdetectclassification/train/23_02_06_102_Color_png.rf.6cb6be078b1ee3ed8fdaf3db68dccf5a.jpg) | 494 |
| other-2.jpg | Torx screw | [23_02_06_152](https://huggingface.co/datasets/gatilin/rf100-vl/blob/60613c753d60c3525b0f67757a96875b9eebefbd/screwdetectclassification/train/23_02_06_152_Color_png.rf.10f6337af124a350b40c5c6ddf9d9702.jpg) | 184 |

## Splits and limitations

The original train, validation and test splits group annotations by source photo. A photo can contain several fasteners. Category 1 (Hexagonal Bolt) is positive. Hex Washer Screw, Philips Screw, Pozidriv Screw and Torx Screw are negative, including screws with an integrated hex washer.

| Split | Photos | Hex bolts | Other fasteners | Total crops |
| --- | ---: | ---: | ---: | ---: |
| Training | 255 | 267 | 575 | 842 |
| Validation | 74 | 43 | 173 | 216 |
| Test | 37 | 22 | 73 | 95 |

The 22 positive test crops come from only 12 photos, including 11 that also contain other fasteners. The 73 negatives include only two hex washer screws. See the [image audit](../audit.md) for a rotation test and counts by split.

The test images show similar parts and lighting to the training set. In 25 of the 95 test crops, the closest training crop differs by less than 10 intensity levels in root mean square over the 3,072 RGB bytes. The results measure performance on these specific crops. Evaluate separately on new hardware, lighting and camera positions.

## Rebuild the input files

Run from the repository root with Python 3 and Pillow. The first run downloads about 26 MB from the pinned revision. Omit the download flag to reuse cached images.

```sh
python3 training/inspection/bolts/prepare.py .work/bolts --download
```

For each annotated head, the script takes a square centered on its bounding box. The side measures 1.25 times the box’s longer edge, rounded to whole pixels. Bilinear resizing gives 32 × 32 RGB samples. Each record in `train32.bin`, `val32.bin` and `test32.bin` starts with one label byte (1 for a hex bolt, 0 otherwise), followed by 3,072 interleaved RGB bytes in row order. The script also exports the four demo crops at their original pixel sizes.
