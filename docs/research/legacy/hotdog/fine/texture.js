// Research reader adapted from experiments/hotdog90/fine/texture.mjs.
// Rotation-invariant local binary patterns. For a single connected arc of
// brighter neighbors, use the arc length. More than two transitions indicate
// a ridge, multiple corners or a textured patch.
const pattern = Uint8Array.from({ length: 256 }, (_, code) => {
  let count = 0, changes = 0;
  for (let k = 0; k < 8; k++) {
    count += (code >> k) & 1;
    changes += ((code >> k) ^ (code >> ((k + 1) & 7))) & 1;
  }
  return changes <= 2 ? count : 9;
});

// 4 channels × 2 radii × center and surround × 32 histogram entries.
// Distances are measured on the 96 × 96 image, before the usual 3× downsample.
export function texture(rgb) {
  if (rgb?.length !== 96 * 96 * 3) throw new Error("Expected a 96 × 96 RGB image.");
  const histogram = new Uint16Array(512);
  const out = new Uint8Array(512);
  const plane = new Int16Array(96 * 96);
  for (let channel = 0; channel < 4; channel++) {
    for (let i = 0; i < plane.length; i++) {
      const r = rgb[3 * i], g = rgb[3 * i + 1], b = rgb[3 * i + 2];
      if (channel === 0) plane[i] = (r + 2 * g + b + 2) >> 2;
      else if (channel === 1) plane[i] = 2 * (r - g);
      else if (channel === 2) plane[i] = 2 * (g - b);
      else plane[i] = r + b - 2 * g;
    }
    for (let radius = 1; radius <= 3; radius += 2) {
      const stride = radius * 96;
      const start = 128 * channel + (radius === 3 ? 64 : 0);
      for (let y = radius; y < 96 - radius; y++) {
        const center = y >= 20 && y < 76;
        for (let x = radius; x < 96 - radius; x++) {
          const bin = start + (center && x >= 20 && x < 76 ? 0 : 32);
          const i = y * 96 + x;
          const value = plane[i];
          const a = plane[i - stride - radius] - value;
          const b = plane[i - stride] - value;
          const c = plane[i - stride + radius] - value;
          const d = plane[i + radius] - value;
          const e = plane[i + stride + radius] - value;
          const f = plane[i + stride] - value;
          const g = plane[i + stride - radius] - value;
          const h = plane[i - radius] - value;
          const word = (a > 1) | ((b > 1) << 1) | ((c > 1) << 2) | ((d > 1) << 3) |
            ((e > 1) << 4) | ((f > 1) << 5) | ((g > 1) << 6) | ((h > 1) << 7);
          histogram[bin + pattern[word]]++;

          // Count smooth regions, isolated edges, ridges and fine oscillations
          // separately. Opposite samples measure first and second differences.
          const dx = Math.abs(d - h), dy = Math.abs(b - f);
          const edge = dx + dy;
          const ridge = Math.abs(d + h) + Math.abs(b + f);
          const lap = Math.abs(2 * (d + h + b + f) + a + c + e + g);
          const contrast = Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d) +
            Math.abs(e) + Math.abs(f) + Math.abs(g) + Math.abs(h);
          histogram[bin + 10 + (edge > 4) + (edge > 12) + (edge > 32) + (edge > 80)]++;
          histogram[bin + 15 + (ridge > 4) + (ridge > 12) + (ridge > 32) + (ridge > 80)]++;
          histogram[bin + 20 + (lap > 24) + (lap > 96) + (lap > 320)]++;
          histogram[bin + 24 + (contrast > 80 ? 2 : 0) + (edge > 2 * ridge)]++;
          histogram[bin + 28 + (pattern[word] === 9 ? 2 : 0) + (contrast > 144)]++;
        }
      }
      for (let j = 0; j < 64; j++) {
        const count = j < 32 ? 56 * 56 : (96 - 2 * radius) ** 2 - 56 * 56;
        out[start + j] = Math.round(255 * Math.sqrt(histogram[start + j] / count));
      }
    }
  }
  return out;
}
