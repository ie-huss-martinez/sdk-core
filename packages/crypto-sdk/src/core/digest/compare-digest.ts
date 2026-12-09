import { DIGEST_LENGTHS, type DigestAlgorithm, type DigestResult } from "./compute-digest.js";
import { fromBase64, fromHex } from "./encoding.js";

/**
 * How {@link compareDigest} read the expected digest: as hex, as Base64, or
 * not at all.
 *
 * @public
 */
export type DigestEncoding = "hex" | "base64" | "unreadable";

/**
 * The result of {@link compareDigest}.
 *
 * @public
 */
export interface DigestComparison {
  /** Whether the expected digest has exactly the digest's bytes. */
  readonly matches: boolean;
  /** How the expected digest was read. Nothing matches what's `"unreadable"`. */
  readonly encoding: DigestEncoding;
  /**
   * The algorithm whose digests have as many bytes as the expected one, when
   * one does: 20 for SHA-1, 32 for SHA-256, 48 for SHA-384 and 64 for
   * SHA-512. When it differs from the digest's algorithm, the published
   * checksum was most likely made with this one, and a page can say so.
   */
  readonly algorithm?: DigestAlgorithm;
}

/**
 * Compares a digest with an expected one, such as a checksum published next
 * to a download, typed or pasted as hex or Base64.
 *
 * The expected text is read like this:
 *
 * 1. ASCII white space anywhere in it is removed, so a checksum split over
 *    lines or into groups still reads.
 * 2. It's hex when what's left is an even number of hex digits, in either
 *    case.
 * 3. Otherwise it's Base64, in the standard or the URL-safe alphabet,
 *    with or without padding, when it is one exactly: padding must be right
 *    when it's there, and unused bits zero.
 * 4. Otherwise it's `"unreadable"`, and doesn't match.
 *
 * Nothing else is accepted, such as a file name after the digest or a
 * prefix like `sha256-`: pass the digest alone.
 *
 * **It is not a constant-time comparison, and the checksum case doesn't
 * need one.** It looks at every byte, with no early exit, but JavaScript
 * makes no promise about timing, since the engine's compiler may change the
 * code, and Web Crypto has no function that compares two values. Timing
 * attacks recover a secret one guess at a time; a published checksum and the
 * digest of a file the user holds are both public, so there's nothing to
 * recover. Never use it to check a secret, such as a message authentication
 * code or a token: check those with `crypto.subtle.verify`, which compares
 * inside the platform.
 *
 * Time is linear in the expected text's length.
 *
 * @example
 * ```ts
 * const digest = await computeDigest(await file.arrayBuffer());
 * compareDigest(digest, published);
 * // { matches: true, encoding: "hex", algorithm: "SHA-256" }
 * ```
 *
 * @param digest - The digest, as {@link computeDigest} returns it.
 * @param expected - The expected digest, as hex or Base64.
 * @throws `TypeError` when `digest` has no attached `Uint8Array` bytes or
 *   `expected` isn't a string.
 * @public
 */
export function compareDigest(digest: DigestResult, expected: string): DigestComparison {
  if (
    typeof digest !== "object" ||
    digest === null ||
    !ArrayBuffer.isView(digest.bytes) ||
    Object.prototype.toString.call(digest.bytes) !== "[object Uint8Array]" ||
    (digest.bytes.buffer as { readonly detached?: unknown }).detached === true
  ) {
    throw new TypeError("digest must be a DigestResult with Uint8Array bytes.");
  }
  if (typeof expected !== "string") {
    throw new TypeError("expected must be a string.");
  }
  const compact = removeAsciiWhiteSpace(expected);
  const hex = fromHex(compact);
  const decoded = hex ?? fromBase64(compact);
  if (decoded === undefined) {
    return { matches: false, encoding: "unreadable" };
  }
  const algorithm = algorithmOfLength(decoded.length);
  const encoding = hex === undefined ? "base64" : "hex";
  const matches = sameBytes(digest.bytes, decoded);
  return algorithm === undefined ? { matches, encoding } : { matches, encoding, algorithm };
}

/** Tab, line feed, form feed, carriage return and space: WHATWG's ASCII white space. */
function removeAsciiWhiteSpace(text: string): string {
  let compact = "";
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit === 0x20 || unit === 0x09 || unit === 0x0a || unit === 0x0c || unit === 0x0d) {
      compact += text.slice(start, index);
      start = index + 1;
    }
  }
  return compact + text.slice(start);
}

function algorithmOfLength(length: number): DigestAlgorithm | undefined {
  return (Object.keys(DIGEST_LENGTHS) as DigestAlgorithm[]).find(
    (algorithm) => DIGEST_LENGTHS[algorithm] === length,
  );
}

/**
 * Whether two byte arrays are equal, looking at every byte of the first with
 * no early exit. See {@link compareDigest} for why that isn't a promise of
 * constant time.
 */
function sameBytes(actual: Uint8Array, expected: Uint8Array): boolean {
  let difference = actual.length ^ expected.length;
  for (let index = 0; index < actual.length; index++) {
    difference |= (actual[index] as number) ^ (expected[index] ?? 0);
  }
  return difference === 0;
}
