importScripts("./vendor/jsQR.js");

self.onmessage = ({ data: { rgba, size } }) => {
  self.postMessage(self.jsQR(rgba, size, size)?.data ?? null);
};
