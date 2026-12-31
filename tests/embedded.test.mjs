import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodeBase44, encodeBase44 } from "../docs/base44.js";
import { decodeModel, encodeModel, predict } from "../docs/compact.js";
import { food, crack, bolt } from "../docs/presets.js";
import { decodeMatrix } from "../docs/research/qr/read.js";
import { makeQR } from "../docs/research/qr/write.js";

const read = name => readFileSync(new URL("../docs/embedded/" + name, import.meta.url));
const models = JSON.parse(read("models.json"));
const currentCode = encodeModel(food);

// Frozen Cortex-M4F measurements. The browser's Wasm size is unrelated.
const measurements = {
  "crack-stream": [1, 2, 48, 12],
  //        QR, model, code and constants, stack
  current: [5, 79, 1239, 592],
  unary:   [5, 80, 936, 292],
  packed:  [6, 104, 828, 288],
  folded:  [10, 202, 532, 76],
  tiny:    [5, 66, 234, 32],
  "banana-web":    [4, 56, 656, 112],
  "banana-linear": [5, 82, 644, 220],
  "banana-one":    [1, 13, 210, 20],
  "banana-int":    [1, 13, 170, 36],
  "crack-cnn":  [5, 75, 644, 164],
  "bolt-cnn":   [5, 78, 644, 164],
  "crack-edge": [3, 38, 466, 192],
  "bolt-edge":  [3, 41, 466, 192],
  "crack-lines": [1, 11, 238, 56],
  "bolt-rings":  [2, 26, 270, 48],
  "crack-diagonal": [1, 8, 114, 20],
  "bolt-strips": [1, 13, 108, 20],
  "crack-bands": [1, 11, 100, 20],
  "bolt-bands": [1, 11, 100, 20],
  "crack-slant": [1, 8, 88, 20],
  "bolt-tint": [1, 11, 88, 16],
  "bolt-axis": [1, 11, 86, 16],
  "crack-recall": [1, 8, 88, 20],
  "crack-center": [1, 4, 88, 20],
  "bolt-center": [1, 4, 88, 20]
};

const binaryMatrices = {
  "crack-stream": [[3372, 182], [94, 3837]],
  "banana-web": [[102, 26], [20, 108]],
  "banana-linear": [[104, 24], [28, 100]],
  "banana-one": [[98, 30], [20, 108]],
  "banana-int": [[105, 23], [32, 96]],
  "crack-cnn": [[3497, 57], [39, 3892]],
  "bolt-cnn": [[71, 2], [5, 17]],
  "crack-edge": [[3538, 16], [27, 3904]],
  "bolt-edge": [[70, 3], [1, 21]],
  "crack-lines": [[3540, 14], [20, 3911]],
  "bolt-rings": [[71, 2], [0, 22]],
  "crack-diagonal": [[3527, 27], [21, 3910]],
  "bolt-strips": [[69, 4], [0, 22]],
  "crack-bands": [[3502, 52], [141, 3790]],
  "bolt-bands": [[63, 10], [5, 17]],
  "crack-slant": [[3489, 65], [60, 3871]],
  "bolt-tint": [[69, 4], [0, 22]],
  "bolt-axis": [[68, 5], [0, 22]],
  "crack-recall": [[3431, 123], [25, 3906]],
  "crack-center": [[3498, 56], [276, 3655]],
  "bolt-center": [[59, 14], [5, 17]]
};

test("Embedded reports separate measurements for food, banana and both inspection tasks", () => {
  assert.deepEqual(models.map(m => m.id).sort(), Object.keys(measurements).sort());
  for (const { id, task, version, model, code, stack, matrix } of models) {
    const bytes = Buffer.from(model, "base64");
    assert.equal(bytes.toString("base64"), model);
    assert.deepEqual([version, bytes.length, code, stack], measurements[id], id);
    assert.equal(task, id.includes("-") ? id.split("-")[0] : "food");
    if (task !== "food") {
      assert.deepEqual(matrix, binaryMatrices[id]);
      continue;
    }
    assert.deepEqual(matrix, id === "tiny"
      ? [[22, 8, 8, 2], [4, 19, 1, 5], [11, 4, 14, 2], [8, 9, 5, 18]]
      : [[27, 3, 4, 6], [2, 25, 1, 1], [1, 1, 27, 2], [2, 5, 6, 27]], id);
  }
});

