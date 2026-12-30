import assert from "node:assert/strict";
import { test } from "node:test";
import jsQR from "jsqr";
import { createFour, createTarget, encodeModel, modelSize } from "../docs/compact.js";
import { modelFromText, modelURL, renderQR, qrMatrix } from "../docs/qr.js";
import { curry, hotdog, sushi, cat, mug, food, crack, bolt } from "../docs/presets.js";
import { scanText } from "../docs/media.js";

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
  assert.equal(scanText(pixels, canvas.width, canvas.height), text);
  assert.equal(qr.version, qrMatrix(text).version);
  return qr.data;
}

for (const [model, length, version] of [
  [curry, 41, 4], [hotdog, 72, 5], [sushi, 78, 5], [cat, 79, 5], [mug, 80, 5], [food, 79, 5],
  [crack, 75, 5], [bolt, 78, 5]
]) {
  test(`${model.name} fits ${length} bytes in V${version}-M and scans offline and as a link`, () => {
    const raw = encodeModel(model);
    assert.match(raw, /^TQV:[0-9A-Z$%*+.\/:-]+$/);
    assert.ok(raw.length <= 122);
    assert.equal(modelSize(model), length);
    const matrix = qrMatrix(raw);
    assert.equal(matrix.version, version);
    assert.equal(matrix.size, 17 + 4 * version);
    const link = modelURL(model, pages + "index.html?discard=1#old");
    assert.equal(link, pages + "#" + raw.replaceAll("%", "%25"));
    assert.ok(qrMatrix(link).version > version);
    for (const text of [link, raw]) {
      const scanned = scanRenderedQR(text);
      assert.equal(scanned, text);
      const restored = modelFromText(scanned);
      assert.deepEqual(restored, model);
      assert.equal(encodeModel(restored), raw);
    }
  });
}

test("the four-class QR carries custom labels in order, the model name and weights", () => {
  const model = createFour("Food", ["Tea", "Stew", "Cafe", "Rice"], food.weights);
  assert.equal(model.name, "Food");
  assert.equal(model.weights, food.weights);
  const text = encodeModel(model);
  assert.deepEqual(modelFromText(scanRenderedQR(text)), model);
});

test("a 255-tick Maybe band does not increase the largest model's QR size", () => {
  const { name, threshold, weights } = mug;
  const model = createTarget(name, threshold, weights, threshold - 255 / 64);
  const text = encodeModel(model);
  assert.equal(modelSize(model), 80);
  assert.equal(qrMatrix(text).version, 5);
  assert.deepEqual(modelFromText(scanRenderedQR(text)), model);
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
