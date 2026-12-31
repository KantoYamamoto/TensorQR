import { isSamplesPage } from "./view.js";
import "./offline.js";
import "./qr-format.js";
import { curry, hotdog, sushi, cat, mug, food, crack, bolt } from "./presets.js";
import { predict, defaultMaybeThreshold, modelSize, modelHash, encodeModel, decodeModel } from "./compact.js";
import { modelURL, modelFromText, renderQR } from "./qr.js";
import { pixels, loadImage, startCamera, stopCamera, scanQR, createLiveScanner } from "./media.js";
import { setupCreator } from "./creator.js";
import { fetchGallery, submissionURL, issuesURL } from "./gallery.js";

const $ = selector => document.querySelector(selector);
const all = selector => document.querySelectorAll(selector);
const text = (selector, value) => { $(selector).textContent = value; };
const builtins = [
  { model: curry, id: "curry", emoji: "🍛" },
  { model: hotdog, id: "hotdog", emoji: "🌭", photo: "hotdog" },
  { model: sushi, id: "sushi", emoji: "🍣", photo: "sushi" },
  { model: cat, id: "cat", emoji: "🐱", photo: "cat" },
  { model: mug, id: "mug", emoji: "☕", photo: "mug" },
  { model: food, id: "food", emoji: "🍽️", photo: "sample-03" },
  { model: crack, id: "crack", emoji: "🧱", photo: "crack-1",
    hint: "Fill the frame with concrete. This demo cannot assess structural safety." },
  { model: bolt, id: "bolt", emoji: "🔩", photo: "bolt-1",
    hint: "Center one fastener head from above. Verify the part before use." }
];
const photos = [
  ["sample-03", "Curry rice"], ["hotdog", "Hot dog"], ["sushi", "Sushi"], ["sample-07", "Beef bowl"],
  ["sample-13", "Cappuccino"], ["sample-10", "Ramen"], ["cat", "Tabby cat"], ["mug", "Fish-pattern mug"],
  ["sample-04", "Curry and rice"], ["sample-05c", "Curry with cabbage"], ["cat-ginger", "Ginger cat"], ["mug-red", "Red mug"],
  ["crack-1", "Cracked concrete"], ["plain-1", "Concrete without a visible crack"],
  ["bolt-1", "Hex bolt head"], ["other-1", "Other screw head"]
];
const storedKey = "TensorQR.saved.v2";
const maybe = $("#maybe");
const shareMaybe = $("#share-maybe");
const shareThreshold = $("#share-maybe-threshold");
let previewThreshold;
let saved = [];
try {
  const list = JSON.parse(localStorage.getItem(storedKey) || "[]");
  for (const code of list.slice(0, 30)) {
    try { saved.push(decodeModel(code)); } catch { /* Skip invalid entries independently. */ }
  }
} catch { /* The app also works without local storage. */ }

let current, latestRGB, latestResult, live, toastTimer;
// A different display option does not make a second copy of the same classifier.
const same = (a, b) => encodeModel({ ...a, maybeThreshold: undefined }) === encodeModel({ ...b, maybeThreshold: undefined });
const builtin = model => builtins.find(item => same(item.model, model));
const el = (tag, className, value) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value != null) node.textContent = value;
  return node;
};

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "assets/icons.svg#" + name);
  svg.append(use);
  return svg;
}

function message(selector, value = "") {
  text(selector, value);
  $(selector).hidden = !value;
}
function toast(value, success = false) {
  $("#toast").classList.toggle("success", success);
  const target = $("dialog[open]") || document.body;
  target.append($("#toast"));
  message("#toast", value);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => message("#toast"), 3000);
}

const more = $("#more");
const menuButton = $("#more-open");
function toggleMenu(open) {
  more.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
}
menuButton.onclick = () => toggleMenu(more.hidden);
document.addEventListener("click", event => {
  if (!more.hidden && !menuButton.contains(event.target)) toggleMenu(false);
});
document.addEventListener("focusin", event => {
  if (!more.contains(event.target) && event.target !== menuButton) toggleMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !more.hidden) {
    toggleMenu(false);
    menuButton.focus();
  }
});

