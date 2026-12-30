import assert from "node:assert/strict";
import { test } from "node:test";
import jsQR from "jsqr";
import { encodeModel } from "../docs/model.js";
import { modelFromText, modelURL, renderQR } from "../docs/qr.js";
import { curry, dishes, hotdog } from "../docs/samples.js";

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

for (const model of [curry, hotdog, dishes, sixColors()]) {
  test(`${model.name} survives both web and raw QR scans byte for byte`, () => {
    const raw = encodeModel(model);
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
    "TQR2:" + raw.slice(5), pages + "#TQR1:%%%", pages + "#" + raw + "&more",
    "TQR1:" + btoa("{}"), pages + "#TQR1:" + "A".repeat(1496)
  ]) assert.throws(() => modelFromText(input));
});
