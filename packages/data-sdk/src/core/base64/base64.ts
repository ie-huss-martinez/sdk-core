import type { Base64Reason } from "../errors/data-error.js";
import { type DataLimitOverrides, resolveLimits } from "../errors/data-limits.js";
import { type DataResult, fail, failAt, limitFailure, success } from "../result.js";
import {
  decodeUtf8,
  encodeUtf8,
  findLoneSurrogate,
  fromCodeUnits,
  utf8Length,
} from "../text/utf8.js";

/**
 * A Base64 alphabet (RFC 4648), named as `Uint8Array.prototype.toBase64`
 * names them: `"base64"` ends with `+` and `/`, and `"base64url"`, the
 * URL- and file-name-safe alphabet, with `-` and `_`.
 *
 * @public
 */
export type Base64Alphabet = "base64" | "base64url";

/**
 * Options for {@link encodeBase64}.
 *
 * @public
 */
export interface EncodeBase64Options {
  /** The alphabet. `"base64"` by default. */
  readonly alphabet?: Base64Alphabet;
  /**
   * Leaves out the `=` padding at the end, as JSON Web Tokens and many URLs
   * do. `false` by default, in either alphabet.
   */
  readonly omitPadding?: boolean;
  /** A new maximum for `maxOutputLength`. */
  readonly limits?: DataLimitOverrides;
}

/**
 * Options for {@link decodeBase64} and {@link decodeBase64ToText}.
 *
 * @public
 */
export interface DecodeBase64Options {
  /**
   * The only alphabet to accept. Either is accepted by default, but not
   * both in one text.
   */
  readonly alphabet?: Base64Alphabet;
}

const ALPHABETS: Readonly<Record<Base64Alphabet, string>> = {
  base64: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
  base64url: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",
};

const PAD = 0x3d;

/** ASCII white space, as `atob` and the HTML standard count it: tab, LF, FF, CR and space. */
export const isAsciiWhiteSpace = (unit: number): boolean =>
  unit === 0x20 || unit === 0x09 || unit === 0x0a || unit === 0x0c || unit === 0x0d;

/** Which alphabet a character belongs to only, if either. */
const STANDARD_ONLY = 1;
const URL_ONLY = 2;

/** Each ASCII character's six bits, or -1. Both alphabets share the first 62. */
let values: Int8Array | undefined;

function valueTable(): Int8Array {
  if (values === undefined) {
    values = new Int8Array(128).fill(-1);
    for (let index = 0; index < 64; index++) {
      values[ALPHABETS.base64.charCodeAt(index)] = index;
      values[ALPHABETS.base64url.charCodeAt(index)] = index;
    }
  }
  return values;
}

function checkAlphabet(alphabet: unknown, optional: boolean): Base64Alphabet | undefined {
  if (alphabet === undefined && optional) {
    return undefined;
  }
  if (alphabet !== "base64" && alphabet !== "base64url") {
    throw new RangeError(`alphabet must be "base64" or "base64url", not ${String(alphabet)}.`);
  }
  return alphabet;
}

/**
 * Encodes bytes, or a text as UTF-8, in Base64 (RFC 4648).
 *
 * A text is encoded as UTF-8 with no byte order mark. A text that holds a
 * lone surrogate has no UTF-8 form, so it's a `LONE_SURROGATE` failure at
 * that surrogate, rather than a silent U+FFFD as `TextEncoder` would write.
 * A result longer than `maxOutputLength` (100,000,000 characters by
 * default) is an `OUTPUT_TOO_LARGE` failure, found before anything is
 * built. Linear in the input's length.
 *
 * @example
 * ```ts
 * encodeBase64("héllo"); // { ok: true, value: "aMOpbGxv" }
 * encodeBase64(new Uint8Array([251, 255]), { alphabet: "base64url", omitPadding: true });
 * // { ok: true, value: "-_8" }
 * ```
 *
 * @param input - Bytes, or a text to encode as UTF-8.
 * @param options - The alphabet, padding and limits.
 * @returns The Base64 text, or why there's none.
 * @throws `TypeError` if `input` is neither a string nor a `Uint8Array`, and
 * `RangeError` for an unknown `alphabet` or an invalid `limits`.
 * @public
 */
