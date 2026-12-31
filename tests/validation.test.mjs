import assert from "node:assert/strict";
import {test} from "node:test";
import {assess, cropKey, falseAlarmLimit, firstError, minimum, missLimit, upperLimit} from "../docs/embedded/validation.js";

test("The 1% miss and 5% false alarm check uses four one-sided bounds with 95% family coverage", () => {
  assert.equal(minimum(missLimit), 437);
  assert.equal(minimum(falseAlarmLimit), 86);
  assert.equal(assess(436, 0, missLimit).status, "Inconclusive");
  assert.equal(assess(437, 0, missLimit).status, "Within limit");
  assert.equal(assess(437, 1, missLimit).status, "Inconclusive");
  assert.equal(assess(3931, 60, missLimit).status, "Over limit");
  assert.equal(assess(0, 0, falseAlarmLimit).status, "No photos");
  assert.equal(assess(85, 0, falseAlarmLimit).status, "Inconclusive");
  assert.equal(assess(86, 0, falseAlarmLimit).status, "Within limit");
  assert.equal(assess(86, 1, falseAlarmLimit).status, "Inconclusive");
  assert.equal(assess(73, 4, falseAlarmLimit).status, "Over limit");
  assert.equal(upperLimit(21, 21), 1);
  assert.equal(upperLimit(0, 0), null);
  for (const k of [-1, 0.5, 101, NaN]) assert.throws(() => upperLimit(k, 100));
  // Independent small-sample CDF calculation from the zero-error term.
  for (const [k, n] of [[0, 22], [4, 73], [3, 200], [21, 22], [1, 121], [30, 120]]) {
    const p = upperLimit(k, n);
    let term = (1 - p) ** n, sum = term;
    for (let j = 1; j <= k; j++) {
      term *= (n + 1 - j) * p / (j * (1 - p));
      sum += term;
    }
    assert.ok(Math.abs(sum - 0.0125) < 1e-12);
  }
  assert.ok(Math.abs(upperLimit(60, 3931) - 0.020256398577) < 1e-10);
});

test("Stress test visits each brightness and rotation once, with saturation and unchanged RGB order", () => {
  const rgb = new Uint8Array(3072).fill(128);
  rgb.set([10, 20, 255]);
  const corners = [0, 31, 1023, 992].map(i => 3 * i);
  const seen = new Set();
  const error = firstError(rgb, 1, sample => {
    const index = corners.find(i => sample[i] < 48);
    const delta = sample[300] - 128;
    assert.ok(Math.abs(delta) <= 16);
    assert.equal(sample[index], Math.max(0, 10 + delta));
    assert.equal(sample[index + 1], 20 + delta);
    assert.equal(sample[index + 2], Math.min(255, 255 + delta));
    seen.add(index + "/" + delta);
    return 1;
  });
  assert.equal(error, null);
  assert.equal(seen.size, 132);
  assert.deepEqual(firstError(rgb, 1, () => 0), {degrees: 0, offset: 0});
  assert.deepEqual(firstError(rgb, 0, s => Number(s[93] === 26)), {degrees: 90, offset: 16});
  assert.throws(() => firstError(rgb, 1, () => -1));
  assert.throws(() => firstError(rgb.subarray(1), 0, () => 0));
  assert.throws(() => firstError(rgb, 5, () => 0));
});

test("A rotated copy cannot add an independent observation", () => {
  const a = new Uint8Array(3072), b = new Uint8Array(3072);
  a.set([1, 2, 3], 0);
  b.set([1, 2, 3], 93);
  assert.equal(cropKey(a), cropKey(b));
  assert.notEqual(cropKey(a), cropKey(new Uint8Array(3072)));
});
