// Only one frame at a time enters the worker. A slow download or inference
// must not queue camera frames or block the separate QR scanner.
let worker;
export async function extractFeatures(rgb) {
  if (!worker) {
    // On a first visit, give the service worker a chance to start caching
    // the optional runtime. In private or restricted browsers just run online.
    const service = navigator.serviceWorker;
    if (service && !service.controller) {
      await Promise.race([service.ready, new Promise(resolve => setTimeout(resolve, 2500))]);
    }
    worker = new Worker(new URL("./vendor/mobile/worker.js", import.meta.url));
  }
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(failed, 90000);
    function failed() {
      clearTimeout(timeout);
      worker.terminate();
      worker = null;
      reject(new Error("Couldn’t load MobileNetV3. Check your connection or switch to Tiny CNN."));
    }
    worker.onerror = worker.onmessageerror = failed;
    worker.onmessage = ({ data }) => {
      if (!data) return failed();
      clearTimeout(timeout);
      worker.onerror = worker.onmessageerror = worker.onmessage = null;
      resolve(data);
    };
    worker.postMessage(rgb, [rgb.buffer]);
  });
}
