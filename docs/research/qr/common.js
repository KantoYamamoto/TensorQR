// Model 2 QR symbols, error correction M, versions 1–20.
// Per version: number of data codewords, blocks and parity bytes per block.
// https://www.thonky.com/qr-code-tutorial/error-correction-table
const levels = [
  null, [16,1,10], [28,1,16], [44,1,26], [64,2,18], [86,2,24],
  [108,4,16], [124,4,18], [154,4,22], [182,5,22], [216,5,26],
  [254,5,30], [290,8,22], [334,9,22], [365,9,24], [415,10,24],
  [453,10,28], [507,11,28], [563,13,26], [627,14,26], [669,16,26]
];

export function blockInfo(version) {
  if (!Number.isInteger(version) || version < 1 || version > 20) {
    throw new RangeError("Choose a QR version from 1 to 20.");
  }
  const [data, count, ecc] = levels[version];
  // Interleaving starts with the shorter blocks.
  const lengths = Array.from({ length: count }, (_, i) => Math.floor((data + i) / count));
  return { data, total: data + count * ecc, ecc, lengths };
}

// QR Reed–Solomon arithmetic over GF(256), primitive polynomial 0x11d.
const exp = new Uint8Array(510), log = new Uint8Array(256);
for (let i = 0, n = 1; i < 255; i++) {
  exp[i] = exp[i + 255] = n;
  log[n] = i;
  n = (n << 1) ^ ((n & 128) ? 0x11d : 0);
}

export function gfPow(i) {
  return exp[255 + i % 255];
}
export function gfMul(a, b) {
  return a && b ? exp[log[a] + log[b]] : 0;
}
export function gfDiv(a, b) {
  if (!b) throw new RangeError("Cannot divide by zero.");
  return a ? exp[log[a] + 255 - log[b]] : 0;
}

// Append the BCH remainder to a small unsigned integer.
function bch(value, generator, degree) {
  const word = value << degree;
  let remainder = word;
  for (let shift = 5; shift >= 0; shift--) {
    if ((remainder >> (shift + degree)) & 1) remainder ^= generator << shift;
  }
  return word | remainder;
}

export function formatBits(mask) {
  // The two error correction bits for M are both zero.
  return bch(mask, 0x537, 10) ^ 0x5412;
}
export function versionBits(version) {
  return bch(version, 0x1f25, 12);
}

export function maskAt(mask, x, y) {
  const p = x * y;
  switch (mask) {
    case 0: return 1 - ((x + y) & 1);
    case 1: return 1 - (y & 1);
    case 2: return +(x % 3 === 0);
    case 3: return +((x + y) % 3 === 0);
    case 4: return 1 - ((Math.floor(y / 2) + Math.floor(x / 3)) & 1);
    case 5: return +(p % 6 === 0);
    case 6: return 1 - ((p % 2 + p % 3) & 1);
    case 7: return 1 - ((x + y + p % 3) & 1);
    default: throw new RangeError("Invalid QR mask.");
  }
}

export function alignment(version) {
  if (version === 1) return [];
  const last = 10 + 4 * version, gaps = 1 + Math.floor(version / 7);
  const step = 2 * Math.ceil((last - 6) / (gaps * 2));
  const centers = [6];
  for (let i = gaps - 1; i >= 0; i--) centers.push(last - i * step);
  return centers;
}

export function layout(version) {
  const { total } = blockInfo(version);
  const size = 17 + 4 * version;
  const bits = new Uint8Array(size * size), reserved = new Uint8Array(size * size);
  const index = (x, y) => x + y * size;
  function mark(x, y, dark) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const i = index(x, y);
    reserved[i] = 1;
    bits[i] = +dark;
  }
  // Draw timing tracks first, as the alignment patterns can intersect them.
  for (let i = 0; i < size; i++) {
    mark(i, 6, !(i & 1));
    mark(6, i, !(i & 1));
  }
  function rings(cx, cy, radius) {
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) {
        const d = Math.max(Math.abs(x), Math.abs(y));
        mark(cx + x, cy + y, radius === 4 ? d !== 4 && d !== 2 : d !== 1);
      }
    }
  }
  rings(3, 3, 4);
  rings(3, size - 4, 4);
  rings(size - 4, 3, 4);
  const centers = alignment(version);
  for (const x of centers) for (const y of centers) {
    if ((x === 6 && (y === 6 || y === size - 7)) || (x === size - 7 && y === 6)) continue;
    rings(x, y, 2);
  }
  mark(8, size - 8, true);

  if (version >= 7) {
    const field = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const x = size - 11 + i % 3, y = Math.floor(i / 3);
      mark(x, y, (field >> i) & 1);
      mark(y, x, (field >> i) & 1);
    }
  }
  // Each copy of the format field is indexed from its least significant bit.
  const formatA = [], formatB = [];
  for (let i = 0; i < 15; i++) {
    formatA.push(i < 8 ? index(8, i < 6 ? i : i + 1) : index(i === 8 ? 7 : 14 - i, 8));
    formatB.push(i < 8 ? index(size - 1 - i, 8) : index(8, size - 15 + i));
    reserved[formatA[i]] = reserved[formatB[i]] = 1;
  }

  // Data walks in two-column stripes around reserved modules, starting
  // at bottom right. The last few modules can be zero remainder bits.
  const order = [];
  let up = true;
  for (let x = size - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let dy = 0; dy < size; dy++) {
      const y = up ? size - 1 - dy : dy;
      for (let i = index(x, y); i >= index(x, y) - 1; i--) {
        if (!reserved[i]) order.push(i);
      }
    }
    up = !up;
  }
  if (Math.floor(order.length / 8) !== total) throw new Error("Inconsistent QR layout.");
  return { size, bits, reserved, order, formatA, formatB };
}

// A single QR alphanumeric segment holds the compact Food & drink codes.
export const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
export const countBits = version => version < 10 ? 9 : 11;
