// A classic worker lets LiteRT load its Wasm glue via importScripts.
// Only this fixed local model can run. No model paths come from the QR.
async function start() {
  const { loadLiteRt, loadAndCompile, Tensor } = await import("./litert.js");
  await loadLiteRt("./litert_wasm_compat_internal.js");
  const model = await loadAndCompile("./mobilenet_v3_small.tflite", { accelerator: "wasm" });
  return { model, Tensor };
}

let runtime;
self.onmessage = async ({ data: rgb }) => {
  try {
    runtime ??= start();
    const { model, Tensor } = await runtime;
    const input = new Tensor(Float32Array.from(rgb, x => x / 255), [1, 224, 224, 3]);
    let outputs;
    try {
      outputs = await model.run(input);
      const features = outputs[0].toTypedArray();
      let norm = 0;
      for (const value of features) norm += value * value;
      if (!norm || !Number.isFinite(norm)) throw new Error("Invalid image features.");
      const length = Math.sqrt(norm);
      const unit = features.map(x => x / length);
      self.postMessage(unit, [unit.buffer]);
    } finally {
      input.delete();
      for (const tensor of outputs ?? []) tensor.delete();
    }
  } catch (error) {
    console.warn("MobileNetV3 inference failed", error);
    self.postMessage(null);
  }
};
