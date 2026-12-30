import { food, hotdog } from "./presets.js";

const format = document.querySelector(".qr-format");
format.innerHTML = `
  <summary>QR format before Base44</summary>
  <div class="choice" role="group" aria-label="QR example">
    <button type="button" data-format="target" aria-pressed="true">Single target</button>
    <button type="button" data-format="four" aria-pressed="false">Four classes</button>
  </div>
  <p class="format-caption"></p>
  <pre><code></code></pre>
  <p>These are the fields for Create QR. Only the weights use Base64 in the form. TensorQR packs the fields into up to 80 bytes.</p>
  <ul data-fields="target">
    <li><code>R</code> starts the model. The next byte is the gap between thresholds in steps of 1/64. Zero disables Maybe.</li>
    <li>One byte gives the target length, followed by 1–32 bytes of UTF-8 text.</li>
    <li>The threshold × 64 is a signed 16-bit little-endian integer. Scores above the threshold show “Hot dog”. Scores above the lower cutoff up to the threshold show “maybe Hot dog”.</li>
    <li>The remaining bytes hold the trained weights. For Crack and Hex bolt, the first weight byte is <code>0xC1</code>, followed by 64 signed bytes for the CNN.</li>
  </ul>
  <ul data-fields="four" hidden>
    <li><code>F5</code> starts the model. One packed integer holds an optional name, four distinct labels and three rows of weights, scales and offsets.</li>
    <li>The form uses an F5 model with labels A, B, C and D and no name for the weights. Create QR replaces those labels in order.</li>
    <li>Class 4 has a reference score of zero. The highest score wins, with ties going to the first matching label.</li>
  </ul>
  <p>Model data starts with <code class="prefix">TQV:</code> followed by the Base44 encoding of the packed bytes. A Web link adds the app address and a <code>#</code> in front and escapes each <code>%</code> as <code>%25</code>.</p>
`;

const examples = {
  target: {
    target: hotdog.name,
    threshold: hotdog.threshold,
    maybeThreshold: 6.875, // Matches the downloadable Hot dog QR on Playground.
    weights: hotdog.weights
  },
  four: { labels: food.labels, weights: food.weights }
};
const buttons = format.querySelectorAll("[data-format]");
function showExample(kind) {
  for (const button of buttons) button.setAttribute("aria-pressed", button.dataset.format === kind);
  for (const list of format.querySelectorAll("[data-fields]")) list.hidden = list.dataset.fields !== kind;
  format.querySelector(".format-caption").textContent = kind === "four"
    ? "Food & drink with an automatic name"
    : "Hot dog with Maybe enabled";
  format.querySelector("pre code").textContent = JSON.stringify(examples[kind], null, 2);
}
for (const button of buttons) button.onclick = () => showExample(button.dataset.format);
showExample("target");
format.hidden = false;
