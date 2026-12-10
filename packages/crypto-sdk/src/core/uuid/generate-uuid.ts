import { type RandomSource, randomBytes, resolveRandomSource } from "../random/random-source.js";
import { shown } from "../shown.js";

/**
 * A UUID version this package generates (RFC 9562):
 *
 * - `4`: random. 122 random bits, nothing else.
 * - `7`: time-ordered. A millisecond Unix timestamp, then 74 random bits, so
 *   UUIDs made later sort later, which suits database keys.
 *
 * @public
 */
export type UuidVersion = 4 | 7;

/**
 * Where the current time comes from, for version 7 UUIDs: the port a test
 * passes to fix the timestamp. By default it's `Date.now`.
 *
 * @public
 */
export interface Clock {
  /**
   * The time, in milliseconds since the Unix epoch, 1970-01-01T00:00:00Z.
   * Fractions are dropped, and it must be from 0 to 2^48 - 1, which RFC
   * 9562's 48-bit timestamp holds: until the year 10889.
   */
  now(): number;
}

/**
 * Options of {@link generateUuid} and {@link generateUuids}.
 *
 * @public
 */
export interface GenerateUuidOptions {
  /** The UUID version. `4` by default. */
  readonly version?: UuidVersion;
  /**
   * Where random bytes come from: the platform's secure
   * `crypto.getRandomValues` by default.
   */
  readonly random?: RandomSource;
  /** Where the time comes from, for version 7: `Date.now` by default. Version 4 never reads it. */
  readonly clock?: Clock;
}

/**
 * The most UUIDs {@link generateUuids} makes in one call.
 *
 * @public
 */
export const MAX_UUID_COUNT = 10_000;

const TWO_POW_30 = 2 ** 30;
const TWO_POW_32 = 2 ** 32;
const TWO_POW_42 = 2 ** 42;
const TWO_POW_48 = 2 ** 48;

/**
 * A version 7 UUID's 74 random bits as a counter: `high` holds `rand_a`'s
 * 12 bits and the top 30 of `rand_b`, `low` the other 32, so both stay exact
 * as numbers.
 */
interface Version7 {
  readonly timestamp: number;
  readonly high: number;
  readonly low: number;
}

/**
 * Generates one UUID, in the lower-case canonical form, such as
 * `"0192e4a3-6b1f-7cc3-98c4-dc0c0c07398f"`.
 *
 * Version 4 takes 16 random bytes and sets the version and variant bits.
 * Version 7 takes the clock's time and 10 random bytes. See
 * {@link generateUuids} for how the bytes are laid out, and for several
 * UUIDs that must sort in the order they were made.
 *
 * @example
 * ```ts
 * generateUuid(); // such as "919108f7-52d1-4320-9bac-f847db4148a8"
 * generateUuid({ version: 7 }); // such as "017f22e2-79b0-7cc3-98c4-dc0c0c07398f"
 * ```
 *
 * @param options - The version, and the random source and clock.
 * @throws `RangeError` for an unknown version, or a clock outside RFC
 *   9562's range; `TypeError` for a random source that isn't one.
 * @throws {@link CryptoError} `UNSUPPORTED_ENVIRONMENT` without a random
 *   source: no `random` option and no `crypto.getRandomValues`.
 * @public
 */
export function generateUuid(options: GenerateUuidOptions = {}): string {
  return generateUuids(1, options)[0] as string;
}

/**
 * Generates `count` UUIDs, in the lower-case canonical form. Version 7 UUIDs
 * of one call are strictly increasing, both as bytes and as text.
 *
 * **Version 4** (RFC 9562 section 5.4) takes 16 random bytes per UUID, in
 * order, and overwrites the top four bits of byte 6 with the version, `0100`,
 * and the top two of byte 8 with the variant, `10`.
 *
 * **Version 7** (RFC 9562 section 5.7) puts the clock's millisecond time in
 * bytes 0 to 5, big-endian, and takes 10 random bytes for bytes 6 to 15,
 * whose version (`0111`) and variant (`10`) bits are then set as for version
 * 4. That leaves 74 random bits: 12 in `rand_a`, 62 in `rand_b`.
 *
 * Within one call, version 7 UUIDs are monotonic, by RFC 9562 section 6.2's
 * "monotonic random" method:
 *
 * - When the clock reads a later millisecond than the last UUID's
 *   timestamp, the UUID takes that time and 10 fresh random bytes.
 * - Otherwise, in the same millisecond or when the clock has gone back,
 *   it keeps the last UUID's timestamp, and its 74 random bits, read as one
 *   big-endian number, are the last UUID's plus a random step from 1 to
 *   2^32: 4 random bytes, read as a big-endian number, plus one. The step is
 *   random so that the next UUID can't be guessed from the last.
 * - When that sum passes 2^74 - 1, the UUID takes the last timestamp plus
 *   one millisecond, ahead of the clock, and 10 fresh random bytes.
 *
 * Separate calls don't share state, so two UUIDs made by two calls in the
 * same millisecond are ordered by their random bits. Make the UUIDs that
 * must sort in order in one call.
 *
 * The clock is read once per UUID. Version 4 never reads it.
 *
 * @example
 * ```ts
 * generateUuids(3, { version: 7 });
 * // Three UUIDs, each greater than the one before.
 * ```
 *
 * @param count - How many, from 1 to {@link MAX_UUID_COUNT}.
 * @param options - The version, and the random source and clock.
 * @throws `RangeError` for a count out of range, an unknown version, or a
 *   clock outside RFC 9562's range; `TypeError` for a random source that
 *   isn't one.
 * @throws {@link CryptoError} `UNSUPPORTED_ENVIRONMENT` without a random
 *   source: no `random` option and no `crypto.getRandomValues`.
 * @public
 */
