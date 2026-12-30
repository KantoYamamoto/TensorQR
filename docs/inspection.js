// C1 is the 32 × 32 grayscale CNN for single-target inspection QRs.
// Weights and activations have five fractional bits. Match the MCU's
// integer rounding at each layer, including the strict decision boundary.
export const cnnTag = 0xc1;

export function checkCNN(body) {
  if (body.length !== 65 || body[0] !== cnnTag) throw new Error("Expected C1 and 64 parameters.");
}

export function cnnScore(body, rgb) {
  checkCNN(body);
  const w = new Int8Array(body.buffer, body.byteOffset + 1, 64);
  const gray = new Uint8Array(1024);
  for (let i = 0; i < gray.length; ++i) {
    const p = i * 3;
    gray[i] = (rgb[p] + 2 * rgb[p+1] + rgb[p+2]) >> 2;
  }

  const pooled = new Int32Array(4);
  const sums = new Int32Array(9);
  for (let y = 0; y < 15; ++y) for (let x = 0; x < 15; ++x) {
    pooled.fill(0);
    // Four valid 3 × 3 convolutions with a center-relative input, followed
    // by 2 × 2 max pooling. A shared pointwise layer mixes the four channels.
    for (let j = 0; j < 4; ++j) {
      const p = 32 * (2*y + (j >> 1)) + 2*x + (j & 1);
      const center = gray[p + 33];
      for (let k = 0; k < 4; ++k) {
        const a = 10*k;
        let v = w[a+9] * 64;
        for (let i = 0; i < 9; ++i) {
          const pixel = gray[p + Math.floor(i/3)*32 + i%3];
          v += w[a+i] * (i === 4 ? center-128 : 4*(pixel-center));
        }
        pooled[k] = Math.max(pooled[k], Math.min(192, (v+32) >> 6));
      }
    }
    for (let k = 0; k < 3; ++k) {
      const a = 40 + 5*k;
      let v = w[a+4] * 32;
      for (let j = 0; j < 4; ++j) v += pooled[j] * w[a+j];
      const z = Math.min(192, Math.max(0, (v+16) >> 5));
      sums[k] += z;
      if (x >= 5 && x < 10 && y >= 5 && y < 10) sums[3+k] += z;
      sums[6+k] = Math.max(sums[6+k], z);
    }
  }
  // Whole-image mean, central 5 × 5 mean and maximum on a common scale.
  let total = 0;
  for (let i = 0; i < 9; ++i) total += sums[i] * w[55+i] * (i < 3 ? 1 : i < 6 ? 9 : 225);
  return total / (225 * 1024);
}
