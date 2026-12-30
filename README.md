# TensorQR

[Open camera](https://kantoyamamoto.github.io/TensorQR/) · [Playground](https://kantoyamamoto.github.io/TensorQR/playground.html) · [Sample photos](https://kantoyamamoto.github.io/TensorQR/demo.html) · [Training the models](training/README.md)

Point your camera at an object for a live prediction. Point it at a TensorQR code to switch models, then keep classifying with the same camera. Tiny CNN codes include all the trained weights. MobileNetV3 codes carry a 2-bit classifier that works with a shared feature extractor. Predictions run on your device. Your photos stay there.

## Try a model

Open **[Playground](https://kantoyamamoto.github.io/TensorQR/playground.html)** from the header to explore the models. Select **Try model** below a QR code to see a prediction on a sample photo.

To try live scanning, open Playground on a computer. Scan the small QR code at the top with your phone to open TensorQR. Tap **Start camera**, scan a model code, then point at a photo on the right. Scroll the photos to pause, use the arrows to move one row at a time or select **Play** to resume. Select a code or photo to enlarge it.

## Choose an input

- **Camera** stays off until you select **Start camera**, even when you open a model link. Allow access if prompted. Select **Stop camera** to end the session. The app prefers the rear camera and requires HTTPS or localhost for camera access.
- **Sample photos** lets you try 12 photos without camera access. Try **Sushi** with the sushi platter and curry rice photos. Switching between **Sample photos** and **Camera** keeps the selected model and its Maybe setting.
- **Open photo** classifies a photo from your device or loads a model from a saved QR image. If you have a model link or code as text, choose **More (…) → Paste code**.

The preview beside your prediction shows the center crop that goes into the selected model. Tap the score to see how it chose a label. Scores do not measure probability.

### Compare two classifiers on the same photos

Try [Food & drink in Playground](https://kantoyamamoto.github.io/TensorQR/playground.html#food). Both versions pick one of curry, beef bowl, cappuccino and ramen, even for unrelated photos. Select the model name to switch between them without changing the photo.

| | Tiny CNN | MobileNetV3 Small · 2-bit |
| --- | --- | --- |
| Try a model | [<img src="docs/examples/food.png" width="240" alt="Food and drink Tiny CNN QR">](https://kantoyamamoto.github.io/TensorQR/playground.html#food) | [<img src="docs/examples/mobileFood.png" width="240" alt="Food and drink MobileNetV3 QR">](https://kantoyamamoto.github.io/TensorQR/playground.html#mobileFood) |
| Image input | 32 × 32 | 224 × 224 |
| QR size including web link | 503 bytes | 1,239 bytes |
| Correct on 140 test photos | [92 (65.7%)](training/README.md#food--drink) | [132 (94.3%) in Chrome, 130 (92.9%) in WebKit](training/README.md#mobilenetv3-small) |

The app caches Tiny CNN for offline use. The first MobileNetV3 prediction also loads a 4.1 MB model and the LiteRT.js runtime from this site (about 15.5 MB combined before compression). When browser storage is available, you can use it offline after the first successful load. Browsing and publishing to the gallery require a connection.

The five single-target models answer a yes/no question. Each one can optionally show Maybe.

| Curry | Hot dog | Sushi |
| --- | --- | --- |
| [<img src="docs/examples/curry.png" width="270" alt="Curry QR code">](docs/examples/curry.png) | [<img src="docs/examples/hotdog.png" width="270" alt="Hot dog QR code">](docs/examples/hotdog.png) | [<img src="docs/examples/sushi.png" width="270" alt="Sushi QR code">](docs/examples/sushi.png) |
| Uses the weights from [mattn/tiny-curry](https://github.com/mattn/tiny-curry). | Trained from scratch with the architecture of [Divam Gupta’s original](https://x.com/divamgupta/status/2137780964273316250). | Trained on sushi and 100 other food categories from [Food-101](https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/). |

| [Cat](https://kantoyamamoto.github.io/TensorQR/playground.html#cat) | [Mug](https://kantoyamamoto.github.io/TensorQR/playground.html#mug) |
| --- | --- |
| [<img src="docs/examples/cat.png" width="267" alt="Cat QR code">](docs/examples/cat.png) | [<img src="docs/examples/mug.png" width="267" alt="Mug QR code">](docs/examples/mug.png) |
| 73.0% on 2,366 test images. Dogs are easily mistaken for cats. | 73.2% on 284 test crops. Center the whole mug in the frame. |

See [Cat and Mug training and evaluation](training/README.md#cat-and-mug) for the datasets, splits and limitations.

Load the [Hot dog QR with Maybe](docs/examples/hotdog-maybe.png), open **Sample photos** and select the cappuccino photo. Toggle **Maybe** beside **Prediction** to compare the two outcomes.

## Create and share a QR code

1. Open **More (…) → Create QR**. Choose **Tiny CNN** to enter weights for a single target or four classes. Choose **MobileNetV3 · 2-bit** to import or paste a [trained JSON file](training/README.md#mobilenetv3-small) for a single target or two to four labels. Each option also offers a working example. Keep labels in training order. Renaming a label leaves the learned weights unchanged.
2. Choose **Create QR** to see your code. Save the PNG or copy its link before closing the preview. For single-target web codes, you can change **Include Maybe** and its threshold for recipients without changing your current view. The QR preview updates immediately. This choice applies to the PNG, copied link, native share sheet and gallery post. The **iPhone app** format keeps the original two labels for conv9 models. MobileNetV3 and four-class Tiny CNN models use web links and work in the browser on iPhone.
3. To list the model publicly, select **Publish to gallery → Open GitHub draft**. Review the draft, keep the generated title and model URL, and submit the issue with your GitHub account.

The model is encoded after the `#` in the web link. The browser omits this part when requesting the page. Anyone who receives the link or QR can read the model. Only share data you have permission to distribute.

To browse submissions, select the model name and open **Gallery**. The gallery checks the 100 most recent open items from [GitHub Issues](https://github.com/KantoYamamoto/TensorQR/issues) and skips pull requests and malformed entries. Closing an issue removes it from the next refresh. The issue and shared copies remain accessible. GitHub API rate limits can temporarily prevent loading the gallery.

## Model format

Web links store up to 1,500 bytes after the hash, including a version prefix. The payload uses standard Base64. Versions 1–3 encode UTF-8 JSON. Version 4 packs a JSON header and binary data together. Older `TQR1:` codes, including custom label pairs and color models, remain readable. The iPhone app export uses `TQR1:` and omits the Maybe threshold. Open **How it works → QR format before Base64** to see examples.

### MobileNetV3 Small (`TQR4:`)

The app uses the [MediaPipe MobileNetV3 Small feature extractor](https://huggingface.co/litert-community/MediaPipe-ImageEmbedder-MobileNet-V3-Small) and [LiteRT.js](https://github.com/google-ai-edge/LiteRT/tree/main/litert/js) on a worker. The `mp3s1` identifier fixes the model and preprocessing. The app takes a square center crop, resizes it to 224 × 224, divides RGB values by 255 and normalizes the 1,024 output features to unit length. The model and runtime are [distributed with the site](docs/vendor/mobile/README.md). A QR cannot specify a download location.

After decoding the Base64, read the following fields in order. All multi-byte numbers are big-endian.

1. An unsigned 16-bit byte count and that many bytes of UTF-8 JSON. The header holds `arch` (`mp3s1`), `bits` (2), `name`, `labels` and optional `threshold` and `maybeThreshold`.
2. One float32 scale per row, followed by one float32 bias per row. There is one fewer row than labels.
3. Each row contains 256 bytes of weights in feature order. Read four 2-bit values per byte from high to low bits. Multiply each value minus 1.5 by the row scale, take the dot product with the features, then add the bias.

For two to four classes, the last label is the reference with a score of zero. The largest score wins and ties favor the first label. For a single target X, set `name` to X and labels to `["not X", "X"]`. The one row scores X against the threshold and an optional lower Maybe threshold. These scores can fall outside the Tiny CNN range.

### Four classes (`TQR3:`)

| Field | Meaning |
| --- | --- |
| `name` | Model name, up to 60 UTF-8 bytes |
| `labels` | Array of four distinct labels in output order, up to 36 UTF-8 bytes each |
| `weights` | 252 packed ASCII characters representing 504 weights |

The label with the highest score wins. Ties go to the first matching label. This format has no threshold or Maybe setting.

### Single target (`TQR2:`)

| Field | Meaning |
| --- | --- |
| `target` | Text to display for a match, up to 32 UTF-8 bytes |
| `threshold` | Positive cutoff, at least −1 and less than 1 |
| `maybeThreshold` | Optional lower cutoff, at least −1 and strictly below `threshold`. Omitted when Maybe is off |
| `weights` | 225 packed ASCII characters |

For the Hot dog example, the main threshold is −0.01 and the optional lower threshold is −0.11. Comparisons use the network’s 32-bit float precision.

| Score | With Maybe | Without Maybe |
| --- | --- | --- |
| Above −0.01 | Hot dog (green) | Hot dog (green) |
| Above −0.11 through −0.01 | maybe Hot dog (amber) | not Hot dog (red) |
| −0.11 or lower | not Hot dog (red) | not Hot dog (red) |

The scanner reads model data without following links or executing code. Only the operations defined in [model.js](docs/model.js) are supported.

- **conv9** takes a 32 × 32 RGB center crop. The input channels repeat twice to form six channels. Each layer uses a horizontal 1 × 3 convolution, max pooling, sine and transposition. The successive output channel counts are 6, 6, 6, 6 and 1. Supply a JSON array of 450 weights from −0.5 to 0.5 in steps of 0.125, or 225 packed ASCII characters. Weights run in layer, output channel, input channel and left-to-right order.
- **conv4** uses the same first four layers and weight order. Its final layer has four outputs. The first 432 weights are shared, followed by four groups of 18 weights in label order. Supply 504 quantized values or 252 packed ASCII characters.
- **palette** remains readable for existing QR codes and saved models. It stores a normalized color histogram in 64 bytes per label and picks the highest cosine similarity. All built-in samples and the web creator use CNNs.

## Development

GitHub Pages serves static files from `main` in `/docs`. All inference runs in the browser.

```sh
npm ci
npm test
npm start
```

In another terminal, run `npm run test:browser` with Chrome installed. Tests use synthetic video and mock GitHub responses. They never submit an issue. For WebKit, run `npx playwright install webkit` and then `BROWSER=webkit npm run test:browser`.

- If you change the deployment URL or repository, update `docs/gallery.js` and `tools/samples.mjs`.
- To regenerate the sample QR images, run `npm run samples` while the local server is running. Bump the cache version in `docs/sw.js` when updating published files.
- [Model, photo and library credits](docs/playground.html) include links to the licenses.
- All 18 sample photos are available under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See [Photo credits](https://kantoyamamoto.github.io/TensorQR/playground.html#photo-credits) for the photographers and original files.
