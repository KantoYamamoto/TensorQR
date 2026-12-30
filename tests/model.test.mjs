import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { classifyScore, createFour, createTarget, decodeModel, defaultMaybeThreshold, encodeModel, predict } from "../docs/model.js";
import { curry } from "../docs/samples.js";
import { dishes } from "./legacy-dishes.mjs";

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

test("original weights with Japanese names and labels reproduce iOS QR payloads byte for byte", () => {
  // Digests of Classifier.curry.payload and Classifier.dishes.payload in Swift.
  const iosCurry = { ...curry, name: "カレー判定", labels: ["カレー以外", "カレー"] };
  const iosDishes = { ...dishes, name: "料理と飲み物", labels: ["カレー", "牛丼", "カプチーノ", "ラーメン"] };
  for (const [model, digest] of [
    [iosCurry, "d37ca993ec4243637f757f85133f5715aea1042e8e33ecfc967fc40cd26b1673"],
    [iosDishes, "5281d3e8ade1fd19453fbc6497ae4ddf772b5ccfcee09f221ba110f3b58ec7a4"],
  ]) {
    const code = encodeModel(model);
    assert.equal(createHash("sha256").update(code).digest("hex"), digest);
    assert.deepEqual(decodeModel(code), model);
    assert.equal(encodeModel(decodeModel(payload({ ...model, extra: 1 }))), code);
  }
});

