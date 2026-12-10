/**
 * The byte encodings digests need: text to UTF-8 on the way in, and hex and
 * Base64 on the way out and back. They're written here, in a few lines each,
 * because the platform's are missing where this package must run: Hermes
 * can lack `TextEncoder` and `btoa`, and `Uint8Array.prototype.toHex` is
 * newer than ES2022 (sdk-core ADR 0069). None of them is a cryptographic
 * primitive, and each runs in time linear in its input.
 */

/**
 * The text's UTF-8 bytes, as `TextEncoder` gives them: a lone surrogate
 * becomes U+FFFD, the replacement character, `EF BF BD`. Two passes, so the
 * result is allocated once at its exact size.
 */
export function encodeUtf8(text: string): Uint8Array<ArrayBuffer> {
  let size = 0;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit < 0x80) {
      size += 1;
    } else if (unit < 0x800) {
      size += 2;
    } else if (isHighSurrogate(unit) && isLowSurrogate(text.charCodeAt(index + 1))) {
      size += 4;
      index++;
    } else {
      // Any other unit, a lone surrogate's U+FFFD included, takes three bytes.
      size += 3;
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (let index = 0; index < text.length; index++) {
    let point = text.charCodeAt(index);
    if (point < 0x80) {
      bytes[at++] = point;
      continue;
    }
    if (point < 0x800) {
      bytes[at++] = 0xc0 | (point >> 6);
      bytes[at++] = 0x80 | (point & 0x3f);
      continue;
    }
    if (isHighSurrogate(point)) {
      const next = text.charCodeAt(index + 1);
      if (isLowSurrogate(next)) {
        point = 0x10000 + ((point - 0xd800) << 10) + (next - 0xdc00);
        index++;
        bytes[at++] = 0xf0 | (point >> 18);
        bytes[at++] = 0x80 | ((point >> 12) & 0x3f);
        bytes[at++] = 0x80 | ((point >> 6) & 0x3f);
        bytes[at++] = 0x80 | (point & 0x3f);
        continue;
      }
      point = 0xfffd;
    } else if (isLowSurrogate(point)) {
      point = 0xfffd;
    }
    bytes[at++] = 0xe0 | (point >> 12);
    bytes[at++] = 0x80 | ((point >> 6) & 0x3f);
    bytes[at++] = 0x80 | (point & 0x3f);
  }
  return bytes;
}

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

const HEX_DIGITS = "0123456789abcdef";

/** The bytes in lower-case hex, two digits each. */
export function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += HEX_DIGITS.charAt(byte >> 4) + HEX_DIGITS.charAt(byte & 0x0f);
  }
  return hex;
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** The bytes in Base64 with padding, RFC 4648 section 4, as `btoa` writes it. */
export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] as number;
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    const group = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);
    text += BASE64_ALPHABET.charAt(group >> 18) + BASE64_ALPHABET.charAt((group >> 12) & 0x3f);
    text += second === undefined ? "=" : BASE64_ALPHABET.charAt((group >> 6) & 0x3f);
    text += third === undefined ? "=" : BASE64_ALPHABET.charAt(group & 0x3f);
  }
  return text;
}

/** A hex digit's value, either case, or -1. */
function hexValue(unit: number): number {
  if (unit >= 0x30 && unit <= 0x39) {
    return unit - 0x30;
  }
  const lower = unit | 0x20;
  return lower >= 0x61 && lower <= 0x66 ? lower - 0x61 + 10 : -1;
}

/**
 * The bytes a hex string spells, in either case, or `undefined` when it's
 * empty, has an odd length or holds anything but hex digits.
 */
export function fromHex(text: string): Uint8Array | undefined {
  if (text.length === 0 || text.length % 2 !== 0) {
    return undefined;
  }
  const bytes = new Uint8Array(text.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    const high = hexValue(text.charCodeAt(index * 2));
    const low = hexValue(text.charCodeAt(index * 2 + 1));
    if (high < 0 || low < 0) {
      return undefined;
    }
    bytes[index] = (high << 4) | low;
  }
  return bytes;
}

/** A Base64 character's value, in the standard or the URL-safe alphabet, or -1. */
function base64Value(unit: number): number {
  if (unit >= 0x41 && unit <= 0x5a) {
    return unit - 0x41;
  }
  if (unit >= 0x61 && unit <= 0x7a) {
    return unit - 0x61 + 26;
  }
  if (unit >= 0x30 && unit <= 0x39) {
    return unit - 0x30 + 52;
  }
  if (unit === 0x2b || unit === 0x2d) {
    return 62; // "+", or "-" in the URL-safe alphabet
  }
  if (unit === 0x2f || unit === 0x5f) {
    return 63; // "/", or "_" in the URL-safe alphabet
  }
  return -1;
}

/**
 * The bytes a Base64 string spells, RFC 4648 sections 4 and 5, or
 * `undefined` when it isn't one. Padding is optional, but must be right when
 * it's there, and the bits after the last byte must be zero, so each byte
 * sequence has exactly one spelling per alphabet.
 */
export function fromBase64(text: string): Uint8Array | undefined {
  let end = text.length;
  if (end % 4 === 0 && text.endsWith("==")) {
    end -= 2;
  } else if (end % 4 === 0 && text.endsWith("=")) {
    end -= 1;
  }
  // A group of one character can't hold a byte.
  if (end === 0 || end % 4 === 1) {
    return undefined;
  }
  const bytes = new Uint8Array(Math.floor((end * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let at = 0;
  let hasStandard = false;
  let hasUrlSafe = false;
  for (let index = 0; index < end; index++) {
    const unit = text.charCodeAt(index);
    if (unit === 0x2b || unit === 0x2f) {
      hasStandard = true;
    } else if (unit === 0x2d || unit === 0x5f) {
      hasUrlSafe = true;
    }
    if (hasStandard && hasUrlSafe) {
      return undefined;
    }
    const value = base64Value(unit);
    if (value < 0) {
      return undefined;
    }
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[at++] = (buffer >> bits) & 0xff;
    }
  }
  // What's left over is padding, and must be zero.
  return (buffer & ((1 << bits) - 1)) === 0 ? bytes : undefined;
}
