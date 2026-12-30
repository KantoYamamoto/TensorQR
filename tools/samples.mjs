// Run with the dev server on port 8080 to write the same images as “Save QR”.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { modelURL } from "../docs/qr.js";
import { curry, hotdog, sushi, cat, mug, food, mobileFood } from "../docs/samples.js";

const browser = await chromium.launch({channel: "chrome"});
try {
  const page = await browser.newPage({serviceWorkers: "block"});
  await page.goto(new URL("demo.html", process.env.LOCAL_URL || "http://127.0.0.1:8080/").href);
  mkdirSync("docs/examples", { recursive: true });
  const home = "https://kantoyamamoto.github.io/TensorQR/";
  const models = {curry, hotdog, sushi, cat, mug, food, mobileFood, "hotdog-maybe": { ...hotdog, maybeThreshold: -0.11 }};
  const links = Object.entries(models).map(([id, model]) => [id, modelURL(model, home)]);
  for (const [id, url] of [["tensorqr", home], ...links]) {
    const png = await page.evaluate(async value => {
      const { renderQR } = await import("./qr.js");
      const canvas = document.createElement("canvas");
      renderQR(canvas, value);
      return canvas.toDataURL().split(",")[1];
    }, url);
    writeFileSync("docs/examples/" + id + ".png", Buffer.from(png, "base64"));
    console.log(id, url.length);
  }
} finally { await browser.close(); }
