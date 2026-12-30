import { curry, hotdog, dishes } from "./samples.js";
import { predict, encodeModel, decodeModel } from "./model.js";
import { modelURL, modelFromText, renderQR } from "./qr.js";
import { pixels, loadImage, startCamera, stopCamera, scanQR } from "./media.js";
import { setupCreator } from "./creator.js";
import { fetchGallery, submissionURL, issuesURL } from "./gallery.js";

const $ = selector => document.querySelector(selector);
const all = selector => document.querySelectorAll(selector);
const text = (selector, value) => { $(selector).textContent = value; };
const builtins = [
  { model: curry, id: "curry", credit: "mattn / tiny-curry" },
  { model: hotdog, id: "hotdog", credit: "Based on Divam Gupta’s model" },
  { model: dishes, id: "dishes", credit: "TensorQR color matching" }
];
const photos = [
  ["sample-03", "Curry rice"], ["hotdog", "Hot dog"], ["sample-07", "Beef bowl"],
  ["sample-13", "Cappuccino"], ["sample-10", "Ramen"], ["sample-04", "Curry and rice"],
  ["sample-05c", "Curry with cabbage"]
];
const storedKey = "TensorQR.saved.v1";
let saved = [];
try {
  const list = JSON.parse(localStorage.getItem(storedKey) || "[]");
  for (const code of list.slice(0, 30)) {
    try { saved.push(decodeModel(code)); } catch { /* Skip invalid entries independently. */ }
  }
} catch { /* The app also works without local storage. */ }

let current, currentCode, latestRGB, live, scanner, lastStill, toastTimer;
const same = (a, b) => encodeModel(a) === encodeModel(b);
const builtin = model => builtins.find(item => same(item.model, model));
const el = (tag, className, value) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value != null) node.textContent = value;
  return node;
};

function icon(name, file = "icons") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  if (file === "icons") svg.classList.add("icon");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "assets/" + file + ".svg#" + name);
  svg.append(use);
  return svg;
}

function message(selector, value = "") {
  text(selector, value);
  $(selector).hidden = !value;
}
function toast(value) {
  const target = $("dialog[open]") || document.body;
  target.append($("#toast"));
  message("#toast", value);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => message("#toast"), 3000);
}

function openDialog(dialog) {
  if (dialog !== $("#models")) endLive();
  dialog.showModal();
  dialog.scrollTop = 0;
}
all(".close").forEach(button => button.onclick = () => button.closest("dialog").close());
$("#help-open").onclick = () => openDialog($("#help"));
$("#create-open").onclick = () => openDialog($("#creator"));
setupCreator($("#creator"), model => {
  activate(model, { save: true });
  showShare();
});

function storeSaved() {
  try {
    localStorage.setItem(storedKey, JSON.stringify(saved.map(encodeModel)));
  } catch {
    message("#error", "This browser couldn’t save the model. Keep a copy of the QR code or link.");
  }
}

