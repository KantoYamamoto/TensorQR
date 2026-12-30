import { readQR } from "./research/qr/read.js";

self.onmessage = ({ data: { rgba, size, binary } }) => {
  const bytes = readQR(rgba, size, size);
  // Open tabs from before an offline update still expect text.
  self.postMessage(binary || !bytes ? bytes : new TextDecoder().decode(bytes));
};