export function generateUuids(count: number, options: GenerateUuidOptions = {}): string[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_UUID_COUNT) {
    throw new RangeError(`count must be a whole number from 1 to ${MAX_UUID_COUNT}.`);
  }
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError("options must be an object.");
  }
  const version = options.version ?? 4;
  if (version !== 4 && version !== 7) {
    throw new RangeError(`version must be 4 or 7, not ${shown(version)}.`);
  }
  const clock = version === 7 ? (options.clock ?? { now: () => Date.now() }) : undefined;
  if (version === 7 && typeof (clock as { now?: unknown } | null)?.now !== "function") {
    throw new TypeError("clock must be a Clock, with a now method.");
  }
  const random = resolveRandomSource(options.random);
  const uuids: string[] = [];
  if (version === 4) {
    for (let index = 0; index < count; index++) {
      const bytes = randomBytes(random, 16);
      bytes[6] = 0x40 | ((bytes[6] as number) & 0x0f);
      bytes[8] = 0x80 | ((bytes[8] as number) & 0x3f);
      uuids.push(format(bytes));
    }
    return uuids;
  }
  let last: Version7 | undefined;
  for (let index = 0; index < count; index++) {
    last = nextVersion7(last, readClock(clock as Clock), random);
    uuids.push(format(version7Bytes(last)));
  }
  return uuids;
}

/** The clock's time in whole milliseconds, checked against the 48-bit field. */
function readClock(clock: Clock): number {
  const raw = clock.now();
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new RangeError("clock.now() must be a time from 0 to 2^48 - 1 milliseconds.");
  }
  const now = Math.floor(raw);
  if (now < 0 || now >= TWO_POW_48) {
    throw new RangeError("clock.now() must be a time from 0 to 2^48 - 1 milliseconds.");
  }
  return now === 0 ? 0 : now;
}

/** The next version 7 UUID's fields, as {@link generateUuids} describes them. */
function nextVersion7(last: Version7 | undefined, now: number, random: RandomSource): Version7 {
  if (last === undefined || now > last.timestamp) {
    return freshVersion7(now, random);
  }
  const step = bigEndian(randomBytes(random, 4)) + 1;
  const sum = last.low + step;
  const carry = sum >= TWO_POW_32 ? 1 : 0;
  const high = last.high + carry;
  if (high < TWO_POW_42) {
    return { timestamp: last.timestamp, high, low: sum - carry * TWO_POW_32 };
  }
  if (last.timestamp + 1 >= TWO_POW_48) {
    throw new RangeError("The version 7 timestamp would pass 2^48 - 1 milliseconds.");
  }
  return freshVersion7(last.timestamp + 1, random);
}

/** A timestamp with 10 fresh random bytes, which become the 74 random bits. */
function freshVersion7(timestamp: number, random: RandomSource): Version7 {
  const bytes = randomBytes(random, 10);
  // Bytes 0 and 1 hold rand_a below the version; bytes 2 to 9 hold rand_b
  // below the variant.
  const randA = (((bytes[0] as number) & 0x0f) << 8) | (bytes[1] as number);
  const randBTop = ((bytes[2] as number) & 0x3f) * 2 ** 24 + bigEndian(bytes.subarray(3, 6));
  return {
    timestamp,
    high: randA * TWO_POW_30 + randBTop,
    low: bigEndian(bytes.subarray(6, 10)),
  };
}

/** The 16 bytes of a version 7 UUID. */
function version7Bytes({ timestamp, high, low }: Version7): Uint8Array {
  const bytes = new Uint8Array(16);
  let rest = timestamp;
  for (let index = 5; index >= 0; index--) {
    bytes[index] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  const randA = Math.floor(high / TWO_POW_30);
  const randBTop = high % TWO_POW_30;
  bytes[6] = 0x70 | (randA >> 8);
  bytes[7] = randA & 0xff;
  bytes[8] = 0x80 | (randBTop >> 24);
  bytes[9] = (randBTop >> 16) & 0xff;
  bytes[10] = (randBTop >> 8) & 0xff;
  bytes[11] = randBTop & 0xff;
  bytes[12] = (low >>> 24) & 0xff;
  bytes[13] = (low >>> 16) & 0xff;
  bytes[14] = (low >>> 8) & 0xff;
  bytes[15] = low & 0xff;
  return bytes;
}

/** Up to four bytes as an unsigned big-endian number. */
function bigEndian(bytes: Uint8Array): number {
  let value = 0;
  for (const byte of bytes) {
    value = value * 256 + byte;
  }
  return value;
}

const HEX = "0123456789abcdef";

/** The canonical 8-4-4-4-12 form, in lower case. */
function format(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index < 16; index++) {
    if (index === 4 || index === 6 || index === 8 || index === 10) {
      text += "-";
    }
    const byte = bytes[index] as number;
    text += HEX.charAt(byte >> 4) + HEX.charAt(byte & 0x0f);
  }
  return text;
}
