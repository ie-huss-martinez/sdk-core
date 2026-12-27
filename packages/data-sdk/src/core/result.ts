import type { ErrorDetails, FilePolicy } from "@hussmartinez/sdk-core";
import { DataError, type DataErrorCode } from "./errors/data-error.js";
import type { DataLimitDefinitions, DataLimitName } from "./errors/data-limits.js";
import { positionAt, type TextPosition } from "./text/position.js";

/**
 * A function's result when its input was valid.
 *
 * @public
 */
export interface DataSuccess<Value> {
  /** Always `true`. */
  readonly ok: true;
  /** What the function returns. */
  readonly value: Value;
}

/**
 * A function's result when its input was invalid, or its result would pass
 * a limit. Invalid input is returned this way, never thrown, so a tool can
 * show it as it shows any other result.
 *
 * @public
 */
export interface DataFailure<Code extends DataErrorCode = DataErrorCode> {
  /** Always `false`. */
  readonly ok: false;
  /**
   * Why, as a {@link DataError} with a stable `code` and `details`: show
   * `messages.error(error)` from `dataMessages`, never its `message`.
   */
  readonly error: DataError & { readonly code: Code };
  /**
   * Where in the input text the problem is, when it's at one place, as
   * each function's documentation says. `error.details` holds the same
   * `offset`, `line` and `column`.
   */
  readonly position?: TextPosition;
}

/**
 * The result of a function whose input can be invalid: `{ ok: true, value }`
 * or `{ ok: false, error }`.
 *
 * @example
 * ```ts
 * const result = decodeBase64ToText(input);
 * if (result.ok) output = result.value;
 * else show(messages.error(result.error));
 * ```
 *
 * @public
 */
export type DataResult<Value, Code extends DataErrorCode = DataErrorCode> =
  | DataSuccess<Value>
  | DataFailure<Code>;

/** A success. */
export function success<Value>(value: Value): DataSuccess<Value> {
  return { ok: true, value };
}

/**
 * A failure at one place in a text, with the reason and the position in the
 * error's details as well.
 */
export function failAt<Code extends DataErrorCode>(
  code: Code,
  reason: string | undefined,
  text: string,
  offset: number,
): DataFailure<Code> {
  const position = positionAt(text, offset);
  const where = `line ${position.line}, column ${position.column}`;
  const error = new DataError(
    code,
    `${code}${reason === undefined ? "" : ` (${reason})`} at ${where}.`,
    {
      details: {
        ...(reason === undefined ? {} : { reason }),
        offset: position.offset,
        line: position.line,
        column: position.column,
      },
    },
  ) as DataError & { readonly code: Code };
  return { ok: false, error, position };
}

/** A failure with no single place in a text. */
export function fail<Code extends DataErrorCode>(
  code: Code,
  message: string,
  details: ErrorDetails,
): DataFailure<Code> {
  const error = new DataError(code, message, { details }) as DataError & {
    readonly code: Code;
  };
  return { ok: false, error };
}

/**
 * A limit's failure, with the details sdk-core's limits give (`limit`,
 * `maximum`, `actual` and `unit`), and a position when there is one.
 */
export function limitFailure<Limit extends DataLimitName>(
  policy: FilePolicy<DataLimitDefinitions>,
  limit: Limit,
  actual: number,
  at?: { readonly text: string; readonly offset: number },
): DataFailure<DataLimitDefinitions[Limit]["code"]> {
  const error = policy.error(limit, actual);
  if (at === undefined) {
    return {
      ok: false,
      error: error as DataError & { readonly code: DataLimitDefinitions[Limit]["code"] },
    };
  }
  const position = positionAt(at.text, at.offset);
  const located = new DataError(error.code, error.message, {
    details: {
      ...error.details,
      offset: position.offset,
      line: position.line,
      column: position.column,
    },
  }) as DataError & { readonly code: DataLimitDefinitions[Limit]["code"] };
  return { ok: false, error: located, position };
}
