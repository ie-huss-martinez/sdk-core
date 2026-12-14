import type { UuidReason } from "../errors/data-error.js";
import { type DataResult, fail, failAt, success } from "../result.js";
import { isAsciiWhiteSpace } from "../text/ascii.js";
import { fromNanoseconds, type ParsedTimestamp } from "../timestamp/parse-timestamp.js";

/**
 * A UUID's variant (RFC 9562, section 4.1): the layout its other bits
 * follow, from the top bits of its 17th hexadecimal digit.
 *
 * - `"ncs"`: `0`–`7`, reserved for NCS backward compatibility. The nil UUID
 *   has it.
 * - `"rfc9562"`: `8`–`b`, the layout of RFC 9562 and RFC 4122 before it,
 *   whose `version` means something.
 * - `"microsoft"`: `c`–`d`, reserved for Microsoft's old GUIDs.
 * - `"future"`: `e`–`f`, reserved for future definition. The max UUID has it.
 *
 * @public
 */
export type UuidVariant = "ncs" | "rfc9562" | "microsoft" | "future";

/**
 * A UUID that {@link parseUuid} read.
 *
 * @public
 */
export interface ParsedUuid {
  /** The UUID in its canonical form: lower case, `8-4-4-4-12` digits with hyphens. */
  readonly uuid: string;
  /**
   * The version, from the 13th hexadecimal digit, from 0 to 15. It names
   * how the UUID was made only when `variant` is `"rfc9562"`: 1 and 6 from
   * a time and a node, 3 and 5 from a name's MD5 or SHA-1 hash, 4 at random,
   * 7 from a Unix time in milliseconds and random bits, 8 custom.
   */
  readonly version: number;
  /** The variant. */
  readonly variant: UuidVariant;
  /**
   * `"nil"` for `00000000-0000-0000-0000-000000000000` and `"max"` for
   * `ffffffff-ffff-ffff-ffff-ffffffffffff`, the two special UUIDs of RFC
   * 9562; absent otherwise.
   */
  readonly special?: "nil" | "max";
  /**
   * For a version 7 UUID of the RFC 9562 variant, the Unix time in
   * milliseconds of its first 48 bits, in every form, with `readAs`
   * `"milliseconds"`. Absent for other UUIDs, and for a version 7 UUID whose
   * time is after 9999-12-31, past `parseTimestamp`'s range.
   */
  readonly timestamp?: ParsedTimestamp;
}

/** No text longer than this, trimmed, is a UUID. */
const MAX_LENGTH = 64;
const PREFIX = "urn:uuid:";
const HYPHEN = 0x2d;
const HYPHENS = [8, 13, 18, 23];

const isHex = (unit: number): boolean =>
  (unit >= 0x30 && unit <= 0x39) ||
  (unit >= 0x41 && unit <= 0x46) ||
  (unit >= 0x61 && unit <= 0x66);

const VARIANTS: readonly UuidVariant[] = [
  "ncs",
  "ncs",
  "ncs",
  "ncs",
  "ncs",
  "ncs",
  "ncs",
  "ncs",
  "rfc9562",
  "rfc9562",
  "rfc9562",
  "rfc9562",
  "microsoft",
  "microsoft",
  "future",
  "future",
];