// Exercise all four outputs without downloading the training or test photos.
const patterns = [[1, 256], [3, 256], [35, 256], [160, 256], [69, 255], [170, 255]];
const inputs = patterns.map(([step, modulus]) => Uint8Array.from({ length: 3072 }, (_, i) => i * step % modulus));
inputs.push(new Uint8Array(3072).fill(255));
const reference = inputs.map(rgb => predict(food, rgb).index);
// Folded weights are requantized. Tiny uses a separately trained model.
const expected = {
  "crack-stream": [1, 1, 1, 1, 1, 0, 0],
  folded: [1, 2, 3, 0, 2, 3, 2], tiny: [1, 1, 1, 2, 2, 3, 0],
  "banana-web": [0, 0, 0, 0, 0, 1, 0], "banana-linear": [0, 0, 0, 0, 0, 1, 1],
  "banana-one": [0, 0, 1, 1, 1, 1, 0], "banana-int": [0, 0, 1, 0, 1, 0, 0],
  "crack-cnn": [1, 1, 1, 1, 1, 0, 0], "crack-edge": [1, 1, 1, 1, 1, 0, 0],
  "bolt-cnn": [0, 0, 0, 0, 0, 0, 1], "bolt-edge": [0, 0, 0, 0, 0, 1, 1],
  "crack-lines": [1, 1, 1, 1, 1, 0, 0], "bolt-rings": [0, 0, 0, 0, 0, 1, 1],
  "crack-diagonal": [0, 1, 1, 0, 1, 0, 0], "bolt-strips": [0, 0, 0, 1, 0, 1, 1],
  "crack-bands": [0, 0, 1, 1, 1, 0, 0], "bolt-bands": [1, 1, 0, 0, 0, 1, 1],
  "crack-slant": [1, 1, 1, 0, 1, 1, 0], "bolt-tint": [0, 0, 0, 0, 0, 1, 1],
  "bolt-axis": [0, 0, 0, 1, 1, 1, 1], "crack-recall": [1, 1, 1, 0, 1, 1, 0],
  "crack-center": [1, 1, 1, 1, 1, 0, 0], "bolt-center": [1, 1, 0, 0, 0, 1, 1]
};

for (const [budget, single, shared, tags] of [
  [124, ["crack-diagonal", "bolt-strips"], "bands", "XY"],
  [99, ["crack-slant", "bolt-tint"], "center", "VW"]
]) {
  test(`Inspection fits ${budget} B per task with names or for both tasks with ${shared}`, () => {
    const row = id => models.find(m => m.id === id);
    const raw = m => Buffer.from(m.model, "base64");
    for (const [id, label] of [[single[0], "Crack"], [single[1], "Hex bolt"]]) {
      const m = row(id);
      assert.ok(m.code + raw(m).length <= budget);
      assert.equal(raw(m).toString("ascii", 1, 1 + label.length), label);
    }
    const crack = row("crack-" + shared), bolt = row("bolt-" + shared);
    assert.equal(crack.engine, bolt.engine);
    assert.equal(crack.code, bolt.code);
    assert.ok(crack.code + raw(crack).length + raw(bolt).length <= budget);
    assert.equal(String.fromCharCode(raw(crack)[0], raw(bolt)[0]), tags);
  });
}

test("Recall and Axis keep the label and inference code within 100 B each", () => {
  for (const [id, name] of [["crack-recall", "Crack"], ["bolt-axis", "Hex bolt"]]) {
    const row = models.find(m => m.id === id);
    const raw = Buffer.from(row.model, "base64");
    assert.equal(raw.toString("ascii", 1, 1 + name.length), name);
    assert.ok(row.code + raw.length <= 100);
  }
});

