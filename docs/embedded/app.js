import "../offline.js";
import {setFieldModel} from "./field.js";
import {encodeBase44} from "../base44.js";
import {makeImage} from "../research/qr/image.js";
import {createLiveByteScanner, loadImage, embeddedPixels, scanQRBytes, startCamera, stopCamera} from "../media.js";

const $ = selector => document.querySelector(selector);
const bytes = n => n.toLocaleString("en-US") + " B";
const tasks = {
  food: {
    title: "Food & drink", initial: "unary",
    labels: ["Curry", "Beef bowl", "Cappuccino", "Ramen"],
    photos: [["assets/sample-03.jpg", "Curry"], ["assets/sample-07.jpg", "Beef bowl"],
      ["assets/sample-13.jpg", "Cappuccino"], ["assets/sample-10.jpg", "Ramen"]]
  },
  banana: {
    title: "Banana", initial: "banana-web",
    labels: ["not Banana", "Banana"],
    photos: [["research/banana.png", "Bunch of bananas"], ["research/banana2.png", "Single banana"],
      ["assets/mug.jpg", "Mug"], ["assets/cat.jpg", "Tabby cat"]]
  },
  crack: {
    title: "Crack", initial: "crack-recall",
    labels: ["not Crack", "Crack"],
    photos: [["assets/crack-1.jpg", "Cracked concrete"], ["assets/plain-1.jpg", "Uncracked concrete"],
      ["assets/crack-2.jpg", "Fine crack"], ["assets/plain-2.jpg", "Uncracked concrete"]]
  },
  bolt: {
    title: "Hex bolt", initial: "bolt-axis",
    labels: ["not Hex bolt", "Hex bolt"],
    photos: [["assets/bolt-1.jpg", "Hex bolt"], ["assets/other-1.jpg", "Phillips screw"],
      ["assets/bolt-2.jpg", "Hex bolt"], ["assets/other-2.jpg", "Torx screw"]]
  }
};
const formats = {
  current: ["F5 · Web", "The main app’s classifier. Its compact weights take more code to unpack."],
  unary: ["U · Unary", "Short codes for common weights keep the QR at V5 and save 303 B of inference code over F5."],
  packed: ["P3 · Fixed", "Three bits per weight make decoding simpler. The model needs a V6 code."],
  folded: ["B8 · Folded", "Precomputing the color and crop transforms saves code and stack space at the cost of a larger QR."],
  tiny: ["I · Integer", "Nine features and integer arithmetic give the smallest footprint, with lower accuracy."],
  "banana-web": ["R · Web", "The main app can read this QR. It compares color distributions across the full image and the center."],
  "banana-linear": ["H · Edges", "This model combines color and edge patterns in the center and the surrounding area."],
  "banana-one": ["O1 · Single", "The 13 B Research model uses one feature. It counts pixels in a single color band near the center."],
  "banana-int": ["J · Color", "One integer filter scores colors in the central 16 × 16 pixels. A yellow object can fool it."],
  "inspection-cnn": ["C1 · CNN", "Two convolution layers learn local patterns. All 64 parameters fit in one QR that also works in TensorQR."],
  "inspection-edge": ["E · Edges", "Integer filters measure brightness and edge strength in four concentric regions. The QR carries 28 weights."],
  "inspection-lines": ["L · Lines", "Each row and column votes for a dark dip. Rough texture and glare reduce its vote. The stronger direction decides."],
  "inspection-rings": ["G · Rings", "Five rings measure brightness and how edges run along or across the rim. Clipping strong reflections limits their influence."],
  "inspection-diagonal": ["Z · Diagonal", "Two diagonal scans count short dark streaks. Each group of eight pixels gets one vote."],
  "inspection-strips": ["Q · Strips", "Three narrow strips measure red, blue and changes in brightness. Keep the head centered and the lighting consistent."],
  "inspection-slant": ["D · Slant", "Short diagonal runs through the middle of the image vote for dark streaks. Keep the crack away from the top and bottom edges."],
  "crack-recall": ["D · Recall", "The same code as Slant with different thresholds. It missed fewer cracks on the original test and raised more false alarms. It struggles on different concrete surfaces."],
  "inspection-tint": ["T · Tint", "Two overlapping strips measure color and texture. Center the head and use consistent lighting. Turning the photo can change the result."],
  "inspection-axis": ["A · Axis", "A central strip measures color and vertical texture. Under rotation and brightness changes it missed fewer bolts than Tint. On the original test it flagged one more screw."],
  "inspection-stream": ["C · Stream", "On a 64 × 64 crop, count drops of more than 44 blue levels across three pixels in scan order. More than 32 drops flag a possible crack."],
  "inspection-center": ["Center", "Color and contrast in the middle 12 rows decide the result. One 88 B program and both 4 B models fit in 96 B. The first byte identifies the target."],
  "inspection-bands": ["Bands", "Four horizontal bands measure brightness and contrast. One 100 B program runs both 11 B models. Each code uses a target ID in place of a name."]
};

