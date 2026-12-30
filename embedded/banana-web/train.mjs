// Fit the R format using only the 32 × 32 histogram entries in the first bank.
// Run with the directory containing train32.bin and val32.bin, then an output path.
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {descriptor} from "../../docs/research/legacy/hotdog/alt/vote.js";
import {createTarget, encodeModel} from "../../docs/compact.js";
import {decodeBase44} from "../../docs/base44.js";

const [folder, output] = process.argv.slice(2);
const columns = Array.from({length: 120}, (_, i) =>
  47 * Math.floor(i / 6) + 11 + 6 * (i % 6));

function samples(split) {
  const data = readFileSync(join(folder, split + "32.bin"));
  if (!data.length || data.length % 3073) throw Error("Expected label + 32 × 32 RGB records.");
  const rows = [];
  for (let i = 0; i < data.length; i += 3073) {
    const x = descriptor(data.subarray(i + 1, i + 3073));
    rows.push({y: data[i] ? 1 : -1, x: columns.map(j => x[j] - 96)});
  }
  return rows;
}

const training = samples("train"), validation = samples("val");
const mean = columns.map((_, j) => training.reduce((s, r) => s + r.x[j], 0) / training.length);
const centered = training.map(r => ({y: r.y, x: r.x.map((v, i) => v - mean[i])}));

// Ridge regression by coordinate descent on the centered training features.
function fit(indices, penalty) {
  const residual = centered.map(r => r.y);
  const norm = columns.map((_, j) => centered.reduce((s, r) => s + r.x[j] ** 2, penalty));
  const weights = columns.map(() => 0);
  for (let step = 0; step < 60; step++) {
    for (const j of indices) {
      let dot = -penalty * weights[j];
      for (let i = 0; i < centered.length; i++) dot += centered[i].x[j] * residual[i];
      const change = dot / norm[j];
      weights[j] += change;
      for (let i = 0; i < centered.length; i++) residual[i] -= centered[i].x[j] * change;
    }
  }
  return weights;
}

// Equal validation class sizes. Favor the weaker class, then overall accuracy
// and the widest gap between the two nearest scores at the decision boundary.
function evaluate(weights) {
  const sorted = validation.map(r => ({
    y: r.y, score: weights.reduce((s, w, i) => s + w * r.x[i], 0)
  })).sort((a, b) => a.score - b.score);
  let tp = sorted.filter(r => r.y > 0).length, tn = 0;
  for (let i = 1; i < sorted.length; ++i) {
    if (sorted[i - 1].y > 0) tp--;
    else tn++;
    const lo = sorted[i - 1].score, hi = sorted[i].score;
    if (lo === hi) continue;
    const cut = Math.floor((lo + hi) / 2);
    const rank = 1000 * Math.min(tp, tn) + tp + tn + (hi - lo) / (sorted.at(-1).score - sorted[0].score);
    if (!best || rank > best.rank) best = {rank, weights, cut, tp, tn};
  }
}

let best;
const indices = columns.map((_, i) => i);
for (const penalty of [1e4, 1e5, 1e6]) {
  const initial = fit(indices, penalty);
  const order = indices.toSorted((a, b) => Math.abs(initial[b]) - Math.abs(initial[a]));
  for (const count of [12, 22, 34]) {
    const raw = fit(order.slice(0, count), penalty);
    for (const levels of [4, 7, 10]) {
      const scale = levels / Math.max(...raw.map(Math.abs));
      evaluate(raw.map(w => Math.max(-8, Math.min(7, Math.round(w * scale)))));
    }
  }
}

const bank = [0];
best.weights.forEach((w, j) => {
  if (w) bank.push(columns[j] & 255, ((w + 8) << 4) | (columns[j] >> 8));
});
const model = createTarget("Banana", best.cut / 64, Buffer.from(bank).toString("base64"));
const bytes = decodeBase44(encodeModel(model).slice(4));
writeFileSync(output, bytes);
console.log({validation: {tp: best.tp, tn: best.tn}, bytes: bytes.length, model});
