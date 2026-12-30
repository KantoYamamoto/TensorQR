// Select using the validation split, then evaluate the exported model using the web predictor.
import { readFileSync, writeFileSync } from "node:fs";
import { createFour, predict, encodeModel, decodeModel } from "../docs/model.js";

const labels = ["Curry", "Beef bowl", "Cappuccino", "Ramen"];
function load(seed) {
  const bytes = readFileSync(`weights-${seed}.bin`);
  if (bytes.length !== 504 * 4) throw new Error("Expected 504 float32 weights.");
  return createFour("Food & drink", labels, new Float32Array(bytes.buffer, bytes.byteOffset, 504));
}

function evaluate(model, images) {
  const counts = labels.map(() => [0, 0, 0, 0]);
  const size = 1 + 32 * 32 * 3;
  if (!images.length || images.length % size) throw new Error("Incomplete image data.");
  for (let at = 0; at < images.length; at += size) {
    const { index } = predict(model, images.subarray(at + 1, at + size));
    counts[images[at]][index]++;
  }
  const totals = counts.map(row => row.reduce((a, b) => a + b));
  const correct = counts.map((row, i) => row[i]);
  const recall = correct.map((c, i) => c / totals[i]);
  const mean = recall.reduce((a, b) => a + b) / labels.length;
  return { mean, correct, totals, counts };
}

const seeds = process.argv.slice(2);
if (!seeds.length) throw new Error("Supply the seed numbers to compare.");
const validation = readFileSync("food-validation.bin");
const examples = readFileSync("food-examples.bin");
const candidates = seeds.map(seed => {
  const model = load(seed);
  const { mean, correct } = evaluate(model, validation);
  const matchesExamples = evaluate(model, examples).mean === 1;
  console.log("Validation", seed, mean.toFixed(4), correct, "matches examples", matchesExamples);
  return { seed, model, mean, matchesExamples };
});
const best = candidates.filter(run => run.matchesExamples).sort((a, b) => b.mean - a.mean)[0];
if (!best) throw new Error("No candidate classified all six demonstration photos correctly.");
const model = decodeModel(encodeModel(best.model));
writeFileSync("food.json", JSON.stringify(model, null, 2) + "\n");
console.log("Selected", best.seed);
console.log("Test", evaluate(model, readFileSync("food-test.bin")));
