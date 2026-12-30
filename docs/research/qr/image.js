import {decodeMatrix} from "./read.js";
import {makeQR} from "./write.js";

export function makeImage(bytes, version, alpha = false) {
  const {bits, size} = makeQR(bytes, version, alpha);
  const png = document.createElement("canvas");
  const unit = 10;
  png.width = png.height = unit * (size + 8);
  const pen = png.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, png.width, png.height);
  pen.fillStyle = "#000";
  bits.forEach((bit, i) => {
    if (bit) pen.fillRect((i % size + 4) * unit, (Math.floor(i / size) + 4) * unit, unit, unit);
  });
  return {src: png.toDataURL(), bytes: decodeMatrix(bits, size)};
}
