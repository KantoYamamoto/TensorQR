// Historical CNNs for Research and training comparisons. The main app uses compact.js.
// QR codes hold data for fixed classifiers, never executable code.
const legacyPrefix = "TQR1:";
const targetPrefix = "TQR2:";
const fourPrefix = "TQR3:";
// Four shared layers of 6 × 6 × 3 weights, then one 6 × 3 filter per output.
const targetWeights = 432 + 18;
const fourWeights = 432 + 4 * 18;
const limit = 1500;
const bins = 64;
const utf8 = new TextEncoder();
const f32 = Math.fround;
const formatError = "Invalid model. Use a TensorQR code or link.";
const sizeError = "The model exceeds the 1,500-byte limit.";
const paletteError = "The color data is invalid or doesn’t match the labels.";

function base64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function unbase64(text, error) {
  let binary;
  try {
    binary = atob(text);
  } catch {
    throw new Error(error);
  }
  // atob alone accepts whitespace and missing padding.
  if (btoa(binary) !== text) throw new Error(error);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

function checkText(text, field, maxBytes) {
  if (typeof text !== "string" || !text || text.length > maxBytes ||
      utf8.encode(text).length > maxBytes || text.trim() !== text ||
      /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)) {
    throw new Error(`${field} must be 1–${maxBytes} UTF-8 bytes. Remove extra spaces at either end, line breaks and control characters.`);
  }
}

function checkLabels(labels, kind) {
  const count = Array.isArray(labels) ? labels.length : 0;
  if (kind === "conv4" && count !== 4) throw new Error("Enter four labels.");
  if (kind === "conv9" && count !== 2) throw new Error("Enter two labels.");
  if (kind === "palette" && (count < 2 || count > 6)) throw new Error("Enter 2–6 labels.");
  for (const label of labels) checkText(label, "Each label", 36);
  if (new Set(labels.map(label => label.normalize("NFC"))).size !== labels.length) {
    throw new Error("Use a different name for each label.");
  }
}

// New target models have one user-supplied name. Keep the label pair internally
// so older saved models can retain both of their original labels.
function targetFields(target, threshold, weights, maybeThreshold) {
  checkText(target, "The target", 32);
  return { kind: "conv9", name: target, labels: ["not " + target, target], threshold, maybeThreshold, weights };
}

export function createTarget(target, threshold, weights, maybeThreshold) {
  const packed = typeof weights === "string" ? weights : packWeights(weights, targetWeights);
  return prepare(targetFields(target, threshold, packed, maybeThreshold)).model;
}

export function createFour(name, labels, weights) {
  const packed = typeof weights === "string" ? weights : packWeights(weights, fourWeights);
  return prepare({ kind: "conv4", name, labels, weights: packed }).model;
}

export function defaultMaybeThreshold(threshold) {
  return Math.max(-1, Number((threshold - 0.1).toFixed(6)));
}

function prepare(input) {
  const { kind, labels, name, threshold, weights, maybeThreshold } = input ?? {};
  if (kind !== "conv9" && kind !== "conv4" && kind !== "palette") throw new Error(formatError);
  checkText(name, "The model name", 60);
  checkLabels(labels, kind);

  const model = { kind, labels: [...labels], name };
  const rows = [];
  if (kind !== "palette") {
    const length = (kind === "conv4" ? fourWeights : targetWeights) / 2;
    if (typeof weights !== "string" || weights.length !== length || /[^ -~]/.test(weights)) {
      throw new Error(`Packed weights must contain exactly ${length} printable ASCII characters.`);
    }
  }
  if (kind === "conv9") {
    if (!Number.isFinite(threshold) || threshold < -1 || f32(threshold) >= 1) {
      throw new Error("Enter a threshold of at least −1 and less than 1.");
    }
    if (maybeThreshold !== undefined) {
      if (!Number.isFinite(maybeThreshold) || maybeThreshold < -1 || f32(maybeThreshold) >= f32(threshold)) {
        throw new Error("Maybe threshold must be at least −1 and lower than " + threshold + ".");
      }
      model.maybeThreshold = maybeThreshold;
    }
    model.threshold = threshold;
  } else if (kind === "conv4") {
    if (threshold !== undefined || maybeThreshold !== undefined) throw new Error(formatError);
  } else {
    if (threshold != null || maybeThreshold !== undefined || typeof weights !== "string" || weights.length > 512) {
      throw new Error(paletteError);
    }
    const bytes = unbase64(weights, paletteError);
    if (bytes.length !== labels.length * bins) throw new Error(paletteError);
    for (let i = 0; i < bytes.length; i += bins) {
      const row = bytes.subarray(i, i + bins);
      if (!row.some(value => value > 0)) throw new Error(paletteError);
      rows.push(row);
    }
  }
  model.weights = weights;
  return { model, rows };
}

