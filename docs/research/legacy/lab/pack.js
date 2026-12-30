// QR Lab base-44 encoding. Re-encode to check the canonical representation.
import { encodeModel } from "../../../model.js";
import { toBytes, encodeInteger, decodeInteger } from "../../../base44.js";
export { encodeBase44, decodeBase44 } from "../../../base44.js";

const prefix = "TQ5:";
const utf8 = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function check(valid) {
  if (!valid) throw new Error("Invalid compact CNN code.");
}

function canonical(pair) {
  return pair < 32 || pair === 34 ? pair + 81 : pair;
}

function toInteger(model) {
  encodeModel(model); // Reuse all the app's label, weight and threshold checks.
  const { kind, name, labels, threshold, maybeThreshold, weights } = model;
  check(kind === "conv4" || kind === "conv9");
  const bytes = [];
  function string(text) {
    const data = utf8.encode(text);
    bytes.push(data.length, ...data);
  }
  function number(value) {
    const compact = Math.round(value * 100);
    if (Object.is(compact / 100, value) && !Object.is(value, -0)) {
      bytes.push(compact + 100);
    } else {
      const buffer = new DataView(new ArrayBuffer(8));
      buffer.setFloat64(0, value);
      bytes.push(255, ...new Uint8Array(buffer.buffer));
    }
  }

  // The leading byte is the nonzero UTF-8 length of the name.
  string(name);
  let tag = 0;
  if (kind === "conv4") {
    labels.forEach(string);
  } else {
    tag = 1;
    if (labels[0] !== "not " + name || labels[1] !== name) {
      labels.forEach(string);
      tag += 2;
    }
    number(threshold);
    if (maybeThreshold !== undefined) {
      number(maybeThreshold);
      tag++;
    }
  }

  // A printable ASCII pair has 81 distinct numerical values. Legacy inputs
  // may use another spelling, in which case preserve the original 95 symbols.
  const codes = Array.from(weights, c => c.charCodeAt(0));
  const legacy = codes.some(c => c !== canonical(c % 81));
  let value = 0n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);
  for (const c of codes) {
    value = legacy ? value * 95n + BigInt(c - 32) : value * 81n + BigInt(c % 81);
  }
  return value * 10n + BigInt(tag + (legacy ? 5 : 0));
}

export function encodeCompact(model) {
  return prefix + encodeInteger(toInteger(model));
}

export function decodeCompact(text) {
  check(typeof text === "string" && text.startsWith(prefix) && text.length <= 640);
  let value = decodeInteger(text.slice(prefix.length));
  const legacy = value % 10n >= 5n;
  const tag = Number(value % 5n);
  value /= 10n;
  const radix = legacy ? 95n : 81n;
  let weights = "";
  for (let i = 0; i < (tag === 0 ? 252 : 225); i++) {
    const pair = Number(value % radix);
    weights = String.fromCharCode(legacy ? pair + 32 : canonical(pair)) + weights;
    value /= radix;
  }

  const bytes = toBytes(value);
  let pos = 0;
  function string() {
    const size = bytes[pos++];
    check(size > 0 && pos + size <= bytes.length);
    const str = decoder.decode(bytes.subarray(pos, pos + size));
    pos += size;
    return str;
  }
  function number() {
    const byte = bytes[pos++];
    if (byte <= 200) return (byte - 100) / 100;
    check(byte === 255 && pos + 8 <= bytes.length);
    pos += 8;
    return new DataView(bytes.buffer).getFloat64(pos - 8);
  }
  const name = string();
  const model = { kind: tag === 0 ? "conv4" : "conv9", name, weights };
  if (tag === 0) {
    model.labels = Array.from({ length: 4 }, string);
  } else {
    model.labels = tag >= 3 ? [string(), string()] : ["not " + name, name];
    model.threshold = number();
    if (tag === 2 || tag === 4) model.maybeThreshold = number();
  }
  // Includes validation of the reconstructed model and canonical encoding.
  check(pos === bytes.length && encodeCompact(model) === text);
  return model;
}