function remember(model) {
  if (builtin(model) || saved.some(m => same(model, m))) return;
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

function rowFor(model, details) {
  const row = el("button", "model-row");
  const info = builtin(model);
  const art = el("span", "model-art");
  art.append(info ? icon(info.id, "food") : icon("Boxes"));
  const copy = el("span", "row-copy");
  copy.append(el("strong", "", details ? model.name : displayName(model)), el("small", "", details || model.labels.join(" / ")));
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
  const rows = builtins.map(({model}) => rowFor(model));
  if (!source) rows.unshift(rowFor(current));
  options.replaceChildren(...rows);
  $("#remember").hidden = !!source || saved.some(m => same(m, current));
  $("#manage").hidden = !saved.length;
  const link = $("#attribution");
  const weightSize = current.kind === "conv9" ? 225 : current.labels.length * 64;
  link.replaceChildren((source?.credit || "Model format") + "  ·  " + weightSize + " B", icon("ExternalLink"));
  link.href = "credits.html#" + (source?.id || "format");
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  all(".current-name").forEach(n => n.textContent = displayName(current));
  $("title").textContent = current.name + " | TensorQR";
  $("#model-open .model-art").replaceChildren(source ? icon(source.id, "food") : icon("Boxes"));
}

function activate(model, { save = false, updateURL = true } = {}) {
  message("#error");
  currentCode = encodeModel(model);
  current = model;
  if (save) remember(model);
  if (updateURL) history.replaceState(null, "", modelURL(model));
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
  const result = predict(current, rgb);
  if ($("#label").textContent !== result.label) text("#label", result.label);
  $("#label").classList.toggle("long", [...result.label].length > 14);
  text("#score", result.score.toFixed(3));
  if (!$("#pixels").hidden) drawPixels(rgb);
}
$("#toggle-pixels").onclick = () => {
  const on = $("#pixels").hidden;
  $("#pixels").hidden = !on;
  $("#toggle-pixels").setAttribute("aria-pressed", on);
  text("#toggle-pixels span", on ? "Original" : "32 × 32");
  if (on && latestRGB) drawPixels(latestRGB);
};
$("#score-open").onclick = () => {
  if (!latestRGB) return;
  const { label, score } = predict(current, latestRGB);
  text("#score-result", label + " · " + score.toFixed(5));
  const [low, high] = current.labels;
  text("#how", current.kind === "conv9"
    ? "Scores above " + current.threshold + " give “" + high + "”. All other scores give “" + low + "”. Scores range from −1 to 1 and don’t measure probability."
    : "The closest color match wins. A score near 1 means the colors are similar. This model ignores shapes.");
  text("#sample-note", current.name + " · " + current.labels.join(" / "));
  openDialog($("#score-info"));
};

// Live classification and QR scanning own different video elements. A late
// permission response can never reattach a previously dismissed stream.
function endLive() {
  if (!live) return;
  clearTimeout(live.timer);
  stopCamera(live.video);
  live = null;
  $("#live").setAttribute("aria-pressed", "false");
  $("#live").replaceChildren(icon("Camera"), el("span", "", "Use camera"));
  $("#image-type").hidden = true;
  if (lastStill) displayStill(lastStill);
}

function displayStill(still) {
  lastStill = still;
  $("#source").replaceChildren(still.image);
  for (const b of all("#photos button")) b.setAttribute("aria-pressed", b.dataset.id === still.sample);
  classify(still.rgb);
}
let loadID = 0;
async function showPhoto(getImage, sample) {
  const id = ++loadID;
  endLive();
  try {
    const image = await getImage();
    if (id !== loadID) return;
    if (!image.alt && !sample) image.alt = "Selected photo";
    displayStill({ image, sample, rgb: pixels(image) });
  } catch (error) {
    if (id === loadID) toast(error.message);
  }
}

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
$("#pick").onclick = () => { endLive(); $("#photo-file").click(); };
$("#photo-file").onchange = event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (file) showPhoto(() => loadImage(file));
};
$("#live").onclick = async () => {
  if (live) return endLive();
  loadID++;
  message("#error");
  const job = live = { video: el("video") };
  $("#live").setAttribute("aria-pressed", "true");
  $("#live").replaceChildren(icon("CircleStop"), el("span", "", "Stop camera"));
  $("#image-type").hidden = false;
  text("#image-type", "Starting…");
  try {
    const stream = await startCamera(job.video, () => live === job);
    if (!stream || job !== live) return stopCamera(job.video);
    stream.getVideoTracks()[0].onended = endLive;
    $("#source").replaceChildren(job.video);
    text("#image-type", "Live");
    all("#photos button").forEach(button => button.setAttribute("aria-pressed", false));
    function next() {
      if (job !== live) return;
      try {
        if (job.video.readyState >= 2) classify(pixels(job.video));
        job.timer = setTimeout(next, 160);
      } catch (error) {
        endLive();
        message("#error", error.message);
      }
    }
    next();
  } catch (error) {
    if (job === live) {
      endLive();
      message("#error", error.message);
    }
  }
};

const reader = $("#reader");
function stopScanning() {
  if (!scanner) return;
  clearTimeout(scanner.timer);
  stopCamera(scanner.video);
  scanner = null;
  $("#scan-view").replaceChildren();
  $("#scan-view").hidden = true;
  $("#scan-start").replaceChildren(icon("ScanLine"), "Use camera");
}

function stopAll() {
  endLive();
  stopScanning();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) stopAll(); });
