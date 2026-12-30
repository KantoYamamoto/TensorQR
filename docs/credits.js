import "./qr-format.js";
import * as models from "./samples.js";
import { encodeModel, predict } from "./model.js";
import { pixels } from "./media.js";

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
  image.classList.toggle("code", code);
  caption.textContent = code ? "Scan to load the model" : source.alt;
}

function openViewer(images, position, title) {
  slides = images;
  viewer.querySelector("h2").textContent = title;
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

for (const section of document.querySelectorAll(".sample")) {
  const model = models[section.id];
  section.querySelector(".try-demo").hash = encodeModel(model);
  const images = section.querySelectorAll(".sample-grid img");
  images.forEach((photo, position) => {
    const button = photo.parentElement;
    button.setAttribute("aria-haspopup", "dialog");
    button.onclick = () => openViewer(images, position, model.name);
    if (position === 0) return;

    // Keep the reference labels in sync with the model and the browser's image resizing.
    const label = document.createElement("span");
    button.append(label);
    photo.decode().then(() => {
      const result = predict(model, pixels(photo));
      label.textContent = result.label;
      if (model.kind === "conv9") label.dataset.outcome = result.index ? "positive" : "negative";
    }).catch(() => { label.textContent = photo.alt; });
  });
}

function setupPhotoStream() {
  const stream = document.querySelector("#photo-stream");
  const frame = document.querySelector("#stream-frame");
  const toggle = document.querySelector("#stream-toggle");
  const desktop = matchMedia("(min-width: 1000px)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  // Keep the order fixed so each model can be tested on exactly the same sequence.
  const photos = [
    ["sample-03", "Curry rice"], ["hotdog", "Hot dog"], ["sushi", "Sushi platter"], ["mug", "Fish-pattern mug"],
    ["sample-07", "Beef bowl"], ["pizza", "Pizza"], ["sample-13", "Coffee"], ["cat-ginger", "Ginger cat"],
    ["cat", "Tabby cat"], ["sample-10", "Ramen"], ["nigiri", "Tuna nigiri"],
    ["strawberries", "Strawberries"], ["mug-red", "Red mug"], ["sample-05c", "Curry with cabbage"],
    ["hotdogs", "Three hot dogs"], ["cat-black", "Black cat"], ["mountains", "Mountains"], ["sample-04", "Beef curry"]
  ];
  const rowTime = 12000;
  const duration = rowTime * photos.length / 2;
  let playing = !reducedMotion.matches;
  let motion;

  function buildStream() {
    // Keep keyboard focus on the visible rows as they pass through the window.
    const visible = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.tabIndex = entry.intersectionRatio >= 0.5 ? 0 : -1;
    }, { root: frame.parentElement, threshold: 0.5 });
    const images = [];
    for (const [i, [file, name]] of [...photos, ...photos].entries()) {
      const photo = new Image();
      photo.src = "assets/" + file + ".jpg";
      photo.alt = name;
      const button = document.createElement("button");
      button.setAttribute("aria-haspopup", "dialog");
      const position = i % photos.length;
      button.onclick = () => openViewer(images, position, "Photo stream");
      button.append(photo);
      frame.append(button);
      visible.observe(button);
      if (images.length < photos.length) images.push(photo);
    }
    return frame.animate([{ transform: "translateY(0)" }, { transform: "translateY(-50%)" }],
      { duration, iterations: Infinity, easing: "linear" });
  }

  function sync() {
    stream.hidden = !desktop.matches;
    if (!stream.hidden && !motion) motion = buildStream();
    toggle.textContent = playing ? "Pause" : "Play";
    if (!motion) return;
    if (playing && !stream.hidden && !document.hidden && !viewer.open) motion.play();
    else motion.pause();
  }

  function stepBy(rows) {
    playing = false;
    sync();
    motion.currentTime = (motion.currentTime + duration + rows * rowTime) % duration;
  }

  toggle.onclick = () => { playing = !playing; sync(); };
  document.querySelector("#stream-prev").onclick = () => stepBy(-1);
  document.querySelector("#stream-next").onclick = () => stepBy(1);
  frame.addEventListener("focusin", event => {
    if (event.target.matches(":focus-visible")) { playing = false; sync(); }
  });
  desktop.addEventListener("change", sync);
  reducedMotion.addEventListener("change", () => { playing = !reducedMotion.matches; sync(); });
  document.addEventListener("visibilitychange", sync);
  viewer.addEventListener("close", sync);
  viewer.addEventListener("toggle", sync);
  sync();
}

setupPhotoStream();
