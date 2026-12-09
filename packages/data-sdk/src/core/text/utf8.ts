/**
 * UTF-8 in plain ECMAScript, so the package needs no `TextEncoder` or
 * `TextDecoder`, which Hermes and bare runtimes may lack (sdk-core ADR
 * 0070). Both directions are strict: they never substitute U+FFFD.
 */

/** The offset of the first lone surrogate in a text, or -1 when it has none. */
export function findLoneSurrogate(text: string): number {
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit < 0xd800 || unit > 0xdfff) {
      continue;
    }
    if (unit <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        index++;
        continue;
      }
    }
    return index;
  }
  return -1;
}

/** The length in UTF-8 of a text with no lone surrogate. */
export function utf8Length(text: string): number {
  let length = text.length;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit >= 0x80) {
      // Two bytes below U+0800, three up to U+FFFF. A surrogate pair is two
      // units and four bytes, so each of its units adds one.
      length += unit < 0x800 ? 1 : unit >= 0xd800 && unit <= 0xdfff ? 1 : 2;
    }
  }
  return length;
}

/** A text with no lone surrogate, as UTF-8 bytes. */
export function encodeUtf8(text: string): Uint8Array {
  const bytes = new Uint8Array(utf8Length(text));
  let at = 0;
  for (let index = 0; index < text.length; index++) {
    let point = text.charCodeAt(index);
    if (point >= 0xd800 && point <= 0xdbff) {
      point = 0x10000 + ((point - 0xd800) << 10) + (text.charCodeAt(++index) - 0xdc00);
    }
    if (point < 0x80) {
      bytes[at++] = point;
    } else if (point < 0x800) {
      bytes[at++] = 0xc0 | (point >> 6);
      bytes[at++] = 0x80 | (point & 0x3f);
    } else if (point < 0x10000) {
      bytes[at++] = 0xe0 | (point >> 12);
      bytes[at++] = 0x80 | ((point >> 6) & 0x3f);
      bytes[at++] = 0x80 | (point & 0x3f);
    } else {
      bytes[at++] = 0xf0 | (point >> 18);
      bytes[at++] = 0x80 | ((point >> 12) & 0x3f);
      bytes[at++] = 0x80 | ((point >> 6) & 0x3f);
      bytes[at++] = 0x80 | (point & 0x3f);
    }
  }
  return bytes;
}

/** Code units turned into a string a slice at a time, within engines' argument limits. */
const CHUNK = 0x2000;

/** The string of the first `length` code units. */
export function fromCodeUnits(units: Uint16Array | Uint8Array, length: number): string {
  const parts: string[] = [];
  for (let start = 0; start < length; start += CHUNK) {
    const slice = units.subarray(start, Math.min(start + CHUNK, length));
    parts.push(String.fromCharCode.apply(null, slice as unknown as number[]));
  }
  return parts.join("");
}

/**
 * The second and later bytes of a sequence: the range of the first
 * continuation byte depends on the lead byte (Unicode's Table 3-7), which
 * rules out overlong forms, surrogates and code points above U+10FFFF.
 */
function continuationRange(lead: number): readonly [number, number, number] | undefined {
  // [continuation bytes, lowest first continuation, highest first continuation]
  if (lead >= 0xc2 && lead <= 0xdf) return [1, 0x80, 0xbf];
  if (lead === 0xe0) return [2, 0xa0, 0xbf];
  if (lead === 0xed) return [2, 0x80, 0x9f];
  if (lead >= 0xe1 && lead <= 0xef) return [2, 0x80, 0xbf];
  if (lead === 0xf0) return [3, 0x90, 0xbf];
  if (lead === 0xf4) return [3, 0x80, 0x8f];
  if (lead >= 0xf1 && lead <= 0xf3) return [3, 0x80, 0xbf];
  return undefined;
}

/**
 * Decodes UTF-8 strictly, as the WHATWG Encoding Standard's fatal mode does,
 * keeping a byte order mark as U+FEFF.
 *
 * @returns The text, or the offset of the first byte of the first
 *   ill-formed sequence.
 */
export function decodeUtf8(bytes: Uint8Array): string | number {
  const units = new Uint16Array(bytes.length);
  let length = 0;
  let index = 0;
  while (index < bytes.length) {
    const lead = bytes[index] as number;
    if (lead < 0x80) {
      units[length++] = lead;
      index++;
      continue;
    }
    const range = continuationRange(lead);
    if (range === undefined) {
      return index;
    }
    const [count, low, high] = range;
    if (index + count >= bytes.length) {
      // The bytes end inside the sequence.
      return index;
    }
    let point = lead & (0xff >> (count + 2));
    for (let step = 1; step <= count; step++) {
      const byte = bytes[index + step] as number;
      const min = step === 1 ? low : 0x80;
      const max = step === 1 ? high : 0xbf;
      if (byte < min || byte > max) {
        return index;
      }
      point = (point << 6) | (byte & 0x3f);
    }
    if (point >= 0x10000) {
      point -= 0x10000;
      units[length++] = 0xd800 + (point >> 10);
      units[length++] = 0xdc00 + (point & 0x3ff);
    } else {
      units[length++] = point;
    }
    index += count + 1;
  }
  return fromCodeUnits(units, length);
}
