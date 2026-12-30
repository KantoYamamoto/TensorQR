// Run with the dev server on port 8080 to write the same images as “Save QR”.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { qrVersion } from "../docs/qr.js";
import { encodeModel, modelSize } from "../docs/compact.js";
import { curry, hotdog, sushi, cat, mug, food, crack, bolt } from "../docs/presets.js";

const browser = await chromium.launch({channel: "chrome"});
try {
  const page = await browser.newPage({serviceWorkers: "block"});
  await page.goto(new URL("demo.html", process.env.LOCAL_URL || "http://127.0.0.1:8080/").href);
  mkdirSync("docs/examples", { recursive: true });
  const home = "https://kantoyamamoto.github.io/TensorQR/";
  const models = {curry, hotdog, sushi, cat, mug, food, crack, bolt, "hotdog-maybe": { ...hotdog, maybeThreshold: 6.875 }};
  const codes = Object.entries(models).map(([id, model]) => [id, encodeModel(model)]);
  for (const [id, payload] of [["tensorqr", home], ...codes]) {
    const png = await page.evaluate(async value => {
      const { renderQR } = await import("./qr.js");
      const canvas = document.createElement("canvas");
      renderQR(canvas, value);
      return canvas.toDataURL().split(",")[1];
    }, payload);
    writeFileSync("docs/examples/" + id + ".png", Buffer.from(png, "base64"));
    console.log(id, "V" + qrVersion(payload) + "-M", models[id] ? modelSize(models[id]) + " B model" : "Web link");
  }
} finally { await browser.close(); }
