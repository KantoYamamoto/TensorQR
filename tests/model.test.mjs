import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { decodeModel, encodeModel, packConv, predict, trainPalette } from "../docs/model.js";
import { curry, dishes } from "../docs/samples.js";

function payload(fields) {
  return "TQR1:" + Buffer.from(JSON.stringify(fields)).toString("base64");
}

function solid(r, g, b) {
  const rgb = new Uint8Array(3072);
  for (let i = 0; i < rgb.length; i += 3) rgb.set([r, g, b], i);
  return rgb;
}

const red = solid(255, 0, 0);
const yellow = solid(255, 255, 0);
const blue = solid(0, 0, 255);

test("built-in models reproduce the iOS QR payloads byte for byte", () => {
  // Digests of Classifier.curry.payload and Classifier.dishes.payload in Swift.
  for (const [model, digest] of [
    [curry, "d37ca993ec4243637f757f85133f5715aea1042e8e33ecfc967fc40cd26b1673"],
    [dishes, "5281d3e8ade1fd19453fbc6497ae4ddf772b5ccfcee09f221ba110f3b58ec7a4"],
  ]) {
    const code = encodeModel(model);
    assert.equal(createHash("sha256").update(code).digest("hex"), digest);
    assert.deepEqual(decodeModel(code), model);
    assert.equal(encodeModel(decodeModel(payload({ ...model, extra: 1 }))), code);
  }
});

test("asymmetric RGB inputs give the same labels and scores as Swift", () => {
  for (const [seed, model, label, index, score] of [
    [0, curry, "カレー以外", 0, -0.21773404],
    [2, curry, "カレー", 1, 0.21677728],
    [0, dishes, "カプチーノ", 2, 0.5174433],
    [3, dishes, "ラーメン", 3, 0.51458585],
  ]) {
    const rgb = new Uint8Array(3072);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        rgb.set([8 * x + seed * 41, 7 * y + seed * 11, x * y + seed * 21], 3 * (y * 32 + x));
      }
    }
    const result = predict(model, rgb);
    assert.equal(result.label, label);
    assert.equal(result.index, index);
    assert.ok(Math.abs(result.score - score) < 1e-5);
  }
});

test("packing conv9 preserves weight order and the strict threshold comparison", () => {
  const values = [...curry.weights].flatMap(char => {
    const pair = char.charCodeAt(0) % 81;
    return [Math.floor(pair / 9) / 8 - 0.5, pair % 9 / 8 - 0.5];
  });
  assert.deepEqual(packConv(curry.name, curry.labels, values, curry.threshold), curry);
  const zero = packConv("テスト", ["以下", "超"], new Float32Array(450), 0);
  assert.deepEqual(predict(zero, red), { label: "以下", score: 0, index: 0 });
  assert.equal(predict({ ...zero, threshold: -1 }, red).index, 1);
  for (const invalid of [0.2, -0.625, 0.625, NaN, Infinity, "0"]) {
    assert.throws(() => packConv("X", ["A", "B"], [...values.slice(1), invalid], 0));
  }
  assert.throws(() => packConv("X", ["A", "B"], values.slice(1), 0));
});

test("a palette learns multiple examples and survives sharing without photos", () => {
  const model = trainPalette("色", ["暖色", "寒色"], [[red, yellow], [blue]]);
  const shared = decodeModel(encodeModel(model));
  assert.deepEqual(shared, model);
  assert.equal(atob(shared.weights).length, 128);
  for (const image of [red, yellow]) {
    const result = predict(shared, image);
    assert.equal(result.label, "暖色");
    assert.ok(Math.abs(result.score - Math.SQRT1_2) < 1e-6);
  }
  assert.deepEqual(predict(shared, blue), { label: "寒色", index: 1, score: 1 });
  const swapped = trainPalette("色", model.labels, [[blue], [red]]);
  assert.equal(predict(swapped, red).index, 1);
  assert.equal(predict(swapped, yellow).index, 0); // First label wins ties.
});

test("palette training enforces sample limits, pixel shape and distinct colors", () => {
  for (const samples of [
    [[red]], [[red], []], [[red], [red]], [[red], [solid(192, 1, 1)]],
    [[red], Array(6).fill(blue)], [[red], [new Uint8Array(3071)]],
  ]) {
    assert.throws(() => trainPalette("色", ["赤", "青"], samples));
  }
  assert.throws(() => predict(curry, new Uint8Array(3073)));
  assert.throws(() => predict(dishes, new Float32Array(3072)));
});

test("decoder rejects invalid formats, byte sizes, names and duplicate labels", () => {
  for (const code of [
    "https://example.org", "TQR2:e30=", "TQR1:%%%", "TQR1:/w==", "TQR1:" + "A".repeat(1496),
    encodeModel(curry) + "\n", payload(null), payload({ ...curry, kind: "unknown" }),
  ]) assert.throws(() => decodeModel(code));
  for (const name of ["", " 前", "後 ", "A\nB", "A\u200bB", "色".repeat(21)]) {
    assert.throws(() => decodeModel(payload({ ...curry, name })));
  }
  for (const labels of [["é", "e\u0301"], ["色".repeat(13), "B"], ["A"], ["A", "B", "C"]]) {
    assert.throws(() => decodeModel(payload({ ...curry, labels })));
  }
});

test("decoder rejects invalid thresholds and malformed tensors", () => {
  for (const threshold of [undefined, null, "0", -1.01, 1, 0.999999999]) {
    assert.throws(() => decodeModel(payload({ ...curry, threshold })));
  }
  for (const weights of ["あ".repeat(75), "\n".repeat(225), "(".repeat(224), "(".repeat(226)]) {
    assert.throws(() => decodeModel(payload({ ...curry, weights })));
  }
  for (const weights of ["%", btoa("x".repeat(255)), btoa("x".repeat(192) + "\0".repeat(64))]) {
    assert.throws(() => decodeModel(payload({ ...dishes, weights })));
  }
  assert.throws(() => decodeModel(payload({ ...dishes, threshold: 0 })));
});
