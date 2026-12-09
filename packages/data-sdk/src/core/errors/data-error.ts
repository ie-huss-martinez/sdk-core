import { isSdkError, type SdkCoreErrorCode, SdkError } from "@hussmartinez/sdk-core";

/**
 * Error codes of `@hussmartinez/data-sdk`: sdk-core's own codes, which its
 * functions never produce today, plus the data SDK's. They never change
 * meaning once released.
 *
 * - `INVALID_JSON`: the text isn't JSON. `details.reason` says why
 *   ({@link JsonSyntaxReason}), and `details.offset`, `details.line` and
 *   `details.column` say where.
 * - `JSON_TOO_DEEP`: the JSON nests deeper than `maxJsonDepth`.
 * - `INVALID_BASE64`: the text isn't Base64. `details.reason` says why
 *   ({@link Base64Reason}), with where.
 * - `INVALID_UTF8`: decoded bytes aren't UTF-8 text. From
 *   `decodeBase64ToText`, `details.byteOffset` is where the first bad
 *   sequence starts in the bytes; from `decodeUrlComponent`, the position
 *   is the escape that starts it.
 * - `LONE_SURROGATE`: text to encode holds half of a UTF-16 surrogate pair,
 *   which no encoding of Unicode can carry, with where.
 * - `INVALID_PERCENT_ENCODING`: a `%` isn't followed by two hexadecimal
 *   digits, with where.
 * - `INVALID_TIMESTAMP`: the text isn't a timestamp this package reads, or
 *   is outside its range. `details.reason` says why ({@link TimestampReason}).
 * - `INVALID_UUID`: the text isn't a UUID. `details.reason` says why
 *   ({@link UuidReason}), with where for `invalid-character` and
 *   `unclosed-brace`.
 * - `OUTPUT_TOO_LARGE`: the result would be longer than `maxOutputLength`.
 *
 * `JSON_TOO_DEEP` and `OUTPUT_TOO_LARGE` are limits: their `details` name
 * the `limit`, its `maximum`, the `actual` value and the `unit`.
 *
 * @public
 */
export type DataErrorCode =
  | SdkCoreErrorCode
  | "INVALID_JSON"
  | "JSON_TOO_DEEP"
  | "INVALID_BASE64"
  | "INVALID_UTF8"
  | "LONE_SURROGATE"
  | "INVALID_PERCENT_ENCODING"
  | "INVALID_TIMESTAMP"
  | "INVALID_UUID"
  | "OUTPUT_TOO_LARGE";

/**
 * Why a text isn't JSON, in an `INVALID_JSON` error's `details.reason`.
 *
 * - `empty`: the text holds no value, only white space or nothing.
 * - `unexpected-end`: the text ends in the middle of a value.
 * - `unexpected-character`: a character that can't come where it is, such
 *   as a single quote, a comment or an unquoted key.
 * - `trailing-comma`: a closing bracket right after a comma.
 * - `trailing-content`: more text after the one value a JSON text holds.
 * - `invalid-number`: a number written in a way JSON doesn't allow, such as
 *   `01`, `1.` followed by a letter, or `1.2.3`.
 * - `invalid-escape`: a backslash in a string followed by something other
 *   than `"`, `\`, `/`, `b`, `f`, `n`, `r`, `t` or `u` and four hexadecimal
 *   digits.
 * - `control-character`: a string holds a character below U+0020, such as a
 *   line break or a tab, as it is rather than escaped.
 *
 * @public
 */
export type JsonSyntaxReason =
  | "empty"
  | "unexpected-end"
  | "unexpected-character"
  | "trailing-comma"
  | "trailing-content"
  | "invalid-number"
  | "invalid-escape"
  | "control-character";

/**
 * Why a text isn't Base64, in an `INVALID_BASE64` error's `details.reason`.
 *
 * - `invalid-character`: a character of neither alphabet, or of the other
 *   alphabet when the caller chose one.
 * - `mixed-alphabet`: a character of one alphabet after one of the other,
 *   such as `-` after `+`.
 * - `invalid-padding`: `=` where padding can't be, too much of it, data
 *   after it, or too little of it at the end.
 * - `invalid-length`: one character too many: a final group of one
 *   character, which can't hold a byte.
 * - `trailing-bits`: the last character has bits set that no byte uses, so
 *   the text isn't what any encoder writes.
 *
 * @public
 */
export type Base64Reason =
  | "invalid-character"
  | "mixed-alphabet"
  | "invalid-padding"
  | "invalid-length"
  | "trailing-bits";

/**
 * Why a text isn't a timestamp, in an `INVALID_TIMESTAMP` error's
 * `details.reason`.
 *
 * - `empty`: there's nothing but white space.
 * - `invalid-number`: it reads as a Unix timestamp, or the caller asked for
 *   one, but isn't a decimal number.
 * - `invalid-date-time`: it isn't an ISO 8601 date-time this package reads,
 *   or names a date or time that doesn't exist, such as 30 February.
 * - `missing-offset`: a date-time without `Z` or an offset from UTC, which
 *   could be any of 26 hours' worth of instants.
 * - `too-precise`: it has digits finer than a nanosecond that aren't zero.
 * - `out-of-range`: it's before 0000-01-01T00:00:00Z or after
 *   9999-12-31T23:59:59.999999999Z.
 *
 * @public
 */
export type TimestampReason =
  | "empty"
  | "invalid-number"
  | "invalid-date-time"
  | "missing-offset"
  | "too-precise"
  | "out-of-range";

/**
 * Why a text isn't a UUID, in an `INVALID_UUID` error's `details.reason`.
 *
 * - `invalid-character`: a character that can't be where it is, such as a
 *   letter past `f`, or a hyphen out of place.
 * - `invalid-length`: too many or too few digits, or nothing at all.
 * - `unclosed-brace`: a valid UUID after a `{` with no `}` at the end, which
 *   is where it's reported.
 *
 * @public
 */
export type UuidReason = "invalid-character" | "invalid-length" | "unclosed-brace";

/**
 * The error in a failed {@link DataResult}, with a stable `code`, and
 * `details` saying why and where. Functions of this package return it
 * rather than throw it. Show users the text for its code from
 * `dataMessages`, never its `message`, which is for developers.
 *
 * @example
 * ```ts
 * const result = formatJson(input);
 * if (!result.ok) show(messages.error(result.error));
 * ```
 *
 * @public
 */
export class DataError extends SdkError<DataErrorCode> {
  /** Always `"DataError"`, which survives minification and worker boundaries. */
  override readonly name = "DataError";
}

/**
 * Checks whether a value is a {@link DataError}, optionally with a given
 * code. Unlike `instanceof`, it recognises errors from another copy of this
 * package or another realm.
 *
 * @param value - Any value.
 * @param code - When given, the error must also have this code.
 * @public
 */
export function isDataError<Code extends DataErrorCode = DataErrorCode>(
  value: unknown,
  code?: Code,
): value is DataError & { readonly code: Code } {
  return isSdkError(value, code) && value.name === "DataError";
}
