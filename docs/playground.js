import "./offline.js";
import "./qr-format.js";
import * as models from "./presets.js";
import { encodeModel, modelHash, modelSize } from "./compact.js";
import { qrVersion } from "./qr.js";

const viewer = document.querySelector("#viewer");
const image = viewer.querySelector("img");
const caption = viewer.querySelector("span");
let slides, index;

function showSlide(position) {
  index = (position + slides.length) % slides.length;
  const source = slides[index];
  image.src = source.src;
  image.alt = source.alt;
  const code = source.closest(".sample-code") !== null;
  if (code) image.style.setProperty("--qr-unit", source.dataset.qrUnit);
  viewer.querySelector("h2").textContent = code ? models[source.closest(".sample").id].name : source.alt;
  image.classList.toggle("code", code);
  caption.textContent = code ? "Scan to load the model" : `${index + 1} / ${slides.length}`;
}

function openViewer(images, position) {
  slides = images;
  showSlide(position);
  viewer.showModal();
}

document.querySelector("#viewer-close").onclick = () => viewer.close();
document.querySelector("#viewer-prev").onclick = () => showSlide(index - 1);
document.querySelector("#viewer-next").onclick = () => showSlide(index + 1);
viewer.addEventListener("keydown", event => {
  if (event.key === "ArrowLeft") showSlide(index - 1);
  if (event.key === "ArrowRight") showSlide(index + 1);
});

const codes = document.querySelectorAll(".sample-code img");
codes.forEach((code, position) => {
  const section = code.closest(".sample");
  const model = models[section.id];
  const link = section.querySelector(".try-model");
  const version = qrVersion(encodeModel(model));
  // Count the four-module quiet zone on both sides of the QR image.
  code.dataset.qrUnit = (17 + 4 * version + 8) + "px";
  const rule = model.kind === "linear4"
    ? "The highest score wins, even on unrelated photos. Tap the score to compare all four labels."
    : "Scores above " + model.threshold + " give “" + model.name + "”.";
  section.querySelector("[data-model-spec]").textContent = modelSize(model) + " bytes · V" + version + "-M · " + rule;
  link.hash = modelHash(model);
  link.setAttribute("aria-label", "Try model: " + model.name);
  section.querySelector(".sample-code").onclick = () => openViewer(codes, position);
});

function openLinkedDetails() {
  const section = document.getElementById(location.hash.slice(1));
  if (section?.matches(".sample, #format")) section.querySelector("details").open = true;
}
window.addEventListener("hashchange", openLinkedDetails);
openLinkedDetails();

function setupPhotoStream() {
  const stream = document.querySelector("#photo-stream");
  const viewport = stream.querySelector(".stream-window");
  const frame = document.querySelector("#stream-frame");
  const toggle = document.querySelector("#stream-toggle");
  const desktop = matchMedia("(min-width: 1000px)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  // Keep the order fixed so each model can be tested on exactly the same sequence.
  const photos = [
    ["sample-03", "Curry rice"], ["hotdog", "Hot dog"], ["sushi", "Sushi platter"], ["mug", "Fish-pattern mug"],
    ["sample-07", "Beef bowl"], ["pizza", "Pizza"], ["sample-13", "Cappuccino"], ["cat-ginger", "Ginger cat"],
    ["cat", "Tabby cat"], ["sample-10", "Ramen"], ["nigiri", "Tuna nigiri"],
    ["strawberries", "Strawberries"], ["mug-red", "Red mug"], ["sample-05c", "Curry with cabbage"],
    ["hotdogs", "Three hot dogs"], ["cat-black", "Black cat"], ["mountains", "Mountains"], ["sample-04", "Beef curry"],
    ["crack-1", "Cracked concrete 1"], ["plain-1", "Concrete without a visible crack 1"],
    ["crack-2", "Cracked concrete 2"], ["plain-2", "Concrete without a visible crack 2"],
    ["bolt-1", "Hex bolt head 1"], ["other-1", "Other screw head 1"],
    ["bolt-2", "Hex bolt head 2"], ["other-2", "Other screw head 2"]
  ];
  const rowTime = 12000;
  const duration = rowTime * photos.length / 2;
  let playing = !reducedMotion.matches;
  let animation;

  function buildStream() {
    // Keep keyboard focus on the visible rows as they pass through the window.
    const visible = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.tabIndex = entry.intersectionRatio >= 0.5 ? 0 : -1;
    }, { root: viewport, threshold: 0.5 });
    const images = [];
    for (const [i, [file, name]] of [...photos, ...photos].entries()) {
      const photo = new Image();
      photo.src = "assets/" + file + ".jpg";
      photo.alt = name;
      const button = document.createElement("button");
      button.setAttribute("aria-haspopup", "dialog");
      const position = i % photos.length;
      button.onclick = () => openViewer(images, position);
      button.append(photo);
      frame.append(button);
      visible.observe(button);
      if (images.length < photos.length) images.push(photo);
    }
  }

  function pause() {
    playing = false;
    sync();
  }

  function sync() {
    cancelAnimationFrame(animation);
    stream.hidden = !desktop.matches;
    if (!stream.hidden && !frame.childElementCount) buildStream();
    toggle.textContent = playing ? "Pause" : "Play";
    if (!playing || stream.hidden || document.hidden || viewer.open) return;

    // Share one scroll position with the browser so a gesture takes over without a jump.
    const start = performance.now();
    const from = viewport.scrollTop;
    const loopHeight = frame.offsetHeight / 2;
    let last = from;
    function advance(now) {
      if (viewport.scrollTop !== last) return pause();
      const distance = Math.max(0, now - start) * loopHeight / duration;
      viewport.scrollTop = (from + distance) % loopHeight;
      last = viewport.scrollTop;
      animation = requestAnimationFrame(advance);
    }
    animation = requestAnimationFrame(advance);
  }

  function stepBy(rows) {
    pause();
    const loopHeight = frame.offsetHeight / 2;
    const rowHeight = loopHeight / (photos.length / 2);
    viewport.scrollTop = (viewport.scrollTop + loopHeight + rows * rowHeight) % loopHeight;
  }

  toggle.onclick = () => { playing = !playing; sync(); };
  document.querySelector("#stream-prev").onclick = () => stepBy(-1);
  document.querySelector("#stream-next").onclick = () => stepBy(1);
  viewport.addEventListener("focusin", event => {
    if (event.target.matches(":focus-visible")) pause();
  });
  desktop.addEventListener("change", sync);
  reducedMotion.addEventListener("change", () => { playing = !reducedMotion.matches; sync(); });
  document.addEventListener("visibilitychange", sync);
  viewer.addEventListener("close", sync);
  viewer.addEventListener("toggle", sync);
  sync();
}

setupPhotoStream();
