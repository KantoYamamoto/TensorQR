import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import jsQR from "jsqr";
import { fetchGallery, submissionURL } from "../docs/gallery.js";
import { decodeModel, defaultMaybeThreshold, encodeForIPhone, encodeModel, predictMobile } from "../docs/model.js";
import { modelFromText, modelURL, qrMatrix } from "../docs/qr.js";
import { food, mobileFood } from "../docs/samples.js";

const pages = "https://kantoyamamoto.github.io/TensorQR/";
// Each byte has all four quantization levels, in increasing order.
const binary = {
  kind: "mobile", name: "猫", labels: ["not 猫", "猫"], threshold: 1, maybeThreshold: -1,
  weights: Buffer.alloc(256, 0b00011011).toString("base64"), scales: [2], biases: [0]
};

function unit(i) {
  const features = new Float32Array(1024);
  features[i] = 1;
  return features;
}

test("the 2-bit Food & drink QR matches the training export and survives scanning", () => {
  const link = modelURL(mobileFood, pages);
  assert.equal(link.length, 1239);
  assert.equal(createHash("sha256").update(link).digest("hex"),
    "27687c4bf478b802463751046cde10f39925298bb3f03b8c5dcdf952308a77d7");
  const qr = qrMatrix(link);
  const n = qr.getModuleCount(), step = 4, size = (n + 8) * step;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.isDark(y, x)) continue;
      for (let row = 0; row < step; row++) {
        const at = ((y + 4) * step + row) * size + (x + 4) * step;
        for (let i = at; i < at + step; i++) pixels.fill(0, i * 4, i * 4 + 3);
      }
    }
  }
  const scanned = jsQR(pixels, size, size).data;
  assert.equal(scanned, link);
  const raw = new URL(scanned).hash;
  assert.ok(raw.startsWith("#TQR4:"));
  for (const text of [scanned, raw, raw.slice(1)]) assert.deepEqual(modelFromText(text), mobileFood);
  assert.throws(() => encodeForIPhone(mobileFood), /web QR code/);
});

test("single-target scores use high bits first and compare both thresholds strictly", () => {
  const restored = decodeModel(encodeModel(binary));
  assert.deepEqual(restored, binary);
  for (const [i, score, label, index] of [
    [0, -3, "not 猫", 0], [1, -1, "not 猫", 0], [2, 1, "maybe 猫", null], [1023, 3, "猫", 1]
  ]) {
    assert.deepEqual(predictMobile(restored, unit(i)), { label, score, index });
  }
  const noMaybe = decodeModel(encodeModel({ ...binary, maybeThreshold: undefined }));
  assert.equal(predictMobile(noMaybe, unit(2)).label, "not 猫");
  assert.equal(defaultMaybeThreshold(-2, "mobile"), -2.1);
  assert.equal(decodeModel(encodeModel({ ...noMaybe, threshold: -2 })).threshold, -2);
});

test("multi-class rows have independent scales and biases, with the last label as reference", () => {
  const model = {
    kind: "mobile", name: "果物", labels: ["りんご", "いちご", "その他"],
    weights: Buffer.concat([Buffer.alloc(256, 0x1b), Buffer.alloc(256, 0xe4)]).toString("base64"),
    scales: [1, 2], biases: [-0.5, -1.5]
  };
  const restored = decodeModel(encodeModel(model));
  assert.deepEqual(restored, model);
  for (const [i, index, scores] of [
    [0, 1, [-2, 1.5, 0]], [1, 2, [-1, -0.5, 0]], [2, 0, [0, -2.5, 0]], [3, 0, [1, -4.5, 0]]
  ]) {
    assert.deepEqual(predictMobile(restored, unit(i)), { label: model.labels[index], index, score: scores[index], scores });
  }
  const pair = { ...binary, labels: ["A", "B"], threshold: undefined, maybeThreshold: undefined };
  assert.deepEqual(predictMobile(pair, unit(0)), { label: "B", index: 1, score: 0, scores: [-3, 0] });
  assert.deepEqual(predictMobile(pair, unit(3)), { label: "A", index: 0, score: 3, scores: [3, 0] });
  for (const invalid of [unit(2).slice(1), new Uint8Array(1024), unit(2).fill(NaN), null]) {
    assert.throws(() => predictMobile(model, invalid));
  }
});

test("invalid rows, labels and thresholds cannot enter a mobile QR", () => {
  for (const fields of [
    { labels: ["Cat"] }, { labels: ["not 猫", "犬"] }, { labels: ["猫", "猫"] },
    { weights: binary.weights.slice(1) }, { weights: binary.weights.replace("==", "AA") },
    { weights: binary.weights.slice(0, -1) + "%" }, { scales: [] }, { scales: [0] },
    { scales: [1e-100] }, { scales: ["1"] }, { biases: [NaN] }, { biases: [1e100] },
    { threshold: undefined }, { threshold: null }, { maybeThreshold: 1 }, { maybeThreshold: 1 - 1e-10 }
  ]) assert.throws(() => encodeModel({ ...binary, ...fields }));
  for (const fields of [
    { labels: ["a", "b", "c", "d", "e"] }, { labels: ["a", "b", "é", "e\u0301"] },
    { threshold: 0 }, { maybeThreshold: 0 }, { biases: [0] }
  ]) assert.throws(() => encodeModel({ ...mobileFood, ...fields }));
  const quotes = '"'.repeat(35);
  const labels = ["a", "b", "c", "d"].map(letter => letter + quotes);
  assert.throws(() => encodeModel({ ...mobileFood, labels }), /1,500/);
});

test("TQR4 rejects broken framing, non-finite data and alternative model sources", () => {
  const raw = Buffer.from(encodeModel(binary).slice(5), "base64");
  const offset = raw.readUInt16BE() + 2;
  const header = JSON.parse(raw.subarray(2, offset));
  function modified(fields) {
    const text = Buffer.from(JSON.stringify({ ...header, ...fields }));
    const length = Buffer.alloc(2);
    length.writeUInt16BE(text.length);
    return Buffer.concat([length, text, raw.subarray(offset)]);
  }
  const badScale = Buffer.from(raw), badBias = Buffer.from(raw);
  badScale.writeFloatBE(-1, offset);
  badBias.writeFloatBE(NaN, offset + 4);
  for (const data of [
    raw.subarray(0, 1), raw.subarray(0, -1), Buffer.concat([raw, Buffer.of(0)]),
    Buffer.of(0xff, 0xff), Buffer.of(0, 1, 0xff), badScale, badBias,
    modified({ arch: "other" }), modified({ bits: 4 }), modified({ url: "https://example.com/" }),
    modified({ labels: ["A", "B", "C"] }), modified({ maybeThreshold: 2 })
  ]) assert.throws(() => decodeModel("TQR4:" + data.toString("base64")));
  assert.throws(() => decodeModel("TQR4:" + "A".repeat(1496)), /1,500/);
  assert.throws(() => decodeModel("TQR1:" + Buffer.from(JSON.stringify(binary)).toString("base64")));
});

test("gallery drafts keep mobile and Tiny CNN versions of Food & drink separate", async t => {
  const models = [food, mobileFood, binary];
  const issues = models.map((model, i) => ({
    number: i + 1, state: "open", user: { login: "Tester" },
    ...Object.fromEntries(new URL(submissionURL(model)).searchParams)
  }));
  t.mock.method(globalThis, "fetch", async () => Response.json(issues));
  assert.deepEqual((await fetchGallery()).map(item => item.model), models);
});
