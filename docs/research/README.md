# TensorQR Research

[Open the interactive charts and reader](https://kantoyamamoto.github.io/TensorQR/research.html)

This directory contains the measurements, QR payloads and inference code for 237 experimental conditions. The 200 distinct payloads are enough to reproduce the QR images and try the classifiers on new photos. The training data and the test images used to measure accuracy are separate from this site.

## Reading the results

Select a bar to run its classifier. The version number on the QR card always describes the actual symbol. The chart’s horizontal axis depends on the experiment.

| Experiment | What the bars represent |
| --- | --- |
| Best by size | Highest observed test accuracy at each actual version, with ties broken by shorter payload |
| Original models | One binary classifier for each version from V20 down to V1 |
| Revised models | Maximum allowed QR version. A smaller model may win at multiple limits. |
| Lossless compression | Version before compression. Repacking the positions of nonzero weights preserves the original model. |
| Training data | Original Banana examples, a larger negative set, then two data sources combined |
| Grayscale or crop training | Input transformations applied during training. Test bars always use the original images. |
| Hot dog runs | Five separate experiments, each spanning all 20 versions |
| All methods | Ten Food & drink variants, ordered by actual version. Multiple methods share a size. |

The QR grid and the amount of data are different quantities. Every symbol uses error correction M. Version *v* has 17 + 4*v* modules on each side before adding a quiet zone of four modules. Most payloads are binary. The compact four-class codes use the QR alphanumeric alphabet to encode more characters in the same space.

## Data format

[results.json](results.json) holds weights and trial records. Decode the Base64 string at `weights[row.code]` once to get the entire payload, including labels and classifier settings. The QR encoder writes those bytes directly, or encodes their text in alphanumeric mode when `alpha` is true. The reader decodes the QR and runs a fixed algorithm. It never evaluates instructions or follows URLs contained in a QR.

- `target`, `id` and `rows` identify a series. Links use the task, experiment ID and one-based position in the chart, e.g. [Banana, mixed sources](https://kantoyamamoto.github.io/TensorQR/research.html#banana/training/3).
- `version` is the actual QR version. `limit` records the maximum version for the revised series and the starting version for lossless compression. `was` records the original byte count.
- `hits` counts correct predictions. Binary rows include `tp` and `tn`. Food rows give per-class counts in the order curry, beef bowl, cappuccino and ramen.
- `other` counts correct predictions on a second dataset. `stress` records correct answers after grayscale conversion for Banana, or a 1.2× zoom centered, shifted left and shifted right for Mug.

Use **All results (CSV)** for the measured trials. Computed maxima add no rows to the export.

## Interpretation

The two round-two object classifiers with the highest observed scores each improved by four correct answers over the earlier best on the same 256 images. Banana corrected 10 errors but introduced 6. Mug corrected 29 and introduced 25. Neither difference establishes an improvement on new images. The cameras in the field may see objects at different scales, orientations or lighting levels. Calibration and validation results should be measured on new images before adopting a model.

The Banana controls kept the same 535-weight design and gave equal total weight to positive and negative examples. Adding more negative examples changed the training counts from 420 + 420 to 420 + 1,376. Adding COCO contributed another 988 + 992. The source mix and negative categories changed together. In five smaller comparisons using the same 19 negative categories and 380 examples per class, average Open Images validation scores out of 128 were 112.6 for Open Images, 112.0 for equal sources and 108.6 for COCO. These controls do not isolate a clear benefit from mixing sources alone.

For the mixed-source V19 Banana control that scored 227/256, 13 of 15 false positives came from the quarter of negative photos with the most yellow pixels. We measured the fraction of pixels with hue from 35° to 75°, saturation at least 30% and value at least 40%. Adding grayscale training views raised the grayscale score from 134 to 184 but reduced the color score to 215.

For Mug, removing the QR limit gave little consistent benefit in a separate validation check. On 4,096 shared features, the best linear and quadratic kernel classifiers each scored 218/256. One Gaussian kernel fit all 2,800 training examples correctly but scored 209/256 on validation. This comparison applies to that feature representation only.

[Data sources and evaluation notes](https://kantoyamamoto.github.io/TensorQR/research.html#lessons) · [Tiny CNN credit and license](../assets/tiny-curry.txt)

## Checks

Run `npm test` at the repository root. The Research tests reconstruct the symbols, decode them from pixels, run every distinct payload on a test input and check the exported counts. With the local server running and Playwright set up, `node tests/research.mjs` exercises offline use, file import, QR downloads and switching via a simulated camera in Chrome and WebKit.
