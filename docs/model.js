// TensorQR v1. The QR contains data for fixed classifiers, never executable code.
const prefix = "TQR1:";
const limit = 1500;
const bins = 64;
const utf8 = new TextEncoder();
const f32 = Math.fround;
const formatError = "TensorQR用のQRコードを選んでください。";
const sizeError = "データが大きすぎます。1,500バイト以内にしてください。";
const convError = "重みは−0.5から0.5までの1/8刻みで、450個指定してください。";
const paletteError = "見本の重みが壊れているか、ラベルの数と合いません。";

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
    throw new Error(field + "は前後の空白や改行、制御文字を除き、UTF-8で1〜" + maxBytes + "バイトにしてください。");
  }
}

function checkLabels(labels, max) {
  if (!Array.isArray(labels) || labels.length < 2 || labels.length > max) {
    throw new Error(max === 2 ? "ラベルを2つ指定してください。" : "ラベルを2〜6個指定してください。");
  }
  for (const label of labels) checkText(label, "ラベル", 36);
  if (new Set(labels.map(label => label.normalize("NFC"))).size !== labels.length) {
    throw new Error("ラベルはそれぞれ異なる名前にしてください。");
  }
}

function prepare(input) {
  const { kind, labels, name, threshold, weights } = input ?? {};
  if (kind !== "conv9" && kind !== "palette") throw new Error(formatError);
  checkText(name, "分類器名", 60);
  checkLabels(labels, kind === "conv9" ? 2 : 6);

  // Keep only known fields in the key order used by the iOS app.
  const model = { kind, labels: [...labels], name };
  const rows = [];
  if (kind === "conv9") {
    if (!Number.isFinite(threshold) || threshold < -1 || f32(threshold) >= 1) {
      throw new Error("しきい値は−1以上1未満の数値にしてください。");
    }
    if (typeof weights !== "string" || weights.length !== 225 || /[^ -~]/.test(weights)) {
      throw new Error("畳み込みの重みには印字可能なASCII文字が225文字必要です。");
    }
    model.threshold = threshold;
  } else {
    if (threshold != null || typeof weights !== "string" || weights.length > 512) {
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
  const text = prefix + base64(utf8.encode(JSON.stringify(model)));
  if (text.length > limit) throw new Error(sizeError);
  return { model, rows, text };
}

export function encodeModel(model) {
  return prepare(model).text;
}

export function decodeModel(text) {
  if (typeof text !== "string" || !text.startsWith(prefix)) throw new Error(formatError);
  if (text.length > limit) throw new Error(sizeError);
  const bytes = unbase64(text.slice(prefix.length), formatError);
  let input;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error(formatError);
  }
  return prepare(input).model;
}

export function packConv(name, labels, weights, threshold) {
  if ((!Array.isArray(weights) && !ArrayBuffer.isView(weights)) || weights.length !== 450) {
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
  return prepare({ kind: "conv9", name, labels, threshold, weights: packed }).model;
}

function checkImage(rgb) {
  if (!(rgb instanceof Uint8Array || rgb instanceof Uint8ClampedArray) || rgb.length !== 32 * 32 * 3) {
    throw new Error("32×32ピクセルのRGB画像が必要です。");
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

export function trainPalette(name, labels, samples) {
  checkText(name, "分類器名", 60);
  checkLabels(labels, 6);
  if (!Array.isArray(samples) || samples.length !== labels.length) {
    throw new Error("ラベルごとに見本を指定してください。");
  }
  const bytes = new Uint8Array(labels.length * bins);
  const seen = new Set();
  for (const [index, images] of samples.entries()) {
    if (!Array.isArray(images) || images.length < 1 || images.length > 5) {
      throw new Error("ラベルごとに見本を1〜5枚選んでください。");
    }
    const sum = new Float32Array(bins);
    for (const image of images) {
      checkImage(image);
      const values = features(image);
      for (let i = 0; i < bins; i++) sum[i] += values[i];
    }
    const length = norm(sum);
    const row = Uint8Array.from(sum, v => Math.round(f32(f32(v / length) * 255)));
    const key = base64(row);
    if (seen.has(key)) throw new Error("色の分布が同じラベルがあります。別の色の見本を選んでください。");
    seen.add(key);
    bytes.set(row, index * bins);
  }
  return prepare({ kind: "palette", name, labels, weights: base64(bytes) }).model;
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

function convScore(rgb, weights) {
  const kernels = new Float32Array(450);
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
  for (const count of [6, 6, 6, 6, 1]) {
    const output = [];
    for (let c = 0; c < count; c++) {
      output.push(filter(input, side, kernels, offset));
      offset += 6 * 3;
    }
    input = output;
    side /= 2;
  }
  return input[0][0];
}

export function predict(input, rgb) {
  checkImage(rgb);
  const { model, rows } = prepare(input);
  if (model.kind === "conv9") {
    const score = convScore(rgb, model.weights);
    const index = score > f32(model.threshold) ? 1 : 0;
    return { label: model.labels[index], score, index };
  }
  const values = features(rgb);
  const scores = rows.map(row => Math.min(1, f32(dot(values, row) / norm(row))));
  const score = Math.max(...scores);
  const index = scores.indexOf(score);
  return { label: model.labels[index], score, index };
}
