/**
 * Data tools for the `@hussmartinez` family: a JSON formatter and validator
 * that keeps every token as written, Base64 and URL encoding, Unix and ISO
 * 8601 timestamps, and a UUID reader. Pure, synchronous functions that need
 * nothing beyond ES2022, no DOM and no request, so they run in browsers, on
 * servers and in React Native alike (sdk-core ADR 0070).
 *
 * Invalid input is returned as a failed {@link DataResult}, never thrown.
 *
 * @packageDocumentation
 */

export type {
  Base64Alphabet,
  DecodeBase64Options,
  EncodeBase64Options,
} from "./core/base64/base64.js";
export { decodeBase64, decodeBase64ToText, encodeBase64 } from "./core/base64/base64.js";
export type {
  Base64Reason,
  DataErrorCode,
  JsonSyntaxReason,
  TimestampReason,
  UuidReason,
} from "./core/errors/data-error.js";
export { DataError, isDataError } from "./core/errors/data-error.js";
export type {
  DataLimitDefinitions,
  DataLimitName,
  DataLimitOverrides,
} from "./core/errors/data-limits.js";
export { dataLimitDefinitions, dataLimits } from "./core/errors/data-limits.js";
export type { FormatJsonOptions, JsonIndent } from "./core/json/format-json.js";
export { formatJson } from "./core/json/format-json.js";
export type { DataFailure, DataResult, DataSuccess } from "./core/result.js";
export type { TextPosition } from "./core/text/position.js";
export type {
  ParsedTimestamp,
  ParseTimestampOptions,
  TimestampUnit,
} from "./core/timestamp/parse-timestamp.js";
export { parseTimestamp } from "./core/timestamp/parse-timestamp.js";
export type {
  DecodeUrlComponentOptions,
  EncodeUrlComponentOptions,
} from "./core/url/url-component.js";
export { decodeUrlComponent, encodeUrlComponent } from "./core/url/url-component.js";
export type { ParsedUuid, UuidVariant } from "./core/uuid/parse-uuid.js";
export { parseUuid } from "./core/uuid/parse-uuid.js";
export type { DataMessageCatalogue } from "./messages/en.js";
export { dataMessages } from "./messages/en.js";
