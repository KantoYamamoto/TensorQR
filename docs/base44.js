// Every symbol fits QR alphanumeric mode. Spaces could be lost to trim().
const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$%*+-./:";

function check(valid) {
  if (!valid) throw new Error("Invalid Base44 data.");
}

export function toBytes(value) {
  const bytes = [];
  while (value > 0n) {
    bytes.push(Number(value & 255n));
    value >>= 8n;
  }
  return Uint8Array.from(bytes.reverse());
}

export function encodeInteger(value) {
  let body = "";
  while (value > 0n) {
    body = alphabet[Number(value % 44n)] + body;
    value /= 44n;
  }
  return body;
}

export function decodeInteger(body) {
  check(typeof body === "string" && body.length > 0 && body[0] !== "0");
  let value = 0n;
  for (const c of body) {
    const digit = alphabet.indexOf(c);
    check(digit >= 0);
    value = value * 44n + BigInt(digit);
  }
  return value;
}

// General byte strings need a sentinel to preserve any leading zero bytes.
export function encodeBase44(bytes) {
  check(bytes instanceof Uint8Array && bytes.length <= 2048);
  let value = 1n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);
  return encodeInteger(value);
}

export function decodeBase44(text) {
  check(typeof text === "string" && text.length <= 3002);
  const bytes = toBytes(decodeInteger(text));
  check(bytes[0] === 1 && bytes.length <= 2049);
  return bytes.slice(1);
}
