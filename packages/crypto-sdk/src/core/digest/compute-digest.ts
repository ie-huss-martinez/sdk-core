import { CryptoError, unsupported } from "../errors/crypto-error.js";
import { platformCrypto } from "../random/random-source.js";
import { shown } from "../shown.js";
import { encodeUtf8, toBase64, toHex } from "./encoding.js";

/**
 * A digest algorithm, by Web Crypto's name for it.
 *
 * - `SHA-256`, `SHA-384` and `SHA-512` are SHA-2 (FIPS 180-4), fit for
 *   checking that a file is the one that was published.
 * - `SHA-1` is broken: collisions have been made in practice since 2017, so
 *   two different files can share a SHA-1 digest. It's here only to check
 *   files against old published SHA-1 checksums, never for anything that
 *   relies on security.
 *
 * MD5 isn't offered: Web Crypto doesn't have it, and this package
 * implements no algorithm of its own (sdk-core ADR 0070).
 *
 * @public
 */
export type DigestAlgorithm = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

/** Every algorithm, with its digest's length in bytes. */
export const DIGEST_LENGTHS: Readonly<Record<DigestAlgorithm, number>> = {
  "SHA-1": 20,
  "SHA-256": 32,
  "SHA-384": 48,
  "SHA-512": 64,
};

/**
 * What {@link computeDigest} hashes: text, which it hashes as UTF-8, or
 * bytes, as an `ArrayBuffer` or any view of one, such as a `Uint8Array`.
 *
 * Bytes are hashed exactly as they are, so hash a file's bytes, not its text,
 * to compare with a published checksum.
 *
 * @public
 */
export type DigestInput = string | ArrayBuffer | ArrayBufferView<ArrayBuffer>;

/**
 * Options of {@link computeDigest}.
 *
 * @public
 */
export interface ComputeDigestOptions {
  /** The algorithm. `"SHA-256"` by default. */
  readonly algorithm?: DigestAlgorithm;
}

/**
 * A digest, in the forms a page shows and compares.
 *
 * @public
 */
export interface DigestResult {
  /** The algorithm that made it. */
  readonly algorithm: DigestAlgorithm;
  /** The digest's bytes: 20 for SHA-1, 32, 48 or 64 for SHA-2. A new array each time. */
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** The digest in lower-case hex, as `sha256sum` prints it. */
  readonly hex: string;
  /** The digest in Base64 with padding (RFC 4648 section 4), as Subresource Integrity uses it. */
  readonly base64: string;
}

/** The part of Web Crypto's `SubtleCrypto` this function uses. */
interface SubtleDigest {
  digest(algorithm: string, data: ArrayBuffer | ArrayBufferView<ArrayBuffer>): Promise<ArrayBuffer>;
}

/**
 * Computes the digest of text or bytes with Web Crypto's
 * `crypto.subtle.digest`.
 *
 * Text is encoded as UTF-8 first, with each lone surrogate as U+FFFD, as
 * `TextEncoder` does, so `"café"` hashes the same in every engine. Bytes are
 * passed to Web Crypto as they are, without a copy of this package's.
 *
 * Web Crypto's digest is one-shot: there's no streaming, so the whole input
 * must be in memory as one buffer, and Web Crypto copies it before hashing.
 * Hashing a file takes about twice its size in memory, plus the file's own
 * copy if it was read with `file.arrayBuffer()`, and can't show progress or
 * be cancelled. An engine also caps one buffer at a few gigabytes. Set a size
 * limit for the files a page hashes, and say why.
 *
 * Time is linear in the input's length.
 *
 * @example
 * ```ts
 * const { hex } = await computeDigest("abc");
 * // "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
 * const file = await computeDigest(await blob.arrayBuffer(), { algorithm: "SHA-512" });
 * ```
 *
 * @param input - Text, or bytes as an `ArrayBuffer` or a view of one.
 * @param options - The algorithm.
 * @returns The digest, as bytes, hex and Base64.
 * @throws `TypeError` for an input of another type, such as a
 *   `SharedArrayBuffer` or a detached `ArrayBuffer`, or non-object options,
 *   and `RangeError` for an unknown algorithm.
 * @throws {@link CryptoError} `UNSUPPORTED_ENVIRONMENT` without
 *   `crypto.subtle.digest`, which a browser only has in a secure context, or
 *   when the platform refuses the algorithm; `UNKNOWN` when Web Crypto fails
 *   in another way.
 * @public
 */
