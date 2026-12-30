// Model 2 QR reader for this experiment: versions 1–20, M, a single byte or alphanumeric segment.
// The output is opaque bytes. No text conversion, URL dispatch or code execution.
import { alphabet, countBits, blockInfo, gfMul, gfPow, gfDiv, formatBits, layout, maskAt, alignment } from "./common.js";

function syndromes(words, count) {
  const s = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const x = gfPow(i);
    let value = 0;
    for (const word of words) value = gfMul(value, x) ^ word;
    s[i] = value;
  }
  return s;
}

// Berlekamp–Massey finds the locator polynomial. After locating the symbols,
// solve the first m syndrome equations for their m error magnitudes.
function repair(words, count) {
  const s = syndromes(words, count);
  if (!s.some(Boolean)) return true;
  const locator = new Uint8Array(count + 1);
  locator[0] = 1;
  let older = locator.slice(), previous = 1, degree = 0, delay = 1;
  for (let i = 0; i < count; i++) {
    let discrepancy = s[i];
    for (let j = 1; j <= degree; j++) discrepancy ^= gfMul(locator[j], s[i - j]);
    if (!discrepancy) { delay++; continue; }
    const factor = gfDiv(discrepancy, previous);
    const before = locator.slice();
    for (let j = delay; j <= count; j++) locator[j] ^= gfMul(factor, older[j - delay]);
    if (degree * 2 <= i) {
      degree = i + 1 - degree;
      if (degree * 2 > count) return false;
      older = before;
      previous = discrepancy;
      delay = 1;
    } else {
      delay++;
    }
  }
  const positions = [];
  for (let power = 0; power < words.length; power++) {
    const x = gfPow(-power);
    let value = locator[degree];
    for (let k = degree - 1; k >= 0; k--) value = gfMul(value, x) ^ locator[k];
    if (value === 0) positions.push(power);
  }
  if (positions.length !== degree) return false;
  const system = Array.from({ length: degree }, (_, i) =>
    [...positions.map(power => gfPow(power * i)), s[i]]);
  for (let i = 0; i < degree; i++) {
    const pivot = system[i][i]; // Vandermonde on distinct nonzero elements.
    if (!pivot) return false;
    for (let k = i; k <= degree; k++) system[i][k] = gfDiv(system[i][k], pivot);
    for (let j = 0; j < degree; j++) {
      if (j === i) continue;
      const coefficient = system[j][i];
      for (let k = i; k <= degree; k++) system[j][k] ^= gfMul(coefficient, system[i][k]);
    }
  }
  positions.forEach((power, i) => { words[words.length - power - 1] ^= system[i][degree]; });
  return !syndromes(words, count).some(Boolean);
}

function readAlphanumeric(bytes, version) {
  let bit = 4;
  function take(width) {
    let value = 0;
    while (width--) {
      value = value * 2 + ((bytes[bit >> 3] >> (7 - (bit & 7))) & 1);
      bit++;
    }
    return value;
  }
  const count = take(countBits(version));
  if (bit + Math.ceil(count * 5.5) > bytes.length * 8) return null;
  const payload = new Uint8Array(count);
  for (let i = 0; i < count; i += 2) {
    const pair = i + 1 < count;
    const value = take(pair ? 11 : 6);
    if (value >= (pair ? 45 * 45 : 45)) return null;
    if (pair) payload[i + 1] = alphabet.charCodeAt(value % 45);
    payload[i] = alphabet.charCodeAt(pair ? Math.floor(value / 45) : value);
  }
  return take(Math.min(4, bytes.length * 8 - bit)) === 0 ? payload : null;
}

function unpack(stream, version) {
  const { lengths, ecc, data } = blockInfo(version);
  const blocks = lengths.map(n => new Uint8Array(n + ecc));
  let offset = 0;
  for (let i = 0; i < Math.max(...lengths); i++) {
    for (let j = 0; j < lengths.length; j++) if (i < lengths[j]) blocks[j][i] = stream[offset++];
  }
  for (let i = 0; i < ecc; i++) {
    for (let j = 0; j < lengths.length; j++) blocks[j][lengths[j] + i] = stream[offset++];
  }
  const bytes = new Uint8Array(data);
  let at = 0;
  for (let i = 0; i < blocks.length; i++) {
    if (!repair(blocks[i], ecc)) return null;
    bytes.set(blocks[i].subarray(0, lengths[i]), at);
    at += lengths[i];
  }
  if (bytes[0] >> 4 === 2) return readAlphanumeric(bytes, version);
  if (bytes[0] >> 4 !== 4) return null;
  // The 4-bit mode, 8/16-bit length, bytes and 4-bit terminator are byte aligned as a whole.
  const last = version < 10 ? 1 : 2;
  let length = bytes[0] & 15;
  if (last === 2) length = length * 256 + bytes[1];
  length = length * 16 + (bytes[last] >> 4);
  if (length + last >= data || (bytes[length + last] & 15)) return null;
  const payload = new Uint8Array(length);
  for (let i = 0; i < length; i++) payload[i] = (bytes[last + i] << 4) | (bytes[last + i + 1] >> 4);
  return payload;
}

