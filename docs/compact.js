import { encodeBase44, decodeBase44 } from "./base44.js";
import { cnnTag, checkCNN, cnnScore } from "./inspection.js";
import { check, score } from "./research/objects/representation.js";
import { pack, unpack, classify } from "./food-model.js";

const prefix = "TQV:";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const placeholderLabels = ["A", "B", "C", "D"];
const toBase64 = bytes => btoa(String.fromCharCode(...bytes));

function fromBase64(text) {
  if (typeof text === "string" && text.length <= 108) {
    try {
      const bytes = Uint8Array.from(atob(text), c => c.charCodeAt(0));
      if (bytes.length && toBase64(bytes) === text) return bytes;
    } catch { /* Provide the same message for invalid syntax and padding. */ }
  }
  throw new Error("Enter the packed weights as a Base64 string.");
}

function sizeLimit(bytes) {
  if (bytes.length > 80) {
    throw new Error(`This model needs ${bytes.length} bytes. Shorten the labels or use fewer weights to fit 80 bytes.`);
  }
  return bytes;
}

export const defaultMaybeThreshold = threshold => threshold - 0.125;

function ticks(value) {
  if (!Number.isFinite(value)) throw new Error("Enter a numeric threshold.");
  return Math.round(value * 64);
}

function targetBytes({ name, weights, threshold, maybeThreshold }) {
  const label = typeof name === "string" && name.length <= 32 ? encoder.encode(name) : [];
  if (!label.length || label.length > 32 || decoder.decode(label) !== name ||
      name.trim() !== name || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) {
    throw new Error("Enter a target of 1–32 UTF-8 bytes without surrounding spaces or control characters.");
  }
  const cut = ticks(threshold);
  if (cut < -32768 || cut > 32767) throw new Error("Use a threshold from −512 to 511.984375.");
  let gap = 0;
  if (maybeThreshold !== undefined) {
    gap = cut - ticks(maybeThreshold);
    if (gap < 1 || gap > 255) throw new Error("Set the Maybe threshold 1/64 to 255/64 below the main threshold.");
  }
  const body = fromBase64(weights);
  try {
    if (body[0] === cnnTag) checkCNN(body);
    else check(body);
  } catch {
    throw new Error("Invalid single-target weights. Use a packed TensorQR feature bank or C1 weights.");
  }
  // R, gap in ticks, label length, UTF-8 label, signed little-endian cut, bank.
  return sizeLimit(Uint8Array.of(82, gap, label.length, ...label, cut, cut >> 8, ...body));
}

function fourBytes({ customName, labels, weights }) {
  if (!Array.isArray(labels)) throw new Error("Enter four labels.");
  const fields = customName ? [customName, ...labels] : labels;
  if (labels.length !== 4 || new Set(labels).size !== 4 ||
      !fields.every(s => typeof s === "string" && s.length <= 80 && /^[A-Z][a-z &]*$/.test(s) && s.trim() === s)) {
    throw new Error("Use four different labels. Start each name with a capital, then use lowercase letters, spaces or &.");
  }
  // Store only the coefficients in the editable field. Placeholders make this
  // a valid F5 stream without tying it to the user's display labels.
  const bytes = fromBase64(weights);
  let model;
  try { model = unpack(bytes); } catch { /* Invalid stream. */ }
  if (!model || model.customName || model.labels.join("|") !== placeholderLabels.join("|")) {
    throw new Error("Use four-class F5 weights with placeholder labels A, B, C and D.");
  }
  return sizeLimit(pack({ name: customName, labels, rows: model.rows }));
}

function modelBytes(model) {
  if (model.kind === "linear" || model.kind === "cnn") return targetBytes(model);
  if (model.kind === "linear4" && model.threshold === undefined && model.maybeThreshold === undefined) return fourBytes(model);
  throw new Error("Unsupported TensorQR model.");
}

export function modelSize(model) {
  return modelBytes(model).length;
}

function parse(bytes) {
  sizeLimit(bytes);
  if (bytes[0] === 70) {
    const { customName, labels, rows } = unpack(bytes);
    const weights = toBase64(pack({ labels: placeholderLabels, rows }));
    const food = labels.join("|") === "Curry|Beef bowl|Cappuccino|Ramen";
    return { kind: "linear4", name: customName || (food ? "Food & drink" : "Four classes"), customName, labels, weights };
  }
  const n = bytes[2];
  if (bytes[0] !== 82 || !n || n > 32 || n + 5 >= bytes.length) throw new Error("Invalid single-target model.");
  const name = decoder.decode(bytes.subarray(3, 3 + n));
  const threshold = new DataView(bytes.buffer, bytes.byteOffset).getInt16(n + 3, true) / 64;
  const weights = toBase64(bytes.subarray(n + 5));
  const kind = bytes[n + 5] === cnnTag ? "cnn" : "linear";
  const model = { kind, name, labels: ["not " + name, name], threshold, weights };
  if (bytes[1]) model.maybeThreshold = threshold - bytes[1] / 64;
  return model;
}

export function createTarget(name, threshold, weights, maybeThreshold) {
  return parse(targetBytes({ name, threshold, weights, maybeThreshold }));
}

export function createFour(name, labels, weights) {
  return parse(fourBytes({ customName: name, labels, weights }));
}

export function encodeModel(model) {
  return prefix + encodeBase44(modelBytes(model));
}

export function decodeModel(text) {
  if (typeof text === "string" && text.startsWith(prefix) && text.length <= 122) {
    try {
      const model = parse(decodeBase44(text.slice(prefix.length)));
      // Validate weights, labels, thresholds and canonical byte representation.
      if (encodeModel(model) === text) return model;
    } catch { /* Malformed input should not expose internal decoder errors. */ }
  }
  throw new Error("Invalid TensorQR code. Use a TQV: code or a link from Create QR.");
}

// A literal % in Base44 can look like a URL escape to a phone scanner.
// Escape it only for links. Standalone codes always use the original text.
export function modelHash(model) {
  return "#" + encodeModel(model).replaceAll("%", "%25");
}

export function modelFromText(value) {
  let text = value.trim();
  if (/^https?:\/\//i.test(text)) {
    try { text = new URL(text).hash; }
    catch { throw new Error("Invalid TensorQR link."); }
  }
  return decodeModel(text.startsWith("#") ? text.slice(1).replaceAll("%25", "%") : text);
}

// The binary banks use a 96-pixel grid. Each 32-pixel training input was
// expanded by repeating pixels, with no interpolation or additional crop.
function expand(rgb) {
  const out = new Uint8Array(96 * 96 * 3);
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < 96; x++) {
      const i = (32 * Math.floor(y / 3) + Math.floor(x / 3)) * 3;
      const j = (96 * y + x) * 3;
      out[j] = rgb[i];
      out[j + 1] = rgb[i + 1];
      out[j + 2] = rgb[i + 2];
    }
  }
  return out;
}

export function predict(model, rgb) {
  if (rgb?.length !== 3072) throw new Error("Expected 32 × 32 RGB.");
  const bytes = fromBase64(model.weights);
  if (model.kind === "linear4") return classify({ rows: unpack(bytes).rows, labels: model.labels }, rgb);
  const value = model.kind === "cnn" ? cnnScore(bytes, rgb) : score(bytes, expand(rgb));
  const index = value > model.threshold ? 1 : value > (model.maybeThreshold ?? model.threshold) ? null : 0;
  return { score: value, index, label: index === null ? "maybe " + model.name : model.labels[index] };
}
