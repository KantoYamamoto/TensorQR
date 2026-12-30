import "../offline.js";
import {encodeBase44} from "../base44.js";
import {makeImage} from "../research/qr/image.js";
import {createLiveByteScanner, loadImage, pixels, scanQRBytes, startCamera, stopCamera} from "../media.js";

const $ = selector => document.querySelector(selector);
const bytes = n => n.toLocaleString("en-US") + " B";
const labels = ["Curry", "Beef bowl", "Cappuccino", "Ramen"];
const formats = {
  current: ["F5 · Web", "The main app’s classifier. Its compact weights take more code to unpack."],
  unary: ["U · Unary", "Short codes for common weights keep the QR at V5 and save 303 B of inference code over F5."],
  packed: ["P3 · Fixed", "Three bits per weight make decoding simpler. The model needs a V6 code."],
  folded: ["B8 · Folded", "Precomputing the color and crop transforms saves code and stack space at the cost of a larger QR."],
  tiny: ["I · Integer", "Nine features and integer arithmetic give the smallest footprint, with lower accuracy."]
};

let models, active, photo, live, request = 0;

async function fetchAsset(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error("Couldn’t load " + path);
  return response;
}

// Only instantiate packaged modules. A scanned QR is matched against the five
// payloads below and can never provide executable code or a URL.
async function prepare(row) {
  const {id, version, matrix} = row;
  if (!Object.hasOwn(formats, id)) throw new Error("Unknown format.");
  const [name, explanation] = formats[id];
  const data = Uint8Array.from(atob(row.model), c => c.charCodeAt(0));
  const alpha = id === "current";
  const payload = alpha ? new TextEncoder().encode("TQV:" + encodeBase44(data)) : data;
  const qr = makeImage(payload, version, alpha);
  const wasm = await fetchAsset(id + ".wasm");
  const {instance} = await WebAssembly.instantiate(await wasm.arrayBuffer());
  const {memory, __heap_base, tq_predict} = instance.exports;
  const ram = new Uint8Array(memory.buffer);
  const address = __heap_base.value;
  const input = address + data.length;
  ram.set(data, address);
  function predict(rgb) {
    ram.set(rgb, input);
    return labels[tq_predict(address, data.length, input)] ?? "—";
  }

  const hits = matrix.reduce((sum, line, i) => sum + line[i], 0);
  const count = matrix.flat().reduce((sum, n) => sum + n, 0);
  const accuracy = (100 * hits / count).toFixed(1) + "%";
  const button = $("#bar").content.firstElementChild.cloneNode(true);
  button.dataset.model = id;
  button.querySelector(".format").textContent = name;
  button.querySelector(".version").textContent = "V" + version + "-M";
  button.querySelector(".code").textContent = bytes(row.code);
  button.querySelector(".model").textContent = bytes(data.length);
  button.querySelector(".stack-size").textContent = bytes(row.stack);
  button.querySelector(".accuracy").textContent = accuracy;
  return {...row, name, explanation, data, qr, predict, hits, count, accuracy, button};
}

function updateChart() {
  const n = Number($("#copies").value);
  const total = row => row.code + n * row.data.length;
  const max = Math.max(...models.map(total));
  for (const row of models) {
    const {button, code, data, stack, version, name, accuracy} = row;
    const [program, weights] = button.querySelectorAll("i");
    program.style.width = 100 * code / max + "%";
    weights.style.width = 100 * data.length * n / max + "%";
    button.querySelector(".total").textContent = bytes(total(row));
    button.setAttribute("aria-pressed", row === active);
    button.setAttribute("aria-label", [name, "V" + version + "-M", bytes(total(row)) + " Flash",
      bytes(code) + " inference code", bytes(data.length) + " per model", bytes(stack) + " stack",
      accuracy + " accuracy"].join(", "));
  }
  const {code, data, stack, hits, count} = active;
  const formula = document.createElement("span");
  const result = document.createElement("strong");
  result.textContent = bytes(total(active)) + " Flash";
  formula.append(bytes(code) + " + " + n + " × " + bytes(data.length) + " = ", result);
  const ram = document.createElement("span");
  ram.textContent = bytes(32 * 32 * 3 + stack) + " RAM with image";
  const score = document.createElement("span");
  score.textContent = hits + "/" + count + " correct";
  $("#stats").replaceChildren(formula, ram, score);
}

function classify(image) {
  const label = active.predict(pixels(image));
  if ($("#pick").textContent !== label) $("#pick").textContent = label;
}

function select(row) {
  active = row;
  $("#msg").textContent = "";
  updateChart();
  $("#prediction").textContent = row.name + " prediction";
  $("#format").textContent = row.name;
  $("#size").textContent = "V" + row.version + "-M · " + bytes(row.data.length) + " model";
  $("#explain").textContent = row.explanation;
  $("#qr").src = $("#enlarged img").src = row.qr.src;
  const filename = "tensorqr-food-" + row.id;
  $("#download").href = row.qr.src;
  $("#download").download = filename + ".png";
  $("#raw").href = "data:application/octet-stream;base64," + row.model;
  $("#raw").download = filename + ".bin";
  if (live?.video.readyState >= 2) classify(live.video);
  else if (photo) classify(photo);
}

