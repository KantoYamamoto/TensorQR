# TensorQR

[Open TensorQR](https://kantoyamamoto.github.io/TensorQR/) · [Samples & credits](https://kantoyamamoto.github.io/TensorQR/credits.html) · [How we trained the hot dog model](training/README.md)

Scan a QR code to load an image classifier in your browser. The code holds the model’s name, labels, weights and settings. Predictions run on your device. Your photos stay there.

## Try a model

| Curry | Hot dog | Food & drink |
| --- | --- | --- |
| [<img src="docs/examples/curry.png" width="270" alt="Curry QR code">](docs/examples/curry.png) | [<img src="docs/examples/hotdog.png" width="270" alt="Hot dog QR code">](docs/examples/hotdog.png) | [<img src="docs/examples/dishes.png" width="270" alt="Food and drink QR code">](docs/examples/dishes.png) |
| Uses the weights from [mattn/tiny-curry](https://github.com/mattn/tiny-curry). | Trained from scratch with the architecture of [Divam Gupta’s original](https://x.com/divamgupta/status/2137780964273316250). | Matches four color profiles based on six example photos. |

Scan a code with your phone’s camera. On the same device, save the image and choose **Scan QR → Open QR image**. You can also open the app and select the model name to switch models. Try the beef bowl photo with both Curry and Food & drink.

- **Use camera** starts live predictions. The app prefers the rear camera and requires HTTPS or localhost and camera permission. **Open photo** works without camera access.
- **32 × 32** shows the pixels that go into the model. Select the score for details. Scores don't measure probability. Even an unrelated photo can match a label.
- Try the [Hot dog QR with Maybe](docs/examples/hotdog-maybe.png) and select the cappuccino photo. The switch beside **Prediction** lets you compare the two outcomes.
- After the first successful download, you can classify photos offline in the same browser. Browsing or publishing to the gallery requires a connection.

## Create and share a QR code

1. Choose **Create model** (or **Create** on mobile). Enter the target, a threshold and trained weights for the five-layer `conv9` network. **Load Curry example** fills in a working example. Enable **Include Maybe** to add a second, lower threshold.
2. Choose **Create QR code** to open the sharing dialog. Use **Share QR** to reopen it. For web codes, you can change **Include Maybe** and its threshold for recipients without changing your current view. The QR preview updates immediately. This choice applies to the PNG, copied link, native share sheet and gallery post. The **iPhone app** format keeps the original two labels for conv9 models.
3. To list the model publicly, select **Publish to gallery → Open GitHub draft**. Review the draft, keep the generated title and model URL, and submit the issue with your GitHub account.

The model is encoded after the `#` in the web link. The browser omits this part when requesting the page. Anyone who receives the link or QR can read the model. Only share data you have permission to distribute.

To browse submissions, select the model name and open **Gallery**. The gallery checks the 100 most recent open items from [GitHub Issues](https://github.com/KantoYamamoto/TensorQR/issues) and skips pull requests and malformed entries. Closing an issue removes it from the next refresh. The issue and shared copies remain accessible. GitHub API rate limits can temporarily prevent loading the gallery.

## Model format

New web models use `TQR2:` followed by standard Base64 of UTF-8 JSON, up to 1,500 bytes in total. Older `TQR1:` codes, including custom label pairs and color models, remain readable. The iPhone app export uses `TQR1:` and omits the Maybe threshold.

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
- **palette** remains readable for existing QR codes, saved models and the Food & drink sample. It stores a normalized color histogram in 64 bytes per label and picks the highest cosine similarity. The web creator only accepts trained conv9 weights.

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
- [Model, photo and library credits](docs/credits.html) include links to the licenses.