test("The single-feature baseline reuses the exact V1 Banana QR from Research", () => {
  const {weights, sets} = JSON.parse(read("../research/results.json"));
  const source = sets.find(s => s.target === "banana" && s.id === "first").rows.find(r => r.version === 1);
  const row = models.find(m => m.id === "banana-one");
  assert.equal(row.model, weights[source.code]);
  assert.deepEqual([row.matrix[1][1], row.matrix[0][0]], [source.tp, source.tn]);
});

for (const { id, task, engine = id, version, model } of models) {
  test(`Embedded ${id} runs its smallest V${version}-M payload in standalone Wasm`, async () => {
    const alpha = id === "current" || id === "banana-web" || engine === "inspection-cnn";
    const raw = Uint8Array.from(Buffer.from(model, "base64"));
    const code = "TQV:" + encodeBase44(raw);
    if (id === "current") assert.equal(code, currentCode);
    const payload = alpha ? new TextEncoder().encode(code) : raw;
    if (version > 1) assert.throws(() => makeQR(payload, version - 1, alpha), RangeError);
    const { bits, size } = makeQR(payload, version, alpha);
    assert.equal(size, 17 + 4 * version);
    const scanned = decodeMatrix(bits, size);
    assert.deepEqual(scanned, payload);
    const bytes = alpha ? decodeBase44(new TextDecoder().decode(scanned).slice(4)) : scanned;
    assert.deepEqual(bytes, raw);

    const { instance } = await WebAssembly.instantiate(read(engine + ".wasm"));
    const { memory, __heap_base, tq_predict } = instance.exports;
    const ram = new Uint8Array(memory.buffer);
    const address = __heap_base.value, image = address + 256;
    ram.set(bytes, address);
    if (id === "crack-stream") {
      assert.deepEqual([...bytes], [67, 32]);
      const rgb = new Uint8Array(64 * 64 * 3);
      for (const [drops, delta, result] of [[32, 45, 0], [33, 44, 0], [33, 45, 1]]) {
        rgb.fill(0);
        for (let i = 0; i < drops; ++i) rgb[i * 12 + 2] = delta;
        ram.set(rgb, image);
        assert.equal(tq_predict(address, 2, image), result);
      }
    }
    const results = inputs.map(rgb => {
      if (id === "crack-stream") ram.fill(0, image, image + 12288);
      ram.set(rgb, image);
      return tq_predict(address, bytes.length, image);
    });
    assert.deepEqual(results, expected[id] ?? reference);
    if (engine === "inspection-cnn") {
      const main = task === "bolt" ? bolt : crack;
      assert.equal(encodeModel(main), code);
      assert.deepEqual(results, inputs.map(rgb => predict(main, rgb).index));
    }
    if (id === "banana-web") {
      const main = decodeModel(code);
      assert.equal(main.name, "Banana");
      assert.deepEqual(results, inputs.map(rgb => predict(main, rgb).index));
    }
    if (engine.startsWith("inspection-") && engine !== "inspection-cnn" && engine !== "inspection-edge") {
      assert.equal(tq_predict(address, bytes.length - 1, image), -1);
      assert.equal(tq_predict(address, bytes.length + 1, image), -1);
      assert.equal(tq_predict(0, bytes.length, image), -1);
      assert.equal(tq_predict(address, bytes.length, 0), -1);
    }
    if (engine === "inspection-lines" || engine === "inspection-rings") {
      ram[address + 1] = 0;
      assert.equal(tq_predict(address, bytes.length, image), -1);
      ram[address + 1] = bytes[1];
    }
    assert.equal(tq_predict(address, 0, image), -1);
    ram[address] = 0;
    assert.equal(tq_predict(address, bytes.length, image), -1);
  });
}
