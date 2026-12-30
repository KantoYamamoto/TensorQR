# MobileNetV3 Small for TensorQR

These files run locally in the browser when a MobileNetV3 classifier first needs an image. They are served from the same origin to support offline use. The [Apache 2.0 license](LICENSE.txt) applies to the model and the runtime.

- [MediaPipe MobileNetV3 Small](https://huggingface.co/litert-community/MediaPipe-ImageEmbedder-MobileNet-V3-Small) is the unmodified [Google float32 release 1](https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite). The embedded metadata identifies MediaPipe as the author. Its SHA-256 digest is `bbbb4c51a55a53905af1daec995ca1aae355046f8839bb8c9f5ce9271394bc40`.
- [Google LiteRT.js](https://github.com/google-ai-edge/LiteRT/tree/main/litert/js) runs the model using the CPU. The single-threaded compatibility build supports browsers without relaxed SIMD.
- [@litertjs/core 2.6.0](https://www.npmjs.com/package/@litertjs/core/v/2.6.0) supplies `dist/index.js` as `litert.js` and the two `wasm/litert_wasm_compat_internal.*` files. [@litertjs/wasm-utils 2.6.0](https://www.npmjs.com/package/@litertjs/wasm-utils/v/2.6.0) supplies `dist/index.js` as `wasm-utils.js`. The JavaScript files use a relative local import, omit source map references and trim trailing whitespace. The WebAssembly binary is unmodified.
- TensorQR's `worker.js` handles normalization, inference and tensor cleanup. Changing the model or preprocessing can invalidate existing classifier weights. Use a new architecture identifier for incompatible changes.
