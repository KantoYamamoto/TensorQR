# TensorQR

[Open camera](https://kantoyamamoto.github.io/TensorQR/) · [Playground](https://kantoyamamoto.github.io/TensorQR/playground.html) · [Research](https://kantoyamamoto.github.io/TensorQR/research.html) · [Sample photos](https://kantoyamamoto.github.io/TensorQR/demo.html) · [Training the models](training/README.md)

Point your camera at an object for a live prediction. Point it at a TensorQR code to switch models, then keep classifying with the same camera. The code holds the model’s name, labels, weights and settings. Predictions run on your device. Your photos stay there.

## Use TensorQR offline

The Tiny CNN runs in plain JavaScript. Each model QR includes every trained weight, label and cutoff. A new QR works without fetching a model, an ML runtime or the training photos. The only small URL code at the top of [Playground](https://kantoyamamoto.github.io/TensorQR/playground.html) opens the website.

- **Use the web app offline.** Open TensorQR or Playground once while connected. Check **How it works** for “This browser is ready to scan and classify offline.” Keep the site's storage on that device. You can then open the app, scan or create QR codes, and classify photos in airplane mode.
- **Use a device that has never visited the site.** Save the [single-file offline reader](https://kantoyamamoto.github.io/TensorQR/offline.html) using the download link in **How it works**. Transfer that HTML file and open it in a browser. It contains the QR decoder and inference code, with no preloaded weights. Try opening the [Food & drink QR image](docs/examples/food.png), then a [ramen photo](docs/assets/sample-10.jpg). If the browser limits camera access for local files, use **Open photo or QR** or **Paste code**.
- **Scan inside TensorQR.** A phone's standard QR scanner may show the raw model text. TensorQR understands the code directly. The full app bundles jsQR for scanning and QR Code Generator for creation. Neither performs classification.

Legacy single-target, four-class and color codes still work. The retired `TQR4:` codes depended on a separate feature extractor and cannot run on their own. They are not converted into Tiny CNN weights.

## TensorQR Research

[Compare QR size and test accuracy](https://kantoyamamoto.github.io/TensorQR/research.html) for Banana, Mug, Hot dog and Food & drink. Choose a bar or experiment to run its model on the same photo. The page includes the original results, lossless compression, revised fits, training controls and robustness checks. Download all 237 measurements as CSV or save individual QR images.

Use **Start camera** or **Read QR image** on the Research page for experimental codes. The Research reader implements its own QR writer and scanner for versions 1–20 at error correction M. Wait for offline setup on the first visit. The main camera and standalone reader support a different set of formats.

[Research measurements and model payloads](docs/research/results.json) contain no training photos. See the [methods and findings](https://kantoyamamoto.github.io/TensorQR/research.html#lessons) for data sources, sampling limitations and cross-dataset checks.

## Try a model

Open **[Playground](https://kantoyamamoto.github.io/TensorQR/playground.html)** from the header to explore the models. Select **Try model** below a QR code to see a prediction on a sample photo.

To try live scanning, open Playground on a computer. Scan the small QR code at the top with your phone to open TensorQR. Tap **Start camera**, scan a model code, then point at a photo on the right. Scroll the photos to pause, use the arrows to move one row at a time or select **Play** to resume. Select a code or photo to enlarge it.

## Choose an input

- **Camera** stays off until you select **Start camera**, even when you open a model link. Allow access if prompted. Select **Stop camera** to end the session. The app prefers the rear camera and requires HTTPS or localhost for camera access.
- **Sample photos** lets you try 12 photos without camera access. Try **Sushi** with the sushi platter and curry rice photos. Switching between **Sample photos** and **Camera** keeps the selected model and its Maybe setting.
- **Open photo** classifies a photo from your device or loads a model from a saved QR image. If you have a model link or code as text, choose **More (…) → Paste code**.

The **32 × 32** preview beside the prediction shows the exact pixels the model receives. Tap the score for details. Scores don’t measure probability. After the app finishes downloading, you can classify images offline in the same browser. Browsing or publishing to the gallery requires a connection.

**[Food & drink](docs/examples/food.png)** compares four dishes in a single five-layer CNN. Try the curry rice, beef bowl, cappuccino and ramen samples. Tap the score to see all four outputs. The model always picks one of these labels, even on unrelated images. [Training and evaluation](training/README.md#food--drink)

<a href="docs/examples/food.png"><img src="docs/examples/food.png" width="270" alt="Food and drink four-class CNN QR code"></a>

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

1. Open **More (…) → Create QR** and choose **Single target** or **Four classes**. Enter your trained weights or load the matching example. For a single target, enter a name and threshold, with an optional lower threshold for Maybe. For four classes, enter a model name and four distinct labels in output order. Opening Create QR with a four-class model active fills in its labels and weights.
2. Choose **Create QR**. **Model data** is the default. Save the PNG or copy the code to share all model data without a URL. To include the website address for someone using a standard camera app, choose **Web link**. Both formats support four classes and optional Maybe for single targets. The **iPhone app** format keeps the original two labels for conv9 models and omits Maybe.
3. In **Model data** or **Web link**, you can change **Include Maybe** and the lower cutoff for recipients. The preview updates without changing your own classification settings.
4. To list a model publicly, choose **Web link → Publish to gallery → Open GitHub draft**. Review the draft, keep the generated title and model URL, and submit the issue with your GitHub account. This step needs a connection.

The model is encoded after the `#` in the web link. The browser omits this part when requesting the page. Anyone who receives the link or QR can read the model. Only share data you have permission to distribute.

To browse submissions, select the model name and open **Gallery**. The gallery checks the 100 most recent open items from [GitHub Issues](https://github.com/KantoYamamoto/TensorQR/issues) and skips pull requests and malformed entries. Closing an issue removes it from the next refresh. The issue and shared copies remain accessible. GitHub API rate limits can temporarily prevent loading the gallery.

## Model format

Model data uses a version prefix followed by standard Base64 of UTF-8 JSON, up to 1,500 bytes including the prefix. Older `TQR1:` codes, including custom label pairs and color models, remain readable. The iPhone app export uses `TQR1:` and omits the Maybe threshold. Open **How it works → QR format before Base64** in the app for both JSON examples.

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
- After changing the model parser, prediction code or media handling, run `npm run offline` to regenerate `docs/offline.html` from the same sources.
- To regenerate the sample QR images, run `npm run samples` while the local server is running. Bump the cache version in `docs/sw.js` when updating published files.
- [Model, photo and library credits](docs/playground.html) include links to the licenses.
- All 18 sample photos are available under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See [Photo credits](https://kantoyamamoto.github.io/TensorQR/playground.html#photo-credits) for the photographers and original files.
