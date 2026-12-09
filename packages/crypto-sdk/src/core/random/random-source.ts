import { unsupported } from "../errors/crypto-error.js";

/**
 * Where random bytes come from: the port every function that draws random
 * values takes as its `random` option (sdk-core ADR 0070).
 *
 * By default it's the platform's `crypto.getRandomValues`, the
 * cryptographically secure source of browsers, Node and Deno. Pass your own
 * only to get the same bytes from a secure source the platform doesn't put
 * on `globalThis`, such as a React Native module backed by the operating
 * system's secure random generator, or, in tests, a deterministic source.
 * This package never falls back to `Math.random` or to any generator of its
 * own: with no source and no platform one, it fails with
 * `UNSUPPORTED_ENVIRONMENT`.
 *
 * `crypto` itself fits the port, so `{ random: crypto }` is the default made
 * explicit.
 *
 * @public
 */
export interface RandomSource {
  /**
   * Fills `bytes` with random values, in place, as
   * `crypto.getRandomValues` does. What it returns is ignored. It's never
   * asked for more than 65,536 bytes at once, the platform's limit.
   */
  getRandomValues(bytes: Uint8Array<ArrayBuffer>): void;
}

/** The most `crypto.getRandomValues` fills in one call. */
const MAX_BYTES_PER_CALL = 65_536;

/** The part of the platform's `crypto` this package uses. */
interface PlatformCrypto {
  readonly getRandomValues?: unknown;
  readonly subtle?: { readonly digest?: unknown };
}

/** The platform's `crypto`, looked up when it's needed, or `undefined`. */
export function platformCrypto(): PlatformCrypto | undefined {
  const value = (globalThis as { readonly crypto?: unknown }).crypto;
  return typeof value === "object" && value !== null ? (value as PlatformCrypto) : undefined;
}

/**
 * The random source to use: the caller's, or the platform's secure one.
 *
 * @throws `TypeError` when `random` is given but has no `getRandomValues`.
 * @throws {@link CryptoError} `UNSUPPORTED_ENVIRONMENT` when none is given
 *   and the platform has no `crypto.getRandomValues`.
 */
export function resolveRandomSource(random: RandomSource | undefined): RandomSource {
  if (random !== undefined) {
    if (typeof (random as { getRandomValues?: unknown } | null)?.getRandomValues !== "function") {
      throw new TypeError("random must be a RandomSource, with a getRandomValues method.");
    }
    return random;
  }
  const platform = platformCrypto();
  if (typeof platform?.getRandomValues !== "function") {
    throw unsupported(
      "crypto.getRandomValues",
      "crypto.getRandomValues isn't available here, and this needs a secure random source. Pass one as the random option.",
    );
  }
  const fill = platform.getRandomValues as (bytes: Uint8Array<ArrayBuffer>) => unknown;
  return {
    getRandomValues(bytes) {
      fill.call(platform, bytes);
    },
  };
}

/**
 * `count` random bytes from the source, asked for at most 65,536 at a time.
 * Bytes are taken in order, so a deterministic source gives the same result
 * however the calls are split.
 */
export function randomBytes(source: RandomSource, count: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(count);
  for (let start = 0; start < count; start += MAX_BYTES_PER_CALL) {
    source.getRandomValues(bytes.subarray(start, Math.min(count, start + MAX_BYTES_PER_CALL)));
  }
  return bytes;
}

/**
 * How many random bytes in a row may be rejected while drawing one value
 * before the source is called broken. A secure source gets there with a
 * probability below 2^-64 for every range this package draws from.
 */
const MAX_REJECTED_IN_A_ROW = 64;

/**
 * `count` uniformly random whole numbers from 0 to `range - 1`, for a
 * `range` from 1 to 256, by rejection sampling: each takes the next random
 * byte, and a byte at or above the largest multiple of `range` that fits in
 * 256 is discarded and the next one taken, so every number is exactly as
 * likely as every other. A byte below it gives `byte % range`.
 *
 * Bytes are asked for as they're needed, never more, so a deterministic
 * source's bytes map to numbers exactly as described.
 *
 * @throws `TypeError` when the source keeps returning bytes that are
 *   rejected, which a secure source practically never does.
 */
export function randomIndices(source: RandomSource, count: number, range: number): number[] {
  const accepted = 256 - (256 % range);
  const indices: number[] = [];
  let rejectedInARow = 0;
  while (indices.length < count) {
    for (const byte of randomBytes(source, count - indices.length)) {
      if (byte < accepted) {
        indices.push(byte % range);
        rejectedInARow = 0;
      } else if (++rejectedInARow >= MAX_REJECTED_IN_A_ROW) {
        throw new TypeError(
          "The random source keeps returning the same out-of-range bytes. It must be a secure random source.",
        );
      }
    }
  }
  return indices;
}