function payload(prefix, data) {
  const text = prefix + base64(utf8.encode(JSON.stringify(data)));
  if (text.length > limit) throw new Error(sizeError);
  return text;
}

export function encodeModel(input) {
  const { model } = prepare(input);
  const { kind, name, labels, threshold, maybeThreshold, weights } = model;
  if (kind === "conv4") return payload(fourPrefix, { name, labels, weights });
  // Only compact a label pair that can be reconstructed exactly.
  if (kind === "conv9" && labels[1] === name && labels[0] === "not " + name) {
    return payload(targetPrefix, { target: name, threshold, maybeThreshold, weights });
  }
  return payload(legacyPrefix, model);
}

export function encodeForIPhone(input) {
  const { model } = prepare({ ...input, maybeThreshold: undefined });
  if (model.kind === "conv4") throw new Error("Four-class models require a web QR code.");
  return payload(legacyPrefix, model);
}

export function decodeModel(text) {
  if (typeof text !== "string") throw new Error(formatError);
  const prefix = text.slice(0, 5);
  if (prefix !== legacyPrefix && prefix !== targetPrefix && prefix !== fourPrefix) throw new Error(formatError);
  if (text.length > limit) throw new Error(sizeError);
  const bytes = unbase64(text.slice(prefix.length), formatError);
  let input;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error(formatError);
  }
  if (prefix === targetPrefix) {
    const { target, threshold, weights, maybeThreshold } = input ?? {};
    input = targetFields(target, threshold, weights, maybeThreshold);
  } else if (prefix === fourPrefix) {
    if (!input || Object.keys(input).some(key => !["name", "labels", "weights"].includes(key))) {
      throw new Error(formatError);
    }
    input = { kind: "conv4", ...input };
  } else if (input?.kind === "conv4") {
    throw new Error(formatError);
  }
  return prepare(input).model;
}

// A scanned link only supplies a payload. Never follow a URL from the scanner.
export function modelFromText(input) {
  let text = input.trim();
  const invalid = "Scan a TensorQR code or paste a model link.";
  if (/^TQR[123]:/.test(text)) return decodeModel(text);
  if (/^https?:\/\//i.test(text)) {
    try {
      text = new URL(text).hash;
    } catch {
      throw new Error(invalid);
    }
  }
  if (/^#?TQR4:/.test(text)) {
    throw new Error("This older code requires a separate model. Use a self-contained TensorQR code.");
  }
  if (/^#TQR[123]:/.test(text)) return decodeModel(text.slice(1));
  throw new Error(invalid);
}

function packWeights(weights, count) {
  const convError = `Enter ${count} weights from −0.5 to 0.5 in steps of 0.125.`;
  if ((!Array.isArray(weights) && !ArrayBuffer.isView(weights)) || weights.length !== count) {
    throw new Error(convError);
  }
  function digit(value) {
    if (!Number.isFinite(value) || Math.abs(value) > 0.5 || !Number.isInteger(value * 8)) {
      throw new Error(convError);
    }
    return value * 8 + 4;
  }
  let packed = "";
  for (let i = 0; i < weights.length; i += 2) {
    const pair = digit(weights[i]) * 9 + digit(weights[i + 1]);
    // Adding 9² preserves both digits and avoids controls and double quotes.
    packed += String.fromCharCode(pair < 32 || pair === 34 ? pair + 81 : pair);
  }
  return packed;
}

function checkImage(rgb) {
  if (!(rgb instanceof Uint8Array || rgb instanceof Uint8ClampedArray) || rgb.length !== 32 * 32 * 3) {
    throw new Error("The model needs a 32 × 32 RGB image.");
  }
}

function features(rgb) {
  const counts = new Float32Array(bins);
  for (let i = 0; i < rgb.length; i += 3) {
    const bin = 16 * (rgb[i] >> 6) + 4 * (rgb[i + 1] >> 6) + (rgb[i + 2] >> 6);
    counts[bin]++;
  }
  return counts.map(count => Math.sqrt(count / 1024));
}

// Round intermediate operations to Float, as in the Swift model.
function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < bins; i++) sum = f32(sum + f32(a[i] * b[i]));
  return sum;
}

