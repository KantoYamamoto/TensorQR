import { readQR } from "./research/qr/read.js";

function asText(bytes) {
  return bytes ? new TextDecoder().decode(bytes) : null;
}

export function scanText(rgba, width, height) {
  return asText(readQR(rgba, width, height));
}

const imageError = "Couldn’t open this image. Try a JPEG or PNG.";

export async function loadImage(file) {
  if (!(file instanceof Blob) || !file.size ||
      (file.type && (!file.type.startsWith("image/") || file.type === "image/svg+xml"))) {
    throw new Error(imageError);
  }
  let url;
  try {
    // The browser applies EXIF orientation during decoding. Use the decoded
    // element directly, since the temporary URL expires on return.
    const image = new Image();
    url = URL.createObjectURL(file);
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error(imageError);
    return image;
  } catch {
    throw new Error(imageError);
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

// Reuse the drawing buffers when scanning successive frames on a phone.
let photoCanvas, qrCanvas;

function draw(canvas, source, x, y, width, height, outWidth, outHeight) {
  if (canvas.width !== outWidth) canvas.width = outWidth;
  if (canvas.height !== outHeight) canvas.height = outHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Not enough memory to process the image. Try a smaller one.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.imageSmoothingQuality = "high";
  try {
    ctx.drawImage(source, x, y, width, height, 0, 0, outWidth, outHeight);
    return ctx.getImageData(0, 0, outWidth, outHeight).data;
  } catch {
    // A cross-origin image must not make the next local photo unreadable.
    canvas.width = 0;
    throw new Error("Couldn’t read the image. Please try again.");
  }
}

// A prepared Embedded input must not be enlarged and then downsampled.
// Canvas interpolation can otherwise change predictions between browsers.
export function embeddedPixels(source, size = 32) {
  if (size === 32 && (source.naturalWidth !== 32 || source.naturalHeight !== 32)) return pixels(source);
  const width = source.videoWidth ?? source.naturalWidth ?? source.width;
  const height = source.videoHeight ?? source.naturalHeight ?? source.height;
  const side = Math.min(width, height);
  photoCanvas ??= document.createElement("canvas");
  const rgba = draw(photoCanvas, source, (width - side) / 2, (height - side) / 2, side, side, size, size);
  const rgb = new Uint8Array(size * size * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i];
    rgb[j++] = rgba[i + 1];
    rgb[j++] = rgba[i + 2];
  }
  return rgb;
}

export function pixels(source) {
  const width = source.videoWidth ?? source.naturalWidth ?? source.width;
  const height = source.videoHeight ?? source.naturalHeight ?? source.height;
  const side = Math.min(width, height);
  if (!side || source.readyState < 2) throw new Error("The image isn’t ready yet. Try again in a moment.");

  // Match the iOS crop, white background and 15×15 box filter.
  photoCanvas ??= document.createElement("canvas");
  const rgba = draw(photoCanvas, source, (width - side) / 2, (height - side) / 2, side, side, 480, 480);
  const rgb = new Uint8Array(32 * 32 * 3);
  let out = 0;
  for (let y = 0; y < 480; y += 15) {
    for (let x = 0; x < 480; x += 15) {
      let red = 0, green = 0, blue = 0;
      for (let row = y; row < y + 15; row++) {
        let i = (row * 480 + x) * 4;
        for (let col = 0; col < 15; col++, i += 4) {
          red += rgba[i];
          green += rgba[i + 1];
          blue += rgba[i + 2];
        }
      }
      rgb[out++] = Math.round(red / 225);
      rgb[out++] = Math.round(green / 225);
      rgb[out++] = Math.round(blue / 225);
    }
  }
  return rgb;
}

export function scanQR(source) {
  return asText(scanQRBytes(source));
}

export function scanQRBytes(source) {
  const width = source.videoWidth ?? source.naturalWidth;
  const height = source.videoHeight ?? source.naturalHeight;
  if (!width || !height || source.readyState < 2) return null;

  const scale = Math.min(1, 1200 / Math.max(width, height));
  const w = Math.round(width * scale), h = Math.round(height * scale);
  if (Math.min(w, h) < 21) return null;
  qrCanvas ??= document.createElement("canvas");
  const rgba = draw(qrCanvas, source, 0, 0, width, height, w, h);
  try {
    return readQR(rgba, w, h);
  } catch {
    throw new Error("Couldn’t read the QR code. Make sure the whole code is visible and in focus.");
  }
}

export function createLiveScanner(onCode, useWorker = true) {
  return createLiveByteScanner(bytes => onCode(asText(bytes)), useWorker);
}

// Scan only the square visible in the preview. One frame at a time keeps slow
// decoders from building up a queue of stale frames while the camera moves.
export function createLiveByteScanner(onCode, useWorker = true) {
  let worker, pending, closed = false;

  function fallback(event) {
    event?.preventDefault();
    worker?.terminate();
    worker = null;
    const video = pending;
    pending = null;
    if (video) scan(video);
  }

  if (useWorker) {
    try {
      worker = new Worker(new URL("./qr-worker.js", import.meta.url), { type: "module" });
      worker.onmessage = event => {
        if (!pending) return;
        if (typeof event.data === "string") return fallback();
        pending = null;
        onCode(event.data);
      };
      worker.onerror = worker.onmessageerror = fallback;
    } catch {
      fallback();
    }
  }

  function scan(video) {
    if (closed || pending) return;
    const { videoWidth: width, videoHeight: height } = video;
    const side = Math.min(width, height);
    if (video.readyState < 2 || side < 21) return onCode(null);
    const size = Math.min(side, worker ? 720 : 540);
    let value = null;
    try {
      qrCanvas ??= document.createElement("canvas");
      const rgba = draw(qrCanvas, video, (width - side) / 2, (height - side) / 2, side, side, size, size);
      if (worker) {
        pending = video;
        worker.postMessage({ rgba, size, binary: true }, [rgba.buffer]);
        return;
      }
      value = readQR(rgba, size, size);
    } catch {
      // A failed transfer can be retried locally. A bad frame can be skipped.
      if (pending) return fallback();
    }
    onCode(value);
  }

  return {
    scan,
    close() {
      closed = true;
      pending = null;
      worker?.terminate();
    }
  };
}

export function stopCamera(video) {
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.pause();
  video.srcObject = null;
  // Discard the last frame in the classification and QR processing buffers.
  if (photoCanvas) photoCanvas.width = 0;
  if (qrCanvas) qrCanvas.width = 0;
}

export async function startCamera(video, isCurrent = () => true) {
  if (!window.isSecureContext) {
    throw new Error("Open this page over HTTPS to use the camera.");
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser can’t access the camera. Choose an image instead.");
  }
  stopCamera(video);
  video.muted = true;
  video.playsInline = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    // The permission prompt may outlive the camera session.
    if (!isCurrent()) {
      stream.getTracks().forEach(track => track.stop());
      return null;
    }
    video.srcObject = stream;
    await video.play();
    return stream;
  } catch (error) {
    stream?.getTracks().forEach(track => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      throw new Error("Allow camera access for this site in your browser settings.");
    }
    if (error.name === "NotFoundError") {
      throw new Error("No camera found. Choose an image instead.");
    }
    throw new Error("Couldn’t start the camera. Close any other apps using it and try again.");
  }
}