let models, active, photo, live, request = 0;

async function fetchAsset(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error("Couldn’t load " + path);
  return response;
}

// Only instantiate packaged modules. Scans can select a known model but
// never provide executable code or a URL.
async function prepare(row) {
  const {id, task, version, matrix, engine = id} = row;
  if (!Object.hasOwn(formats, engine) || !Object.hasOwn(tasks, task)) throw new Error("Unknown format.");
  const [title, explanation] = formats[id] ?? formats[engine];
  const data = Uint8Array.from(atob(row.model), c => c.charCodeAt(0));
  const namedByTag = engine === "inspection-bands" || engine === "inspection-center";
  const name = namedByTag ? String.fromCharCode(data[0]) + " · " + title : title;
  const alpha = id === "current" || id === "banana-web" || engine === "inspection-cnn";
  const text = alpha ? "TQV:" + encodeBase44(data) : "";
  const qr = makeImage(alpha ? new TextEncoder().encode(text) : data, version, alpha);
  if (alpha) tasks[task].web = "./#" + text.replaceAll("%", "%25");
  const wasm = await fetchAsset(engine + ".wasm");
  const {instance} = await WebAssembly.instantiate(await wasm.arrayBuffer());
  const {memory, __heap_base, tq_predict} = instance.exports;
  const ram = new Uint8Array(memory.buffer);
  const address = __heap_base.value;
  const input = address + data.length;
  ram.set(data, address);
  function predict(rgb) {
    ram.set(rgb, input);
    return tq_predict(address, data.length, input);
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
  const rows = tasks[active.task].rows;
  const max = Math.max(...rows.map(total));
  for (const row of rows) {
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
  ram.textContent = active.id === "crack-stream" ? "4 B register window · 12 B stack" : bytes(32 * 32 * 3 + stack) + " RAM with image";
  const score = document.createElement("span");
  score.textContent = hits.toLocaleString("en-US") + "/" + count.toLocaleString("en-US") + " correct";
  $("#stats").replaceChildren(formula, ram, score);
  const inspection = active.task === "crack" || active.task === "bolt";
  $("#errors").hidden = !inspection;
  if (inspection) {
    const [[tn, fp], [fn, tp]] = active.matrix;
    const positives = active.task === "bolt" ? "hex bolts" : "cracked patches";
    const negatives = active.task === "bolt" ? "other fasteners" : "uncracked patches";
    $("#errors").textContent = "Missed " + fn + " of " + (tp + fn).toLocaleString("en-US") + " " + positives +
      " and flagged " + fp + " of " + (tn + fp).toLocaleString("en-US") + " " + negatives + " by mistake.";
  }
}

function classify(image) {
  const index = active.predict(embeddedPixels(image, active.side));
  const label = tasks[active.task].labels[index] ?? "—";
  const pick = $("#pick");
  if (pick.textContent !== label) pick.textContent = label;
  if (tasks[active.task].labels.length === 2) pick.dataset.outcome = index === 1 ? "positive" : "negative";
  else delete pick.dataset.outcome;
}

function changeTask(key) {
  const task = tasks[key];
  $("#test").textContent = task.title;
  for (const link of document.querySelectorAll(".use-web")) link.href = task.web;
  for (const button of $("#targets").children) {
    button.setAttribute("aria-pressed", button.dataset.target === key);
  }
  for (const note of document.querySelectorAll("[data-task]")) note.hidden = !note.dataset.task.split(" ").includes(key);
  $("#rows").replaceChildren(...task.rows.map(row => row.button));
  $("#sample").replaceChildren(...task.samples);
  // Keep the user's photo or live stream when switching tasks. Only replace
  // bundled samples, which belong to a specific task.
  if (!photo || photo.dataset.sample) photo = task.photo;
  displayPhoto();
}

function updateHash(key) {
  const hash = key === "food" ? "" : "#" + key;
  if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search + hash);
}

function select(row) {
  const previous = active?.task;
  active = row;
  tasks[row.task].selected = row;
  if (previous !== row.task) changeTask(row.task);
  updateHash(row.id === "crack-stream" ? "stream" : row.task);
  if (row.task === "banana") {
    const [[tn, fp], [fn, tp]] = row.matrix;
    $("#breakdown").textContent = row.name + " recognized " + tp + " of " + (tp + fn) +
      " banana photos and correctly rejected " + tn + " of " + (tn + fp) + " other photos.";
  }
  $("#msg").textContent = "";
  updateChart();
  setFieldModel(row);
  $("#prediction").textContent = row.name + " prediction";
  $("#format").textContent = row.name;
  $("#size").textContent = "V" + row.version + "-M · " + bytes(row.data.length) + " model";
  $("#explain").textContent = row.explanation;
  $("#qr").src = $("#enlarged img").src = row.qr.src;
  const filename = "tensorqr-" + (row.task === "food" ? "food-" : "") + row.id;
  $("#download").href = row.qr.src;
  $("#download").download = filename + ".png";
  $("#raw").href = "data:application/octet-stream;base64," + row.model;
  $("#raw").download = filename + ".bin";
  if (live?.video.readyState >= 2 && live.video.videoWidth && live.video.videoHeight) classify(live.video);
  else if (photo) classify(photo);
}

function recognize(payload) {
  return payload && models.find(({qr}) =>
    payload.length === qr.bytes.length && payload.every((b, i) => b === qr.bytes[i]));
}

function showPhoto(image) {
  classify(image);
  photo = image;
  if (image.dataset.sample) tasks[active.task].photo = image;
  displayPhoto();
}

function displayPhoto() {
  if (!live) $("#view").replaceChildren(photo);
  const reference = $("#reference");
  const showLabel = !live && (photo.dataset.sample === "crack" || photo.dataset.sample === "bolt");
  reference.hidden = !showLabel;
  reference.textContent = showLabel ? "Sample · " + photo.alt : "";
  for (const button of $("#sample").children) {
    button.setAttribute("aria-pressed", !live && button.firstChild.src === photo.src);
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
  showPhoto(photo);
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
    displayPhoto();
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
    const image = await loadImage(source);
    image.alt = "Your photo";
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
  for (const row of models) row.button.onclick = () => select(row);
  await Promise.all(Object.entries(tasks).map(async ([key, task]) => {
    task.rows = models.filter(row => row.task === key);
    task.selected = task.rows.find(row => row.id === task.initial);
    task.samples = await Promise.all(task.photos.map(async ([src, label], i) => {
      const image = new Image();
      image.alt = label;
      image.src = src;
      image.dataset.sample = key;
      await image.decode();
      if (i === 0) task.photo = image;
      const button = document.createElement("button");
      button.append(image.cloneNode());
      button.onclick = () => {
        request++;
        $("#msg").textContent = "";
        endLive();
        showPhoto(image);
      };
      return button;
    }));
  }));
  for (const button of $("#targets").children) {
    button.onclick = () => select(tasks[button.dataset.target].selected);
  }
  const stream = models.find(row => row.id === "crack-stream");
  $("#try-stream").onclick = () => {
    select(stream);
    $("#test").scrollIntoView({block: "center"});
  };
  $("#stream-qr").href = stream.qr.src;
  const fromHash = () => {
    const key = location.hash.slice(1);
    if (key === "stream") return select(stream);
    select(Object.hasOwn(tasks, key) ? tasks[key].selected : tasks.food.selected);
  };
  window.addEventListener("hashchange", fromHash);
  fromHash();
  $("#copies").onchange = updateChart;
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
  $("#lab").hidden = false;
  $("#loading").hidden = true;
  if (location.hash === "#stream") $("#stream").scrollIntoView();
}

init().catch(error => {
  console.error(error);
  $("#loading").textContent = "Couldn’t load the classifiers. Enable WebAssembly and reload while online.";
});
