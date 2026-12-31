// Two error rates per task and one preselected classifier per task.
// Bonferroni allocation gives simultaneous coverage of at least 95%.
const alpha = 0.05 / 4;
export const missLimit = 0.01;
export const falseAlarmLimit = 0.05;
export const minimum = limit => Math.ceil(Math.log(alpha) / Math.log1p(-limit));

// One-sided Clopper–Pearson upper limit. Invert P(X <= errors) = alpha
// on the interval above the observed rate. Sum relative to the final
// term, where the binomial probabilities are largest in this tail.
export function upperLimit(errors, count) {
  if (!Number.isSafeInteger(count) || !Number.isSafeInteger(errors) ||
      errors < 0 || errors > count) throw new RangeError("Invalid error count");
  if (!count) return null;
  if (!errors) return -Math.expm1(Math.log(alpha) / count);
  if (errors === count) return 1;
  let logChoose = 0;
  for (let i = 1; i <= Math.min(errors, count - errors); ++i) {
    logChoose += Math.log((count + 1 - i) / i);
  }
  let low = errors / count, high = 1;
  for (let step = 0; step < 52; ++step) {
    const p = (low + high) / 2;
    let term = 1, sum = 1;
    for (let i = errors; i > 0; --i) {
      term *= i * (1 - p) / ((count - i + 1) * p);
      sum += term;
      if (term < Number.EPSILON * sum) break;
    }
    const logCDF = logChoose + errors * Math.log(p) + (count - errors) * Math.log1p(-p) + Math.log(sum);
    if (logCDF > Math.log(alpha)) low = p;
    else high = p;
  }
  return high;
}

export function assess(count, errors, limit) {
  if (!(limit > 0 && limit < 1)) throw new RangeError("Invalid rate limit");
  const upper = upperLimit(errors, count);
  const status = !count ? "No photos" : errors / count > limit ? "Over limit"
    : upper > limit ? "Inconclusive" : "Within limit";
  return {count, errors, limit, upper, status};
}

function turn(rgb) {
  const side = Math.sqrt(rgb.length / 3);
  const rotated = new Uint8Array(rgb.length);
  for (let y = 0; y < side; ++y) {
    for (let x = 0; x < side; ++x) {
      const src = 3 * (side * y + x), dst = 3 * (side * x + side - 1 - y);
      rotated[dst] = rgb[src];
      rotated[dst + 1] = rgb[src + 1];
      rotated[dst + 2] = rgb[src + 2];
    }
  }
  return rotated;
}

// All four quarter turns of a crop count as the same test input.
export function cropKey(rgb) {
  let key = String.fromCharCode(...rgb);
  for (let i = 1; i < 4; i++) {
    rgb = turn(rgb);
    const candidate = String.fromCharCode(...rgb);
    if (candidate < key) key = candidate;
  }
  return key;
}

// A trial fails once if any transform fails. Check the original first.
// The returned counterexample records the clockwise angle and RGB offset.
export function firstError(rgb, label, predict) {
  if (![3072, 12288].includes(rgb.length) || (label !== 0 && label !== 1)) throw new RangeError("Invalid test crop");
  const adjusted = new Uint8ClampedArray(rgb.length);
  for (let degrees = 0; degrees < 360; degrees += 90) {
    if (degrees) rgb = turn(rgb);
    for (let n = 0; n <= 32; n++) {
      const offset = n === 0 ? 0 : n <= 16 ? -n : n - 16;
      if (offset) {
        for (let i = 0; i < rgb.length; ++i) adjusted[i] = rgb[i] + offset;
      }
      const prediction = predict(offset ? adjusted : rgb);
      if (prediction !== 0 && prediction !== 1) throw new Error("The classifier rejected an input.");
      if (prediction !== label) return {degrees, offset};
    }
  }
  return null;
}
