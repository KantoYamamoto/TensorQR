import assert from "node:assert/strict";
import { test } from "node:test";
import { createTarget, createFour, decodeModel, encodeModel, modelFromText, modelHash, modelSize, predict } from "../docs/compact.js";
import { encodeBase44, decodeBase44 } from "../docs/base44.js";
import { cat, curry, food, hotdog, mug, sushi, crack, bolt } from "../docs/presets.js";

const one = "AACQ"; // Bank zero, +1 on the first feature (mean luminance).
const gray = level => new Uint8Array(3072).fill(level);

test("predictions match the frozen 32 × 32 classifiers on a nonuniform input", () => {
  const rgb = Uint8Array.from({ length: 3072 }, (_, i) => i * 123 % 251);
  for (const [model, score] of [
    [curry, -32.125], [hotdog, 3.296875], [sushi, 10.75], [cat, -39.9375], [mug, 30.6875]
  ]) {
    const actual = predict(decodeModel(encodeModel(model)), rgb);
    assert.equal(actual.score, score);
    assert.equal(actual.index, score > model.threshold ? 1 : 0);
    assert.equal(actual.label, model.labels[actual.index]);
  }
  const expected = [-7.625621337290833, -3.6371556230243582, -10.566505667120923, 0];
  const result = predict(food, rgb);
  assert.equal(result.label, "Ramen");
  expected.forEach((value, i) => assert.ok(Math.abs(value - result.scores[i]) < 1e-12));
  for (const model of [curry, food]) assert.throws(() => predict(model, new Uint8Array(3071)));
});

test("binary models use UTF-8 label length, signed ticks and strict cutoffs", () => {
  const model = createTarget("光", 0, one, -1 / 64);
  const code = encodeModel(model);
  assert.deepEqual(decodeBase44(code.slice(4)), Uint8Array.of(82, 1, 3, 229, 133, 137, 0, 0, 0, 0, 144));
  const decoded = decodeModel(code);
  assert.deepEqual(decoded, model);
  assert.equal(predict(decoded, gray(95)).label, "not 光");
  assert.equal(predict(decoded, gray(96)).label, "maybe 光");
  assert.equal(predict(decoded, gray(97)).label, "光");
  assert.equal(predict(createTarget("光", 0, one), gray(96)).label, "not 光");
  assert.equal(createTarget("光", -0.1, one).threshold, -6 / 64);
  for (const cut of [-512, 32767 / 64]) {
    const edge = createTarget("光", cut, one, cut - 255 / 64);
    assert.deepEqual(decodeModel(encodeModel(edge)), edge);
  }
});

test("the 80-byte budget includes labels and rejects oversized models at creation", () => {
  assert.equal(modelSize(createTarget("茶", mug.threshold, mug.weights)), 80);
  assert.throws(() => createTarget("Mugs", mug.threshold, mug.weights), /81 bytes/);
  assert.throws(() => createFour(food.name, food.labels, food.weights), /80 bytes/);
  const custom = createFour("", ["A", "B", "C", "D"], food.weights);
  assert.equal(custom.name, "Four classes");
  assert.equal(custom.customName, "");
  assert.deepEqual(predict(custom, gray(65)).scores, predict(food, gray(65)).scores);
  assert.deepEqual(decodeModel(encodeModel(custom)), custom);
});

test("invalid labels, thresholds and weights fail before a code is issued", () => {
  for (const name of ["", " test", "test ", "a\nb", "\u200f", "茶".repeat(11)]) {
    assert.throws(() => createTarget(name, 1, one));
  }
  for (const value of [-513, 512, NaN, Infinity, "1"]) assert.throws(() => createTarget("X", value, one));
  for (const low of [NaN, null, 0, -0.001, -4, 1]) assert.throws(() => createTarget("X", 0, one, low));
  for (const weights of ["", "AA", "AB==", "AAAAAA", food.weights, "xx%xx", "AACR!"]) {
    assert.throws(() => createTarget("X", 0, weights));
  }
  for (const labels of [["A", "A", "C", "D"], ["A", "B", "C"], ["a", "B", "C", "D"]]) {
    assert.throws(() => createFour("", labels, food.weights));
  }
  assert.throws(() => createFour("", food.labels, one));
  assert.throws(() => encodeModel({ ...food, maybeThreshold: 0 }));
});

test("reader rejects unsupported, noncanonical, malformed or truncated model data", () => {
  const raw = encodeModel(curry);
  const bytes = decodeBase44(raw.slice(4));
  for (const text of [
    null, "TQR1:AAAA", "TQR2:AAAA", "TQR3:AAAA", "TQV:0" + raw.slice(4), "TQV:" + "A".repeat(119),
    "TQV:" + encodeBase44(bytes.slice(0, -1)),
    "TQV:" + encodeBase44(Uint8Array.of(82, 0, 1, 255, 0, 0, 0, 0, 144)),
    "TQV:" + encodeBase44(Uint8Array.of(70, 53, 1))
  ]) assert.throws(() => decodeModel(text), /Invalid TensorQR/);
});

test("URL escaping preserves a literal %25 in the standalone Base44 data", () => {
  const model = createTarget("X10928", 2, one);
  const text = encodeModel(model);
  assert.ok(text.includes("%25"));
  assert.ok(modelHash(model).includes("%2525"));
  for (const input of [text, modelHash(model), "https://example.org/" + modelHash(model)]) {
    assert.deepEqual(modelFromText(input), model);
  }
});

test("inspection CNNs retain their weights, name and optional Maybe range", () => {
  for (const model of [crack, bolt]) {
    const weights = Buffer.from(model.weights, "base64");
    assert.equal(weights[0], 0xc1);
    assert.equal(weights.length, 65);
    assert.equal(model.kind, "cnn");
    const cut = Math.ceil(predict(model, gray(128)).score * 64) / 64;
    const maybe = createTarget(model.name, cut, model.weights, cut - 0.125);
    assert.equal(predict(decodeModel(encodeModel(maybe)), gray(128)).label, "maybe " + model.name);
    assert.throws(() => createTarget(model.name, cut, weights.subarray(0, 64).toString("base64")));
    assert.throws(() => createTarget(model.name, cut, Buffer.concat([weights, Buffer.of(0)]).toString("base64")));
  }
});
