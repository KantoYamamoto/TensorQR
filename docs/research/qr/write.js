// Single byte or alphanumeric segment with error correction M.
import { alphabet, countBits, blockInfo, formatBits, gfMul, gfPow, layout, maskAt } from "./common.js";

export function capacity(version) {
  // 4 mode bits, 8 or 16 length bits, and the 4-bit terminator.
  return blockInfo(version).data - (version < 10 ? 2 : 3);
}

function segment(bytes, version, length) {
  const data = new Uint8Array(length);
  let i = 0;
  data[i++] = 0x40;
  if (version >= 10) data[i++] = 0;
  let v = bytes.length;
  // Each byte starts at the low nibble of the preceding codeword.
  for (const b of bytes) {
    data[i - 1] |= v >>> 4;
    data[i++] = v << 4;
    v = b;
  }
  data[i - 1] |= v >>> 4;
  data[i++] = v << 4;
  for (let j = 0; i < length; j++) data[i++] = j % 2 ? 0x11 : 0xec;
  return data;
}

// Generate the polynomial with consecutive field roots starting at 1.
function generator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], gfPow(i));
    }
    poly = next;
  }
  return poly;
}

function interleave(data, info) {
  const poly = generator(info.ecc);
  let start = 0;
  const blocks = info.lengths.map(length => {
    const chunk = data.subarray(start, start + length);
    start += length;
    const work = new Uint8Array(length + info.ecc);
    work.set(chunk);
    for (let i = 0; i < length; i++) {
      const coefficient = work[i];
      for (let j = 1; j < poly.length; j++) {
        work[i + j] ^= gfMul(coefficient, poly[j]);
      }
    }
    return { data: chunk, parity: work.subarray(length) };
  });
  const out = new Uint8Array(info.total);
  let index = 0;
  for (const field of ["data", "parity"]) {
    const width = blocks[blocks.length - 1][field].length;
    for (let i = 0; i < width; i++) {
      for (const block of blocks) if (i < block[field].length) out[index++] = block[field][i];
    }
  }
  return out;
}

// Count long runs and patterns that resemble a finder. The border is light.
function linePenalty(bits, size, at, stride) {
  let score = 0, last = -1, run = 0, window = 0;
  for (let i = 0; i < size + 4; i++, at += stride) {
    const color = i < size ? bits[at] : 0;
    if (i < size) {
      run = last === color ? run + 1 : 1;
      if (run >= 5) score += run === 5 ? 3 : 1;
      last = color;
    }
    window = ((window << 1) | color) & 0x7ff;
    if (window === 0b00001011101 || window === 0b10111010000) score += 40;
  }
  return score;
}

function penalty(bits, size) {
  let total = 0, dark = 0;
  for (let k = 0; k < size; k++) {
    total += linePenalty(bits, size, k * size, 1) + linePenalty(bits, size, k, size);
    for (let x = 0; x < size; x++) {
      const i = k * size + x;
      dark += bits[i];
      if (k && x && bits[i] === bits[i - 1] && bits[i] === bits[i - size] &&
          bits[i] === bits[i - size - 1]) total += 3;
    }
  }
  return total + 10 * Math.floor(Math.abs(20 * dark - 10 * bits.length) / bits.length);
}

function alphanumeric(bytes, version, length) {
  const data = new Uint8Array(length);
  let bit = 0;
  function put(value, width) {
    if (bit + width > length * 8) throw RangeError("The text does not fit this QR.");
    for (let i = width - 1; i >= 0; i--, bit++) {
      data[bit >> 3] |= ((value >> i) & 1) << (7 - (bit & 7));
    }
  }
  put(2, 4);
  put(bytes.length, countBits(version));
  const values = Array.from(bytes, b => alphabet.indexOf(String.fromCharCode(b)));
  if (values.includes(-1)) throw TypeError("Invalid alphanumeric QR.");
  for (let i = 0; i < values.length; i += 2) {
    if (i + 1 < values.length) put(45 * values[i] + values[i + 1], 11);
    else put(values[i], 6);
  }
  const first = Math.ceil((bit + 4) / 8);
  for (let i = first; i < length; i++) data[i] = (i - first) % 2 ? 0x11 : 0xec;
  return data;
}

export function makeQR(bytes, version, alpha = false) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected a Uint8Array.");
  if (!alpha && bytes.length > capacity(version)) throw new RangeError("The payload does not fit this QR version at level M.");
  const info = blockInfo(version);
  const encode = alpha ? alphanumeric : segment;
  const data = interleave(encode(bytes, version, info.data), info);
  const { size, bits, order, formatA, formatB } = layout(version);
  let minScore = Infinity, best;
  for (let mask = 0; mask < 8; mask++) {
    const field = formatBits(mask);
    for (let i = 0; i < 15; i++) bits[formatA[i]] = bits[formatB[i]] = (field >> i) & 1;
    for (let i = 0; i < order.length; i++) {
      const p = order[i];
      const bit = i < 8 * data.length ? (data[i >> 3] >> (7 - i % 8)) & 1 : 0;
      bits[p] = bit ^ maskAt(mask, p % size, Math.floor(p / size));
    }
    const score = penalty(bits, size);
    if (score < minScore) {
      minScore = score;
      best = bits.slice();
    }
  }
  return { size, bits: best };
}
