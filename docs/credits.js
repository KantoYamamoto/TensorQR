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
  image.classList.toggle("code", index === 0);
  caption.textContent = index === 0 ? "Scan to load the model" : source.alt;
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
    button.onclick = () => {
      slides = images;
      viewer.querySelector("h2").textContent = model.name;
      showSlide(position);
      viewer.showModal();
    };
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
