import { food, hotdog } from "./samples.js";

const format = document.querySelector(".qr-format");
format.innerHTML = `
  <summary>QR format before Base64</summary>
  <div class="choice" role="group" aria-label="QR example">
    <button type="button" data-format="target" aria-pressed="true">Single target</button>
    <button type="button" data-format="four" aria-pressed="false">Four classes</button>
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
  <p>TensorQR converts the compact JSON to UTF-8 bytes, encodes them in Base64 and puts <code class="prefix"></code> before the result. Model data contains just that code. Web link adds the app address and a <code>#</code> before it.</p>
`;
const examples = {
  target: { target: hotdog.name, threshold: hotdog.threshold, maybeThreshold: -0.11, weights: hotdog.weights },
  four: { name: food.name, labels: food.labels, weights: food.weights }
};
const buttons = format.querySelectorAll("[data-format]");
function showExample(kind) {
  const four = kind === "four";
  for (const button of buttons) button.setAttribute("aria-pressed", button.dataset.format === kind);
  for (const list of format.querySelectorAll("[data-fields]")) list.hidden = list.dataset.fields !== kind;
  format.querySelector(".format-caption").textContent = four
    ? "This is the JSON inside the Food & drink QR code."
    : "This is the JSON inside the Hot dog QR code with Maybe enabled.";
  format.querySelector("pre code").textContent = JSON.stringify(examples[kind], null, 2);
  format.querySelector(".prefix").textContent = four ? "TQR3:" : "TQR2:";
}
for (const button of buttons) button.onclick = () => showExample(button.dataset.format);
showExample("target");
format.hidden = false;
