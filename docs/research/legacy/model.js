// The reader receives a decoded QR payload. Camera access and image cropping
// belong to the caller. All model parameters come from the supplied bytes.
import { unpack as readHotDog, classify as classifyHotDog } from "./hotdog/model.js";
import { readModel, infer } from "./lab/runtime.js";

const utf8 = new TextDecoder("utf-8", { fatal: true });
const invalid = "Unsupported or damaged research QR.";

function describeLab({ cnn, linear, variant }) {
  const parts = [];
  if (cnn) {
    const description = {
      original: "Tiny CNN",
      mirror: "Mirrored CNN",
      shift8: "8-view CNN",
      adaptive: "Adaptive CNN"
    }[variant];
    parts.push(description);
  }
  if (linear) parts.push(linear.bits + "-bit linear");
  return parts.join(" + ");
}

// H6 uses a 96-pixel full frame. H7 and H8 use a 32-pixel full frame.
// H9 and all QR Lab variants take a 32-pixel center crop.
export function unpack(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 960) {
    throw new Error(invalid);
  }
  if (bytes[0] === 72) {
    const hotdog = readHotDog(bytes);
    const { name, description, full, fine } = hotdog;
    return {
      name, description, full, side: fine ? 96 : 32, hotdog,
      classes: 2, labels: ["not " + name, name]
    };
  }
  if (bytes[0] !== 84 || bytes[1] !== 81) throw new Error(invalid);
  const text = utf8.decode(bytes);
  if (!/^TQ(?:R[123]|[58AMHL]):/.test(text)) throw new Error(invalid);
  const lab = readModel(text);
  const { name, labels } = lab.cnn ?? lab.linear;
  return {
    name, description: describeLab(lab), full: false, side: 32, lab,
    classes: labels.length, labels
  };
}

export function classify(model, rgb) {
  if (!model || (!model.hotdog && !model.lab)) throw new Error(invalid);
  if (!(rgb instanceof Uint8Array || rgb instanceof Uint8ClampedArray) ||
      rgb.length !== model.side * model.side * 3) {
    throw new Error(`Expected a ${model.side} × ${model.side} RGB image.`);
  }
  const result = model.hotdog ? classifyHotDog(model.hotdog, rgb) : infer(model.lab, rgb);
  if (!Number.isFinite(result.score)) throw new Error(invalid);
  return result;
}
