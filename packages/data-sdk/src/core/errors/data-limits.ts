import {
  defineLimits,
  type FilePolicy,
  type FilePolicyOverrides,
  type LimitDefinitions,
  type Limits,
} from "@hussmartinez/sdk-core";
import { DataError } from "./data-error.js";

/**
 * The data SDK's limits (sdk-core ADR 0070). Tools take text the host
 * already holds, so sdk-core's file limits don't apply; these bound what a
 * function builds from it.
 *
 * | Limit | Code | Default maximum | Bounds |
 * |---|---|---|---|
 * | `maxJsonDepth` | `JSON_TOO_DEEP` | 1,000 | How deeply arrays and objects nest in `formatJson`'s input |
 * | `maxOutputLength` | `OUTPUT_TOO_LARGE` | 100,000,000 | The length, in UTF-16 code units, of the text `formatJson`, `encodeBase64` and `encodeUrlComponent` return |
 *
 * `maxOutputLength` keeps a result below what every engine can hold in one
 * string, and a formatted JSON from growing without bound: indenting a
 * deeply nested text multiplies its length. Neither limit has a warning.
 *
 * @public
 */
export const dataLimitDefinitions = {
  maxJsonDepth: { code: "JSON_TOO_DEEP", unit: "count", default: 1_000 },
  maxOutputLength: { code: "OUTPUT_TOO_LARGE", unit: "count", default: 100_000_000 },
} as const satisfies LimitDefinitions;

/**
 * The type of {@link dataLimitDefinitions}.
 *
 * @public
 */
export type DataLimitDefinitions = typeof dataLimitDefinitions;

/**
 * The names of the data SDK's limits.
 *
 * @public
 */
export type DataLimitName = keyof DataLimitDefinitions;

/**
 * A caller's `limits` option: a new maximum for any of the data SDK's
 * limits, as a number or `{ maximum }`. `Infinity` removes a protection
 * against hostile input. An unknown name throws `TypeError`, and a value
 * that isn't a positive number throws `RangeError`.
 *
 * @example
 * ```ts
 * formatJson(text, { limits: { maxJsonDepth: 64 } });
 * ```
 *
 * @public
 */
export type DataLimitOverrides = FilePolicyOverrides<DataLimitDefinitions>;

/**
 * The data SDK's limits, ready to resolve a caller's `limits` option.
 *
 * @public
 */
export const dataLimits: Limits<DataLimitDefinitions> = /* @__PURE__ */ defineLimits(
  dataLimitDefinitions,
  { errorClass: DataError },
);

let defaults: FilePolicy<DataLimitDefinitions> | undefined;

/** The resolved limits for a call, reusing the defaults when it sets none. */
export function resolveLimits(
  overrides: DataLimitOverrides | undefined,
): FilePolicy<DataLimitDefinitions> {
  if (overrides === undefined) {
    defaults ??= dataLimits.resolve();
    return defaults;
  }
  return dataLimits.resolve(overrides);
}