const gridCache = new Map();
function grid(version) {
  if (!gridCache.has(version)) gridCache.set(version, layout(version));
  return gridCache.get(version);
}
function hamming(n) {
  let count = 0;
  while (n) { count++; n &= n - 1; }
  return count;
}
function masks(bits, version) {
  const { formatA, formatB } = grid(version);
  const read = positions => positions.reduce((v, at, i) => v | (bits[at] << i), 0);
  const a = read(formatA), b = read(formatB);
  const options = [];
  for (let m = 0; m < 8; m++) {
    const f = formatBits(m);
    const distance = Math.min(hamming(f ^ a), hamming(f ^ b));
    if (distance <= 3) options.push({ m, distance });
  }
  return options.sort((a, b) => a.distance - b.distance);
}

export function decodeMatrix(bits, size) {
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 20 || bits?.length !== size * size) return null;
  const { order } = grid(version);
  for (const { m } of masks(bits, version)) {
    const stream = new Uint8Array(blockInfo(version).total);
    for (let i = 0; i < 8 * stream.length; i++) {
      const at = order[i];
      const value = bits[at] ^ maskAt(m, at % size, Math.floor(at / size));
      stream[i >> 3] |= value << (7 - (i & 7));
    }
    const output = unpack(stream, version);
    if (output) return output;
  }
  return null;
}

// Use tile thresholds so a bright screen, a shadow and an unevenly lit page
// can coexist. Large uniform interiors fall back to the global midpoint.
function threshold(rgba, width, height) {
  const gray = new Uint8Array(width * height);
  const hist = new Uint32Array(256);
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    const p = 4 * i;
    const luma = (rgba[p] + 2 * rgba[p + 1] + rgba[p + 2]) >> 2;
    const v = 255 - Math.round((255 - luma) * rgba[p + 3] / 255);
    gray[i] = v;
    hist[v]++;
    sum += v;
  }
  let portion = 0, low = 0, max = 0, global = 128;
  for (let i = 0; i < 255; i++) {
    portion += hist[i];
    low += i * hist[i];
    const highCount = gray.length - portion;
    if (!portion || !highCount) continue;
    const a = low / portion, b = (sum - low) / highCount;
    const separation = portion * highCount * (a - b) ** 2;
    if (separation > max) { max = separation; global = (a + b) / 2; }
  }
  const tile = Math.max(8, Math.floor(Math.min(width, height) / 60));
  for (let y = 0; y < height; y += tile) {
    const endY = Math.min(y + tile, height);
    for (let x = 0; x < width; x += tile) {
      let min = 255, max = 0;
      const endX = Math.min(x + tile, width);
      for (let j = y; j < endY; j++) for (let i = x; i < endX; i++) {
        const val = gray[j * width + i];
        min = Math.min(min, val);
        max = Math.max(max, val);
      }
      const cut = max - min > 48 ? .4 * global + .3 * (min + max) : global;
      for (let j = y; j < endY; j++) for (let i = x; i < endX; i++) {
        const k = j * width + i;
        gray[k] = +(gray[k] < cut);
      }
    }
  }
  return gray;
}

function ratio(a, b, c, d, e) {
  const p = (a + b + c + d + e) / 7;
  const tolerance = .72 * p;
  if (p < 1 || Math.abs(c - 3 * p) > 1.3 * p || Math.abs(a - p) > tolerance ||
    Math.abs(b - p) > tolerance || Math.abs(d - p) > tolerance || Math.abs(e - p) > tolerance) return 0;
  return p;
}

