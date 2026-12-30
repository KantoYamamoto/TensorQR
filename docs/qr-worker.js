import { scanText } from "./media.js";

self.onmessage = ({ data: { rgba, size } }) => {
  self.postMessage(scanText(rgba, size, size));
};
