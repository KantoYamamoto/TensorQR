import { loadImage, pixels } from "./media.js";
import { encodeModel, packConv, trainPalette } from "./model.js";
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
    throw new Error("重みは印字可能なASCII 225文字か、数値450個のJSON配列で入力してください。");
  }
  return packConv(name, labels, values, cutoff);
}

function thumbnail(image) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 88;
  const w = image.naturalWidth, h = image.naturalHeight;
  const side = Math.min(w, h);
  canvas.getContext("2d").drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 88, 88);
  return canvas;
}

export function setupCreator(dialog, onCreated) {
  dialog.setAttribute("aria-labelledby", "creator-title");
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="creator-title">分類器を作る</h2>
      <button type="button" class="icon-btn" aria-label="閉じる" data-close>
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg>
      </button>
    </div>
    <form class="dialog-body" autocomplete="off">
      <div class="creator-tabs" role="tablist" aria-label="作り方">
        <button type="button" id="by-photo" role="tab" aria-controls="photo-panel" aria-selected="true" autofocus>
          <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Image"/></svg>写真から
        </button>
        <button type="button" id="by-weight" role="tab" aria-controls="weight-panel" aria-selected="false" tabindex="-1">
          <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Boxes"/></svg>重みから
        </button>
      </div>
      <fieldset id="photo-panel" role="tabpanel" aria-labelledby="by-photo">
        <p class="hint">見本と色の分布が近いラベルを選びます。ラベルごとに見本の写真を1〜5枚選んでください。</p>
        <label>分類器名<input name="paletteName" placeholder="例　葉の色" required></label>
        <div>
          <div class="creator-caption">ラベルと見本 <span class="hint">2〜6種類</span></div>
          <div class="creator-rows"></div>
          <button type="button" class="creator-link" data-add>
            <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Plus"/></svg>ラベルを追加
          </button>
        </div>
      </fieldset>
      <fieldset id="weight-panel" role="tabpanel" aria-labelledby="by-weight" hidden disabled>
        <div class="creator-caption">
          <span>5層の畳み込み（conv9）</span>
          <button type="button" class="creator-link" data-example>カレーの例を入力</button>
        </div>
        <div class="creator-pair">
          <label>分類器名<input name="convName" placeholder="例　カレー判定" required></label>
          <label>しきい値<input name="threshold" required type="number" step="any" min="-1" value="0.1"></label>
        </div>
        <div class="creator-pair">
          <label>しきい値以下のラベル<input name="low" placeholder="例　カレー以外" required></label>
          <label>超えたときのラベル<input name="high" placeholder="例　カレー" required></label>
        </div>
        <label>重み
          <textarea name="weights" required rows="5" aria-describedby="weights-help" spellcheck="false"
            autocapitalize="off" autocorrect="off" placeholder="[-0.5, 0.125, 0, …]"></textarea>
          <span class="hint" id="weights-help">−0.5〜0.5を1/8刻みで表す数値450個のJSON配列、または圧縮済みのASCII 225文字を貼り付けます。</span>
        </label>
      </fieldset>
      <p class="error" role="alert" hidden></p>
      <button class="btn primary" type="submit">
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#QrCode"/></svg>QRコードを作る
      </button>
    </form>
    <template>
      <div class="creator-row">
        <div class="creator-fields">
          <input class="creator-label" required>
          <input type="file" accept="image/*" multiple hidden>
          <button type="button" class="btn secondary" data-pick>
            <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ImagePlus"/></svg>写真
            <span class="hint" aria-live="polite">0/5</span>
          </button>
          <button type="button" class="icon-btn" data-remove hidden>
            <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Trash2"/></svg>
          </button>
        </div>
        <div class="creator-thumbs"></div>
      </div>
    </template>`;

  const form = dialog.querySelector("form");
  const tabs = [...form.querySelectorAll('[role="tab"]')];
  const panels = [...form.querySelectorAll("fieldset")];
  const rows = form.querySelector(".creator-rows");
  const add = form.querySelector("[data-add]");
  const submit = form.querySelector('[type="submit"]');
  const error = form.querySelector(".error");
  const samples = new WeakMap();

  function showError(message = "") {
    error.textContent = message;
    error.hidden = !message;
    if (message) error.scrollIntoView({ block: "nearest" });
  }

  function switchTo(index) {
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = panels[i].disabled = i !== index;
    });
    showError();
    refresh();
  }

  function refresh() {
    submit.disabled = !panels[0].hidden && !!rows.querySelector('[aria-busy="true"]');
    add.hidden = rows.childElementCount === 6;
    [...rows.children].forEach((row, i) => {
      const title = "ラベル" + (i + 1);
      const input = row.querySelector(".creator-label");
      input.setAttribute("aria-label", title);
      input.placeholder = ["例　緑の葉", "例　赤い葉"][i] || title;
      const remove = row.querySelector("[data-remove]");
      remove.hidden = rows.childElementCount <= 2;
      remove.setAttribute("aria-label", title + "を削除");
      const pick = row.querySelector("[data-pick]");
      const count = samples.get(row).length;
      const busy = row.getAttribute("aria-busy") === "true";
      pick.disabled = count >= 5 || busy;
      pick.setAttribute("aria-label", title + "の写真を選ぶ");
      pick.querySelector("span").textContent = busy ? "読込中" : count + "/5";
      row.querySelectorAll(".creator-thumbs button").forEach((button, j) => {
        button.setAttribute("aria-label", title + "の写真" + (j + 1) + "を削除");
      });
    });
  }

  function addRow() {
    const row = dialog.querySelector("template").content.firstElementChild.cloneNode(true);
    const fileInput = row.querySelector('[type="file"]');
    const pick = row.querySelector("[data-pick]");
    const thumbs = row.querySelector(".creator-thumbs");
    const images = [];
    samples.set(row, images);
    rows.append(row);
    row.querySelector("[data-remove]").onclick = () => {
      row.remove();
      showError();
      refresh();
      add.focus();
    };
    pick.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const files = [...fileInput.files];
      fileInput.value = "";
      if (images.length + files.length > 5) {
        showError("このラベルにはあと" + (5 - images.length) + "枚まで追加できます。");
        return;
      }
      showError();
      row.setAttribute("aria-busy", "true");
      refresh();
      try {
        for (const file of files) {
          const image = await loadImage(file);
          if (!rows.contains(row)) return;
          const rgb = pixels(image);
          const button = document.createElement("button");
          button.type = "button";
          button.innerHTML = '<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg>';
          button.prepend(thumbnail(image));
          button.onclick = () => {
            images.splice(images.indexOf(rgb), 1);
            button.remove();
            showError();
            refresh();
            pick.focus();
          };
          images.push(rgb);
          thumbs.append(button);
        }
      } catch (e) {
        if (rows.contains(row) && !panels[0].hidden) showError(e.message);
      } finally {
        row.removeAttribute("aria-busy");
        refresh();
      }
    };
    refresh();
    return row;
  }

  tabs.forEach((tab, i) => {
    tab.onclick = () => switchTo(i);
    tab.onkeydown = event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - i;
      switchTo(next);
      tabs[next].focus();
    };
  });
  add.onclick = () => {
    showError();
    addRow().querySelector("input").focus();
  };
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
    if (submit.disabled) return;
    let model;
    try {
      if (panels[0].hidden) {
        model = convModel(form);
      } else {
        const labels = [...rows.querySelectorAll(".creator-label")].map(input => input.value.trim());
        const groups = [...rows.children].map(row => samples.get(row));
        model = trainPalette(form.elements.paletteName.value.trim(), labels, groups);
      }
    } catch (e) {
      showError(e.message);
      return;
    }
    dialog.close();
    onCreated(model);
  };

  function reset() {
    form.reset();
    rows.replaceChildren();
    addRow();
    addRow();
    switchTo(0);
  }

  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.addEventListener("close", reset);
  reset();
}