function recognize(payload) {
  return payload && models.find(({qr}) =>
    payload.length === qr.bytes.length && payload.every((b, i) => b === qr.bytes[i]));
}

function showPhoto(image) {
  classify(image);
  photo = image;
  $("#view").replaceChildren(photo);
  for (const button of $("#sample").children) {
    button.setAttribute("aria-pressed", button.firstChild.src === image.src);
  }
}

function cameraState(enabled) {
  $("#camera").setAttribute("aria-pressed", enabled);
  $("#camera span").textContent = enabled ? "Stop camera" : "Start camera";
  $("#camera use").setAttribute("href", "assets/icons.svg#" + (enabled ? "CircleStop" : "Camera"));
}

function endLive() {
  if (!live) return;
  clearTimeout(live.timer);
  live.scanner?.close();
  stopCamera(live.video);
  live = null;
  cameraState(false);
  if (photo) showPhoto(photo);
  else $("#view").replaceChildren();
}

async function toggleCamera() {
  if (live) return endLive();
  request++;
  $("#msg").textContent = "";
  cameraState(true);
  const job = live = {video: document.createElement("video")};
  const {video} = job;
  try {
    const stream = await startCamera(video, () => live === job);
    if (!stream || job !== live) return stopCamera(video);
    stream.getVideoTracks()[0].onended = () => { if (live === job) endLive(); };
    $("#view").replaceChildren(video);
    for (const button of $("#sample").children) button.setAttribute("aria-pressed", false);
    let last, misses = 0, nextScan = 0;
    job.scanner = createLiveByteScanner(payload => {
      if (job !== live) return;
      const row = recognize(payload);
      if (!row) {
        if (++misses >= 3) last = null;
        return;
      }
      misses = 0;
      if (row !== last) select(row);
      last = row;
    });
    function tick() {
      if (job !== live) return;
      try {
        if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
          classify(video);
          if (performance.now() >= nextScan) {
            nextScan = performance.now() + 500;
            job.scanner.scan(video);
          }
        }
      } catch (error) {
        endLive();
        $("#msg").textContent = error.message;
        return;
      }
      job.timer = setTimeout(tick, 160);
    }
    tick();
  } catch (error) {
    if (job !== live) return;
    endLive();
    $("#msg").textContent = error.message;
  }
}

async function openImage(source, isQR = false) {
  const current = ++request;
  $("#msg").textContent = "";
  try {
    let image;
    if (source instanceof File) {
      image = await loadImage(source);
      image.alt = "Your photo";
    } else {
      image = source.cloneNode();
      await image.decode();
    }
    if (current !== request) return;
    if (isQR) {
      const row = recognize(scanQRBytes(image));
      if (!row) throw new Error("Choose a QR from this page and include its entire white border.");
      select(row);
    } else {
      endLive();
      showPhoto(image);
    }
  } catch (error) {
    if (current === request) $("#msg").textContent = error.message;
  }
}

async function init() {
  const response = await fetchAsset("models.json");
  models = await Promise.all((await response.json()).map(prepare));
  for (const row of models) {
    row.button.onclick = () => select(row);
    $("#rows").append(row.button);
  }
  $("#copies").onchange = updateChart;
  select(models.find(row => row.id === "unary"));
  ["03", "07", "13", "10"].forEach((id, i) => {
    const image = new Image();
    image.alt = labels[i];
    image.src = "assets/sample-" + id + ".jpg";
    const button = document.createElement("button");
    button.append(image);
    button.onclick = () => openImage(image);
    $("#sample").append(button);
  });
  for (const [trigger, input] of [["#photo", "#file"], ["#scan", "#read"]]) {
    const picker = $(input);
    $(trigger).onclick = () => picker.click();
    picker.onchange = () => {
      if (picker.files[0]) openImage(picker.files[0], input === "#read");
      picker.value = "";
    };
  }
  $("#camera").onclick = toggleCamera;
  document.addEventListener("visibilitychange", () => { if (document.hidden) endLive(); });
  window.addEventListener("pagehide", endLive);
  const dialog = $("#enlarged");
  $("#zoom").onclick = () => dialog.showModal();
  dialog.onclick = event => { if (event.target !== dialog.querySelector("img")) dialog.close(); };
  await openImage($("#sample img"));
  $("#lab").hidden = false;
  $("#loading").hidden = true;
}

init().catch(error => {
  console.error(error);
  $("#loading").textContent = "Couldn’t load the classifiers. Enable WebAssembly and reload while online.";
});