export function encodeBase64(
  input: string | Uint8Array,
  options: EncodeBase64Options = {},
): DataResult<string, "LONE_SURROGATE" | "OUTPUT_TOO_LARGE"> {
  const alphabet = ALPHABETS[checkAlphabet(options.alphabet ?? "base64", false) as Base64Alphabet];
  const pad = options.omitPadding !== true;
  const policy = resolveLimits(options.limits);
  let byteLength: number;
  if (typeof input === "string") {
    const lone = findLoneSurrogate(input);
    if (lone >= 0) {
      return failAt("LONE_SURROGATE", undefined, input, lone);
    }
    byteLength = utf8Length(input);
  } else if (input instanceof Uint8Array) {
    byteLength = input.length;
  } else {
    throw new TypeError("encodeBase64 takes a string or a Uint8Array.");
  }
  const outputLength = pad ? Math.ceil(byteLength / 3) * 4 : Math.ceil((byteLength * 4) / 3);
  if (outputLength > policy.limits.maxOutputLength.maximum) {
    return limitFailure(policy, "maxOutputLength", outputLength);
  }
  const bytes = typeof input === "string" ? encodeUtf8(input) : input;
  const codes = new Uint8Array(outputLength);
  let at = 0;
  let index = 0;
  for (; index + 2 < bytes.length; index += 3) {
    const group =
      ((bytes[index] as number) << 16) |
      ((bytes[index + 1] as number) << 8) |
      (bytes[index + 2] as number);
    codes[at++] = alphabet.charCodeAt(group >> 18);
    codes[at++] = alphabet.charCodeAt((group >> 12) & 0x3f);
    codes[at++] = alphabet.charCodeAt((group >> 6) & 0x3f);
    codes[at++] = alphabet.charCodeAt(group & 0x3f);
  }
  const rest = bytes.length - index;
  if (rest > 0) {
    const group =
      ((bytes[index] as number) << 16) | (rest === 2 ? (bytes[index + 1] as number) << 8 : 0);
    codes[at++] = alphabet.charCodeAt(group >> 18);
    codes[at++] = alphabet.charCodeAt((group >> 12) & 0x3f);
    if (rest === 2) {
      codes[at++] = alphabet.charCodeAt((group >> 6) & 0x3f);
    }
    if (pad) {
      codes[at++] = PAD;
      if (rest === 1) {
        codes[at++] = PAD;
      }
    }
  }
  return success(fromCodeUnits(codes, at));
}

/**
 * Decodes Base64 (RFC 4648) to bytes.
 *
 * It's tolerant where texts commonly differ, and strict about the rest:
 *
 * - **White space** (tab, line feed, form feed, carriage return and space)
 *   is ignored anywhere, so wrapped Base64, as in PEM and MIME, decodes.
 * - **Padding** is optional, but when there is some it must be complete
 *   and at the end: `QQ`, `QQ==` and `Q Q = =` decode, `QQ=` and `QQ==QQ`
 *   don't.
 * - **Either alphabet** is accepted, unless `alphabet` names one, but not
 *   both in one text.
 * - **Anything else fails** with `INVALID_BASE64` and a `details.reason`
 *   ({@link Base64Reason}): any other character, a final group of one
 *   character, or a last character with bits set that no byte uses, which
 *   no encoder writes. `position` is the offending character, or the end of
 *   the text for `invalid-length` and for padding cut short.
 *
 * Linear in the text's length.
 *
 * @example
 * ```ts
 * decodeBase64("-_8"); // { ok: true, value: Uint8Array [251, 255] }
 * decodeBase64("QQ=").ok; // false: INVALID_BASE64, invalid-padding
 * ```
 *
 * @param text - The Base64 text.
 * @param options - The alphabet to accept.
 * @returns The bytes, or why the text isn't Base64.
 * @throws `RangeError` for an unknown `alphabet`.
 * @public
 */
