import { encodeModel, packConv } from "./model.js";
import { curry } from "./samples.js";

function convModel(form) {
  const { convName, low, high, threshold, weights } = form.elements;
  const name = convName.value.trim();
  const labels = [low.value.trim(), high.value.trim()];
  const cutoff = threshold.valueAsNumber;
  // Spaces at either end of a packed tensor are valid coefficients.
  const text = weights.value;
  if (text.length === 225 && !/[^ -~]/.test(text)) {
    const model = { kind: "conv9", name, labels, threshold: cutoff, weights: text };
    encodeModel(model);
    return model;
  }
  let values;
  try {
    values = JSON.parse(text);
  } catch {
    throw new Error("Enter a JSON array of 450 numbers or 225 printable ASCII characters.");
  }
  return packConv(name, labels, values, cutoff);
}

export function setupCreator(dialog, onCreated) {
  dialog.setAttribute("aria-labelledby", "creator-title");
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="creator-title">Create model</h2>
      <button type="button" class="icon-btn" aria-label="Close" data-close>
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg>
      </button>
    </div>
    <form class="dialog-body" autocomplete="off">
      <div class="creator-caption">
        <span class="hint">5-layer CNN (conv9)</span>
        <button type="button" class="inline-link" data-example autofocus>Load Curry example</button>
      </div>
      <div class="creator-pair">
        <label>Model name<input name="convName" placeholder="Curry" required></label>
        <label>Threshold<input name="threshold" required type="number" step="any" min="-1" value="0.1"></label>
      </div>
      <div class="creator-pair">
        <label>Score ≤ threshold<input name="low" placeholder="Not curry" required></label>
        <label>Score > threshold<input name="high" placeholder="Curry" required></label>
      </div>
      <div class="creator-weights">
        <label for="creator-weights">Trained weights</label>
        <textarea id="creator-weights" name="weights" required rows="4" aria-describedby="weights-help" spellcheck="false"
          autocapitalize="off" autocorrect="off" placeholder="[-0.5, 0.125, 0, …]"></textarea>
        <p class="hint" id="weights-help">Paste a JSON array of 450 values from −0.5 to 0.5 in steps of 0.125, or 225 packed ASCII characters.</p>
      </div>
      <p class="error" role="alert" hidden></p>
      <button class="btn primary" type="submit">
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#QrCode"/></svg>Create QR code
      </button>
    </form>`;

  const form = dialog.querySelector("form");
  const error = form.querySelector(".error");

  function showError(message = "") {
    error.textContent = message;
    error.hidden = !message;
    if (message) error.scrollIntoView({ block: "nearest" });
  }

  form.querySelector("[data-example]").onclick = () => {
    const { convName, low, high, threshold, weights } = form.elements;
    convName.value = curry.name;
    [low.value, high.value] = curry.labels;
    threshold.value = curry.threshold;
    weights.value = curry.weights;
    showError();
  };
  form.oninput = () => showError();
  form.onsubmit = event => {
    event.preventDefault();
    let model;
    try {
      model = convModel(form);
    } catch (e) {
      showError(e.message);
      return;
    }
    dialog.close();
    onCreated(model);
  };

  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    form.reset();
    showError();
  });
}
