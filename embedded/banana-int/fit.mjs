// node fit.mjs DATA_DIRECTORY OUTPUT.bin
// Each training record starts with 0 or 1 followed by a 32 x 32 RGB crop.
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";

const [directory, output] = process.argv.slice(2);
function records(split) {
  const data = readFileSync(join(directory, split + "32.bin"));
  if (!data.length || data.length % 3073) throw Error("Invalid record length");
  const rows = [];
  for (let i = 0; i < data.length; i += 3073) {
    if (data[i] > 1) throw Error("Expected a binary label");
    rows.push({rgb: data.subarray(i + 1, i + 3073), label: data[i]});
  }
  return rows;
}

function score(rgb, [a, b, c, d, e]) {
  let sum = 0;
  for (let y = 8; y < 24; y++) {
    for (let x = 8; x < 24; x++) {
      const i = (y * 32 + x) * 3;
      const r = rgb[i], g = rgb[i+1], blue = rgb[i+2];
      sum += Math.max(0, a*r + b*g + c*blue + d*32 + e*Math.abs(r - g));
    }
  }
  return sum / 4096;
}

const train = records("train");
const validation = records("val");

// Fit the integer threshold and keep a smooth penalty for scores close to it.
// Taking square roots reduces the effect of particularly saturated images.
function fit(weights) {
  const scores = train.map(row => score(row.rgb, weights));
  const bins = new Int32Array(257);
  const means = [0, 0];
  let hits = 0;
  train.forEach(({label}, i) => {
    hits += label;
    bins[Math.min(256, Math.ceil(scores[i]))] += label ? -1 : 1;
    means[label] += Math.sqrt(scores[i]);
  });
  if (hits * 2 !== train.length) throw Error("Use balanced training records");
  const pos = means[1] / hits, neg = means[0] / hits;
  const scale = 3 / Math.max(0.01, pos - neg);
  let best = Infinity, correct, cut;
  for (let j = 0; j < 256; j++) {
    hits += bins[j];
    const cost = train.length - hits + 2 * scale * Math.abs(Math.sqrt(j) - (pos + neg) / 2);
    if (cost < best) {
      best = cost;
      cut = j;
      correct = hits;
    }
  }
  let loss = 0.9 * (train.length - correct);
  train.forEach(({label}, i) => {
    const margin = (Math.sqrt(scores[i]) - Math.sqrt(cut)) * scale;
    loss += Math.log1p(Math.exp(label ? -margin : margin));
  });
  return {weights, cut, loss, correct};
}

function optimize(start) {
  let best = fit(start);
  for (const step of [8, 4, 2, 1]) {
    for (let repeat = 0; repeat < 3; repeat++) {
      const before = best;
      for (const index of [3, 4, 1, 0, 2]) {
        for (const sign of [1, -1]) {
          const weights = best.weights.slice();
          weights[index] += sign * step;
          const next = fit(weights);
          if (next.loss < best.loss) best = next;
        }
      }
      if (before === best) break;
    }
  }
  best.validation = validation.filter(row =>
    Number(score(row.rgb, best.weights) > best.cut) === row.label).length;
  return best;
}

// Choose the starting point by validation accuracy, breaking ties by training loss.
const trials = [[0,16,-16,-8,-16], [2,2,-4,-1,-4], [8,8,-16,0,-32], [4,4,-8,0,0],
                [8,0,-8,-2,-8], [0,16,-16,4,-8], [8,8,-16,0,-64]].map(optimize);
trials.sort((a,b) => b.validation - a.validation || a.loss - b.loss);
const winner = trials[0];
writeFileSync(output, Buffer.from([...Buffer.from("JBanana"), winner.cut, ...winner.weights]));
console.log(winner);
