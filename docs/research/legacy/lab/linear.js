// Experimental four-class model for 32 × 32 RGB pixels. No trained parameters
// are built into this module. All three affine functions come from the QR.
import { encodeBase44, decodeBase44 } from "./pack.js";
import { contrast, features } from "../../../food-model.js";

function check(value) {
  if (!value) throw new Error("Invalid linear classifier.");
}

export function predictLinear(model, rgb) {
  const base = features(rgb);
  const x = model.contrast ? contrast(base) : base;
  // Every score is measured relative to the last class, whose score is zero.
  const scores = model.rows.map(({ bias, q, scale }) =>
    bias + scale * q.reduce((sum, weight, i) => sum + x[i] * weight, 0));
  scores.push(0);
  return { index: scores.indexOf(Math.max(...scores)), scores };
}

export function packLinear({ bits, name, labels, rows, contrast = false }) {
  check([2, 3, 4, 6, 8].includes(bits) && labels.length === 4 && rows.length === 3);
  const header = [bits + (contrast ? 16 : 0)];
  for (const text of [name, ...labels]) {
    const bytes = new TextEncoder().encode(text);
    check(bytes.length >= 1 && bytes.length <= (header.length === 1 ? 60 : 36));
    check(text === text.trim() && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text));
    header.push(bytes.length, ...bytes);
  }
  check(new Set(labels.map(x => x.normalize("NFC"))).size === 4);
  const bytes = new Uint8Array(header.length + 24 + Math.ceil(162 * bits / 8));
  bytes.set(header);
  const view = new DataView(bytes.buffer);
  let at = header.length, pos = (at + 24) * 8;
  const offset = 1 << (bits - 1);
  for (const { q, scale, bias } of rows) {
    check(q.length === 54 && Math.fround(scale) > 0 && Number.isFinite(Math.fround(scale)) && Number.isFinite(Math.fround(bias)));
    view.setFloat32(at, scale, true);
    view.setFloat32(at + 4, bias, true);
    at += 8;
    for (const weight of q) {
      check(Number.isInteger(weight) && weight >= -offset && weight < offset);
      for (let b = 0; b < bits; b++, pos++) {
        bytes[pos >> 3] |= (((weight + offset) >> b) & 1) << (pos & 7);
      }
    }
  }
  return bytes;
}

function encodeLinear(model) {
  return "TQL:" + encodeBase44(packLinear(model));
}

export function decodeLinear(text) {
  check(typeof text === "string" && text.startsWith("TQL:") && text.length <= 640);
  const bytes = decodeBase44(text.slice(4));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const bits = bytes[0] & 15;
  const contrast = !!(bytes[0] & 16);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let at = 1;
  const [name, ...labels] = Array.from({ length: 5 }, () => {
    const length = bytes[at++];
    check(length > 0 && at + length <= bytes.length);
    const value = decoder.decode(bytes.subarray(at, at + length));
    at += length;
    return value;
  });
  check(bytes.length === at + 24 + Math.ceil(162 * bits / 8));
  let pos = (at + 24) * 8;
  const rows = Array.from({ length: 3 }, () => {
    const scale = view.getFloat32(at, true), bias = view.getFloat32(at + 4, true);
    at += 8;
    const q = Array.from({ length: 54 }, () => {
      let value = 0;
      for (let b = 0; b < bits; b++, pos++) {
        value |= ((bytes[pos >> 3] >> (pos & 7)) & 1) << b;
      }
      return value - (1 << (bits - 1));
    });
    return { scale, bias, q };
  });
  const model = { name, labels, bits, rows, contrast };
  check(encodeLinear(model) === text);
  return model;
}