// Check an orthogonal scan line through the estimated center of a finder.
function cross(pixels, start, range, stride, center, pitch) {
  const lo = Math.max(0, Math.floor(center - pitch * 6));
  const hi = Math.min(range - 1, Math.ceil(center + pitch * 6));
  if (pixels[start + center * stride] !== 1) return null;
  let a = center, b = center;
  while (a >= lo && pixels[start + a * stride]) a--;
  while (b <= hi && pixels[start + b * stride]) b++;
  let c = a, d = b;
  while (c >= lo && !pixels[start + c * stride]) c--;
  while (d <= hi && !pixels[start + d * stride]) d++;
  let e = c, f = d;
  while (e >= lo && pixels[start + e * stride]) e--;
  while (f <= hi && pixels[start + f * stride]) f++;
  const p = ratio(c - e, a - c, b - a - 1, d - b, f - d);
  if (p < pitch * .54 || p > pitch * 1.85) return null;
  return { center: (a + b) / 2, pitch: p };
}

function finders(pixels, width, height) {
  const points = [];
  for (let y = 0; y < height; y++) {
    let a = 0, b = 0, c = 0, d = 0, e = 0, prev = 0;
    for (let x = 0; x < width; x++) {
      const v = pixels[width * y + x];
      if (v === prev) { e++; continue; }
      if (prev && a) {
        const p = ratio(a, b, c, d, e);
        if (p) {
          const cx = Math.floor(x - e - d - c / 2);
          const vertical = cross(pixels, cx, height, width, y, p);
          if (vertical) {
            const cy = Math.round(vertical.center);
            const horizontal = cross(pixels, cy * width, width, 1, cx, vertical.pitch);
            if (horizontal) {
              const x0 = horizontal.center, y0 = vertical.center;
              const pitch = (horizontal.pitch + vertical.pitch) / 2;
              const point = points.find(k => Math.abs(k.x - x0) < pitch * 1.4 &&
                Math.abs(k.y - y0) < pitch * 1.4 && k.pitch < 1.8 * pitch && pitch < 1.8 * k.pitch);
              if (point) {
                point.count++;
                point.x += (x0 - point.x) / point.count;
                point.y += (y0 - point.y) / point.count;
                point.pitch += (pitch - point.pitch) / point.count;
              } else if (points.length < 512) points.push({ x: x0, y: y0, pitch, count: 1 });
            }
          }
        }
      }
      a = b; b = c; c = d; d = e; e = 1; prev = v;
    }
  }
  return points.sort((a, b) => b.count - a.count).slice(0, 11);
}

function triangles(points) {
  const choices = [];
  for (const p of points) for (const q of points) for (const r of points) {
    const ax = q.x - p.x, ay = q.y - p.y, bx = r.x - p.x, by = r.y - p.y;
    const det = ax * by - ay * bx;
    if (det <= 0) continue;
    const u = Math.hypot(ax, ay), v = Math.hypot(bx, by);
    if (u / v < .45 || v / u < .45 || det / (u * v) < .86) continue;
    // An axis-aligned line through a rotated finder overestimates pitch.
    // Compensate with the larger of the two coordinate projections.
    const sizeX = u * u / Math.max(Math.abs(ax), Math.abs(ay)) * 2 / (p.pitch + q.pitch) + 7;
    const sizeY = v * v / Math.max(Math.abs(bx), Math.abs(by)) * 2 / (p.pitch + r.pitch) + 7;
    const size = (sizeX + sizeY) / 2;
    if (size < 17 || size > 117 || Math.abs(sizeX - sizeY) > .5 * size) continue;
    const support = Math.min(p.count, q.count, r.count);
    const merit = support / (1 + Math.abs(sizeX - sizeY) / size + Math.abs(ax * bx + ay * by) / (u * v));
    choices.push({ p, q, r, size, merit });
  }
  return choices.sort((a, b) => b.merit - a.merit).slice(0, 6);
}

// Each coordinate is a module center, with the top-left finder at (3, 3).
// The three finders determine the affine part of the map. The bottom-right
// alignment mark, when present, supplies the remaining two perspective terms.
function transform(image, width, height, triangle, size, g = 0, h = 0) {
  const { p, q, r } = triangle, side = size - 7;
  const ax = (q.x - p.x) * (1 + g) / side, ay = (q.y - p.y) * (1 + g) / side;
  const bx = (r.x - p.x) * (1 + h) / side, by = (r.y - p.y) * (1 + h) / side;
  return (x, y) => {
    x -= 3;
    y -= 3;
    const z = 1 + (g * x + h * y) / side;
    const i = Math.round(p.x + (ax * x + bx * y) / z), j = Math.round(p.y + (ay * x + by * y) / z);
    return i < 0 || j < 0 || i >= width || j >= height ? 0 : image[j * width + i];
  };
}

