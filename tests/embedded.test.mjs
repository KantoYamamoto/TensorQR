import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodeBase44 } from "../docs/base44.js";
import { encodeModel, predict } from "../docs/compact.js";
import { food } from "../docs/presets.js";
import { decodeMatrix } from "../docs/research/qr/read.js";
import { makeQR } from "../docs/research/qr/write.js";

const read = name => readFileSync(new URL("../docs/embedded/" + name, import.meta.url));
const models = JSON.parse(read("models.json"));
const currentCode = encodeModel(food);

// Frozen Cortex-M4F measurements. The browser's Wasm size is unrelated.
const measurements = {
  //        QR, model, code and constants, stack
  current: [5, 79, 1239, 592],
  unary:   [5, 80, 936, 292],
  packed:  [6, 104, 828, 288],
  folded:  [10, 202, 532, 76],
  tiny:    [5, 66, 234, 32]
};

test("Embedded publishes five measured builds and their 140-image results", () => {
  assert.deepEqual(models.map(m => m.id).sort(), Object.keys(measurements).sort());
  for (const { id, version, model, code, stack, matrix } of models) {
    const bytes = Buffer.from(model, "base64");
    assert.equal(bytes.toString("base64"), model);
    assert.deepEqual([version, bytes.length, code, stack], measurements[id], id);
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
const expected = { folded: [1, 2, 3, 0, 2, 3, 2], tiny: [1, 1, 1, 2, 2, 3, 0] };

for (const { id, version, model } of models) {
  test(`Embedded ${id} runs its smallest V${version}-M payload in standalone Wasm`, async () => {
    const current = id === "current";
    const raw = Uint8Array.from(Buffer.from(model, "base64"));
    if (current) assert.match(currentCode, /^TQV:/);
    const payload = current ? new TextEncoder().encode(currentCode) : raw;
    assert.throws(() => makeQR(payload, version - 1, current), RangeError);
    const { bits, size } = makeQR(payload, version, current);
    assert.equal(size, 17 + 4 * version);
    const scanned = decodeMatrix(bits, size);
    assert.deepEqual(scanned, payload);
    const bytes = current ? decodeBase44(new TextDecoder().decode(scanned).slice(4)) : scanned;
    assert.deepEqual(bytes, raw);

    const { instance } = await WebAssembly.instantiate(read(id + ".wasm"));
    const { memory, __heap_base, tq_predict } = instance.exports;
    const ram = new Uint8Array(memory.buffer);
    const address = __heap_base.value, image = address + 256;
    ram.set(bytes, address);
    const results = inputs.map(rgb => {
      ram.set(rgb, image);
      return tq_predict(address, bytes.length, image);
    });
    assert.deepEqual(results, expected[id] ?? reference);
    assert.equal(tq_predict(address, 0, image), -1);
    ram[address] = 0;
    assert.equal(tq_predict(address, bytes.length, image), -1);
  });
}