/**
 * Reads a UUID (RFC 9562), checks it, and says what it is: its canonical
 * form, version and variant, and for version 7 the time it holds. It only
 * reads; making a UUID takes a secure random source, which is
 * `@hussmartinez/crypto-sdk`'s (sdk-core ADR 0070).
 *
 * ASCII white space at either end is ignored (no other, such as U+00A0).
 * The UUID is 32 hexadecimal digits,
 * in either case, either all together or as `8-4-4-4-12` with hyphens, and
 * may be wrapped in braces, `{…}`, as Microsoft writes GUIDs, or follow
 * `urn:uuid:`, in any case, as RFC 9562's URN does. Anything else fails with
 * `INVALID_UUID`: `invalid-character` at the first character that can't be
 * where it is, `invalid-length` when there are too many or too few,
 * including none, or `unclosed-brace`, at the end, when a valid UUID opens
 * a brace it doesn't close. Any version and variant is accepted, since each is a
 * valid UUID of its kind.
 *
 * Bounded work: a text longer than 64 characters, trimmed, is refused
 * unread.
 *
 * @example
 * ```ts
 * parseUuid("017F22E2-79B0-7CC3-98C4-DC0C0C07398F");
 * // { ok: true, value: { uuid: "017f22e2-79b0-7cc3-98c4-dc0c0c07398f", version: 7,
 * //   variant: "rfc9562", timestamp: { iso: "2022-02-22T19:22:22Z", … } } }
 * ```
 *
 * @param text - The UUID.
 * @returns What the UUID is, or why the text isn't one.
 * @public
 */
export function parseUuid(text: string): DataResult<ParsedUuid, "INVALID_UUID"> {
  let start = 0;
  let end = text.length;
  while (start < end && isAsciiWhiteSpace(text.charCodeAt(start))) start++;
  while (end > start && isAsciiWhiteSpace(text.charCodeAt(end - 1))) end--;
  const invalidLength = () =>
    fail("INVALID_UUID", "Not a UUID: invalid-length.", {
      reason: "invalid-length" satisfies UuidReason,
    });
  if (end - start > MAX_LENGTH) {
    return invalidLength();
  }
  // An unclosed brace is reported only once the UUID in it is found valid,
  // so that a bad digit is reported where it is.
  let unclosedAt = -1;
  if (text.slice(start, start + PREFIX.length).toLowerCase() === PREFIX) {
    start += PREFIX.length;
  } else if (text.charCodeAt(start) === 0x7b) {
    start++;
    if (end > start && text.charCodeAt(end - 1) === 0x7d) {
      end--;
    } else {
      unclosedAt = end;
    }
  }
  const length = end - start;
  if (length !== 32 && length !== 36) {
    // A character that can't be part of a UUID says more than the count.
    for (let index = start; index < end; index++) {
      const unit = text.charCodeAt(index);
      if (!isHex(unit) && unit !== HYPHEN) {
        return failAt("INVALID_UUID", "invalid-character" satisfies UuidReason, text, index);
      }
    }
    return invalidLength();
  }
  let digits = "";
  for (let offset = 0; offset < length; offset++) {
    const unit = text.charCodeAt(start + offset);
    const hyphen = length === 36 && HYPHENS.includes(offset);
    if (hyphen ? unit !== HYPHEN : !isHex(unit)) {
      return failAt("INVALID_UUID", "invalid-character" satisfies UuidReason, text, start + offset);
    }
    if (!hyphen) {
      digits += String.fromCharCode(unit);
    }
  }
  if (unclosedAt >= 0) {
    return failAt("INVALID_UUID", "unclosed-brace" satisfies UuidReason, text, unclosedAt);
  }
  digits = digits.toLowerCase();
  const uuid = `${digits.slice(0, 8)}-${digits.slice(8, 12)}-${digits.slice(12, 16)}-${digits.slice(16, 20)}-${digits.slice(20)}`;
  const version = Number.parseInt(digits.charAt(12), 16);
  const variant = VARIANTS[Number.parseInt(digits.charAt(16), 16)] as UuidVariant;
  const special = digits === "0".repeat(32) ? "nil" : digits === "f".repeat(32) ? "max" : undefined;
  let timestamp: ParsedTimestamp | undefined;
  if (version === 7 && variant === "rfc9562") {
    const instant = fromNanoseconds(
      BigInt(`0x${digits.slice(0, 12)}`) * 1_000_000n,
      "milliseconds",
    );
    timestamp = instant.ok ? instant.value : undefined;
  }
  return success({
    uuid,
    version,
    variant,
    ...(special === undefined ? {} : { special }),
    ...(timestamp === undefined ? {} : { timestamp }),
  });
}
