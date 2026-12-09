import type { JsonSyntaxReason } from "../errors/data-error.js";
import { type DataLimitOverrides, resolveLimits } from "../errors/data-limits.js";
import { type DataResult, failAt, limitFailure, success } from "../result.js";

/**
 * How {@link formatJson} lays out JSON: a number of spaces per level, from 0
 * to 10, or `"tab"` for one tab per level. `0` minifies: no white space at
 * all.
 *
 * @public
 */
export type JsonIndent = number | "tab";

/**
 * Options for {@link formatJson}.
 *
 * @public
 */
export interface FormatJsonOptions {
  /** The indent per level. `2` by default; `0` minifies. */
  readonly indent?: JsonIndent;
  /** New maximums for `maxJsonDepth` and `maxOutputLength`. */
  readonly limits?: DataLimitOverrides;
}

const TAB = 0x09;
const LF = 0x0a;
const CR = 0x0d;
const SPACE = 0x20;
const QUOTE = 0x22;
const PLUS = 0x2b;
const COMMA = 0x2c;
const MINUS = 0x2d;
const DOT = 0x2e;
const ZERO = 0x30;
const NINE = 0x39;
const COLON = 0x3a;
const OPEN_ARRAY = 0x5b;
const BACKSLASH = 0x5c;
const CLOSE_ARRAY = 0x5d;
const OPEN_OBJECT = 0x7b;
const CLOSE_OBJECT = 0x7d;
const UPPER_E = 0x45;
const LOWER_E = 0x65;

const isDigit = (unit: number): boolean => unit >= ZERO && unit <= NINE;

const isHex = (unit: number): boolean =>
  isDigit(unit) || (unit >= 0x41 && unit <= 0x46) || (unit >= 0x61 && unit <= 0x66);

/** The characters that may follow a backslash in a string, other than `u`. */
const isSimpleEscape = (unit: number): boolean =>
  unit === QUOTE ||
  unit === BACKSLASH ||
  unit === 0x2f || // /
  unit === 0x62 || // b
  unit === 0x66 || // f
  unit === 0x6e || // n
  unit === 0x72 || // r
  unit === 0x74; // t

/** A syntax error: the reason, and the offset where the text stops being JSON. */
interface Problem {
  readonly reason: JsonSyntaxReason;
  readonly offset: number;
}

/** Thrown inside the scanner only, and caught by {@link formatJson}. */
class Stop {
  readonly problem: Problem;
  constructor(problem: Problem) {
    this.problem = problem;
  }
}

function stop(reason: JsonSyntaxReason, offset: number): never {
  throw new Stop({ reason, offset });
}

function indentUnit(indent: JsonIndent | undefined): string {
  if (indent === undefined) {
    return "  ";
  }
  if (indent === "tab") {
    return "\t";
  }
  if (typeof indent !== "number" || !Number.isInteger(indent) || indent < 0 || indent > 10) {
    throw new RangeError(
      `indent must be a whole number from 0 to 10, or "tab", not ${String(indent)}.`,
    );
  }
  return " ".repeat(indent);
}

/**
 * Checks that a text is JSON and lays it out: indented, one value or member
 * per line, or minified with `indent: 0`.
 *
 * Every token stays exactly as written, because the text is never turned
 * into JavaScript values: numbers keep every digit (`9007199254740993`,
 * `1e400` and `-0.0` stay as they are), strings keep their escapes, and
 * objects keep duplicate keys and their order. Only white space between
 * tokens changes: a line break and the indent before each value or member,
 * one space after a colon, and nothing inside `[]` and `{}`. Lines break
 * with `\n`, and there's no final line break.
 *
 * It accepts exactly the texts `JSON.parse` accepts (RFC 8259 and ECMA-404):
 * no byte order mark, comments or trailing commas, with white space being
 * space, tab, `\n` and `\r`. A string may hold a lone surrogate, as
 * `JSON.parse` allows.
 *
 * When the text isn't JSON, the result is an `INVALID_JSON` failure whose
 * `position` is where the text stops being JSON: the end of the longest
 * start of the text that some JSON text also starts with. That's the
 * offending character, such as the `]` after a trailing comma, or the end
 * of the text when it ends too soon. `details.reason` says why
 * ({@link JsonSyntaxReason}).
 *
 * Its work is linear in the text's length and in the result's, with no
 * recursion: nesting is tracked on a stack, bounded by `maxJsonDepth`
 * (1,000 levels by default, `JSON_TOO_DEEP` at the bracket that passes it).
 * Indenting multiplies a deep text's length, so the result is bounded by
 * `maxOutputLength` (100,000,000 code units by default, `OUTPUT_TOO_LARGE`),
 * which is checked as it's built. A syntax error later in the text is
 * reported rather than the length.
 *
 * @example
 * ```ts
 * formatJson('{"id":9007199254740993,"tags":[]}');
 * // { ok: true, value: '{\n  "id": 9007199254740993,\n  "tags": []\n}' }
 *
 * formatJson("[1, 2,]");
 * // { ok: false, error: DataError INVALID_JSON (trailing-comma),
 * //   position: { offset: 6, line: 1, column: 7 } }
 * ```
 *
 * @param text - The JSON text.
 * @param options - The indent, and limits.
 * @returns The laid-out text, or why it isn't JSON.
 * @throws `RangeError` if `indent` isn't a whole number from 0 to 10 or
 * `"tab"`, and `TypeError` or `RangeError` for an invalid `limits`.
 * @public
 */
