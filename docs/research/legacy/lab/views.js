import { predict } from "../../../model.js";

// TQ8, TQA and TQH use four phase shifts in this order, each followed
// by its horizontal reflection. TQM uses only the first pair.
export function transform(rgb, view) {
  if (view === 0) return rgb;
  const result = new Uint8Array(3072);
  const dx = (view >> 1) & 1;
  const dy = (view >> 2) & 1;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const src = 3 * (Math.min(y + dy, 31) * 32 + Math.min(x + dx, 31));
      const dst = 3 * (y * 32 + (view & 1 ? 31 - x : x));
      for (let c = 0; c < 3; c++) result[dst + c] = rgb[src + c];
    }
  }
  return result;
}

export function predictAdaptive(model, rgb) {
  return predictVariant(model, rgb, true);
}

export function predictVariant(model, rgb, adaptive = false) {
  if (model.kind !== "conv4") throw new Error("Expected a four-class Tiny CNN.");
  const scores = [0, 0, 0, 0];
  let count = 0, first;
  for (let view = 0; view < 8; view++) {
    const output = predict(model, transform(rgb, view));
    for (let c = 0; c < scores.length; c++) scores[c] += output.scores[c];
    count++;
    if (count === 1) first = output.index;
    if (adaptive && count === 2 && first === output.index) break;
  }
  for (let c = 0; c < scores.length; c++) scores[c] /= count;
  const score = Math.max(...scores);
  const index = scores.indexOf(score);
  const result = { index, score, scores, label: model.labels[index] };
  if (adaptive) result.passes = count;
  return result;
}
