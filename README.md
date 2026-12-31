# TensorQR

[Open camera](https://kantoyamamoto.github.io/TensorQR/) · [Playground](https://kantoyamamoto.github.io/TensorQR/playground.html) · [Sample photos](https://kantoyamamoto.github.io/TensorQR/demo.html) · [Research](https://kantoyamamoto.github.io/TensorQR/research.html) · [Embedded](https://kantoyamamoto.github.io/TensorQR/embedded.html) · [Model format and results](training/compact.md)

Point your camera at an object to classify it. Point it at a TensorQR code to switch classifiers, then keep using the same camera. Your photos stay on your device.

Models for the main app fit in **80 bytes or less**, including all trained weights, labels and thresholds. **Model data** QR codes use Version 5 or smaller with error correction M. Once the reader is on your device, it can switch models offline. The main app’s QR reader, writer and classifiers run in plain JavaScript without external libraries. Research and Embedded have their own readers for experimental formats and larger models.

## Try it

- **On one device**, select **Try model** in [Playground](https://kantoyamamoto.github.io/TensorQR/playground.html). Choose a sample photo or use **Open photo** for your own photo or a saved QR image. Use **More (…) → Paste code** for text.
- **With a phone and a computer**, open Playground on the computer. Scan the small code at the top with your phone to open TensorQR. Tap **Start camera**, scan one of the model codes and aim at a photo. Scroll to pause the photos, use the arrows to move by one row or tap **Play** to resume. Select any photo or code to enlarge it.

The app requests camera access when you select **Start camera**. It prefers the rear camera. Use HTTPS or localhost for camera access. Select **Stop camera** to end the session.

Center the subject in the **32 × 32** preview. Tap the score to see how the model decided. Scores are specific to each model and do not measure probability.

| [Curry](training/compact.md#curry) · 41 B | [Hot dog](training/compact.md#hot-dog) · 72 B | [Sushi](training/compact.md#sushi) · 78 B |
| --- | --- | --- |
| [<img src="docs/examples/curry.png" width="250" alt="Curry QR code">](docs/examples/curry.png) | [<img src="docs/examples/hotdog.png" width="250" alt="Hot dog QR code">](docs/examples/hotdog.png) | [<img src="docs/examples/sushi.png" width="250" alt="Sushi QR code">](docs/examples/sushi.png) |

| [Cat](training/compact.md#cat) · 79 B | [Mug](training/compact.md#mug) · 80 B | [Food & drink](training/compact.md#food-and-drink) · 79 B |
| --- | --- | --- |
| [<img src="docs/examples/cat.png" width="250" alt="Cat QR code">](docs/examples/cat.png) | [<img src="docs/examples/mug.png" width="250" alt="Mug QR code">](docs/examples/mug.png) | [<img src="docs/examples/food.png" width="250" alt="Food and drink QR code">](docs/examples/food.png) |

**Food & drink** always chooses one of Curry, Beef bowl, Cappuccino or Ramen. The other seven models answer a yes/no question. You can enable **Maybe** to mark scores near the threshold. Try the [Hot dog QR with Maybe](docs/examples/hotdog-maybe.png) with the cappuccino in **Sample photos**.

### Visual inspection examples

| [Crack](https://kantoyamamoto.github.io/TensorQR/playground.html#crack) · 75 B | [Hex bolt](https://kantoyamamoto.github.io/TensorQR/playground.html#bolt) · 78 B |
| --- | --- |
| [<img src="docs/examples/crack.png" width="250" alt="Crack QR code">](docs/examples/crack.png) | [<img src="docs/examples/bolt.png" width="250" alt="Hex bolt QR code">](docs/examples/bolt.png) |
| Fill the frame with concrete to flag photos for review. This demo can miss cracks and cannot determine structural safety. | Look straight down at one fastener. Center the head and fill about 80% of the square. The model sorts hex bolts from four other screw types. |

Both codes work in TensorQR and Embedded. The [training notes](training/inspection) explain the data, test errors and limits of each demo.

## Use TensorQR offline

Open TensorQR or Playground once while connected. Wait for “This browser is ready to scan and classify offline” under **How it works**. Keep the site’s storage on that device. In airplane mode, open TensorQR in the same browser to read or create model codes and classify photos.

For a device that has never visited the site, download the [single-file reader](https://kantoyamamoto.github.io/TensorQR/offline.html) from **How it works**. Transfer the HTML file and open it in a browser. It includes the decoder and prediction code. Load the [Food & drink QR](docs/examples/food.png), then a [ramen photo](docs/assets/sample-10.jpg). If local files cannot access the camera, use **Open photo or QR** or **Paste code**.

## Create and share a QR code

1. Open **More (…) → Create QR**. Choose **Single target** or **Four classes**. Load an example or paste compatible [trained weights](training/compact.md#model-format). Renaming a label alone does not teach the classifier to recognize a different object.
2. For **Single target**, enter the target and threshold. **Include Maybe** adds a lower threshold. For **Four classes**, enter four distinct labels in output order. You can leave the model name blank to save space.
3. Select **Create QR**. Choose **Model data** for scanning inside TensorQR or **Web link** for a phone’s standard QR scanner. Web links add the site address and can require a larger QR. You can change **Include Maybe** for recipients independently of your own settings.
4. Choose **Save QR** or copy the code. To list it publicly, choose **Web link → Publish to gallery → Open GitHub draft**. Review the draft and submit the issue with its generated title and link using your GitHub account.

The web link stores the model after the `#`. Anyone with a code or link can read its weights. Publishing also makes your GitHub username public. Only share material you have permission to distribute.

Select the model name and open **Gallery** to browse public submissions online. It checks the 100 most recent open items in [GitHub Issues](https://github.com/KantoYamamoto/TensorQR/issues), skipping pull requests and invalid entries. Closing an issue removes it from the next refresh. The issue and shared copies remain accessible. GitHub rate limits may delay updates.

## Model format and results

Crack and Hex bolt use two convolutional layers with 64 learned parameters. The other models combine color, edge and texture measurements with trained linear weights. The `TQV:` format encodes the complete model in Base44. Create QR accepts the packed weights as Base64. The camera and offline reader require the new format. Earlier Tiny CNN weights and thresholds cannot be copied into it.

The models were retrained, so individual predictions can change. On the same 140 test images, Food & drink went from 92 to 106 correct. Hot dog went from 681 to 653 on one test set and from 287 to 336 on a second set. [See the full comparison, data sources and format](training/compact.md). The [older training notes](training/README.md) document the earlier CNNs and image preparation.

[TensorQR Research](https://kantoyamamoto.github.io/TensorQR/research.html) compares QR size and performance for Banana, Mug, Hot dog and Food & drink. Select a bar to try an experimental model. Use the Research page’s reader for those codes. Its test sets and preprocessing can differ from the main app. See the [methods and findings](https://kantoyamamoto.github.io/TensorQR/research.html#lessons) or [measurements and model payloads](docs/research/results.json).

## TensorQR Embedded

[Crack](https://kantoyamamoto.github.io/TensorQR/embedded.html#crack) opens with **Recall** (88 B of inference code + 8 B of model data) and [Hex bolt](https://kantoyamamoto.github.io/TensorQR/embedded.html#bolt) with **Axis** (86 B + 11 B). Both fit under 100 B of Cortex-M4F Flash individually. **Center** shares 88 B of code between two 4 B models. [Compare the memory costs and errors](embedded/README.md#visual-inspection).

**Field accuracy remains unverified.** On a separate concrete dataset Recall missed 67.09% of cracked patches. Axis labeled every screw in a monochrome comparison set as a hex bolt. Open **Test your photos** to check a new labeled batch locally against the 1% miss and 5% false alarm limits. Read the [external results and sampling requirements](training/inspection/field.md) before interpreting the confidence bounds.

You can also try five [Food & drink](https://kantoyamamoto.github.io/TensorQR/embedded.html) classifiers and four [Banana](https://kantoyamamoto.github.io/TensorQR/embedded.html#banana) classifiers. Change the number of stored models to see how code and model data share Flash. Select a row to try the classifier on a photo, download the model or save its QR. Use the Embedded page to scan the experimental codes. F5 and R (including the C1 CNNs) also load in the main app. O1 uses the original V1 Banana code from Research.

The page runs the [C implementations](embedded/README.md) as WebAssembly on your device. The Flash and stack figures come from separate Cortex-M4F builds. They exclude the camera and QR reader.

## Development

GitHub Pages serves `/docs` on `main`. Run these commands from the repository root.

```sh
npm ci
npm test
npm start
```

In a second terminal, run `npm run test:browser` with Chrome installed. The tests use synthetic video and mock GitHub responses. They never submit an issue. For WebKit, run `npx playwright install webkit` and then `BROWSER=webkit npm run test:browser`.

- After changing decoding, prediction or media handling, run `npm run offline` to regenerate `docs/offline.html`.
- Run `npm run samples` with the local server running to regenerate the QR images. Bump the cache version in `docs/sw.js` when updating published files.
- If the deployment URL or repository changes, update `docs/gallery.js` and `tools/samples.mjs`.

## Credits

[Divam Gupta’s hot dog classifier](https://x.com/divamgupta/status/2137780964273316250) inspired [mattn’s curry demo](https://x.com/mattn_jp/status/2138089947425091821) and [tiny-curry](https://github.com/mattn/tiny-curry). These demos inspired TensorQR.

The original 18 sample photos use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The four [concrete patches](training/inspection#concrete) use CC BY 4.0 and the four [fastener crops](training/inspection/bolts) use the MIT license. See [Playground credits](https://kantoyamamoto.github.io/TensorQR/playground.html#photo-credits) for the photographers, original files and icon licenses.
