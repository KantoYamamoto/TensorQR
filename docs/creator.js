import { createTarget, createFour, defaultMaybeThreshold, encodeModel, decodeModel } from "./model.js";
import { curry, food, mobileFood } from "./samples.js";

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

function parseMobile(text) {
  let model;
  try {
    model = JSON.parse(text);
  } catch {
    throw new Error("Enter valid JSON from the MobileNetV3 training script.");
  }
  if (model?.kind !== "mobile") throw new Error("Choose a TensorQR MobileNetV3 model with 2-bit weights.");
  return decodeModel(encodeModel(model));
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
      <div class="choice" role="group" aria-label="Model architecture">
        <button type="button" data-engine="tiny" aria-pressed="true">Tiny CNN</button>
        <button type="button" data-engine="mobile" data-kind="mobile" aria-pressed="false">MobileNetV3 · 2-bit</button>
      </div>
      <div>
        <div class="choice" role="group" aria-label="Classification type" data-types>
          <button type="button" data-kind="conv9" aria-pressed="true">Single target</button>
          <button type="button" data-kind="conv4" aria-pressed="false">Four classes</button>
        </div>
        <div class="creator-caption">
          <span class="hint" data-tiny>5-layer CNN</span>
          <a class="inline-link" data-guide hidden href="https://github.com/KantoYamamoto/TensorQR/tree/main/training#mobilenetv3-small" target="_blank" rel="noopener noreferrer">Training guide
            <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ArrowUpRight"/></svg>
          </a>
          <button type="button" class="inline-link" data-example autofocus>Load Curry example</button>
          <button type="button" class="inline-link" data-replace hidden>Replace model</button>
        </div>
      </div>
      <fieldset id="creator-import" aria-label="Import a trained model" hidden disabled>
        <button type="button" class="btn secondary" data-load>
          <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Folder"/></svg>Open JSON file
        </button>
        <label>Or paste model JSON
          <textarea name="mobileJSON" rows="4" spellcheck="false" required maxlength="65536"
            autocapitalize="off" autocorrect="off" placeholder='{"kind":"mobile", …}'></textarea>
        </label>
      </fieldset>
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
      <fieldset id="creator-four" aria-label="Classes" hidden disabled>
        <label>Model name<input name="modelName" placeholder="Food &amp; drink" required></label>
        <div class="creator-pair">
          <label>Class 1<input name="label" placeholder="Curry" required></label>
          <label>Class 2<input name="label" placeholder="Beef bowl" required></label>
          <label>Class 3<input name="label" placeholder="Cappuccino" required></label>
          <label>Class 4<input name="label" placeholder="Ramen" required></label>
        </div>
        <p class="hint">Keep the labels in training order. The highest score wins.</p>
      </fieldset>
      <div class="creator-field" data-weights>
        <label for="creator-weights">Trained weights</label>
        <textarea id="creator-weights" name="weights" required rows="4" aria-describedby="weights-help" spellcheck="false"
          autocapitalize="off" autocorrect="off" placeholder="[-0.5, 0.125, 0, …]"></textarea>
        <p class="hint" id="weights-help"></p>
      </div>
      <p class="hint" data-mobile hidden>The QR stores the 2-bit classifier. The first prediction loads MobileNetV3 Small and its runtime (about 15.5 MB before compression).</p>
      <p class="error" role="alert" hidden></p>
      <button class="btn primary" type="submit">
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#QrCode"/></svg>Create QR
      </button>
    </form>`;

  const form = dialog.querySelector("form");
  const error = form.querySelector(".error");
  const { target, threshold, includeMaybe, maybeThreshold, weights, modelName, mobileJSON } = form.elements;
  const labels = Array.from(form.querySelectorAll('[name="label"]'));
  const single = form.querySelector("#creator-single");
  const multiple = form.querySelector("#creator-four");
  const picker = form.querySelector("#creator-import");
  const tiny = form.querySelector("[data-engine=tiny]");
  const choices = form.querySelectorAll("[data-kind]");
  const example = form.querySelector("[data-example]");
  const replace = form.querySelector("[data-replace]");
  const maybeField = form.querySelector("#creator-maybe");
  const weightCount = { conv9: 450, conv4: 504 };
  let kind, tinyKind, mobileModel, customMaybe, drafts;

  function showError(message = "") {
    error.textContent = message;
    error.hidden = !message;
    if (message) error.scrollIntoView({ block: "nearest" });
  }

  function updateMaybe() {
    maybeField.hidden = maybeThreshold.disabled = !includeMaybe.checked;
    if (!includeMaybe.checked || customMaybe) return;
    const cutoff = threshold.valueAsNumber;
    const valid = Number.isFinite(cutoff) && (kind === "mobile" || (cutoff > -1 && cutoff < 1));
    maybeThreshold.value = valid ? defaultMaybeThreshold(cutoff, kind) : "";
  }

  function render() {
    const mobile = kind === "mobile";
    const binary = kind === "conv9" || (mobile && mobileModel?.threshold !== undefined);
    const importing = mobile && !mobileModel;
    tiny.setAttribute("aria-pressed", !mobile);
    for (const choice of choices) choice.setAttribute("aria-pressed", choice.dataset.kind === kind);
    form.querySelector("[data-types]").hidden = form.querySelector("[data-tiny]").hidden = mobile;
    form.querySelector("[data-guide]").hidden = form.querySelector("[data-mobile]").hidden = !mobile;
    picker.hidden = picker.disabled = !importing;
    single.hidden = single.disabled = !binary;
    multiple.hidden = multiple.disabled = binary || importing;
    threshold.min = maybeThreshold.min = mobile ? "" : "-1";
    labels.forEach((input, index) => {
      input.disabled = input.parentElement.hidden = mobile && index >= (mobileModel?.labels.length ?? 0);
    });
    weights.disabled = form.querySelector("[data-weights]").hidden = mobile;
    example.hidden = mobile && !importing;
    replace.hidden = !example.hidden;
    example.textContent = mobile ? "Load example" : kind === "conv9" ? "Load Curry example" : "Load Food & drink example";
    if (!mobile) {
      const count = weightCount[kind];
      form.querySelector("#weights-help").textContent =
        `Paste a JSON array of ${count} values from −0.5 to 0.5 in steps of 0.125, or ${count / 2} packed ASCII characters.`;
    }
    updateMaybe();
    showError();
  }

  function selectKind(next) {
    if (kind === next) return;
    // The engines share label and threshold controls. Keep their edits separate.
    const fields = [target, threshold, maybeThreshold, modelName, ...labels, weights];
    if (kind) drafts[kind] = { values: fields.map(input => input.value), maybe: includeMaybe.checked, customMaybe };
    kind = next;
    if (kind !== "mobile") tinyKind = kind;
    const draft = drafts[kind];
    fields.forEach((input, index) => { input.value = draft?.values[index] ?? input.defaultValue; });
    includeMaybe.checked = draft?.maybe ?? false;
    customMaybe = draft?.customMaybe ?? false;
    render();
  }

  function fillLabels(model) {
    modelName.value = model.name;
    labels.forEach((input, index) => { input.value = model.labels[index] ?? ""; });
    if (model.kind === "conv4") weights.value = model.weights;
  }

  function loadMobile(model) {
    mobileModel = model;
    mobileJSON.value = "";
    if (model.threshold !== undefined) {
      target.value = model.name;
      threshold.value = model.threshold;
      customMaybe = includeMaybe.checked = model.maybeThreshold !== undefined;
      maybeThreshold.value = model.maybeThreshold ?? "";
    } else {
      fillLabels(model);
    }
    render();
    if (dialog.open) replace.focus();
  }

  tiny.onclick = () => selectKind(tinyKind);
  for (const choice of choices) choice.onclick = () => selectKind(choice.dataset.kind);
  includeMaybe.onchange = threshold.oninput = updateMaybe;
  maybeThreshold.oninput = () => { customMaybe = true; };
  example.onclick = () => {
    if (kind === "mobile") {
      loadMobile(mobileFood);
    } else if (kind === "conv4") {
      fillLabels(food);
    } else {
      target.value = curry.name;
      threshold.value = curry.threshold;
      weights.value = curry.weights;
      customMaybe = false;
      updateMaybe();
    }
    showError();
  };
  replace.onclick = () => {
    mobileModel = null;
    render();
    form.querySelector("[data-load]").focus();
  };
  form.querySelector("[data-load]").onclick = () => {
    const file = document.createElement("input");
    file.type = "file";
    file.accept = ".json,application/json";
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected) return;
      try {
        if (selected.size > mobileJSON.maxLength) throw new Error("Choose a TensorQR model JSON file under 64 KB.");
        const text = await selected.text();
        if (dialog.open && !picker.hidden) loadMobile(parseMobile(text));
      } catch (e) {
        showError(e.message);
      }
    };
    file.click();
  };
  form.oninput = event => {
    showError();
    if (event.target === mobileJSON && mobileJSON.value.trim()) {
      try {
        loadMobile(parseMobile(mobileJSON.value));
      } catch (e) {
        if (event.inputType === "insertFromPaste") showError(e.message);
      }
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    let model;
    try {
      const lower = includeMaybe.checked ? maybeThreshold.valueAsNumber : undefined;
      const names = labels.filter(input => !input.disabled).map(input => input.value.trim());
      if (kind === "mobile") {
        if (!mobileModel) return loadMobile(parseMobile(mobileJSON.value));
        const name = single.hidden ? modelName.value.trim() : target.value.trim();
        const fields = single.hidden ? { labels: names } : {
          labels: ["not " + name, name], threshold: threshold.valueAsNumber, maybeThreshold: lower
        };
        model = decodeModel(encodeModel({ ...mobileModel, ...fields, name }));
      } else {
        const trained = parseWeights(weights.value, weightCount[kind]);
        model = kind === "conv4"
          ? createFour(modelName.value.trim(), names, trained)
          : createTarget(target.value.trim(), threshold.valueAsNumber, trained, lower);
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
    drafts = {};
    mobileModel = kind = null;
    tinyKind = current.kind === "conv4" ? "conv4" : "conv9";
    selectKind(current.kind === "mobile" ? "mobile" : tinyKind);
    if (kind === "conv4") fillLabels(current);
    if (kind === "mobile") loadMobile(current);
  };
}