window.addEventListener("pagehide", stopAll);
let qrLoadID = 0;
reader.addEventListener("close", () => {
  stopScanning();
  qrLoadID++;
  $("#code-input").value = "";
  $("#paste").open = false;
});
$("#read-open").onclick = () => {
  message("#scan-error");
  openDialog(reader);
};
function acceptQR(value) {
  stopScanning();
  try {
    const model = modelFromText(value);
    activate(model, {save:true});
    reader.close();
    toast("Loaded " + model.name);
  } catch (error) {
    message("#scan-error", error.message);
  }
}
$("#paste-load").onclick = () => acceptQR($("#code-input").value);
$("#scan-start").onclick = async () => {
  if (scanner) return stopScanning();
  qrLoadID++;
  const job = scanner = { video: el("video") };
  message("#scan-error");
  $("#scan-view").replaceChildren(job.video);
  $("#scan-view").hidden = false;
  $("#scan-start").replaceChildren(icon("CircleStop"), "Stop camera");
  function failed(error) {
    if (scanner !== job) return;
    stopScanning();
    message("#scan-error", error.message);
  }
  try {
    const stream = await startCamera(job.video, () => scanner === job);
    if (!stream || job !== scanner) return stopCamera(job.video);
    stream.getVideoTracks()[0].onended = stopScanning;
    function readFrame() {
      if (job !== scanner) return;
      try {
        const value = scanQR(job.video);
        if (value) acceptQR(value);
        else job.timer = setTimeout(readFrame, 260);
      } catch (error) { failed(error); }
    }
    readFrame();
  } catch (error) { failed(error); }
};
$("#scan-pick").onclick = () => { stopScanning(); $("#qr-file").click(); };
$("#qr-file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const id = ++qrLoadID;
  try {
    const image = await loadImage(file);
    if (id !== qrLoadID) return;
    const value = scanQR(image);
    if (!value) throw new Error("No QR code found. Choose a clear image that includes the full code and its border.");
    acceptQR(value);
  } catch (error) {
    if (id === qrLoadID) message("#scan-error", error.message);
  }
};

loadHash();
const initialPhoto = same(current, hotdog) ? "hotdog" : "sample-03";
$('#photos [data-id="' + initialPhoto + '"]').click();

function updateQR(mode) {
  const web = mode === "web";
  const payload = web ? modelURL(current) : currentCode;
  for (const button of all("[data-mode]")) button.setAttribute("aria-pressed", button.dataset.mode === mode);
  renderQR($("#large-qr"), payload);
  text("#qr-note", (web ? "Scan with your phone’s camera" : "Scan in the TensorQR app") + " · " + payload.length + " bytes");
  text("#sharing .copy span", web ? "Copy link" : "Copy data");
  $("#share-native").hidden = !web || !navigator.share;
  $("#publish").hidden = !web;
}

function showShare(expand = false) {
  text("#share-labels", current.labels.join(" / "));
  $("#submit-link").href = "#";
  $("#publish").open = expand;
  updateQR("web");
  openDialog($("#sharing"));
  if (expand) $("#publish").scrollIntoView({ block: "nearest" });
}

all("[data-mode]").forEach(button => button.onclick = () => updateQR(button.dataset.mode));
$("#share-open").onclick = () => showShare();
const rawMode = () => $('#qr-choice [aria-pressed="true"]').dataset.mode === "raw";
$("#download").onclick = () => {
  const save = document.createElement("a");
  save.download = "TensorQR-" + current.name.replace(/[\\/:*?"<>|]/g, "_") + (rawMode() ? "-iOS" : "") + ".png";
  save.href = $("#large-qr").toDataURL("image/png");
  save.click();
};
$(".copy").onclick = async () => {
  const raw = rawMode();
  const value = raw ? currentCode : modelURL(current);
  try {
    await navigator.clipboard.writeText(value);
    toast(raw ? "Data copied" : "Link copied");
  } catch {
    window.prompt("Select and copy", value);
  }
};
$("#share-native").onclick = async () => {
  try { await navigator.share({ title: current.name + " | TensorQR", url: modelURL(current) }); }
  catch (error) { if (error.name !== "AbortError") toast("Couldn’t share. Try copying the link."); }
};
$("#submit-link").onclick = event => {
  try { event.currentTarget.href = submissionURL(current); }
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
$("#publish-current").onclick = () => { $("#gallery").close(); showShare(true); };
$("#gallery-open").onclick = async () => {
  $("#models").close();
  const list = $("#gallery-list");
  list.textContent = "Loading models…";
  openDialog($("#gallery"));
  try {
    const items = await fetchGallery();
    list.textContent = items.length ? "" : "No models yet. You can publish yours here.";
    for (const {model, author, issueURL} of items) {
      const item = el("div", "gallery-item");
      const row = rowFor(model, "@" + author + " · " + model.labels.join(" / "));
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

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    console.info("Offline storage is unavailable.");
  });
}