test("asymmetric RGB inputs give English labels with the same indices and scores as Swift", () => {
  for (const [seed, model, label, index, score] of [
    [0, curry, "not Curry", 0, -0.21773404],
    [2, curry, "Curry", 1, 0.21677728],
    [0, dishes, "Cappuccino", 2, 0.5174433],
    [3, dishes, "Ramen", 3, 0.51458585],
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

test("Maybe is a lower threshold and does not shift the positive boundary", () => {
  const model = createTarget("toast", 0.1, curry.weights, -0.2);
  for (const [score, label, index] of [
    [-0.20001, "not toast", 0], [-0.2, "not toast", 0],
    [-0.19999, "maybe toast", null], [0.1, "maybe toast", null],
    [0.10001, "toast", 1]
  ]) {
    const input = Math.fround(score);
    assert.deepEqual(classifyScore(model, input), { label, score: input, index });
  }
  assert.equal(defaultMaybeThreshold(0.1), 0);
  assert.equal(defaultMaybeThreshold(-0.01), -0.11);
  assert.equal(defaultMaybeThreshold(-0.99), -1);
  const noMaybe = { ...model, maybeThreshold: undefined };
  assert.equal(classifyScore(noMaybe, Math.fround(0.1)).label, "not toast");
});

test("invalid targets and overlapping thresholds are rejected, including at float precision", () => {
  const data = { target: "カレー", weights: curry.weights, threshold: 0.1 };
  const qr = fields => "TQR2:" + Buffer.from(JSON.stringify({ ...data, ...fields })).toString("base64");
  for (const maybeThreshold of [-1.1, null, "0.01", 0.1, 0.2, 0.09999999999]) {
    assert.throws(() => decodeModel(qr({maybeThreshold})));
  }
  for (const target of ["", " ", "x".repeat(33), null]) assert.throws(() => decodeModel(qr({target})));
  assert.throws(() => encodeModel({ ...dishes, maybeThreshold: 0.01 }));
  assert.equal(decodeModel(qr({maybeThreshold: 0})).maybeThreshold, 0);
});

test("packing conv9 preserves weight order and the strict threshold comparison", () => {
  const values = [...curry.weights].flatMap(char => {
    const pair = char.charCodeAt(0) % 81;
    return [Math.floor(pair / 9) / 8 - 0.5, pair % 9 / 8 - 0.5];
  });
  assert.deepEqual(createTarget(curry.name, curry.threshold, values), curry);
  const zero = createTarget("テスト", 0, new Float32Array(450));
  assert.deepEqual(predict(zero, red), { label: "not テスト", score: 0, index: 0 });
  assert.equal(predict({ ...zero, threshold: -1 }, red).index, 1);
  for (const invalid of [0.2, -0.625, 0.625, NaN, Infinity, "0"]) {
    assert.throws(() => createTarget("X", 0, [...values.slice(1), invalid]));
  }
  assert.throws(() => createTarget("X", 0, values.slice(1)));
});

test("four-class scores match four individual CNNs with the same first four layers", () => {
  const trunk = curry.weights.slice(0, 216);
  const heads = [0, 9, 18, 216].map(start => curry.weights.slice(start, start + 9));
  const packed = trunk + heads.join("");
  const model = createFour("Classes", ["A", "B", "C", "D"], packed);
  const values = [...packed].flatMap(char => {
    const pair = char.charCodeAt(0) % 81;
    return [Math.floor(pair / 9) / 8 - 0.5, pair % 9 / 8 - 0.5];
  });
  assert.equal(values.length, 504);
  assert.deepEqual(createFour(model.name, model.labels, values), model);
  for (const rgb of [red, blue, Uint8Array.from({ length: 3072 }, (_, i) => i * 57)]) {
    const scores = heads.map(head => predict({ ...curry, weights: trunk + head }, rgb).score);
    const score = Math.max(...scores);
    const index = scores.indexOf(score);
    assert.deepEqual(predict(model, rgb), { label: model.labels[index], index, score, scores });
  }
  const tied = createFour(model.name, model.labels, new Float32Array(504));
  assert.deepEqual(predict(tied, red), { label: "A", index: 0, score: 0, scores: [0, 0, 0, 0] });
});

test("four-class models require four distinct labels, 504 weights and no thresholds", () => {
  const valid = { name: "Test", labels: ["A", "B", "C", "D"], weights: "(".repeat(252) };
  const qr = fields => "TQR3:" + Buffer.from(JSON.stringify({ ...valid, ...fields })).toString("base64");
  const model = createFour(valid.name, valid.labels, valid.weights);
  assert.deepEqual(model, { kind: "conv4", ...valid });
  assert.equal(encodeModel(model), qr({}));
  assert.throws(() => decodeModel(payload(model))); // A TQR1 prefix must never select conv4.
  assert.throws(() => predict(model, new Uint8Array(3071)));
  for (const fields of [
    { labels: ["A", "B", "C"] }, { labels: ["A", "B", "C", "D", "E"] },
    { labels: ["é", "e\u0301", "C", "D"] }, { labels: ["A", "", "C", "D"] },
    { name: "色".repeat(21) }, { weights: curry.weights }, { weights: "(".repeat(253) },
    { weights: "(".repeat(251) + "\n" }, { threshold: 0 }, { maybeThreshold: -0.2 }
  ]) {
    assert.throws(() => decodeModel(qr(fields)));
    assert.throws(() => encodeModel({ ...model, ...fields }));
  }
  for (const weights of [new Float32Array(450), new Array(504).fill(0.2), new Array(504).fill(0.625)]) {
    assert.throws(() => createFour(valid.name, valid.labels, weights), /504/);
  }
});

test("existing photo models retain their labels, scores and weights when shared", () => {
  // Previously created from red and yellow for the first label, blue for the second.
  const model = {
    kind: "palette", name: "色", labels: ["暖色", "寒色"],
    weights: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAtAAAAAAAAAAAAAAAtAAAAAAAAP8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
  };
  const shared = decodeModel(encodeModel(model));
  assert.deepEqual(shared, model);
  assert.equal(atob(shared.weights).length, 128);
  for (const image of [red, yellow]) {
    const result = predict(shared, image);
    assert.equal(result.label, "暖色");
    assert.ok(Math.abs(result.score - Math.SQRT1_2) < 1e-6);
  }
  assert.deepEqual(predict(shared, blue), { label: "寒色", index: 1, score: 1 });
});

test("all model types require a 32 by 32 RGB image", () => {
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