export async function computeDigest(
  input: DigestInput,
  options: ComputeDigestOptions = {},
): Promise<DigestResult> {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError("options must be an object.");
  }
  const algorithm = options.algorithm ?? "SHA-256";
  if (typeof algorithm !== "string" || !Object.hasOwn(DIGEST_LENGTHS, algorithm)) {
    throw new RangeError(
      `algorithm must be one of ${Object.keys(DIGEST_LENGTHS).join(", ")}, not ${shown(algorithm)}.`,
    );
  }
  const data = typeof input === "string" ? encodeUtf8(input) : checkedBytes(input);
  const subtle = platformCrypto()?.subtle;
  if (typeof subtle?.digest !== "function") {
    throw unsupported(
      "crypto.subtle.digest",
      "crypto.subtle.digest isn't available here. Browsers have it only in a secure context, such as a page served over HTTPS.",
    );
  }
  let digest: ArrayBuffer;
  try {
    digest = await (subtle as SubtleDigest).digest(algorithm, data);
  } catch (error) {
    throw platformFailure(error, algorithm);
  }
  const bytes = new Uint8Array(digest);
  return { algorithm, bytes, hex: toHex(bytes), base64: toBase64(bytes) };
}

/** `[object ArrayBuffer]`, also for an ArrayBuffer from another realm. */
function tagOf(value: unknown): string {
  return Object.prototype.toString.call(value);
}

/** Whether an `ArrayBuffer` has been detached (ES2024 `ArrayBuffer.prototype.detached`). */
function isDetached(buffer: ArrayBuffer): boolean {
  return (buffer as { readonly detached?: unknown }).detached === true;
}

/**
 * The input, when it's an `ArrayBuffer` or a view of one, which Web Crypto
 * accepts. A `SharedArrayBuffer`, or a view of one, isn't: another thread
 * could change it while it's hashed. A detached `ArrayBuffer`, or a view of
 * one, is refused rather than silently hashing zero bytes.
 */
function checkedBytes(input: unknown): ArrayBuffer | ArrayBufferView<ArrayBuffer> {
  if (tagOf(input) === "[object ArrayBuffer]") {
    if (isDetached(input as ArrayBuffer)) {
      throw new TypeError("input must not be a detached ArrayBuffer.");
    }
    return input as ArrayBuffer;
  }
  if (ArrayBuffer.isView(input) && tagOf(input.buffer) === "[object ArrayBuffer]") {
    if (isDetached(input.buffer as ArrayBuffer)) {
      throw new TypeError("input must not be a view of a detached ArrayBuffer.");
    }
    return input as ArrayBufferView<ArrayBuffer>;
  }
  throw new TypeError(
    "input must be a string, an ArrayBuffer or a view of one, such as a Uint8Array.",
  );
}

/**
 * Web Crypto's rejection as a {@link CryptoError}. Its `cause` is the
 * platform's error, which names no input.
 */
function platformFailure(error: unknown, algorithm: DigestAlgorithm): CryptoError {
  if ((error as { name?: unknown } | null)?.name === "NotSupportedError") {
    return unsupported(
      `crypto.subtle.digest(${algorithm})`,
      `Web Crypto here doesn't support ${algorithm}.`,
    );
  }
  return new CryptoError("UNKNOWN", "Web Crypto couldn't compute the digest.", { cause: error });
}