export function decodeBase64(
  text: string,
  options: DecodeBase64Options = {},
): DataResult<Uint8Array, "INVALID_BASE64"> {
  const only = checkAlphabet(options.alphabet, true);
  const table = valueTable();
  const invalid = (reason: Base64Reason, offset: number) =>
    failAt("INVALID_BASE64", reason, text, offset);

  let count = 0;
  let padding = 0;
  let seen = 0;
  let last = -1;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (isAsciiWhiteSpace(unit)) {
      continue;
    }
    if (unit === PAD) {
      // One = completes a group of three characters, two a group of two.
      const allowed = count % 4 === 2 ? 2 : count % 4 === 3 ? 1 : 0;
      if (++padding > allowed) {
        return invalid("invalid-padding", index);
      }
      continue;
    }
    const value = unit < 128 ? (table[unit] as number) : -1;
    if (value < 0) {
      return invalid("invalid-character", index);
    }
    if (padding > 0) {
      return invalid("invalid-padding", index);
    }
    const kind =
      value === 62 || value === 63
        ? unit === 0x2b || unit === 0x2f
          ? STANDARD_ONLY
          : URL_ONLY
        : 0;
    if (kind !== 0) {
      if (only !== undefined && kind !== (only === "base64" ? STANDARD_ONLY : URL_ONLY)) {
        return invalid("invalid-character", index);
      }
      if (seen !== 0 && seen !== kind) {
        return invalid("mixed-alphabet", index);
      }
      seen = kind;
    }
    count++;
    last = index;
  }
  const remainder = count % 4;
  if (remainder === 1) {
    return invalid("invalid-length", text.length);
  }
  if (padding > 0 && padding !== (remainder === 2 ? 2 : 1)) {
    return invalid("invalid-padding", text.length);
  }
  if (remainder !== 0) {
    const value = table[text.charCodeAt(last)] as number;
    if ((value & (remainder === 2 ? 0x0f : 0x03)) !== 0) {
      return invalid("trailing-bits", last);
    }
  }

  const bytes = new Uint8Array(Math.floor((count * 3) / 4));
  let group = 0;
  let inGroup = 0;
  let at = 0;
  for (let index = 0; index <= last; index++) {
    const unit = text.charCodeAt(index);
    const value = unit < 128 ? (table[unit] as number) : -1;
    if (value < 0) {
      continue;
    }
    group = (group << 6) | value;
    if (++inGroup === 4) {
      bytes[at++] = group >> 16;
      bytes[at++] = (group >> 8) & 0xff;
      bytes[at++] = group & 0xff;
      group = 0;
      inGroup = 0;
    }
  }
  if (inGroup === 3) {
    bytes[at++] = group >> 10;
    bytes[at++] = (group >> 2) & 0xff;
  } else if (inGroup === 2) {
    bytes[at++] = group >> 4;
  }
  return success(bytes);
}

/**
 * Decodes Base64 to bytes, as {@link decodeBase64} does, and the bytes as
 * UTF-8 text.
 *
 * The UTF-8 is read strictly, as `TextDecoder`'s fatal mode reads it:
 * overlong forms, surrogates, code points above U+10FFFF and sequences cut
 * short are an `INVALID_UTF8` failure, with `details.byteOffset` where the
 * first of them starts, and never a silent U+FFFD. A byte order mark at the
 * start is kept, as U+FEFF, so encoding the text again gives the same bytes.
 *
 * @example
 * ```ts
 * decodeBase64ToText("aMOpbGxv"); // { ok: true, value: "héllo" }
 * decodeBase64ToText("/w==").ok; // false: INVALID_UTF8
 * ```
 *
 * @param text - The Base64 text.
 * @param options - The alphabet to accept.
 * @returns The text, or why there's none.
 * @throws `RangeError` for an unknown `alphabet`.
 * @public
 */
export function decodeBase64ToText(
  text: string,
  options: DecodeBase64Options = {},
): DataResult<string, "INVALID_BASE64" | "INVALID_UTF8"> {
  const bytes = decodeBase64(text, options);
  if (!bytes.ok) {
    return bytes;
  }
  const decoded = decodeUtf8(bytes.value);
  if (typeof decoded === "number") {
    return fail("INVALID_UTF8", `The bytes aren't UTF-8, from byte ${decoded}.`, {
      byteOffset: decoded,
    });
  }
  return success(decoded);
}