function norm(row) {
  return f32(Math.sqrt(dot(row, row)));
}

// One horizontal 1×3 convolution across six channels with zero padding,
// then 2×2 max pooling, sine and a transpose for the next layer.
function filter(input, side, kernels, offset) {
  const values = new Float32Array(side * side);
  for (const channel of input) {
    const left = kernels[offset++], center = kernels[offset++], right = kernels[offset++];
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const i = y * side + x;
        if (x > 0) values[i] += f32(channel[i - 1] * left);
        values[i] += f32(channel[i] * center);
        if (x + 1 < side) values[i] += f32(channel[i + 1] * right);
      }
    }
  }
  const half = side / 2;
  const pooled = new Float32Array(half * half);
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const i = 2 * (y * side + x);
      const peak = Math.max(values[i], values[i + 1], values[i + side], values[i + side + 1]);
      pooled[x * half + y] = Math.sin(peak);
    }
  }
  return pooled;
}

function convScores(rgb, weights, outputs) {
  const kernels = new Float32Array(weights.length * 2);
  for (let i = 0; i < weights.length; i++) {
    const byte = weights.charCodeAt(i);
    kernels[2 * i] = (Math.floor(byte / 9) % 9) / 8 - 0.5;
    kernels[2 * i + 1] = (byte % 9) / 8 - 0.5;
  }
  const channels = [0, 1, 2].map(c => {
    const pixels = new Float32Array(1024);
    for (let i = 0; i < pixels.length; i++) pixels[i] = rgb[i * 3 + c] / 255;
    return pixels;
  });
  let input = [...channels, ...channels];
  let side = 32, offset = 0;
  for (const count of [6, 6, 6, 6, outputs]) {
    const output = [];
    for (let c = 0; c < count; c++) {
      output.push(filter(input, side, kernels, offset));
      offset += 6 * 3;
    }
    input = output;
    side /= 2;
  }
  return input.map(channel => channel[0]);
}

// Use the same float precision as the network and the iPhone classifier.
export function classifyScore(model, score) {
  if (score > f32(model.threshold)) return { label: model.labels[1], score, index: 1 };
  if (model.maybeThreshold !== undefined && score > f32(model.maybeThreshold)) {
    return { label: "maybe " + model.labels[1], score, index: null };
  }
  return { label: model.labels[0], score, index: 0 };
}

export function predict(input, rgb) {
  checkImage(rgb);
  const { model, rows } = prepare(input);
  if (model.kind === "conv9") return classifyScore(model, convScores(rgb, model.weights, 1)[0]);
  if (model.kind === "conv4") {
    const scores = convScores(rgb, model.weights, 4);
    const score = Math.max(...scores);
    const index = scores.indexOf(score);
    return { label: model.labels[index], score, index, scores };
  }
  const values = features(rgb);
  const scores = rows.map(row => Math.min(1, f32(dot(values, row) / norm(row))));
  const score = Math.max(...scores);
  const index = scores.indexOf(score);
  return { label: model.labels[index], score, index };
}
