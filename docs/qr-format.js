import { hotdog } from "./samples.js";

const format = document.querySelector(".qr-format");
format.innerHTML = `
  <summary>QR format before Base64</summary>
  <p>This is the JSON inside the Hot dog QR code with Maybe enabled.</p>
  <pre><code></code></pre>
  <ul>
    <li><code>target</code> names what to detect (1–32 UTF-8 bytes).</li>
    <li><code>threshold</code> sets the cutoff for a match (−1 ≤ threshold &lt; 1). Scores above it show “Hot dog”.</li>
    <li><code>maybeThreshold</code> sets a lower cutoff (−1 ≤ maybeThreshold &lt; threshold). Scores above it and up to the main cutoff show “maybe Hot dog”. Omit this field to skip Maybe.</li>
    <li><code>weights</code> holds 450 trained weights packed into 225 printable ASCII characters, two per character.</li>
  </ul>
  <p>For a web QR code, TensorQR converts the compact JSON to UTF-8 bytes, encodes them in Base64 and appends the result after <code>#TQR2:</code> in the link.</p>
`;
format.querySelector("pre code").textContent = JSON.stringify({
  target: hotdog.name,
  threshold: hotdog.threshold,
  maybeThreshold: -0.11,
  weights: hotdog.weights
}, null, 2);
format.hidden = false;
