import { createTarget, defaultMaybeThreshold } from "./model.js";
import { curry } from "./samples.js";

function parseWeights(text) {
  // Spaces at either end of a packed tensor are valid coefficients.
  if (text.length === 225 && !/[^ -~]/.test(text)) return text;
  let values;
  try {
    values = JSON.parse(text);
  } catch {
    throw new Error("Enter a JSON array of 450 numbers or 225 printable ASCII characters.");
  }
  if (!Array.isArray(values)) throw new Error("Enter weights as a JSON array of 450 numbers.");
  return values;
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
        <label>Target<input name="target" placeholder="Hot dog" required></label>
        <label>Threshold<input name="threshold" required type="number" step="any" min="-1" value="0.1"></label>
      </div>
      <div>
        <label class="switch">
          Include Maybe
          <input type="checkbox" name="includeMaybe" role="switch" aria-controls="creator-maybe">
        </label>
        <div id="creator-maybe" class="creator-field" hidden>
          <label>Maybe threshold
            <input name="maybeThreshold" type="number" step="any" min="-1" aria-describedby="creator-maybe-help" required disabled>
          </label>
          <p class="hint" id="creator-maybe-help">Set a lower threshold. Scores between the two thresholds show “Maybe”.</p>
        </div>
      </div>
      <div class="creator-field">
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
  const { target, threshold, includeMaybe, maybeThreshold, weights } = form.elements;
  const maybeField = form.querySelector("#creator-maybe");
  let customMaybe = false;

  function showError(message = "") {
    error.textContent = message;
    error.hidden = !message;
    if (message) error.scrollIntoView({ block: "nearest" });
  }

  function updateMaybe() {
    maybeField.hidden = maybeThreshold.disabled = !includeMaybe.checked;
    if (!includeMaybe.checked || customMaybe) return;
    const cutoff = threshold.valueAsNumber;
    maybeThreshold.value = cutoff > -1 && cutoff < 1 ? defaultMaybeThreshold(cutoff) : "";
  }

  includeMaybe.onchange = threshold.oninput = updateMaybe;
  maybeThreshold.oninput = () => { customMaybe = true; };
  form.querySelector("[data-example]").onclick = () => {
    target.value = curry.name;
    threshold.value = curry.threshold;
    weights.value = curry.weights;
    customMaybe = false;
    updateMaybe();
    showError();
  };
  form.oninput = () => showError();
  form.onsubmit = event => {
    event.preventDefault();
    let model;
    try {
      model = createTarget(
        target.value.trim(), threshold.valueAsNumber, parseWeights(weights.value),
        includeMaybe.checked ? maybeThreshold.valueAsNumber : undefined
      );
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
    customMaybe = false;
    updateMaybe();
    showError();
  });
}