function openDialog(dialog) {
  if (!more.hidden) {
    toggleMenu(false);
    menuButton.focus();
  }
  if (dialog === $("#creator") || dialog === $("#gallery") || dialog === $("#saved")) endLive();
  dialog.showModal();
  dialog.scrollTop = 0;
}
all(".close").forEach(button => button.onclick = () => button.closest("dialog").close());
$("#help-open").onclick = () => openDialog($("#help"));
$("#help").addEventListener("close", () => $("#help video").pause());
const prepareCreator = setupCreator($("#creator"), model => {
  activate(model, { save: true });
  const four = model.kind === "linear4";
  shareMaybe.checked = maybe.checked;
  shareThreshold.value = four ? "" : previewThreshold;
  $("#publish").open = false;
  updateQR("data");
  openDialog($("#sharing"));
});
$("#create-open").onclick = () => {
  prepareCreator(current);
  openDialog($("#creator"));
};

function storeSaved() {
  try {
    localStorage.setItem(storedKey, JSON.stringify(saved.map(encodeModel)));
  } catch {
    message("#error", "This browser couldn’t save the model. Keep a copy of the QR code or link.");
  }
}

function remember(model) {
  if (builtin(model)) return;
  const index = saved.findIndex(m => same(model, m));
  if (index >= 0) {
    if (saved[index].maybeThreshold !== model.maybeThreshold) {
      saved[index] = model;
      storeSaved();
    }
    return;
  }
  if (saved.length >= 30) {
    message("#error", "You have 30 saved models. Keep the link or remove a model to save this one.");
    return;
  }
  saved.unshift(model);
  storeSaved();
}

function displayName(model) {
  const versions = builtins.map(item => item.model).concat(saved.slice().reverse())
    .filter(item => item.name === model.name);
  const index = versions.findIndex(item => same(item, model));
  if (index < 0 && versions.length) return model.name + " (unsaved)";
  return versions.length > 1 ? model.name + " (" + (index + 1) + ")" : model.name;
}

function predictionLabels(model) {
  const [low, high] = model.labels;
  return model.maybeThreshold === undefined ? model.labels : [low, "maybe " + high, high];
}

function rowFor(model, details) {
  const row = el("button", "model-row");
  const info = builtin(model);
  const art = el("span", "model-art");
  art.setAttribute("aria-hidden", "true");
  art.append(info?.emoji ?? icon("Boxes"));
  const copy = el("span", "row-copy");
  copy.append(el("strong", "", details ? model.name : displayName(model)), el("small", "", details || predictionLabels(model).join(" / ")));
  const radio = el("span", "indicator");
  radio.append(icon("Check"));
  row.append(art, copy, radio);
  row.setAttribute("aria-pressed", same(current, model));
  row.onclick = () => {
    activate(model);
    $("#models").close();
  };
  return row;
}

function drawOptions() {
  const options = $("#options");
  const source = builtin(current);
  const rows = builtins.map(item => rowFor(item === source ? current : item.model));
  if (!source) rows.unshift(rowFor(current));
  options.replaceChildren(...rows);
  $("#remember").hidden = !!source || saved.some(m => same(m, current));
  $("#manage").hidden = !saved.length;
  const link = $("#attribution");
  const modelBytes = modelSize(current);
  link.replaceChildren((source ? "Model details" : "Model format") + "  ·  " + modelBytes + " B", icon("ExternalLink"));
  link.href = "playground.html#" + (source?.id || "format");
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  all(".current-name").forEach(n => n.textContent = displayName(current));
  $("title").textContent = current.name + (isSamplesPage ? " · Sample photos" : "") + " | TensorQR";
  $("#input-link").hash = modelHash(current);
  $("#model-open .model-art").replaceChildren(source?.emoji ?? icon("Boxes"));
  message("#model-hint", source?.hint);
}

function activate(model, { save = false, updateURL = true } = {}) {
  message("#error");
  current = model;
  const four = model.kind === "linear4";
  text("#prediction-title", four ? "Best of 4" : "Prediction");
  maybe.checked = model.maybeThreshold !== undefined;
  $("#maybe-option").hidden = four;
  if (!four) {
    previewThreshold = model.maybeThreshold ?? defaultMaybeThreshold(model.threshold);
    const hint = `Show maybe ${model.labels[1]} for scores above ${previewThreshold} up to ${model.threshold}.`;
    text("#maybe-description", hint);
    $("#maybe-option").title = hint;
  }
  if (save) remember(model);
  if (updateURL) history.replaceState(null, "", modelHash(model));
  drawOptions();
  if (latestRGB) classify(latestRGB);
}

function loadHash() {
  all("dialog[open]").forEach(dialog => dialog.close());
  try {
    const model = location.hash ? modelFromText(location.hash) : curry;
    // Opening an arbitrary link does not add a model to the saved collection.
    activate(model, { updateURL: false });
  } catch (error) {
    if (!current) activate(curry, { updateURL: false });
    message("#error", error.message + " The current model is still active.");
  }
}
window.addEventListener("hashchange", loadHash);
$("#model-open").onclick = () => openDialog($("#models"));