function measureMark(sample, x, y) {
  let errors = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    if (sample(x + i, y + j) !== +(Math.max(Math.abs(i), Math.abs(j)) !== 1)) errors++;
    if (errors > 4) return errors;
  }
  return errors;
}

function fit(image, width, height, triangle, version, flat) {
  const { size, reserved, bits, formatA, formatB } = grid(version);
  const side = size - 7;
  const center = alignment(version).at(-1) ?? 3;
  const position = (center - 3) / side;
  function projected(x, y) {
    const a = (x - 3) / side, b = (y - 3) / side;
    const scale = (1 - 2 * position) / (1 - a - b);
    const g = a * scale / position - 1, h = b * scale / position - 1;
    if (Math.max(Math.abs(g), Math.abs(h)) > .32) return null;
    return transform(image, width, height, triangle, size, g, h);
  }
  const marks = [];
  if (version > 1) {
    const radius = Math.ceil(.4 * side);
    for (let j = -radius; j <= radius; j++) {
      for (let i = -radius; i <= radius; i++) {
        const x = center + i / 2, y = center + j / 2;
        if (!flat(x, y)) continue;
        const sample = projected(x, y);
        if (!sample) continue;
        const errors = measureMark(sample, center, center);
        if (errors <= 3) marks.push({ x, y, errors });
      }
    }
  }
  const fixed = [];
  for (let i = 0; i < reserved.length; i++) {
    if (reserved[i] && !formatA.includes(i) && !formatB.includes(i)) fixed.push(i);
  }
  const warps = [];
  function rank(sample) {
    let errors = 0;
    for (const i of fixed) {
      const x = i % size, y = Math.floor(i / size);
      errors += sample(x, y) ^ bits[i];
      if (version === 1) {
        errors += (sample(x + .34, y) ^ bits[i]) + (sample(x - .34, y) ^ bits[i]) +
          (sample(x, y + .34) ^ bits[i]) + (sample(x, y - .34) ^ bits[i]);
      }
    }
    if (errors < (version === 1 ? .8 : .16) * fixed.length) warps.push({ sample, errors });
  }
  if (version === 1) {
    // The smallest symbol has no alignment mark. Estimate distortion from
    // the known modules around the three corners instead.
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      rank(transform(image, width, height, triangle, size, i / 30, j / 30));
    }
  }
  marks.sort((a, b) => a.errors - b.errors);
  for (const mark of marks.slice(0, 16)) {
    // Sub-module refinement: center the region that matches the small square.
    let sumX = 0, sumY = 0, count = 0;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const x = mark.x + i / 8, y = mark.y + j / 8;
      const sample = projected(x, y);
      if (!sample || measureMark(sample, center, center) > mark.errors) continue;
      sumX += x; sumY += y; count++;
    }
    const better = projected(sumX / count, sumY / count);
    if (better) rank(better);
  }
  return warps.sort((a, b) => a.errors - b.errors).slice(0, version === 1 ? 9 : 3);
}

function sampleMatrix(sample, size) {
  const bits = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) bits[y * size + x] = sample(x, y);
  return decodeMatrix(bits, size);
}

export function readQR(rgba, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 21 || height < 21 ||
      rgba?.length !== width * height * 4) return null;
  const image = threshold(rgba, width, height);
  const candidates = triangles(finders(image, width, height));
  for (const triangle of candidates) {
    const expected = (triangle.size - 17) / 4;
    const versions = Array.from({ length: 20 }, (_, i) => i + 1)
      .filter(v => Math.abs(v - expected) < Math.max(2, .19 * expected))
      .sort((a, b) => Math.abs(a - expected) - Math.abs(b - expected));
    for (const v of versions) {
      const size = 17 + 4 * v;
      const sample = transform(image, width, height, triangle, size);
      const direct = sampleMatrix(sample, size);
      if (direct) return direct;
      for (const warp of fit(image, width, height, triangle, v, sample)) {
        const value = sampleMatrix(warp.sample, size);
        if (value) return value;
      }
    }
  }
  return null;
}
