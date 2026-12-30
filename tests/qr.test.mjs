import assert from "node:assert/strict";
import { test } from "node:test";
import jsQR from "jsqr";
import { createFour, createTarget, encodeForIPhone, encodeModel } from "../docs/model.js";
import { modelFromText, modelURL, renderQR } from "../docs/qr.js";
import { curry, hotdog, sushi, cat, mug, food } from "../docs/samples.js";
import { dishes } from "./legacy-dishes.mjs";

const pages = "https://kantoyamamoto.github.io/TensorQR/";

// Feed the actual QR renderer's rectangles to jsQR without a browser or a PNG dependency.
function scanRenderedQR(text) {
  let pixels;
  const canvas = {
    getContext() {
      const { width, height } = this;
      pixels = new Uint8ClampedArray(width * height * 4);
      return {
        fillRect(x, y, w, h) {
          const hex = this.fillStyle.slice(1);
          const color = parseInt(hex.length === 3 ? hex.replace(/./g, "$&$&") : hex, 16);
          const rgba = [color >> 16, (color >> 8) & 255, color & 255, 255];
          for (let row = y; row < y + h; row++) {
            for (let col = x; col < x + w; col++) pixels.set(rgba, 4 * (row * width + col));
          }
        }
      };
    }
  };
  renderQR(canvas, text);
  const qr = jsQR(pixels, canvas.width, canvas.height);
  assert.ok(qr, "jsQR could not read the rendered QR code");
  return qr.data;
}

function sixColors() {
  const labels = ["赤", "緑", "青", "黄", "紫", "水"].map(color => color + "色のアクセサリーの見本");
  const weights = new Uint8Array(64 * labels.length);
  for (const [i, bin] of [48, 12, 3, 60, 51, 15].entries()) weights[i * 64 + bin] = 255;
  return {
    kind: "palette", name: "身近な小物を分ける六色のカラーチャート", labels,
    weights: Buffer.from(weights).toString("base64")
  };
}

for (const model of [curry, hotdog, sushi, cat, mug, food, dishes, sixColors()]) {
  test(`${model.name} (${model.kind}) survives scans of the full link and the model data byte for byte`, () => {
    const raw = encodeModel(model);
    const prefix = { palette: "TQR1:", conv9: "TQR2:", conv4: "TQR3:" };
    assert.ok(raw.startsWith(prefix[model.kind]));
    const link = modelURL(model, pages + "index.html?discard=1#old");
    assert.equal(link, pages + "#" + raw);
    for (const text of [link, raw]) {
      const scanned = scanRenderedQR(text);
      assert.equal(scanned, text);
      const restored = modelFromText(scanned);
      assert.deepEqual(restored, model);
      assert.equal(encodeModel(restored), raw);
    }
  });
}

test("four-class web QR codes preserve UTF-8 labels, order and packed weights", () => {
  const model = createFour("料理と飲み物", ["カレー", "牛丼", "カプチーノ", "ラーメン"],
    " " + curry.weights + "\\".repeat(25) + " ");
  const { name, labels, weights } = model;
  const raw = "TQR3:" + Buffer.from(JSON.stringify({ name, labels, weights })).toString("base64");
  assert.equal(encodeModel(model), raw);
  assert.equal(modelURL(model, pages), pages + "#" + raw);
  assert.deepEqual(modelFromText("#" + raw), model);
  for (const text of [raw, pages + "#" + raw]) {
    const scanned = scanRenderedQR(text);
    assert.equal(scanned, text);
    assert.deepEqual(modelFromText(scanned), model);
  }
  assert.throws(() => encodeForIPhone(model), /web QR code/);
});

test("web QR codes include the lower threshold only when Maybe is enabled", () => {
  const settings = { target: "Hot dog", threshold: -0.01, weights: hotdog.weights };
  for (const options of [{}, { maybeThreshold: -0.11 }]) {
    const model = createTarget(settings.target, settings.threshold, settings.weights, options.maybeThreshold);
    const scanned = scanRenderedQR(modelURL(model, pages));
    assert.ok(scanned.startsWith(pages + "#TQR2:"));
    const data = Buffer.from(new URL(scanned).hash.slice("#TQR2:".length), "base64");
    assert.deepEqual(JSON.parse(data.toString("utf8")), { ...settings, ...options });
    assert.deepEqual(modelFromText(scanned), {
      kind: "conv9", name: "Hot dog", labels: ["not Hot dog", "Hot dog"],
      threshold: -0.01, weights: hotdog.weights, ...options
    });
  }
});

test("iPhone QR codes keep two labels and omit the web-only Maybe threshold", () => {
  const model = createTarget("Hot dog", -0.01, hotdog.weights, -0.11);
  const raw = scanRenderedQR(encodeForIPhone(model));
  assert.ok(raw.startsWith("TQR1:"));
  const expected = createTarget("Hot dog", -0.01, hotdog.weights);
  assert.deepEqual(JSON.parse(Buffer.from(raw.slice(5), "base64").toString("utf8")), expected);
  assert.deepEqual(modelFromText(raw), expected);
  assert.deepEqual(modelFromText(pages + "#" + raw), expected);
});

test("HTTP(S) links and pasted fragments supply model data without a network request", t => {
  const request = t.mock.method(globalThis, "fetch", () => assert.fail("unexpected request"));
  const fragment = "#" + encodeModel(curry);
  for (const prefix of ["", "http://localhost:8080/", "https://example.org/other?query=1"]) {
    assert.deepEqual(modelFromText("  " + prefix + fragment + "\n"), curry);
  }
  assert.equal(request.mock.callCount(), 0);
});

test("ordinary links, unsupported schemes, malformed and oversized codes are rejected", () => {
  const raw = encodeModel(hotdog);
  assert.throws(() => modelFromText("https://"), /TensorQR/);
  for (const input of [
    "", pages, pages + "?model=" + raw, pages + raw, pages + "#other=" + raw,
    "file:///index.html#" + raw, "javascript:void(0)#" + raw, "//example.org/#" + raw,
    "TQR3:" + raw.slice(5), pages + "#" + raw + "&more",
    "TQR1:" + btoa("{}"), pages + "#TQR1:%%%", pages + "#TQR1:" + "A".repeat(1496),
    "TQR2:" + btoa("{}"), pages + "#TQR2:%%%", pages + "#TQR2:" + "A".repeat(1496),
    "TQR3:" + btoa("{}"), pages + "#TQR3:%%%", pages + "#TQR3:" + "A".repeat(1496),
    "TQR4:" + raw.slice(5)
  ]) assert.throws(() => modelFromText(input));
});
