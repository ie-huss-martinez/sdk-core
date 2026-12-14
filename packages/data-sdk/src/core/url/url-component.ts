import { type DataLimitOverrides, resolveLimits } from "../errors/data-limits.js";
import { type DataResult, failAt, limitFailure, success } from "../result.js";
import { decodeUtf8, findLoneSurrogate } from "../text/utf8.js";

/**
 * Options for {@link encodeUrlComponent}.
 *
 * @public
 */
export interface EncodeUrlComponentOptions {
  /**
   * Writes a space as `+`, as HTML forms write a query
   * (`application/x-www-form-urlencoded`), rather than `%20`. `false` by
   * default.
   */
  readonly spaceAsPlus?: boolean;
  /** A new maximum for `maxOutputLength`. */
  readonly limits?: DataLimitOverrides;
}

/**
 * Options for {@link decodeUrlComponent}.
 *
 * @public
 */
export interface DecodeUrlComponentOptions {
  /**
   * Reads `+` as a space, as a form's query means it. `false` by default,
   * which keeps `+` as it is.
   */
  readonly plusAsSpace?: boolean;
}

const PERCENT = 0x25;
const PLUS = 0x2b;
const SPACE = 0x20;

/** RFC 3986's unreserved characters: ASCII letters and digits, `-`, `.`, `_` and `~`. */
const isUnreserved = (unit: number): boolean =>
  (unit >= 0x61 && unit <= 0x7a) ||
  (unit >= 0x41 && unit <= 0x5a) ||
  (unit >= 0x30 && unit <= 0x39) ||
  unit === 0x2d ||
  unit === 0x2e ||
  unit === 0x5f ||
  unit === 0x7e;

const HEX = "0123456789ABCDEF";

/** `%XX` for every byte, made once. */
let escapes: readonly string[] | undefined;

function escapeTable(): readonly string[] {
  escapes ??= Array.from(
    { length: 256 },
    (_, byte) => `%${HEX.charAt(byte >> 4)}${HEX.charAt(byte & 0x0f)}`,
  );
  return escapes;
}

/** The length of a code point's escapes: three characters per UTF-8 byte. */
function escapedLength(point: number): number {
  return point < 0x80 ? 3 : point < 0x800 ? 6 : point < 0x10000 ? 9 : 12;
}

/**
 * Percent-encodes a text for use as one component of a URL, such as a
 * query parameter's value or a path segment (RFC 3986).
 *
 * Exactly RFC 3986's unreserved characters are left as they are: `A`–`Z`,
 * `a`–`z`, `0`–`9`, `-`, `.`, `_` and `~`. Every other character is written
 * as its UTF-8 bytes, each as `%` and two upper-case hexadecimal digits, so
 * `é` is `%C3%A9`. That includes `!`, `'`, `(`, `)` and `*`, which
 * `encodeURIComponent` leaves, and a space, which is `%20`, or `+` with
 * `spaceAsPlus`. The result is safe in any component, and in a query
 * written either way.
 *
 * A text that holds a lone surrogate has no UTF-8 form, so it's a
 * `LONE_SURROGATE` failure at that surrogate, where `encodeURIComponent`
 * throws. A result longer than `maxOutputLength` (100,000,000 characters by
 * default) is an `OUTPUT_TOO_LARGE` failure, found before anything is
 * built. Linear in the text's length.
 *
 * @example
 * ```ts
 * encodeUrlComponent("café & crème (1)"); // { ok: true, value: "caf%C3%A9%20%26%20cr%C3%A8me%20%281%29" }
 * encodeUrlComponent("a b", { spaceAsPlus: true }); // { ok: true, value: "a+b" }
 * ```
 *
 * @param text - The text.
 * @param options - How to write a space, and limits.
 * @returns The encoded text, or why there's none.
 * @throws `TypeError` or `RangeError` for an invalid `limits`.
 * @public
 */
