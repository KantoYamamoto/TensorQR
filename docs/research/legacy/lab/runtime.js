// Experimental reader. A model never contains JavaScript or an external URL.
import { decodeModel, createFour, predict, classifyScore } from "../../../model.js";
import { encodeCompact, decodeCompact, encodeBase44, decodeBase44 } from "./pack.js";
import { decodeLinear, packLinear, predictLinear } from "./linear.js";
import { predictVariant, predictAdaptive, transform } from "./views.js";

function check(ok) {
  if (!ok) throw new Error("Invalid TensorQR Lab code.");
}

// TQ8 and TQM prescribe extra views without changing the weights.
function encodeViews(model, variant) {
  const text = encodeCompact(model);
  if (variant === "original") return text;
  if (variant === "adaptive" && model.kind === "conv4") return "TQA:" + text.slice(4);
  if (variant === "shift8" && model.kind === "conv4") return "TQ8:" + text.slice(4);
  if (variant === "mirror" && model.kind === "conv9") return "TQM:" + text.slice(4);
  throw new Error("Unsupported view combination.");
}

// Share the linear model's header and append the CNN's 504 base-9 digits.
// 9^504 fits in 200 bytes. All coefficients are inside one symbol.
function encodeHybrid(cnn, linear, variant, quarters) {
  check(cnn.kind === "conv4" && cnn.name === linear.name &&
    cnn.labels.every((label, i) => linear.labels[i] === label));
  check(["original", "shift8"].includes(variant) && [1, 2, 3].includes(quarters));
  const bytes = packLinear(linear);
  const joined = new Uint8Array(bytes.length + 200);
  joined.set(bytes);
  let value = 0n;
  check(cnn.weights.length === 252);
  for (const c of cnn.weights) value = value * 81n + BigInt(c.charCodeAt(0) % 81);
  for (let i = joined.length - 1; i >= bytes.length; i--) {
    joined[i] = Number(value & 255n);
    value >>= 8n;
  }
  check(!value);
  return "TQH:" + (variant === "original" ? "1" : "8") + quarters + encodeBase44(joined);
}

function decodeHybrid(text) {
  check(/^TQH:[18][123]/.test(text) && text.length <= 960);
  const variant = text[4] === "8" ? "shift8" : "original";
  const quarters = Number(text[5]);
  const bytes = decodeBase44(text.slice(6));
  check(bytes.length > 200);
  const linear = decodeLinear("TQL:" + encodeBase44(bytes.slice(0, -200)));
  let value = 0n;
  for (const byte of bytes.subarray(-200)) value = (value << 8n) + BigInt(byte);
  const weights = new Array(504);
  for (let i = weights.length - 1; i >= 0; i--) {
    weights[i] = (Number(value % 9n) - 4) / 8;
    value /= 9n;
  }
  check(!value);
  const cnn = createFour(linear.name, linear.labels, weights);
  check(encodeHybrid(cnn, linear, variant, quarters) === text);
  return { cnn, linear, variant, quarters };
}

export function readModel(text) {
  if (text.startsWith("TQH:")) return decodeHybrid(text);
  if (text.startsWith("TQL:")) return { linear: decodeLinear(text) };
  if (/^TQ[58MA]:/.test(text)) {
    const cnn = decodeCompact("TQ5:" + text.slice(4));
    const variant = { 5: "original", 8: "shift8", M: "mirror", A: "adaptive" }[text[2]];
    check(encodeViews(cnn, variant) === text);
    return { cnn, variant };
  }
  const cnn = decodeModel(text);
  check(cnn.kind === "conv9" || cnn.kind === "conv4");
  return { cnn, variant: "original" };
}

// Center before computing the RMS. Class-independent offsets should not
// change the relative vote of a model, even when the reference class is zero.
function unit(scores) {
  const mean = scores.reduce((s, x) => s + x, 0) / scores.length;
  const centered = scores.map(x => x - mean);
  const rms = Math.hypot(...centered) / Math.sqrt(scores.length);
  return centered.map(x => rms ? x / rms : 0);
}

export function infer({ cnn, linear, variant, quarters }, rgb) {
  if (variant === "mirror") {
    const mirrored = transform(rgb, 1);
    return classifyScore(cnn, (predict(cnn, rgb).score + predict(cnn, mirrored).score) / 2);
  }
  if (variant === "adaptive") return predictAdaptive(cnn, rgb);
  const result = cnn && (variant === "original" ? predict(cnn, rgb) : predictVariant(cnn, rgb));
  if (!linear) return result;
  let { scores } = predictLinear(linear, rgb);
  if (cnn) {
    const a = unit(result.scores);
    scores = unit(scores).map((v, i) => (quarters * a[i] + (4 - quarters) * v) / 4);
  }
  const score = Math.max(...scores);
  const index = scores.indexOf(score);
  return { label: linear.labels[index], index, score, scores };
}
