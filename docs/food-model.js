// F5 uses QR Lab's multiscale RGB, edge and contrast features.
function check(value) {
  if (!value) throw new Error("Invalid linear classifier.");
}

export function features(rgb) {
  check(rgb.length === 3072);
  const result = [];
  for (const inset of [0, 4, 8]) {
    const end = 32 - inset;
    for (const order of [0, 1, 2]) {
      const sums = [0, 0, 0], squares = [0, 0, 0];
      let count = 0;
      for (let y = inset + (order === 1 ? 1 : 0); y < end; y++) {
        for (let x = inset + (order === 2 ? 2 : 0); x < end; x++) {
          count++;
          for (let c = 0; c < 3; c++) {
            const i = (32 * y + x) * 3 + c;
            let v = rgb[i];
            if (order === 1) v -= rgb[i - 96];
            if (order === 2) v += rgb[i - 6] - 2 * rgb[i - 3];
            sums[c] += Math.abs(v);
            squares[c] += v * v;
          }
        }
      }
      // Accumulate in integers so horizontal flips leave features identical.
      result.push(...sums.map(s => s / (count * 255)));
      result.push(...sums.map((s, c) => Math.sqrt(squares[c] * count - s * s) / (count * 255)));
    }
  }
  return result;
}

// Re-express the same 54 features using luminance, chromatic contrasts and
// differences between adjacent crop sizes. Fixed powers of two compensate
// for lower variation in green contrast, derivative and crop differences.
export function contrast(x) {
  const y = [];
  for (let j = 0; j < 54; j += 3) {
    const r = x[j], g = x[j + 1], b = x[j + 2];
    const k = j % 18 < 3 ? 1 : j % 18 < 6 ? 2 : 4;
    y.push(k * (r + 2 * g + b) / 4, k * (r - b), k * (4 * g - 2 * r - 2 * b));
  }
  for (let j = 0; j < 18; j++) {
    const a = y[j], b = y[j + 18], c = y[j + 36];
    y[j] = (a + b + c) / 3;
    y[j + 18] = 2 * (a - b);
    y[j + 36] = 2 * (b - c);
  }
  return y;
}

// A single integer encodes the metadata and weights. The first 18 weights
// per row are uniformly coded. Crop differences cluster around zero, so
// use a fixed symmetric rANS distribution for those 36 weights.
const alphabet = "abcdefghijklmnopqrstuvwxyz &|";
const uniform = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const narrow = [0, 1, 3, 11, 35, 75, 99, 107, 109];
const table = i => i % 54 < 18 ? uniform : narrow;

// Bias is expressed in units of its row scale, as returned by unpack.
export function pack({ name, labels, rows }) {
  let x = 1n;
  const put = (n, v) => {
    check(Number.isInteger(v) && v >= 0 && v < n);
    x = x * BigInt(n) + BigInt(v);
  };
  check(labels.length === 4 && rows.length === 3 && new Set(labels).size === 4);
  const fields = name ? [name, ...labels] : labels;
  check(fields.every(s => /^[A-Z][a-z &]*$/.test(s) && s.trim() === s));
  const text = fields.join("|").toLowerCase();
  for (const c of text) put(alphabet.length, alphabet.indexOf(c));
  const peak = Math.max(...rows.map(row => row.scale));
  for (const { scale, bias, q } of rows) {
    check(q.length === 54 && q.every(w => Number.isInteger(w) && w >= -4 && w <= 3));
    const relative = Math.round(scale / peak * 255);
    check(scale > 0 && relative > 0);
    put(256, relative);
    put(4096, 2048 + Math.round(bias * 512));
  }
  rows.flatMap(r => r.q).forEach((w, i) => {
    const t = table(i), lo = t[w + 4], f = BigInt(t[w + 5] - lo);
    x = x / f * BigInt(t[8]) + x % f + BigInt(lo);
  });
  const tail = [];
  while (x) {
    tail.push(Number(x % 256n));
    x /= 256n;
  }
  return Uint8Array.of(70, 53, ...tail.reverse());
}

export function unpack(bytes) {
  check(bytes.length <= 80 && bytes[0] === 70 && bytes[1] === 53 && bytes[2]);
  let x = 0n;
  for (const b of bytes.subarray(2)) x = x * 256n + BigInt(b);
  const pop = n => {
    const v = Number(x % BigInt(n));
    x /= BigInt(n);
    return v;
  };
  const weights = Array(162);
  for (let i = weights.length - 1; i >= 0; i--) {
    const t = table(i), slot = pop(t[8]);
    const j = t.findIndex(bound => bound > slot) - 1;
    weights[i] = j - 4;
    x = x * BigInt(t[j + 1] - t[j]) + BigInt(slot - t[j]);
  }
  const rows = Array(3);
  for (let i = 2; i >= 0; i--) {
    const bias = (pop(4096) - 2048) / 512;
    const scale = pop(256) / 255;
    check(scale > 0);
    rows[i] = { bias, scale, q: weights.slice(54 * i, 54 * (i + 1)) };
  }
  check(rows.some(r => r.scale === 1));
  let text = "";
  while (x > 1n) text = alphabet[pop(alphabet.length)] + text;
  const fields = text.split("|").map(s => s.replace(/^./, c => c.toUpperCase()));
  check(x === 1n && fields.every(s => /^[A-Z]/.test(s) && s.trim() === s));
  const customName = fields.length === 5 ? fields.shift() : "";
  check(fields.length === 4 && new Set(fields).size === 4);
  return { customName, labels: fields, rows };
}

export function classify(model, rgb) {
  const x = contrast(features(rgb));
  const scores = model.rows.map(({ q, scale, bias }) =>
    scale * q.reduce((s, w, i) => s + x[i] * w, bias));
  scores.push(0);
  const index = scores.indexOf(Math.max(...scores));
  return { index, label: model.labels[index], score: scores[index], scores };
}