export function encodeUrlComponent(
  text: string,
  options: EncodeUrlComponentOptions = {},
): DataResult<string, "LONE_SURROGATE" | "OUTPUT_TOO_LARGE"> {
  const policy = resolveLimits(options.limits);
  const plus = options.spaceAsPlus === true;
  const lone = findLoneSurrogate(text);
  if (lone >= 0) {
    return failAt("LONE_SURROGATE", undefined, text, lone);
  }
  let length = 0;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (isUnreserved(unit) || (plus && unit === SPACE)) {
      length += 1;
    } else if (unit >= 0xd800 && unit <= 0xdbff) {
      length += 12;
      index++;
    } else {
      length += escapedLength(unit);
    }
  }
  if (length > policy.limits.maxOutputLength.maximum) {
    return limitFailure(policy, "maxOutputLength", length);
  }

  const table = escapeTable();
  const parts: string[] = [];
  let run = 0;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (isUnreserved(unit)) {
      continue;
    }
    if (run < index) {
      parts.push(text.slice(run, index));
    }
    let point = unit;
    if (unit >= 0xd800 && unit <= 0xdbff) {
      point = 0x10000 + ((unit - 0xd800) << 10) + (text.charCodeAt(++index) - 0xdc00);
    }
    if (plus && point === SPACE) {
      parts.push("+");
    } else if (point < 0x80) {
      parts.push(table[point] as string);
    } else if (point < 0x800) {
      parts.push(table[0xc0 | (point >> 6)] as string, table[0x80 | (point & 0x3f)] as string);
    } else if (point < 0x10000) {
      parts.push(
        table[0xe0 | (point >> 12)] as string,
        table[0x80 | ((point >> 6) & 0x3f)] as string,
        table[0x80 | (point & 0x3f)] as string,
      );
    } else {
      parts.push(
        table[0xf0 | (point >> 18)] as string,
        table[0x80 | ((point >> 12) & 0x3f)] as string,
        table[0x80 | ((point >> 6) & 0x3f)] as string,
        table[0x80 | (point & 0x3f)] as string,
      );
    }
    run = index + 1;
  }
  if (run < text.length) {
    parts.push(text.slice(run));
  }
  return success(parts.join(""));
}

function hexValue(unit: number): number {
  if (unit >= 0x30 && unit <= 0x39) return unit - 0x30;
  if (unit >= 0x41 && unit <= 0x46) return unit - 0x37;
  if (unit >= 0x61 && unit <= 0x66) return unit - 0x57;
  return -1;
}

/** The byte of the escape at `index`, or -1 when it isn't `%` and two hexadecimal digits. */
function escapeAt(text: string, index: number): number {
  if (index + 2 >= text.length) {
    return -1;
  }
  const high = hexValue(text.charCodeAt(index + 1));
  const low = hexValue(text.charCodeAt(index + 2));
  return high < 0 || low < 0 ? -1 : (high << 4) | low;
}

/**
 * Decodes a percent-encoded URL component.
 *
 * Each `%` must start an escape: `%` and two hexadecimal digits, in either
 * case. A run of escapes is read as UTF-8, strictly, so `%C3%A9` is `é`.
 * Every other character is kept as it is, `+` included unless
 * `plusAsSpace` is set, so text that was never encoded decodes to itself.
 *
 * - A `%` without two hexadecimal digits after it is an
 *   `INVALID_PERCENT_ENCODING` failure, at that `%`.
 * - Escapes that aren't UTF-8, such as `%FF` or `%C3` alone, are an
 *   `INVALID_UTF8` failure, at the `%` that starts the bad sequence, where
 *   `decodeURIComponent` throws a `URIError`.
 * - A lone surrogate in the text is a `LONE_SURROGATE` failure, so the
 *   result is always well-formed text.
 *
 * Linear in the text's length.
 *
 * @example
 * ```ts
 * decodeUrlComponent("caf%C3%A9+au+lait", { plusAsSpace: true }); // { ok: true, value: "café au lait" }
 * decodeUrlComponent("100%").ok; // false: INVALID_PERCENT_ENCODING
 * ```
 *
 * @param text - The encoded text.
 * @param options - How to read `+`.
 * @returns The decoded text, or why there's none.
 * @public
 */
export function decodeUrlComponent(
  text: string,
  options: DecodeUrlComponentOptions = {},
): DataResult<string, "INVALID_PERCENT_ENCODING" | "INVALID_UTF8" | "LONE_SURROGATE"> {
  const plus = options.plusAsSpace === true;
  const lone = findLoneSurrogate(text);
  if (lone >= 0) {
    return failAt("LONE_SURROGATE", undefined, text, lone);
  }
  const parts: string[] = [];
  let run = 0;
  let index = 0;
  while (index < text.length) {
    const unit = text.charCodeAt(index);
    if (unit !== PERCENT && !(plus && unit === PLUS)) {
      index++;
      continue;
    }
    if (run < index) {
      parts.push(text.slice(run, index));
    }
    if (unit === PLUS) {
      parts.push(" ");
      index++;
      run = index;
      continue;
    }
    // A run of escapes, read as UTF-8 together.
    const start = index;
    const bytes: number[] = [];
    while (index < text.length && text.charCodeAt(index) === PERCENT) {
      const byte = escapeAt(text, index);
      if (byte < 0) {
        return failAt("INVALID_PERCENT_ENCODING", undefined, text, index);
      }
      bytes.push(byte);
      index += 3;
    }
    const decoded = decodeUtf8(Uint8Array.from(bytes));
    if (typeof decoded === "number") {
      return failAt("INVALID_UTF8", undefined, text, start + decoded * 3);
    }
    parts.push(decoded);
    run = index;
  }
  if (run < text.length) {
    parts.push(text.slice(run));
  }
  return success(parts.join(""));
}
