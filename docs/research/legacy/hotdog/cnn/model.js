// Research reader adapted from experiments/hotdog90/cnn/model.mjs.
/* Tiny CNN architecture adapted from mattn/tiny-curry.
MIT License

Copyright (c) 2026 Yasuhiro Matsumoto

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// A 5-layer quantized 1x3 CNN. Every learned coefficient is carried in the QR.
const count = width => 21 * width + 9 * width * width;
const size = (width, radix) => 1 + Math.ceil(count(width) * Math.log2(radix) / 8);
const views = [
  [0], [0,1], [0,1,2,3], [0,1,2,3,4,5,6,7],
  [0,1,2,3,8,9,10,11], [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]
];

function check(valid) {
  if (!valid) throw new Error("Invalid quantized CNN.");
}
// Use a fixed symmetric distribution favoring small weights. This is the
// entire frequency table, independent of the trained parameters or seed.
const cumulative = [0n,3n,8n,15n,23n,31n,39n,46n,51n,54n];

export function decodeCNN(bytes) {
  const ans = bytes[0] >= 96 && bytes[0] < 192;
  const radius = bytes[0] >= 192 ? bytes[0] - 192 : 4;
  check(bytes[0] < 192 || radius === 2 || radius === 3);
  const header = bytes[+(radius < 4)] - (ans ? 96 : 0);
  const width = header & 15, view = header >> 4;
  const radix = 2*radius + 1;
  check(width >= 4 && views[view]);
  if (ans) check(bytes[1] && bytes.length < size(width,9));
  else check(bytes.length === size(width,radix) + (radius < 4 ? 1 : 0));
  let value = 0n;
  for (const x of bytes.subarray(radius < 4 ? 2 : 1)) value = value * 256n + BigInt(x);
  const weights = new Float32Array(count(width));
  for (let i = weights.length - 1; i >= 0; i--) {
    if (ans) {
      const digit = value % 54n;
      const index = cumulative.findIndex(v => v > digit) - 1;
      const low = cumulative[index], freq = cumulative[index+1] - low;
      weights[i] = (index - radius) / 8;
      value = (value / 54n) * freq + digit - low;
    } else {
      weights[i] = (Number(value % BigInt(radix)) - radius) / 8;
      value /= BigInt(radix);
    }
  }
  check(value === (ans ? 1n : 0n));
  return { width, weights, view };
}

// Centre crop to 28 or use the original. Bits select the two reflections
// and transpose. Channels include red-green, green-blue and a brightness term.
export function scoreView({ width, weights }, rgb, flip = 0) {
  const pixels = new Float32Array(6 * 32 * 34);
  const side = flip & 8 ? 28 : 32;
  for (let y=0; y<32; y++) for (let x=0; x<32; x++) {
    let a = (32-side)/2 + ((x*side) >> 5);
    let b = (32-side)/2 + ((y*side) >> 5);
    if (flip&1) a = 31-a;
    if (flip&2) b = 31-b;
    const i = (flip&4 ? a*32+b : b*32+a) * 3;
    const r = rgb[i]/255, g = rgb[i+1]/255, blue = rgb[i+2]/255;
    const j = y*34+x+1;
    pixels[j] = r;
    pixels[j+1088] = g;
    pixels[j+2176] = blue;
    pixels[j+3264] = 2*(r-g);
    pixels[j+4352] = 2*(g-blue);
    pixels[j+5440] = r+g-1;
  }
  let input = pixels, at = 0, channels = 6;
  const z = new Float32Array(1024);
  for (let s=32; s>=2; s>>=1) {
    const h = s >> 1;
    const output = new Float32Array(width * h * (h+2));
    for (let o=0; o<(s === 2 ? 1 : width); o++) {
      z.fill(0, 0, s*s);
      for (let c=0; c<channels; c++) {
        const a = weights[at++], b = weights[at++], d = weights[at++];
        let p = c * s * (s+2), j = 0;
        for(let y=0; y<s; y++, p+=2) {
          for(let x=0; x<s; x++, p++, j++) {
            z[j] += a*input[p] + b*input[p+1] + d*input[p+2];
          }
        }
      }
      for(let y=0; y<h; y++) for(let x=0; x<h; x++) {
        const i = 2*(y*s+x);
        const peak = Math.max(z[i], z[i+1], z[i+s], z[i+s+1]);
        if(h === 1) return peak;
        output[(o*h+x)*(h+2)+y+1] = Math.sin(peak);
      }
    }
    input = output;
    channels = width;
  }
}

export function scoreCNN(model, rgb) {
  check(rgb.length === 3072);
  const indices = views[model.view];
  let sum = 0;
  for (const i of indices) sum += scoreView(model, rgb, i);
  return sum / indices.length;
}
