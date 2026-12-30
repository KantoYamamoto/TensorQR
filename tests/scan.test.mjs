import assert from "node:assert/strict";
import { test } from "node:test";
import { qrMatrix } from "../docs/qr.js";
import { scanText } from "../docs/media.js";
import { encodeModel } from "../docs/compact.js";
import * as presets from "../docs/presets.js";

function matrix(text) {
  const { size, bits: modules } = qrMatrix(text);
  const side = size + 8;
  const bits = new Uint8Array(side * side);
  for (let y = 0; y < size; y++) {
    bits.set(modules.subarray(y * size, (y + 1) * size), (y + 4) * side + 4);
  }
  return { bits, side };
}

// Footprint includes the quiet zone. Leave additional white space for rotation.
// Integrate 4x4 subpixels per pixel, blur by [1,6,1]/8 on each axis, add noise.
function simulate({ bits, side }, width, degrees, phase) {
  const w = 2 * Math.ceil(width * 0.62);
  const gray = new Float32Array(w * w);
  const angle = degrees * Math.PI / 180;
  const a = Math.cos(angle) * side / width;
  const b = Math.sin(angle) * side / width;
  const dx = w / 2 + (phase % 2) / 2, dy = w / 2 + Math.floor(phase / 2) / 2;
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      let dark = 0;
      const u = side / 2 + (x - dx + .125) * a + (y - dy + .125) * b;
      const v = side / 2 - (x - dx + .125) * b + (y - dy + .125) * a;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const col = Math.floor(u + (i * a + j * b) / 4);
        const row = Math.floor(v + (j * a - i * b) / 4);
        if (col >= 0 && row >= 0 && col < side && row < side) dark += bits[row * side + col];
      }
      gray[y * w + x] = 242 - 215 * dark / 16;
    }
  }
  const rgba = new Uint8ClampedArray(w * w * 4).fill(255);
  let state = 101 + 31 * phase + degrees;
  for (let i = w + 1; i < w * (w - 1) - 1; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const value = (36 * gray[i] + 6 * (gray[i - 1] + gray[i + 1] + gray[i - w] + gray[i + w]) +
      gray[i - w - 1] + gray[i - w + 1] + gray[i + w - 1] + gray[i + w + 1]) / 64;
    rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = value + 16 * (state / 2 ** 32 - 0.5);
  }
  return scanText(rgba, w, w);
}

for (const model of Object.values(presets)) {
  test(`${model.name} can be scanned under 112 combinations of size, rotation and subpixel shift`, () => {
    const text = encodeModel(model);
    const code = matrix(text);
    for (const width of [128, 160, 192, 224, 256, 288, 320]) {
      for (const degrees of [0, 3, -7, 11]) {
        for (let phase = 0; phase < 4; phase++) {
          assert.equal(simulate(code, width, degrees, phase), text, `${width} px, ${degrees}°, shift ${phase}`);
        }
      }
    }
  });
}
