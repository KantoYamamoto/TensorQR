import { createTarget, createFour, defaultMaybeThreshold } from "./model.js";
import { curry, food } from "./samples.js";

function parseWeights(text, count) {
  // Spaces at either end of a packed tensor are valid coefficients.
  if (text.length === count / 2 && !/[^ -~]/.test(text)) return text;
  let values;
  try {
    values = JSON.parse(text);
  } catch {
    throw new Error(`Enter a JSON array of ${count} numbers or ${count / 2} printable ASCII characters.`);
  }
  if (!Array.isArray(values)) throw new Error(`Enter weights as a JSON array of ${count} numbers.`);
  return values;
}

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
          <button type="button" data-kind="conv9" aria-pressed="true">Single target</button>
          <button type="button" data-kind="conv4" aria-pressed="false">Four classes</button>
        </div>
        <div class="creator-caption">
          <span class="hint">5-layer CNN</span>
          <button type="button" class="inline-link" data-example autofocus>Load Curry example</button>
        </div>
      </div>
      <fieldset id="creator-single" aria-label="Single target">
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
      </fieldset>
      <fieldset id="creator-four" aria-label="Four classes" hidden disabled>
        <label>Model name<input name="modelName" placeholder="Food &amp; drink" required></label>
        <div class="creator-pair">
          <label>Class 1<input name="label" placeholder="Curry" required></label>
          <label>Class 2<input name="label" placeholder="Beef bowl" required></label>
          <label>Class 3<input name="label" placeholder="Cappuccino" required></label>
          <label>Class 4<input name="label" placeholder="Ramen" required></label>
        </div>
        <p class="hint">Enter labels in the order of the four CNN outputs. The highest score wins.</p>
      </fieldset>
      <div class="creator-field">
        <label for="creator-weights">Trained weights</label>
        <textarea id="creator-weights" name="weights" required rows="4" aria-describedby="weights-help" spellcheck="false"
          autocapitalize="off" autocorrect="off" placeholder="[-0.5, 0.125, 0, …]"></textarea>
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
  const maybeField = form.querySelector("#creator-maybe");
  let customMaybe = false;
  let kind = "conv9";
  const weightCount = { conv9: 450, conv4: 504 };
  const drafts = { conv9: "", conv4: "" };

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

  function selectKind(next) {
    drafts[kind] = weights.value;
    kind = next;
    weights.value = drafts[kind];
    const multiple = kind === "conv4";
    single.disabled = single.hidden = multiple;
    four.disabled = four.hidden = !multiple;
    for (const choice of choices) choice.setAttribute("aria-pressed", choice.dataset.kind === kind);
    example.textContent = multiple ? "Load Food & drink example" : "Load Curry example";
    const count = weightCount[kind];
    form.querySelector("#weights-help").textContent =
      `Paste a JSON array of ${count} values from −0.5 to 0.5 in steps of 0.125, or ${count / 2} packed ASCII characters.`;
    showError();
  }

  function fillFour(model) {
    modelName.value = model.name;
    labels.forEach((input, index) => { input.value = model.labels[index]; });
    weights.value = model.weights;
  }

  for (const choice of choices) choice.onclick = () => selectKind(choice.dataset.kind);
  includeMaybe.onchange = threshold.oninput = updateMaybe;
  maybeThreshold.oninput = () => { customMaybe = true; };
  example.onclick = () => {
    if (kind === "conv4") {
      fillFour(food);
    } else {
      target.value = curry.name;
      threshold.value = curry.threshold;
      weights.value = curry.weights;
      customMaybe = false;
      updateMaybe();
    }
    showError();
  };
  form.oninput = () => showError();
  form.onsubmit = event => {
    event.preventDefault();
    let model;
    try {
      const trained = parseWeights(weights.value, weightCount[kind]);
      if (kind === "conv4") {
        model = createFour(modelName.value.trim(), labels.map(input => input.value.trim()), trained);
      } else {
        model = createTarget(
          target.value.trim(), threshold.valueAsNumber, trained,
          includeMaybe.checked ? maybeThreshold.valueAsNumber : undefined
        );
      }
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
    drafts.conv9 = drafts.conv4 = "";
    customMaybe = false;
    updateMaybe();
    selectKind(current.kind === "conv4" ? "conv4" : "conv9");
    if (kind === "conv4") fillFour(current);
  };
}
