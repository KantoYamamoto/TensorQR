import qrcode from "./vendor/qrcode.js";
import { encodeModel, decodeModel } from "./model.js";

// Hash data stays on the client. Resolve against the current directory even on project Pages.
export function modelURL(model, base = location.href) {
  const url = new URL("./", base);
  url.hash = encodeModel(model);
  return url.href;
}

// A scanned link only supplies a payload. Never follow a URL from the scanner.
export function modelFromText(input) {
  const text = input.trim();
  const invalid = "Scan a TensorQR code or paste a model link.";
  if (text.startsWith("TQR1:")) return decodeModel(text);
  if (text.startsWith("#TQR1:")) return decodeModel(text.slice(1));
  if (/^https?:\/\//i.test(text)) {
    let hash;
    try {
      hash = new URL(text).hash;
    } catch {
      throw new Error(invalid);
    }
    if (hash.startsWith("#TQR1:")) return decodeModel(hash.slice(1));
  }
  throw new Error(invalid);
}

export function qrMatrix(text) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  return qr;
}

// Paint whole modules with four modules of quiet zone, including in the PNG.
export function renderQR(canvas, text) {
  const qr = qrMatrix(text);
  const n = qr.getModuleCount();
  const step = Math.max(6, Math.floor(1120 / (n + 8)));
  canvas.width = canvas.height = (n + 8) * step;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1d18";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (qr.isDark(y, x)) ctx.fillRect((x + 4) * step, (y + 4) * step, step, step);
    }
  }
}
