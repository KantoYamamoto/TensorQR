// QR codes hold data for fixed classifiers, never executable code.
const legacyPrefix = "TQR1:";
const targetPrefix = "TQR2:";
const fourPrefix = "TQR3:";
const mobilePrefix = "TQR4:";
const mobileFeatures = 1024;
const mobileRowBytes = mobileFeatures / 4;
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
  if (kind === "mobile" && (count < 2 || count > 4)) throw new Error("Enter 2–4 labels.");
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

export function defaultMaybeThreshold(threshold, kind) {
  const lower = Number((threshold - 0.1).toFixed(6));
  return kind === "mobile" ? lower : Math.max(-1, lower);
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
  const bytes = data instanceof Uint8Array ? data : utf8.encode(JSON.stringify(data));
  const text = prefix + base64(bytes);
  if (text.length > limit) throw new Error(sizeError);
  return text;
}

function parseJSON(bytes) {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error(formatError);
  }
}

// mp3s1 fixes the feature extractor and preprocessing. Only the linear
// classifier travels in the QR, with one row per non-reference class.
function mobileWeights(model) {
  if (model?.kind !== "mobile") throw new Error(formatError);
  const { name, labels, weights, scales, biases, threshold, maybeThreshold } = model;
  checkText(name, "The model name", threshold === undefined ? 60 : 32);
  checkLabels(labels, "mobile");
  const finite = value => Number.isFinite(value) && Number.isFinite(f32(value));
  if (threshold !== undefined &&
      (labels.length !== 2 || labels[0] !== "not " + name || labels[1] !== name || !finite(threshold))) {
    throw new Error("Single-target models need matching labels and a finite threshold.");
  }
  if (maybeThreshold !== undefined &&
      (threshold === undefined || !finite(maybeThreshold) || f32(maybeThreshold) >= f32(threshold))) {
    throw new Error("Set a Maybe threshold lower than the main threshold.");
  }
  const rows = labels.length - 1;
  for (const values of [scales, biases]) {
    if (!Array.isArray(values) || values.length !== rows || !Array.from(values).every(finite)) {
      throw new Error("Provide one finite scale and bias per row of weights.");
    }
  }
  if (scales.some(scale => f32(scale) <= 0)) throw new Error("Scales must be positive.");
  const length = rows * mobileRowBytes;
  const error = `Enter exactly ${length} bytes of 2-bit weights as Base64.`;
  if (typeof weights !== "string" || weights.length !== 4 * Math.ceil(length / 3)) throw new Error(error);
  const packed = unbase64(weights, error);
  if (packed.length !== length) throw new Error(error);
  return packed;
}

function encodeMobile(model) {
  const packed = mobileWeights(model);
  const { name, labels, scales, biases, threshold, maybeThreshold } = model;
  const header = utf8.encode(JSON.stringify({ arch: "mp3s1", bits: 2, name, labels, threshold, maybeThreshold }));
  // Big-endian: header length (uint16), UTF-8 header, scales then biases
  // (float32 each), followed by four 2-bit weights per byte, high bits first.
  const offset = 2 + header.length;
  const bytes = new Uint8Array(offset + scales.length * 8 + packed.length);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, header.length);
  bytes.set(header, 2);
  [...scales, ...biases].forEach((value, i) => view.setFloat32(offset + i * 4, value));
  bytes.set(packed, offset + scales.length * 8);
  return payload(mobilePrefix, bytes);
}

function decodeMobile(bytes) {
  if (bytes.length < 2) throw new Error(formatError);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = 2 + view.getUint16(0);
  if (offset > bytes.length) throw new Error(formatError);
  const header = parseJSON(bytes.subarray(2, offset));
  const keys = ["arch", "bits", "name", "labels", "threshold", "maybeThreshold"];
  if (header?.arch !== "mp3s1" || header.bits !== 2 || Object.keys(header).some(key => !keys.includes(key))) {
    throw new Error(formatError);
  }
  const { name, labels, threshold, maybeThreshold } = header;
  const rows = Array.isArray(labels) ? labels.length - 1 : 0;
  if (rows < 1 || rows > 3 || bytes.length !== offset + rows * (8 + mobileRowBytes)) throw new Error(formatError);
  const model = {
    kind: "mobile", name, labels,
    scales: Array.from({ length: rows }, (_, i) => view.getFloat32(offset + i * 4)),
    biases: Array.from({ length: rows }, (_, i) => view.getFloat32(offset + (rows + i) * 4)),
    weights: base64(bytes.subarray(offset + rows * 8))
  };
  if (threshold !== undefined) model.threshold = threshold;
  if (maybeThreshold !== undefined) model.maybeThreshold = maybeThreshold;
  mobileWeights(model);
  return model;
}

export function encodeModel(input) {
  if (input?.kind === "mobile") return encodeMobile(input);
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
  if (input?.kind === "mobile") throw new Error("MobileNetV3 models require a web QR code.");
  const { model } = prepare({ ...input, maybeThreshold: undefined });
  if (model.kind === "conv4") throw new Error("Four-class models require a web QR code.");
  return payload(legacyPrefix, model);
}

export function decodeModel(text) {
  if (typeof text !== "string") throw new Error(formatError);
  const prefix = text.slice(0, 5);
  if (![legacyPrefix, targetPrefix, fourPrefix, mobilePrefix].includes(prefix)) throw new Error(formatError);
  if (text.length > limit) throw new Error(sizeError);
  const bytes = unbase64(text.slice(prefix.length), formatError);
  if (prefix === mobilePrefix) return decodeMobile(bytes);
  let input = parseJSON(bytes);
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

// The caller supplies a 1,024-dimensional L2-normalized MobileNetV3 embedding.
export function predictMobile(model, embedding) {
  if ((!Array.isArray(embedding) && !(embedding instanceof Float32Array) && !(embedding instanceof Float64Array)) ||
      embedding.length !== mobileFeatures) {
    throw new Error("MobileNetV3 needs 1,024 image features.");
  }
  for (const feature of embedding) {
    if (!Number.isFinite(feature) || Math.abs(feature) > 1) throw new Error("Invalid MobileNetV3 features.");
  }
  const packed = mobileWeights(model);
  const scores = model.scales.map((value, row) => {
    const scale = f32(value);
    let score = f32(model.biases[row]);
    for (let i = 0; i < mobileFeatures; i++) {
      const byte = packed[row * mobileRowBytes + (i >> 2)];
      const q = (byte >> (6 - 2 * (i % 4))) & 3;
      score += (q - 1.5) * scale * embedding[i];
    }
    return score;
  });
  // Single targets store the positive score. In a choice among classes
  // each row stores the difference from the last class, whose score is zero.
  if (model.threshold !== undefined) return classifyScore(model, scores[0]);
  scores.push(0);
  const score = Math.max(...scores);
  const index = scores.indexOf(score);
  return { label: model.labels[index], score, index, scores };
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
