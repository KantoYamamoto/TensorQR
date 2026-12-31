import { qrVersion } from "./qr.js";
import { encodeModel, createTarget, createFour, defaultMaybeThreshold, modelSize } from "./compact.js";
import { curry, food } from "./presets.js";

export function setupCreator(dialog, onCreated) {
  dialog.setAttribute("aria-labelledby", "creator-title");
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="creator-title">Create QR</h2>
      <button type="button" class="icon-btn" aria-label="Close" data-close>
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg>
      </button>
    </div>
    <form class="dialog-body" autocomplete="off">
      <div>
        <div class="choice" role="group" aria-label="Classification type">
          <button type="button" data-kind="linear" aria-pressed="true">Single target</button>
          <button type="button" data-kind="linear4" aria-pressed="false">Four classes</button>
        </div>
        <div class="creator-caption">
          <span class="hint" data-size role="status"></span>
          <button type="button" class="inline-link" data-example autofocus>Load Curry example</button>
        </div>
      </div>
      <fieldset id="creator-single" aria-label="Single target">
        <div class="creator-pair">
          <label>Target<input name="target" placeholder="Hot dog" required></label>
          <label>Threshold<input name="threshold" required type="number" step="any" value="0" aria-describedby="threshold-help"></label>
        </div>
        <div>
          <p class="hint" id="threshold-help">Thresholds round to the nearest 1/64.</p>
          <label class="switch">
            Include Maybe
            <input type="checkbox" name="includeMaybe" role="switch" aria-controls="creator-maybe">
          </label>
          <div id="creator-maybe" class="creator-field" hidden>
            <label>Maybe threshold
              <input name="maybeThreshold" type="number" step="any" aria-describedby="creator-maybe-help" required disabled>
            </label>
            <p class="hint" id="creator-maybe-help">Scores above this value and up to the main threshold show “maybe”.</p>
          </div>
        </div>
      </fieldset>
      <fieldset id="creator-four" aria-label="Four classes" hidden disabled>
        <label>Model name (optional)<input name="modelName" placeholder="Automatic"></label>
        <div class="creator-pair">
          <label>Class 1<input name="label" placeholder="Curry" required></label>
          <label>Class 2<input name="label" placeholder="Beef bowl" required></label>
          <label>Class 3<input name="label" placeholder="Cappuccino" required></label>
          <label>Class 4<input name="label" placeholder="Ramen" required></label>
        </div>
        <p class="hint">Use output order. Start each name with A–Z, then use a–z, spaces or &amp;.</p>
      </fieldset>
      <div class="creator-field">
        <label for="creator-weights">Trained weights</label>
        <textarea id="creator-weights" name="weights" required rows="3" aria-describedby="weights-help" spellcheck="false"
          autocapitalize="off" autocorrect="off" placeholder="Paste Base64 weights"></textarea>
        <p class="hint" id="weights-help"></p>
      </div>
      <p class="error" role="alert" hidden></p>
      <button class="btn primary" type="submit">
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#QrCode"/></svg>Create QR
      </button>
    </form>`;

  const form = dialog.querySelector("form");
  const error = form.querySelector(".error");
  const { target, threshold, includeMaybe, maybeThreshold, weights, modelName } = form.elements;
  const labels = Array.from(form.querySelectorAll('[name="label"]'));
  const single = form.querySelector("#creator-single");
  const four = form.querySelector("#creator-four");
  const choices = form.querySelectorAll("[data-kind]");
  const example = form.querySelector("[data-example]");
  const size = form.querySelector("[data-size]");
  const maybeField = form.querySelector("#creator-maybe");
  let customMaybe = false;
  let kind = "linear";
  const drafts = { linear: "", linear4: "" };

  function showError(message = "") {
    error.textContent = message;
    error.hidden = !message;
    if (message) error.scrollIntoView({ block: "nearest" });
  }

  function readModel() {
    const trained = weights.value.trim();
    if (kind === "linear4") {
      return createFour(modelName.value.trim(), labels.map(input => input.value.trim()), trained);
    }
    return createTarget(target.value.trim(), threshold.valueAsNumber, trained,
      includeMaybe.checked ? maybeThreshold.valueAsNumber : undefined);
  }

  function updateSize() {
    showError();
    try {
      const model = readModel();
      size.textContent = `V${qrVersion(encodeModel(model))}-M · ${modelSize(model)}/80 bytes`;
    } catch {
      // Incomplete drafts are normal while typing. Explain errors on submit.
      size.textContent = "V5-M · Up to 80 bytes";
    }
  }

  function updateMaybe() {
    maybeField.hidden = maybeThreshold.disabled = !includeMaybe.checked;
    if (!includeMaybe.checked || customMaybe) return;
    const cutoff = threshold.valueAsNumber;
    maybeThreshold.value = Number.isFinite(cutoff) ? defaultMaybeThreshold(cutoff) : "";
  }

  function selectKind(next) {
    drafts[kind] = weights.value;
    kind = next;
    weights.value = drafts[kind];
    const multiple = kind === "linear4";
    single.disabled = single.hidden = multiple;
    four.disabled = four.hidden = !multiple;
    for (const choice of choices) choice.setAttribute("aria-pressed", choice.dataset.kind === kind);
    example.textContent = multiple ? "Load Food & drink example" : "Load Curry example";
    form.querySelector("#weights-help").textContent = multiple
      ? "Base64 F5 weights with labels A, B, C and D."
      : "Base64 weights from a TensorQR feature bank or C1 CNN.";
    updateSize();
  }

  function fillFour(model) {
    modelName.value = model.customName;
    labels.forEach((input, index) => { input.value = model.labels[index]; });
    weights.value = model.weights;
  }

  for (const choice of choices) choice.onclick = () => selectKind(choice.dataset.kind);
  includeMaybe.oninput = threshold.oninput = updateMaybe;
  maybeThreshold.oninput = () => { customMaybe = true; };
  example.onclick = () => {
    if (kind === "linear4") {
      fillFour(food);
    } else {
      target.value = curry.name;
      threshold.value = curry.threshold;
      weights.value = curry.weights;
      customMaybe = false;
      updateMaybe();
    }
    updateSize();
  };
  form.oninput = updateSize;
  form.onsubmit = event => {
    event.preventDefault();
    let model;
    try {
      model = readModel();
    } catch (e) {
      showError(e.message);
      return;
    }
    dialog.close();
    onCreated(model);
  };

  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  return current => {
    form.reset();
    drafts.linear = drafts.linear4 = "";
    customMaybe = false;
    updateMaybe();
    selectKind(current.kind === "linear4" ? "linear4" : "linear");
    if (kind === "linear4") {
      fillFour(current);
      updateSize();
    }
  };
}
