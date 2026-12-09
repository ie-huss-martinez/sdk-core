import { defineMessages, type MessageValue, sdkCoreMessages } from "@hussmartinez/sdk-core";
import type {
  Base64Reason,
  DataErrorCode,
  JsonSyntaxReason,
  TimestampReason,
  UuidReason,
} from "../core/errors/data-error.js";

/**
 * The data SDK's English message catalogue: sdk-core's messages, and text
 * for every {@link DataErrorCode} and for each reason a host can act on.
 * Pass it to `createMessages` from `@hussmartinez/sdk-core`, with the
 * host's locale and overrides, and show `messages.error(result.error)` for
 * a failed result (sdk-core ADR 0019, ADR 0050).
 *
 * Text is looked up by code, then `errors.<CODE>.<reason>`, with the
 * error's `details` as parameters, such as `{line}` and `{column}`, and
 * never taken from `error.message`. It holds no interface text: a host's
 * tool pages bring their own labels (sdk-core ADR 0059, ADR 0070).
 *
 * It's built inside a function marked as free of side effects, because it
 * spreads sdk-core's catalogue, so a bundle that doesn't import it doesn't
 * keep it (sdk-core ADR 0056).
 *
 * @example
 * ```ts
 * const messages = createMessages(dataMessages, { locale: "en" });
 * const result = formatJson("[1, 2,]");
 * if (!result.ok) messages.error(result.error);
 * // "Remove the comma before the closing bracket at line 1, column 7."
 * ```
 *
 * @public
 */
export const dataMessages = /* @__PURE__ */ (() =>
  defineMessages({
    ...sdkCoreMessages,
    "errors.INVALID_JSON": "This isn't valid JSON. It goes wrong at line {line}, column {column}.",
    "errors.INVALID_JSON.empty": "There's no JSON here yet. Paste or type a JSON value.",
    "errors.INVALID_JSON.unexpected-end":
      "This JSON ends too soon: a closing bracket, quote or value is missing at the end.",
    "errors.INVALID_JSON.unexpected-character":
      "This isn't valid JSON: there's an unexpected character at line {line}, column {column}.",
    "errors.INVALID_JSON.trailing-comma":
      "Remove the comma before the closing bracket at line {line}, column {column}.",
    "errors.INVALID_JSON.trailing-content":
      "There's more after the JSON value, at line {line}, column {column}. JSON holds one value: put several in a list with square brackets.",
    "errors.INVALID_JSON.invalid-number":
      "This isn't valid JSON: a number is written in a way JSON doesn't allow, at line {line}, column {column}.",
    "errors.INVALID_JSON.invalid-escape":
      "This isn't valid JSON: a backslash in a string starts an escape JSON doesn't have, at line {line}, column {column}.",
    "errors.INVALID_JSON.control-character":
      "This isn't valid JSON: a string holds a line break, tab or other control character as it is, at line {line}, column {column}. Write it with a backslash escape.",
    "errors.JSON_TOO_DEEP":
      "This JSON nests too deeply at line {line}, column {column}. The most levels allowed is {maximum}.",
    "errors.INVALID_BASE64": "This isn't valid Base64.",
    "errors.INVALID_BASE64.invalid-character":
      "This isn't valid Base64: there's a character Base64 doesn't use at line {line}, column {column}.",
    "errors.INVALID_BASE64.mixed-alphabet":
      "This mixes standard Base64, with + and /, and URL-safe Base64, with - and _, at line {line}, column {column}.",
    "errors.INVALID_BASE64.invalid-padding":
      "The = padding of this Base64 is wrong, at line {line}, column {column}.",
    "errors.INVALID_BASE64.invalid-length":
      "This Base64 has one character too many or too few: it may have been cut short.",
    "errors.INVALID_BASE64.trailing-bits":
      "The last character of this Base64 doesn't fit, at line {line}, column {column}: it may have been changed or cut short.",
    "errors.INVALID_UTF8":
      "This decodes to data that isn't text. It may be an image or another kind of file.",
    "errors.LONE_SURROGATE":
      "This text has a broken character at line {line}, column {column}: half of a pair that makes one character, such as an emoji.",
    "errors.INVALID_PERCENT_ENCODING":
      "There's a % without two hexadecimal digits after it, at line {line}, column {column}. Write a % sign itself as %25.",
    "errors.INVALID_TIMESTAMP": "This isn't a timestamp or a date and time that can be read.",
    "errors.INVALID_TIMESTAMP.empty":
      "Enter a Unix timestamp, such as 1700000000, or a date and time, such as 2023-11-14T22:13:20Z.",
    "errors.INVALID_TIMESTAMP.invalid-number":
      "This isn't a number of seconds, milliseconds, microseconds or nanoseconds.",
    "errors.INVALID_TIMESTAMP.invalid-date-time":
      "This isn't a date and time in ISO 8601 form, such as 2023-11-14T22:13:20Z.",
    "errors.INVALID_TIMESTAMP.missing-offset":
      "Add a time zone to this date and time: Z for UTC, or an offset such as +01:00.",
    "errors.INVALID_TIMESTAMP.too-precise": "This is more precise than a nanosecond.",
    "errors.INVALID_TIMESTAMP.out-of-range": "This is outside the years 0000 to 9999.",
    "errors.INVALID_UUID": "This isn't a UUID.",
    "errors.INVALID_UUID.invalid-character":
      "This isn't a UUID: there's a character a UUID can't have at line {line}, column {column}.",
    "errors.INVALID_UUID.invalid-length":
      "This isn't a UUID: it needs 32 hexadecimal digits, with or without hyphens, such as 123e4567-e89b-12d3-a456-426614174000.",
    "errors.INVALID_UUID.unclosed-brace":
      "This UUID opens a brace that it doesn't close: add a closing brace at line {line}, column {column}.",
    "errors.OUTPUT_TOO_LARGE":
      "The result would be {actual} characters long, which is over the limit of {maximum}.",
  }) satisfies Record<`errors.${DataErrorCode}`, MessageValue> &
    Record<`errors.INVALID_JSON.${JsonSyntaxReason}`, MessageValue> &
    Record<`errors.INVALID_BASE64.${Base64Reason}`, MessageValue> &
    Record<`errors.INVALID_TIMESTAMP.${TimestampReason}`, MessageValue> &
    Record<`errors.INVALID_UUID.${UuidReason}`, MessageValue>)();

/**
 * The type of {@link dataMessages}, for typing a host's overrides with
 * `MessageOverrides<DataMessageCatalogue>`.
 *
 * @public
 */
export type DataMessageCatalogue = typeof dataMessages;
