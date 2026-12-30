import { food, hotdog, mobileFood } from "./samples.js";

const format = document.querySelector(".qr-format");
format.innerHTML = `
  <summary>QR format before Base64</summary>
  <div class="choice" role="group" aria-label="QR example">
    <button type="button" data-format="target" aria-pressed="true">Single target</button>
    <button type="button" data-format="four" aria-pressed="false">Four classes</button>
    <button type="button" data-format="mobile" aria-pressed="false">MobileNetV3</button>
  </div>
  <p class="format-caption"></p>
  <pre><code></code></pre>
  <ul data-fields="target">
    <li><code>target</code> names what to detect (1–32 UTF-8 bytes).</li>
    <li><code>threshold</code> sets the cutoff for a match (−1 ≤ threshold &lt; 1). Scores above it show “Hot dog”.</li>
    <li><code>maybeThreshold</code> sets a lower cutoff (−1 ≤ maybeThreshold &lt; threshold). Scores above it and up to the main cutoff show “maybe Hot dog”. Omit this field to skip Maybe.</li>
    <li><code>weights</code> holds 450 trained weights packed into 225 printable ASCII characters, two per character.</li>
  </ul>
  <ul data-fields="four" hidden>
    <li><code>name</code> identifies the model (1–60 UTF-8 bytes).</li>
    <li><code>labels</code> lists four distinct names in CNN output order (1–36 UTF-8 bytes each). The highest score wins. Ties go to the first matching label.</li>
    <li><code>weights</code> holds 504 trained weights packed into 252 printable ASCII characters. The first 432 weights are shared. The remaining 72 form four groups of 18, one per label.</li>
  </ul>
  <ul data-fields="mobile" hidden>
    <li>The first two bytes give the length of the compact UTF-8 JSON header that follows. All multibyte values use big-endian order.</li>
    <li><code>mp3s1</code> selects MobileNetV3 Small. The app turns each 224 × 224 image into 1,024 features. The QR stores the classifier for those features.</li>
    <li>After the header come all scales, then all biases, as 32-bit floats. For 2–4 labels, each list has one fewer entry than the number of labels.</li>
    <li>The remaining bytes hold 1,024 weights per scale, in label order. Each byte holds four 2-bit values, highest bits first. Subtract 1.5 from each value and multiply by its scale to recover the weight.</li>
    <li>Each row scores a label by adding its bias to the weighted sum of features. For multiple classes, the last label scores zero and the highest score wins.</li>
    <li>For a single target, use <code>["not X", "X"]</code> with <code>name</code> set to X. Include <code>threshold</code> and optionally a lower <code>maybeThreshold</code> in the header. The single row scores X.</li>
  </ul>
  <p>TensorQR encodes <span data-content></span> in Base64 and appends the result after <code class="prefix"></code> in the web link.</p>
`;
const examples = {
  target: { target: hotdog.name, threshold: hotdog.threshold, maybeThreshold: -0.11, weights: hotdog.weights },
  four: { name: food.name, labels: food.labels, weights: food.weights },
  mobile: { arch: "mp3s1", bits: 2, name: mobileFood.name, labels: mobileFood.labels }
};
const captions = {
  target: "This is the JSON inside the Hot dog QR code with Maybe enabled.",
  four: "This is the JSON inside the Tiny CNN version of Food & drink.",
  mobile: "The MobileNetV3 version of Food & drink starts with a length and this JSON header."
};
const prefixes = { target: "#TQR2:", four: "#TQR3:", mobile: "#TQR4:" };
const buttons = format.querySelectorAll("[data-format]");
function showExample(kind) {
  for (const button of buttons) button.setAttribute("aria-pressed", button.dataset.format === kind);
  for (const list of format.querySelectorAll("[data-fields]")) list.hidden = list.dataset.fields !== kind;
  format.querySelector(".format-caption").textContent = captions[kind];
  format.querySelector("pre code").textContent = JSON.stringify(examples[kind], null, 2);
  format.querySelector("[data-content]").textContent = kind === "mobile"
    ? "the entire byte sequence" : "the compact UTF-8 JSON";
  format.querySelector(".prefix").textContent = prefixes[kind];
}
for (const button of buttons) button.onclick = () => showExample(button.dataset.format);
showExample("target");
format.hidden = false;
