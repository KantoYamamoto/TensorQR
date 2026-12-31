// Run the exact browser classifier on labeled 32 × 32 RGB records.
// Reused and clustered data give descriptive counts only.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {firstError} from "../../docs/embedded/validation.js";

const [id, path, groups] = process.argv.slice(2);
const asset = name => readFileSync(new URL("../../docs/embedded/" + name, import.meta.url));
const row = JSON.parse(asset("models.json")).find(r => r.id === id);
if (!row || !["bolt", "crack"].includes(row.task) || !path) {
  throw new Error("Use node training/inspection/stress.mjs MODEL test32.bin [groups.txt]");
}
const model = Buffer.from(row.model, "base64");
if (row.code + model.length > 100) throw new Error("Over the 100 B budget");
const {instance} = await WebAssembly.instantiate(asset(row.engine + ".wasm"));
const {memory, __heap_base, tq_predict} = instance.exports;
const ram = new Uint8Array(memory.buffer), address = __heap_base.value;
ram.set(model, address);
const predict = rgb => {
  ram.set(rgb, address + model.length);
  return tq_predict(address, model.length, address + model.length);
};
const records = readFileSync(path);
if (!records.length || records.length % 3073) throw new Error("Expected complete labeled crops");
const names = groups ? readFileSync(groups, "utf8").trimEnd().split(/\r?\n/) : null;
if (names && (names.length !== records.length / 3073 || names.some(name => !name.trim()))) {
  throw new Error("Expected one non-empty group ID per record");
}

function empty() {
  return {targets: 0, misses: 0, missesUnderStress: 0, other: 0, falseAlarms: 0, falseAlarmsUnderStress: 0};
}

const bySource = new Map(), counts = empty();
for (let offset = 0; offset < records.length; offset += 3073) {
  const label = records[offset];
  const failure = firstError(records.subarray(offset + 1, offset + 3073), label, predict);
  const fields = [label ? "targets" : "other"];
  if (failure) {
    fields.push(label ? "missesUnderStress" : "falseAlarmsUnderStress");
    if (failure.degrees === 0 && failure.offset === 0) fields.push(label ? "misses" : "falseAlarms");
  }
  const group = names?.[offset / 3073];
  if (names && !bySource.has(group)) bySource.set(group, new Set());
  for (const field of fields) {
    counts[field]++;
    if (names) bySource.get(group).add(field);
  }
}
const sources = empty();
for (const fields of bySource.values()) for (const field of fields) sources[field]++;
console.log(JSON.stringify({
  id, model: row.model, flash: row.code + model.length,
  sha256: createHash("sha256").update(records).digest("hex"),
  crops: counts, sources: names ? {total: bySource.size, ...sources} : undefined
}, null, 2));
