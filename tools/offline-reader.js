import { modelFromText, predict } from "../docs/compact.js";
import { createLiveScanner, loadImage, pixels, scanQR, startCamera, stopCamera } from "../docs/media.js";

const modelCode = /(?:^|#)TQV:/;
const $ = selector => document.querySelector(selector);
const source = $("#source"), camera = $("#live"), label = $("#label"), error = $("#error");
let model, live, selection = 0;

function classify() {
  const image = source.firstElementChild;
  if (!model || !image || image.readyState < 2) {
    label.textContent = "—";
    $("#score").textContent = model ? "Point the camera at an object or open a photo."
      : image ? "Load a TensorQR model to classify this photo." : "Load a model, then point the camera at an object or open a photo.";
    return;
  }
  const result = predict(model, pixels(image));
  if (label.textContent !== result.label) label.textContent = result.label;
  label.dataset.outcome = model.kind === "linear4" ? "neutral"
    : result.index === null ? "maybe" : result.index ? "positive" : "negative";
  $("#score").textContent = "Score " + result.score.toFixed(3);
}

function loadModel(text) {
  model = modelFromText(text);
  source.dataset.hint = "Start the camera or open a photo";
  $("#model-name").textContent = model.name;
  $("#reader").open = false;
  $("#code-input").value = error.textContent = "";
  classify();
}

$("#paste").onsubmit = event => {
  event.preventDefault();
  try { loadModel($("#code-input").value); }
  catch (e) { error.textContent = e.message; }
};

$("#pick").onclick = () => $("#photo-file").click();
$("#photo-file").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const request = ++selection;
  try {
    const image = await loadImage(file);
    if (request !== selection) return;
    const code = scanQR(image);
    if (code && modelCode.test(code)) return loadModel(code);
    stop();
    error.textContent = "";
    image.alt = "Selected photo";
    source.replaceChildren(image);
    classify();
  } catch (e) { error.textContent = e.message; }
};

function stop() {
  if (!live) return;
  const { video, timer, scanner } = live;
  live = null;
  clearInterval(timer);
  scanner?.close();
  stopCamera(video);
  video.remove();
  camera.setAttribute("aria-pressed", "false");
  camera.textContent = "Start camera";
  classify();
}

camera.onclick = async () => {
  if (live) return stop();
  selection++;
  error.textContent = "";
  camera.setAttribute("aria-pressed", "true");
  camera.textContent = "Stop camera";
  const video = document.createElement("video");
  const job = live = { video };
  try {
    const stream = await startCamera(video, () => live === job);
    if (!stream || live !== job) return stopCamera(video);
    stream.getVideoTracks()[0].onended = () => { if (live === job) stop(); };
    source.replaceChildren(video);
    let lastCode, tick = 0;
    job.scanner = createLiveScanner(code => {
      if (code === lastCode) return;
      lastCode = code;
      if (!code || !modelCode.test(code)) return;
      try { loadModel(code); }
      catch (e) { error.textContent = e.message; }
    }, false);
    job.timer = setInterval(() => {
      try {
        if (tick++ % 3 === 0) job.scanner.scan(video);
        if (model) classify();
      } catch (e) { stop(); error.textContent = e.message; }
    }, 160);
  } catch (e) {
    if (live !== job) return;
    stop();
    error.textContent = e.message;
  }
};
window.addEventListener("pagehide", stop);
document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
