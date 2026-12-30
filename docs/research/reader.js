import {readQR, decodeMatrix} from "./qr/read.js";
import {makeQR} from "./qr/write.js";
import {resize} from "./resize.js";
import * as objects from "./objects/model.js";
import * as legacy from "./legacy/model.js";

export function decode(bytes) {
  if (!bytes) throw Error("No supported QR found. Include the entire code and its white border.");
  const runtime = [67, 79, 82].includes(bytes[0]) ? objects : legacy;
  const model = runtime.unpack(bytes);
  return {model, classify: rgb => runtime.classify(model, rgb), length: bytes.length};
}

export function makeImage(bytes, version, alpha = false) {
  const {bits, size} = makeQR(bytes, version, alpha);
  const png = document.createElement("canvas");
  const unit = 10;
  png.width = png.height = unit * (size + 8);
  const pen = png.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, png.width, png.height);
  pen.fillStyle = "#000";
  bits.forEach((bit, i) => {
    if (bit) pen.fillRect((i % size + 4) * unit, (Math.floor(i / size) + 4) * unit, unit, unit);
  });
  return {src: png.toDataURL(), bytes: decodeMatrix(bits, size)};
}

const photos = [
  ["research/banana.png", "Bananas"], ["research/banana2.png", "Single banana"],
  ["assets/mug.jpg", "Fish-pattern mug"], ["assets/mug-red.jpg", "Red mug"],
  ["assets/hotdogs.jpg", "Three hot dogs"], ["assets/cat.jpg", "Tabby cat"],
  ["assets/sample-03.jpg", "Curry"], ["assets/sample-07.jpg", "Beef bowl"],
  ["assets/sample-13.jpg", "Cappuccino"], ["assets/sample-10.jpg", "Ramen"]
];
const $ = id => document.getElementById(id);

export function reader(onScan) {
  const video = document.createElement("video");
  video.playsInline = video.muted = true;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", {willReadFrequently: true});
  let active, photo, timer, stream, request = 0;
  const fail = error => { $("warning").textContent = error.message; };
  function draw(source) {
    const w = source.videoWidth || source.naturalWidth, h = source.videoHeight || source.naturalHeight;
    const scale = Math.min(1, (source === video ? 960 : 1600) / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  }
  function predict(rgba) {
    if (!active || !rgba) {
      $("answer").textContent = "—";
      return;
    }
    const {model, classify} = active;
    const rgb = resize(rgba, canvas.width, canvas.height, model.side ?? 96, !!model.full);
    const {label, index} = classify(rgb);
    const kind = model.classes === 4 ? "choice" : index === null ? "maybe" : index ? "yes" : "no";
    $("answer").dataset.kind = kind;
    if ($("answer").textContent !== label) $("answer").textContent = label;
  }
  function activate(next, scanned = false) {
    active = next;
    $("warning").textContent = "";
    const {name, description, full} = active.model;
    $("classifier").textContent = [scanned ? "Scanned QR" : "", name, description, active.length + " B"].filter(Boolean).join(" · ");
    $("view").classList.toggle("full", !!full);
    $("message").textContent = stream ? "Show an object to classify it, or scan another Research QR." : "";
    predict(!stream && photo ? draw(photo) : null);
  }
  function scan(bytes) {
    const next = decode(bytes);
    onScan(bytes);
    activate(next, true);
  }
  function tick() {
    if (!stream) return;
    if (video.readyState >= 2 && video.videoWidth) {
      try {
        const rgba = draw(video);
        const bytes = readQR(rgba, canvas.width, canvas.height);
        if (bytes) scan(bytes);
        else predict(rgba);
      } catch (e) { fail(e); }
    }
    timer = setTimeout(tick, 300);
  }
  function stop() {
    clearTimeout(timer);
    stream?.getTracks().forEach(t => t.stop());
    stream = video.srcObject = null;
    $("camera").setAttribute("aria-pressed", "false");
    $("camera").querySelector("span").textContent = "Start camera";
    $("view").replaceChildren(...(photo ? [photo] : []));
    $("message").textContent = "";
    predict(photo && draw(photo));
  }
  $("camera").onclick = async () => {
    if (stream) return stop();
    $("warning").textContent = "";
    $("camera").disabled = true;
    ++request;
    try {
      stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: "environment"}}, audio: false});
      if (document.hidden) return stop();
      video.srcObject = stream;
      $("view").replaceChildren(video);
      await video.play();
      if (!stream) return;
      $("camera").setAttribute("aria-pressed", "true");
      $("camera").querySelector("span").textContent = "Stop camera";
      $("message").textContent = "Show an object to classify it, or scan another Research QR.";
      tick();
    } catch {
      stop();
      $("warning").textContent = "Camera unavailable. Allow camera access or choose Open photo.";
    } finally {
      $("camera").disabled = false;
    }
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden && stream) stop(); });
  addEventListener("pagehide", stop);

  async function load(src, alt, button, qr = false) {
    const ticket = ++request;
    const image = new Image();
    image.alt = alt;
    image.src = src;
    try {
      await image.decode();
      if (ticket !== request) return;
      if (qr) return scan(readQR(draw(image), canvas.width, canvas.height));
      photo = image;
      $("warning").textContent = "";
      for (const b of $("samples").children) b.setAttribute("aria-pressed", String(b === button));
      stop();
    } catch (e) {
      if (ticket === request) fail(e);
    }
  }
  for (const key of ["scan", "open"]) $(key).onclick = () => {
    const file = $("file");
    file.value = "";
    file.onchange = async () => {
      const input = file.files[0];
      if (!input) return;
      if (!/^image\/(jpeg|png|webp|avif|bmp|gif|heic|heif)$/.test(input.type)) {
        $("warning").textContent = "Choose a supported image such as PNG or JPEG.";
        return;
      }
      const url = URL.createObjectURL(input);
      try { await load(url, "Selected photo", null, key === "scan"); }
      finally { URL.revokeObjectURL(url); }
    };
    file.click();
  };
  for (const [src, alt] of photos) {
    const b = document.createElement("button");
    const img = new Image();
    img.src = src;
    img.alt = alt;
    b.append(img);
    b.onclick = () => load(src, alt, b);
    $("samples").append(b);
  }
  return {activate, sample(target) {
    if (!stream) $("samples").children[{banana: 0, mug: 2, hotdog: 4, food: 6}[target]].click();
  }};
}
