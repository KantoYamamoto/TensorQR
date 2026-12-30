# TensorQR models up to 80 bytes

[Try the models](https://kantoyamamoto.github.io/TensorQR/playground.html) · [Model format](#model-format) · [Use the reader in JavaScript](#javascript-example)

Each QR carries labels and trained weights. The [inspection models](inspection) use two convolutional layers to learn local patterns. The other six models use linear classifiers trained from scratch on fixed image features.

## Test results

We chose the weights and thresholds on training and validation images, then scored the saved classifiers with Maybe off. Both versions received the same 32 × 32 RGB inputs. The counts below show correct predictions out of all photos in each test.

| Test | Previous CNN | Current model | Accuracy | Bytes | QR |
| --- | ---: | ---: | ---: | ---: | --- |
| [Curry](#curry) against three other dishes | 80/140 | 117/140 | 83.6% | 41 | V4-M |
| [Hot dog](#hot-dog) on D2L | 681/800 | 653/800 | 81.6% | 72 | V5-M |
| [Hot dog](#hot-dog) on Dan Becker’s food photos | 287/499 | 336/499 | 67.3% | 72 | V5-M |
| [Sushi](#sushi) | 388/500 | 371/500 | 74.2% | 78 | V5-M |
| [Cat](#cat) | 1,728/2,366 | 1,721/2,366 | 72.7% | 79 | V5-M |
| [Mug](#mug) | 208/284 | 202/284 | 71.1% | 80 | V5-M |
| [Food & drink](#food-and-drink) with four choices | 92/140 | 106/140 | 75.7% | 79 | V5-M |

The six original tasks reuse datasets from earlier work. They measure performance on these photos. Lighting, framing, backgrounds, camera motion and browser resizing can change results. The Research page uses different inputs for some tasks. See the [earlier CNN training notes](README.md) for the original data preparation and credits.

## Visual inspection

The new [Crack and Hex bolt CNNs](inspection) fit the same 80-byte limit. Crack scored 7,389/7,485 (98.7%, 75 B) and Hex bolt scored 88/95 (92.6%, 78 B). See [Embedded](../embedded/README.md#visual-inspection) for the class counts and the smaller edge classifiers.

## Curry

We used the [Food & drink](#food-and-drink) splits, treating curry as the target. Training included 284 curries and 461 alternatives. Validation included 25 curries and 62 alternatives. The classifier recognized 32 of 40 curries and rejected 25 of 29 beef bowls, 26 of 31 cappuccinos and 34 of 40 ramen dishes.

These three alternatives cover a narrow range of foods. The training overlap between [tiny-curry](https://github.com/mattn/tiny-curry), the previous Curry model, and these test photos is unknown.

## Hot dog

One model serves both rows in the table. We gave each dataset half the training weight and split its contribution equally between hot dogs and other photos.

| Source | Training | Validation | Hot dogs recognized | Other photos rejected |
| --- | ---: | ---: | ---: | ---: |
| [Dive into Deep Learning (D2L)](https://d2l.ai/chapter_computer-vision/fine-tuning.html#hot-dog-recognition) | 1,600 | 400 | 319/400 | 334/400 |
| [Dan Becker’s hot dog dataset](https://www.kaggle.com/datasets/dansbecker/hot-dog-not-hot-dog) | 398 | 100 | 172/250 | 164/249 |

Many D2L negatives show bananas. The second test includes a wider variety of food and excludes one duplicate training image. The previous CNN scored 681/800 on the shared inputs used here. The earlier Python evaluation reported 680/800 with its own preprocessing.

## Sushi

We used the [Food-101](https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/) [split and preprocessing](sushi.py). Training included 650 sushi photos and 1,900 photos from the other 100 classes. Validation used 100 photos per side. The model recognized 183 of 250 sushi photos and rejected 188 of 250 other food photos.

## Cat

Training used 4,495 photos and validation used 373. Cats from [Oxford-IIIT Pet](https://www.robots.ox.ac.uk/~vgg/data/pets/) were the target. Other photos included dogs from that dataset, 95 classes from [CIFAR-100](https://www.cs.toronto.edu/~kriz/cifar.html) and [food photos](https://www.kaggle.com/datasets/dansbecker/hot-dog-not-hot-dog). See the [selection and split rules](cat.py).

The model recognized 842 of 1,183 cats and rejected 879 of 1,183 other images. Compared with the CNN, it made 54 fewer false positives and missed 61 more cats.

## Mug

We used [Open Images](https://storage.googleapis.com/openimages/web/download_v7.html) mugs and 32 other object categories. The [preparation script](mug.py) crops a square around each annotated object. Training used 3,006 crops and validation used 280.

The model recognized 95 of 142 mugs and rejected 107 of 142 other objects. It made four fewer false positives than the CNN and missed ten more mugs. The test assumes a centered object. The 256-image Mug test on the Research page is separate.

## Food and drink

We used [UEC FOOD 256](https://www.kaggle.com/datasets/coderlaviru/uecfood256) for beef curry, cutlet curry, beef bowl and ramen. Cappuccinos came from [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Cups_of_cappuccino). The classifier may pick up on differences between sources. See the [data selection rules](README.md#data-and-credits) and [cappuccino photo credits](cappuccino.csv).

We fit class-balanced ridge regression on 745 photos, choosing regularization (0.001) and eight weight levels by mean per-class recall on 87 validation images. We excluded the six relevant sample photos from this selection. The test results were 27/40 for Curry, 25/29 for Beef bowl, 27/31 for Cappuccino and 27/40 for Ramen. Even an unrelated photo receives one of these four labels.

## Model format

A model QR contains `TQV:` followed by [Base44](../docs/base44.js). The 80-byte limit covers the full binary payload before text encoding, including metadata. To preserve leading zero bytes, prepend a single `0x01`, interpret the result as an unsigned big-endian integer and write it in base 44 with the alphabet `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$%*+-./:`. The [QR writer](../docs/qr.js) encodes at most 122 characters including the prefix in one alphanumeric segment. This fits Version 5 (37 × 37 modules) at error correction level M. A web link carries the same code after the `#`, replacing each literal `%` with `%25`. It can require a larger QR.

The [scanner test](../tests/scan.test.mjs) checks each model at seven widths from 128 to 320 pixels, four rotations and four subpixel positions with simulated blur and noise. These 896 cases measure QR decoding in synthetic images. Real cameras can introduce other distortions.

**Create QR** uses standard padded Base64 in the trained weights field. The app decodes that field, adds the display labels and settings, and checks the final size in [compact.js](../docs/compact.js). Longer labels leave fewer bytes for the weights. The scanner reads data only and runs the operations defined by the reader.

### Single target

| Binary field, in order | Contents |
| --- | --- |
| Format | ASCII `R` |
| Maybe gap | One byte. Zero disables Maybe. Values 1–255 set the distance below the main threshold in steps of 1/64. |
| Target length | One byte, 1–32 |
| Target | UTF-8 text of the given length |
| Threshold | Signed 16-bit little-endian integer divided by 64 |
| Weights | The remaining bytes, supplied as Base64 in Create QR |

Thresholds round to the nearest 1/64. The default Maybe gap is 8 steps (0.125). The [Hot dog Maybe example](../docs/examples/hotdog-maybe.png) deliberately uses a wider gap of 192 steps (3.0).

| Score in that example | Maybe on | Maybe off |
| --- | --- | --- |
| Above 9.875 | Hot dog | Hot dog |
| Above 6.875 through 9.875 | maybe Hot dog | not Hot dog |
| 6.875 or below | not Hot dog | not Hot dog |

The app crops the central square, scales it to 480 × 480 pixels and averages each 15 × 15 block into one RGB pixel. Crack and Hex bolt run directly on the resulting 32 × 32 image.

#### C1 weights

The weights block starts with `0xC1` and contains 64 signed bytes in units of 1/32. This leaves up to 10 UTF-8 bytes for the target name. The threshold is 4.953125 for Crack and 0.140625 for Hex bolt. See the [layer layout and training procedure](inspection#cnn) and [JavaScript implementation](../docs/inspection.js).

#### Linear weights

The five linear single-target models repeat each 32 × 32 input pixel in a 3 × 3 block to use the [96 × 96 feature extractor](../docs/research/objects/representation.js). This preserves the 32 × 32 detail used during training.

We fit L2-regularized logistic regression with equal total weight per class. These five models use sparse four-bit coefficients. The weights block stores the feature family and coding type, then the number of coefficients, a Rice coding parameter, and gaps between ordered feature positions paired with their coefficients. For each selected feature, subtract 96 from its value and multiply by its coefficient. Sum these products and divide by 64 to get the score.

| Target | Features | Nonzero weights | Threshold |
| --- | --- | ---: | ---: |
| Curry | Fine | 18 | 4.109375 |
| Hot dog | Fine | 41 | 9.875 |
| Sushi | Fine and shape | 44 | 12.28125 |
| Cat | Fine and histogram | 46 | −19.875 |
| Mug | Fine and histogram | 46 | 11.796875 |

Curry, Hot dog and Sushi selection used balanced validation accuracy minus 0.35 times balanced logistic loss. Cat and Mug selection maximized the lower of the two class recalls. Ties went to more correct answers, then lower loss, then fewer bytes.

### Four classes

The [F5 encoder and classifier](../docs/food-model.js) use 54 features from centered regions of 32, 24 and 16 pixels square. They measure RGB values, vertical first differences and horizontal second differences, then compare colors and regions. Three rows of 54 coefficients produce scores relative to the fourth label, whose score is zero. The first label with the highest score wins. Four-class models have no thresholds.

The binary payload starts with ASCII `F5`. A big-endian integer stores the optional name and four distinct labels, three relative scales (8 bits each), three biases (12 bits each) and 162 coefficients from −4 to 3 encoded with rANS. Text uses lowercase letters, spaces and `&` with `|` separating fields. The reader capitalizes the first letter of each field. Without a custom name, it displays **Food & drink** for the preset labels and **Four classes** otherwise.

For the **Trained weights** field, use Base64 of the F5 block with no name and placeholder labels `A`, `B`, `C`, `D`. Create QR replaces these with your four labels in output order. Each label and optional name must start with A–Z followed by lowercase letters, spaces or `&`.

## JavaScript example

Run this from the repository root with Node.js to check the bytes, QR version and decoded settings of the bundled models. It needs no training images.

```sh
node --input-type=module <<'JS'
import * as models from "./docs/presets.js";
import { decodeModel, encodeModel, modelSize } from "./docs/compact.js";
import { qrMatrix } from "./docs/qr.js";
for (const model of Object.values(models)) {
  const text = encodeModel(model);
  const decoded = decodeModel(text);
  console.log(decoded.name, modelSize(decoded), text.length, qrMatrix(text).version, decoded);
}
JS
```

To classify a new image, call `predict(decoded, rgb)` from [compact.js](../docs/compact.js) with 3,072 interleaved RGB bytes in row order. The bundled [presets](../docs/presets.js) contain the same text as the downloadable QR codes.