function drawPixels(rgb) {
  const ctx = $("#pixels").getContext("2d");
  const data = ctx.createImageData(32, 32);
  for (let i = 0; i < 1024; i++) {
    data.data[i * 4] = rgb[i * 3];
    data.data[i * 4 + 1] = rgb[i * 3 + 1];
    data.data[i * 4 + 2] = rgb[i * 3 + 2];
    data.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
}

function classify(rgb) {
  latestRGB = rgb;
  latestResult = predict(current, rgb);
  const { label, index, score } = latestResult;
  const target = $("#label");
  if (target.textContent !== label) target.textContent = label;
  target.dataset.outcome = current.kind === "linear4" ? "neutral"
    : index === null ? "maybe" : index === 1 ? "positive" : "negative";
  target.classList.toggle("long", [...label].length > 14);
  text("#score", score.toFixed(3));
  $("#score-open").disabled = false;
  drawPixels(rgb);
}

maybe.onchange = () => {
  current = { ...current, maybeThreshold: maybe.checked ? previewThreshold : undefined };
  history.replaceState(null, "", modelHash(current));
  drawOptions();
  if (latestRGB) classify(latestRGB);
};

$("#score-open").onclick = () => {
  if (!latestResult) return;
  const four = current.kind === "linear4";
  text("#score-result", four ? latestResult.label : latestResult.label + " · " + latestResult.score.toFixed(5));
  $("#score-result").dataset.outcome = $("#label").dataset.outcome;
  const scores = $("#class-scores");
  scores.hidden = !four;
  $("#sample-note").hidden = four;
  if (four) {
    scores.replaceChildren(...current.labels.map((label, i) => {
      const row = el("div", i === latestResult.index ? "winner" : "");
      row.append(el("dt", "", label), el("dd", "", latestResult.scores[i].toFixed(5)));
      return row;
    }));
    text("#how", "The model always picks the highest of four scores, even if none of the labels fit. The fourth score is fixed at zero. The scores show which label ranks highest.");
  } else {
    const [low, high] = current.labels;
    const rule = `Scores above ${current.threshold} give “${high}”. ` + (maybe.checked
      ? `Scores above ${current.maybeThreshold} up to and including ${current.threshold} give “maybe ${high}”. `
      : "") + `All other scores give “${low}”.`;
    text("#how", rule + " The colors show which label the model chose. They don’t tell you whether it was right.");
  }
  text("#sample-note", current.name + " · " + predictionLabels(current).join(" / "));
  openDialog($("#score-info"));
};

const source = $("#source");
let photoRequest = 0;

function badge(label = "") {
  message("#image-type", label);
  $("#image-type").dataset.live = String(label === "Live");
}

function emptyView(status = "Camera off", help = "Start the camera or open a photo.") {
  $("#empty").hidden = false;
  text("#camera-status", status);
  text("#camera-help", help);
}

function showStill(image, sample) {
  const rgb = pixels(image);
  $("#empty").hidden = true;
  source.replaceChildren(image);
  badge(sample ? "Sample" : "Photo");
  for (const b of all("#photos button")) b.setAttribute("aria-pressed", b.dataset.id === sample);
  classify(rgb);
}

function endLive() {
  if (!live) return;
  const job = live;
  live = null;
  clearTimeout(job.timer);
  job.scanner?.close();
  stopCamera(job.video);
  job.video.remove();
  $("#live").setAttribute("aria-pressed", "false");
  $("#live").replaceChildren(icon("Camera"), "Start camera");
  // A cancelled camera request can leave a user-selected photo in place.
  if (!source.childElementCount) {
    badge();
    emptyView();
    latestRGB = latestResult = null;
    $("#pixels").getContext("2d").clearRect(0, 0, 32, 32);
    $("#score-info").close();
    $("#score-open").disabled = true;
    text("#score", "—");
    text("#label", "—");
    $("#label").classList.remove("long");
    delete $("#label").dataset.outcome;
  }
}

function loadCode(value, save) {
  const model = modelFromText(value);
  if ($("#reader").open) $("#reader").close();
  activate(model, { save });
  toast("Model loaded · " + model.name, true);
}

// Only TensorQR data can switch a model. Ordinary QR links never navigate.
function isModelCode(value) {
  return value && /^(?:https?:\/\/[^#]*#|#?)TQV:/i.test(value.trim());
}

function busy() {
  return !!$("dialog[open]") || !$("#more").hidden;
}

async function beginLive() {
  if (live || isSamplesPage || document.hidden) return;
  photoRequest++;
  const job = live = { video: el("video") };
  $("#live").setAttribute("aria-pressed", "true");
  $("#live").replaceChildren(icon("CircleStop"), "Stop camera");
  if (!source.childElementCount) emptyView("Starting camera…", "Allow camera access to start classifying.");
  source.append(job.video);
  try {
    const stream = await startCamera(job.video, () => job === live);
    if (!stream || job !== live) return stopCamera(job.video);
    stream.getVideoTracks()[0].onended = () => { if (live === job) endLive(); };
    $("#empty").hidden = true;
    source.replaceChildren(job.video);
    badge("Live");

    // A code held in view mustn't undo a manual model switch or Maybe change.
    let lastCode, missed = 0;
    job.scanner = createLiveScanner(value => {
      if (job !== live || busy()) return;
      if (!isModelCode(value)) {
        if (++missed >= 3) lastCode = null;
        return;
      }
      missed = 0;
      if (value === lastCode) return;
      lastCode = value;
      try { loadCode(value, false); }
      catch { toast("Invalid TensorQR code. Your model hasn’t changed."); }
    });

    let nextScan = 0;
    function next() {
      if (job !== live) return;
      try {
        if (job.video.readyState >= 2) {
          classify(pixels(job.video));
          const now = performance.now();
          if (now >= nextScan && !busy()) {
            nextScan = now + 450;
            job.scanner.scan(job.video);
          }
        }
        job.timer = setTimeout(next, 150);
      } catch (error) {
        endLive();
        emptyView("Camera interrupted", error.message);
      }
    }
    next();
  } catch (error) {
    if (job !== live) return;
    endLive();
    if (source.childElementCount) toast(error.message);
    else emptyView("Camera unavailable", error.message);
  }
}

async function showPhoto(getImage, sample) {
  const request = ++photoRequest;
  try {
    const image = await getImage();
    if (request !== photoRequest) return;
    if (!sample) {
      const value = scanQR(image);
      if (isModelCode(value)) {
        loadCode(value, true);
        return;
      }
      image.alt = "Selected photo";
    }
    endLive();
    showStill(image, sample);
  } catch (error) {
    if (request === photoRequest) toast(error.message);
  }
}

$("#pick").onclick = () => $("#photo-file").click();
$("#photo-file").onchange = event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (file) showPhoto(() => loadImage(file));
};

const reader = $("#reader");
$("#read-open").onclick = () => {
  message("#scan-error");
  $("#code-input").value = "";
  openDialog(reader);
  $("#code-input").focus();
};
$("#paste").onsubmit = event => {
  event.preventDefault();
  try {
    loadCode($("#code-input").value, true);
  } catch (error) {
    message("#scan-error", error.message);
  }
};

loadHash();
if (isSamplesPage) {
  for (const [id, alt] of photos) {
    const img = new Image();
    img.alt = alt;
    img.src = "assets/" + id + ".jpg";
    const button = el("button");
    button.dataset.id = id;
    button.append(img);
    button.onclick = () => showPhoto(async () => {
      const display = img.cloneNode();
      await display.decode();
      return display;
    }, id);
    $("#photos").append(button);
  }
  const initialPhoto = builtin(current)?.photo ?? "sample-03";
  $('#photos [data-id="' + initialPhoto + '"]').click();
} else {
  emptyView();
  $("#live").onclick = () => live ? endLive() : beginLive();
  document.addEventListener("visibilitychange", () => { if (document.hidden) endLive(); });
  window.addEventListener("pagehide", () => endLive());
}

// All share actions use the configuration shown in the QR preview.
let share;
function updateQR(mode) {
  const web = mode === "web";
  const canIncludeMaybe = !$("#maybe-option").hidden;
  const includeMaybe = canIncludeMaybe && shareMaybe.checked;
  $("#share-maybe-option").hidden = !canIncludeMaybe;
  $("#share-threshold-field").hidden = !includeMaybe;
  shareThreshold.disabled = !includeMaybe;
  const model = current.kind === "linear4" ? current
    : { ...current, maybeThreshold: includeMaybe ? shareThreshold.valueAsNumber : undefined };
  $("#submit-link").href = "#";
  for (const button of all("[data-mode]")) button.setAttribute("aria-pressed", button.dataset.mode === mode);
  $("#share-native").hidden = !web || !navigator.share;
  text("#sharing .copy span", web ? "Copy link" : "Copy data");
  // While editing a number, never leave an outdated QR or link available.
  let payload, version;
  text("#share-labels", current.kind === "linear4" ? current.labels.join(" / ") : "Threshold " + current.threshold);
  try {
    const value = web ? modelURL(model) : encodeModel(model);
    version = renderQR($("#large-qr"), value);
    payload = value;
    if (includeMaybe) {
      const low = Math.round(model.maybeThreshold * 64) / 64;
      text("#share-labels", "Threshold " + current.threshold + " · Maybe above " + low);
    }
    message("#share-error");
  } catch (error) {
    message("#share-error", error.message);
  }
  shareThreshold.setAttribute("aria-invalid", String(!payload));
  $("#download").disabled = $(".copy").disabled = $("#share-native").disabled = !payload;
  $("#publish").hidden = !web || !payload;
  $("#large-qr").hidden = !payload;
  $("#qr-note").hidden = !payload;
  if (!payload) {
    share = null;
    return;
  }
  share = { mode, model, payload };
  const note = web ? "Open with your phone’s camera" : "Scan offline in TensorQR";
  const size = web ? payload.length + " B link" : modelSize(model) + " B model";
  text("#qr-note", note + " · V" + version + "-M · " + size);
}

all("[data-mode]").forEach(button => button.onclick = () => updateQR(button.dataset.mode));
shareMaybe.onchange = shareThreshold.oninput = () => {
  updateQR($('#qr-choice [aria-pressed="true"]').dataset.mode);
};
$("#download").onclick = () => {
  const save = document.createElement("a");
  const format = share.mode === "data" ? "-data" : "";
  const suffix = format + (share.model.maybeThreshold !== undefined ? "-Maybe" : "");
  save.download = "TensorQR-" + current.name.replace(/[\\/:*?"<>|]/g, "_") + suffix + ".png";
  save.href = $("#large-qr").toDataURL("image/png");
  save.click();
};
$(".copy").onclick = async () => {
  const { mode, payload } = share;
  try {
    await navigator.clipboard.writeText(payload);
    toast(mode === "web" ? "Link copied" : "Data copied");
  } catch {
    window.prompt("Select and copy", payload);
  }
};
$("#share-native").onclick = async () => {
  try { await navigator.share({ title: current.name + " | TensorQR", url: share.payload }); }
  catch (error) { if (error.name !== "AbortError") toast("Couldn’t share. Try copying the link."); }
};
$("#submit-link").onclick = event => {
  try { event.currentTarget.href = submissionURL(share.model); }
  catch (error) {
    event.preventDefault();
    toast(error.message);
  }
};

function drawSaved() {
  const list = $("#saved-list");
  list.replaceChildren();
  for (const model of saved) {
    const item = el("div", "saved-item");
    const row = rowFor(model);
    row.onclick = () => { activate(model); $("#saved").close(); };
    const del = el("button", "icon-btn");
    del.append(icon("Trash2"));
    del.setAttribute("aria-label", "Remove " + displayName(model));
    del.onclick = () => {
      if (!confirm("Remove “" + displayName(model) + "” from saved models?")) return;
      saved = saved.filter(m => m !== model);
      storeSaved();
      if (same(current, model)) activate(curry);
      else drawOptions();
      if (saved.length) drawSaved();
      else $("#saved").close();
    };
    item.append(row, del);
    list.append(item);
  }
}
$("#remember").onclick = () => {
  $("#models").close();
  remember(current);
  drawOptions();
  if ($("#error").hidden) toast("Model saved in this browser");
};
$("#manage").onclick = () => { $("#models").close(); drawSaved(); openDialog($("#saved")); };

$("#issues-link").href = issuesURL;
$("#gallery-open").onclick = async () => {
  $("#models").close();
  const list = $("#gallery-list");
  list.textContent = "Loading models…";
  openDialog($("#gallery"));
  try {
    const items = await fetchGallery();
    list.textContent = items.length ? "" : "No models yet. To add yours, choose Create QR → Web link → Publish to gallery.";
    for (const {model, author, issueURL} of items) {
      const item = el("div", "gallery-item");
      const row = rowFor(model, "@" + author + " · " + predictionLabels(model).join(" / "));
      row.onclick = () => { activate(model, {save:true}); $("#gallery").close(); };
      const link = el("a", "", "Post");
      link.href = issueURL;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      item.append(row, link);
      list.append(item);
    }
  } catch (error) { list.textContent = error.message; }
};