export function formatJson(
  text: string,
  options: FormatJsonOptions = {},
): DataResult<string, "INVALID_JSON" | "JSON_TOO_DEEP" | "OUTPUT_TOO_LARGE"> {
  const step = indentUnit(options.indent);
  const policy = resolveLimits(options.limits);
  const maxDepth = policy.limits.maxJsonDepth.maximum;
  const maxLength = policy.limits.maxOutputLength.maximum;
  const pretty = step.length > 0;
  const colon = pretty ? ": " : ":";

  const end = text.length;
  /** Open containers, innermost last: true for an object. */
  const stack: boolean[] = [];
  /** The result so far, while it's within maxOutputLength. */
  let parts: string[] = [];
  /** The result's length, counted on after it passes the limit. */
  let length = 0;
  /** Each depth's line break and indent, made once. */
  const breaks: string[] = ["\n"];
  let index = 0;

  const emit = (piece: string): void => {
    length += piece.length;
    if (length <= maxLength) {
      parts.push(piece);
    } else {
      // Past the limit, the rest is only counted.
      parts = [];
    }
  };

  const newline = (depth: number): void => {
    if (!pretty) {
      return;
    }
    const size = 1 + depth * step.length;
    if (length + size > maxLength) {
      // Past the limit, the rest is only counted.
      length += size;
      parts = [];
      return;
    }
    for (let level = breaks.length; level <= depth; level++) {
      breaks.push(`${breaks[level - 1] as string}${step}`);
    }
    emit(breaks[depth] as string);
  };

  const skipWhiteSpace = (): void => {
    while (index < end) {
      const unit = text.charCodeAt(index);
      if (unit !== SPACE && unit !== LF && unit !== CR && unit !== TAB) {
        return;
      }
      index++;
    }
  };

  /** The end of the string that starts at `index`. */
  const scanString = (): number => {
    let at = index + 1;
    for (;;) {
      if (at >= end) {
        stop("unexpected-end", end);
      }
      const unit = text.charCodeAt(at);
      if (unit === QUOTE) {
        return at + 1;
      }
      if (unit === BACKSLASH) {
        if (at + 1 >= end) {
          stop("unexpected-end", end);
        }
        const escaped = text.charCodeAt(at + 1);
        if (isSimpleEscape(escaped)) {
          at += 2;
        } else if (escaped === 0x75) {
          for (let digit = at + 2; digit < at + 6; digit++) {
            if (digit >= end) {
              stop("unexpected-end", end);
            }
            if (!isHex(text.charCodeAt(digit))) {
              stop("invalid-escape", digit);
            }
          }
          at += 6;
        } else {
          stop("invalid-escape", at + 1);
        }
      } else if (unit < SPACE) {
        stop("control-character", at);
      } else {
        at++;
      }
    }
  };

  /** A run of one or more digits from `at`, and where it ends. */
  const digits = (at: number): number => {
    if (at >= end) {
      stop("unexpected-end", end);
    }
    if (!isDigit(text.charCodeAt(at))) {
      stop("invalid-number", at);
    }
    let next = at + 1;
    while (next < end && isDigit(text.charCodeAt(next))) {
      next++;
    }
    return next;
  };

  /** The end of the number that starts at `index`. */
  const scanNumber = (): number => {
    let at = index;
    if (text.charCodeAt(at) === MINUS) {
      at++;
    }
    if (at < end && text.charCodeAt(at) === ZERO) {
      at++;
    } else {
      at = digits(at);
    }
    if (at < end && text.charCodeAt(at) === DOT) {
      at = digits(at + 1);
    }
    if (at < end && (text.charCodeAt(at) === LOWER_E || text.charCodeAt(at) === UPPER_E)) {
      at++;
      if (at < end && (text.charCodeAt(at) === PLUS || text.charCodeAt(at) === MINUS)) {
        at++;
      }
      at = digits(at);
    }
    // A number can't run straight on into more of one, as in 01 or 1.2.3.
    if (at < end) {
      const next = text.charCodeAt(at);
      if (
        isDigit(next) ||
        next === DOT ||
        next === MINUS ||
        next === PLUS ||
        next === LOWER_E ||
        next === UPPER_E
      ) {
        stop("invalid-number", at);
      }
    }
    return at;
  };

  const scanLiteral = (word: string): number => {
    for (let offset = 0; offset < word.length; offset++) {
      if (index + offset >= end) {
        stop("unexpected-end", end);
      }
      if (text.charCodeAt(index + offset) !== word.charCodeAt(offset)) {
        stop("unexpected-character", index + offset);
      }
    }
    return index + word.length;
  };

  /** A value that isn't a container, from `index`, emitted as written. */
  const scanScalar = (): void => {
    const unit = text.charCodeAt(index);
    let next: number;
    if (unit === QUOTE) {
      next = scanString();
    } else if (unit === MINUS || isDigit(unit)) {
      next = scanNumber();
    } else if (unit === 0x74) {
      next = scanLiteral("true");
    } else if (unit === 0x66) {
      next = scanLiteral("false");
    } else if (unit === 0x6e) {
      next = scanLiteral("null");
    } else {
      stop("unexpected-character", index);
    }
    emit(text.slice(index, next));
    index = next;
  };

  try {
    skipWhiteSpace();
    if (index >= end) {
      stop("empty", end);
    }
    // Each turn reads one value at `index`, after white space, then what
    // follows it: a comma and the next member, or closing brackets.
    for (;;) {
      if (index >= end) {
        stop("unexpected-end", end);
      }
      const unit = text.charCodeAt(index);
      if (unit === OPEN_ARRAY || unit === OPEN_OBJECT) {
        if (stack.length >= maxDepth) {
          return limitFailure(policy, "maxJsonDepth", stack.length + 1, { text, offset: index });
        }
        const isObject = unit === OPEN_OBJECT;
        const close = isObject ? CLOSE_OBJECT : CLOSE_ARRAY;
        index++;
        skipWhiteSpace();
        if (index < end && text.charCodeAt(index) === close) {
          emit(isObject ? "{}" : "[]");
          index++;
        } else {
          stack.push(isObject);
          emit(isObject ? "{" : "[");
          newline(stack.length);
          if (isObject) {
            readKey();
          }
          continue;
        }
      } else {
        scanScalar();
      }
      // After a value: commas and closing brackets, until the next value.
      if (afterValue()) {
        break;
      }
    }
  } catch (caught) {
    if (caught instanceof Stop) {
      return failAt("INVALID_JSON", caught.problem.reason, text, caught.problem.offset);
    }
    throw caught;
  }
  if (length > maxLength) {
    return limitFailure(policy, "maxOutputLength", length);
  }
  return success(parts.join(""));

  /** A key and its colon, in an object, from white space before the key. */
  function readKey(): void {
    if (index >= end) {
      stop("unexpected-end", end);
    }
    if (text.charCodeAt(index) !== QUOTE) {
      stop("unexpected-character", index);
    }
    const next = scanString();
    emit(text.slice(index, next));
    index = next;
    skipWhiteSpace();
    if (index >= end) {
      stop("unexpected-end", end);
    }
    if (text.charCodeAt(index) !== COLON) {
      stop("unexpected-character", index);
    }
    emit(colon);
    index++;
    skipWhiteSpace();
  }

  /**
   * Reads what follows a value: closing brackets and then a comma, leaving
   * `index` at the next value. Returns true at the end of the text, after
   * the top-level value.
   */
  function afterValue(): boolean {
    for (;;) {
      skipWhiteSpace();
      if (stack.length === 0) {
        if (index < end) {
          stop("trailing-content", index);
        }
        return true;
      }
      if (index >= end) {
        stop("unexpected-end", end);
      }
      const isObject = stack[stack.length - 1] as boolean;
      const unit = text.charCodeAt(index);
      if (unit === (isObject ? CLOSE_OBJECT : CLOSE_ARRAY)) {
        stack.pop();
        newline(stack.length);
        emit(isObject ? "}" : "]");
        index++;
        continue;
      }
      if (unit !== COMMA) {
        stop("unexpected-character", index);
      }
      emit(",");
      newline(stack.length);
      index++;
      skipWhiteSpace();
      if (index < end && text.charCodeAt(index) === (isObject ? CLOSE_OBJECT : CLOSE_ARRAY)) {
        stop("trailing-comma", index);
      }
      if (isObject) {
        readKey();
      }
      return false;
    }
  }
}
