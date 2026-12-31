import {loadImage, embeddedPixels} from "../media.js";
import {assess, cropKey, falseAlarmLimit, firstError, minimum, missLimit} from "./validation.js";

const $ = selector => document.querySelector(selector);
const panel = $("#field");
const files = [$("#field-other"), $("#field-target")];
const form = $("#field-form"), run = $("#field-run"), message = $("#field-message");
const report = $("#field-report"), results = $("#field-results");
let current, generation = 0;

const evidence = {
  "crack-recall": "On a separate dataset (SDNET2018), Recall missed 5,692 of 8,484 cracked patches.",
  "crack-slant": "On a separate dataset (SDNET2018), Slant missed 6,258 of 8,484 cracked patches.",
  "crack-center": "On a separate dataset (SDNET2018), Center missed 7,140 of 8,484 cracked patches.",
  "bolt-tint": "On a separate monochrome set, Tint labeled all 310 screw crops as hex bolts.",
  "bolt-axis": "On a separate monochrome set, Axis labeled all 310 screw crops as hex bolts.",
  "bolt-center": "On a separate monochrome set, Center labeled 272 of 310 screw crops as hex bolts."
};

function resetResults() {
  generation++;
  results.hidden = true;
  results.replaceChildren();
  message.textContent = "";
  if (report.href) URL.revokeObjectURL(report.href);
  report.removeAttribute("href");
  report.hidden = true;
  run.disabled = files.some(input => !input.files.length);
}

export function setFieldModel(row) {
  if (current === row) return;
  current = row;
  resetResults();
  form.reset();
  run.disabled = true;
  panel.open = false;
  panel.hidden = !["bolt", "crack"].includes(row.task) || row.code + row.data.length > 100;
  const note = $("#field-note");
  note.hidden = panel.hidden;
  if (panel.hidden) return;
  note.textContent = "Field accuracy unverified. " + (evidence[row.id] ?? "Test on an independent batch before use.");
  $("#field-side").textContent = [row.side ?? 32, row.side ?? 32].join(" × ");
  $("#field-name").textContent = row.name;
  const crack = row.task === "crack";
  $("#field-positive").textContent = crack ? "Cracked concrete" : "Hex bolts";
  $("#field-negative").textContent = crack ? "Uncracked concrete" : "Other fasteners";
}

$("#field-min-target").textContent = minimum(missLimit);
$("#field-min-other").textContent = minimum(falseAlarmLimit);
for (const input of files) input.onchange = () => {
  $("#field-independent").checked = false;
  resetResults();
};
$("#field-independent").onchange = resetResults;

function summarize(label, trials) {
  const group = trials.filter(t => t.label === label);
  const original = group.filter(t => t.failure?.degrees === 0 && t.failure.offset === 0).length;
  const underStress = group.filter(t => t.failure).length;
  return {underStress, ...assess(group.length, original, label ? missLimit : falseAlarmLimit)};
}

function show(row, trials, independent) {
  const summaries = [summarize(1, trials), summarize(0, trials)];
  const lines = summaries.map(({errors, count, upper, limit, underStress}, index) => {
    const line = document.createElement("p");
    const name = index ? "False alarms" : "Misses";
    // Round the displayed bound up so a near miss never looks like a pass.
    const bound = independent ? " Upper limit " + (Math.ceil(upper * 10000) / 100).toFixed(2) +
      "% (target ≤" + (100 * limit) + "%)." : "";
    line.textContent = name + " · " + errors + "/" + count + " as taken." + bound +
      " With stress tests, " + underStress + "/" + count + " failed at least once.";
    return line;
  });
  const heading = document.createElement("strong");
  const status = !independent ? "Descriptive results only"
    : summaries.some(s => s.status === "Over limit") ? "Observed error exceeds target"
    : summaries.every(s => s.status === "Within limit") ? "Meets both targets for this setup as photographed"
    : "Inconclusive at the requested limits";
  heading.textContent = status;
  results.replaceChildren(heading, ...lines);
  results.hidden = false;
  const output = {
    status, independent, id: row.id, modelBase64: row.model, codeBytes: row.code, modelBytes: row.data.length,
    test: "As photographed, using the browser center crop or a supplied RGB frame", side: row.side ?? 32,
    stress: "One error per image across 0/90/180/270 degree rotations and integer RGB offsets from -16 to +16",
    labels: {0: "other", 1: "target"},
    confidence: 0.95, comparisons: 4, images: trials
  };
  for (const [index, key] of ["misses", "falseAlarms"].entries()) {
    const {errors, count, upper, limit, underStress} = summaries[index];
    output[key] = {errors, count, limit, upper: independent ? upper : null, underStress};
  }
  report.href = URL.createObjectURL(new Blob([JSON.stringify(output, null, 2)], {type: "application/json"}));
  report.download = row.id + "-field.json";
  report.hidden = false;
}

async function inputBytes(file, side = 32) {
  if (!/\.rgb$/i.test(file.name)) return embeddedPixels(await loadImage(file), side);
  const size = side * side * 3;
  if (file.size !== size) throw new Error("A .rgb file must contain exactly " + size.toLocaleString("en-US") + " interleaved bytes.");
  return new Uint8Array(await file.arrayBuffer());
}

form.onsubmit = async event => {
  event.preventDefault();
  if (run.disabled) return;
  resetResults();
  run.disabled = true;
  const token = generation, row = current;
  const independent = $("#field-independent").checked;
  const inputs = files.map(input => Array.from(input.files));
  const total = inputs[0].length + inputs[1].length;
  const trials = [], seen = new Map();
  try {
    for (const [label, group] of inputs.entries()) {
      for (const file of group) {
        message.textContent = "Checking " + (trials.length + 1) + " of " + total + "…";
        const rgb = await inputBytes(file, row.side);
        if (token !== generation) return;
        const key = cropKey(rgb);
        if (seen.has(key)) {
          throw new Error("Repeated crop in " + seen.get(key) + " and " + file.name + ". Choose one image per independent scene.");
        }
        seen.set(key, file.name);
        trials.push({file: file.name, label, failure: firstError(rgb, label, row.predict)});
      }
    }
    message.textContent = "";
    show(row, trials, independent);
  } catch (error) {
    if (token === generation) message.textContent = "Batch stopped. " + error.message;
  } finally {
    if (token === generation) run.disabled = false;
  }
};
