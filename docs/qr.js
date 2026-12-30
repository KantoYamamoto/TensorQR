import { makeQR, capacity } from "./research/qr/write.js";
import { blockInfo, countBits } from "./research/qr/common.js";
import { modelHash } from "./compact.js";
export { modelFromText } from "./compact.js";

// Hash data stays on the client. Resolve against the current directory even on project Pages.
export function modelURL(model, base = location.href) {
  const url = new URL("./", base);
  url.hash = modelHash(model);
  return url.href;
}

export function qrVersion(text) {
  const length = new TextEncoder().encode(text).length;
  const alpha = text.startsWith("TQV:");
  // Model codes use one alphanumeric segment. Links use one byte segment.
  for (let version = 1; version <= 20; version++) {
    const fits = alpha
      ? 4 + countBits(version) + Math.ceil(length * 11 / 2) <= blockInfo(version).data * 8
      : length <= capacity(version);
    if (fits) return version;
  }
  throw new Error("This link is too long. Choose Model data instead.");
}

export function qrMatrix(text) {
  const version = qrVersion(text);
  const bytes = new TextEncoder().encode(text);
  return { ...makeQR(bytes, version, text.startsWith("TQV:")), version };
}

// Paint whole modules with four modules of quiet zone, including in the PNG.
export function renderQR(canvas, text) {
  const { size: n, bits, version } = qrMatrix(text);
  const step = Math.max(6, Math.floor(1120 / (n + 8)));
  canvas.width = canvas.height = (n + 8) * step;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1d18";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (bits[y * n + x]) ctx.fillRect((x + 4) * step, (y + 4) * step, step, step);
    }
  }
  return version;
}
