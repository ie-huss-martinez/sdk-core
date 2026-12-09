import type { TimestampReason } from "../errors/data-error.js";
import { type DataResult, fail, success } from "../result.js";
import { isAsciiWhiteSpace, isDigit } from "../text/ascii.js";

/**
 * A unit of a Unix timestamp: time since 1970-01-01T00:00:00Z, without leap
 * seconds.
 *
 * @public
 */
export type TimestampUnit = "seconds" | "milliseconds" | "microseconds" | "nanoseconds";

/**
 * Options for {@link parseTimestamp}.
 *
 * @public
 */
export interface ParseTimestampOptions {
  /**
   * How to read a number. `"auto"`, the default, tells the unit from the
   * number's size, and reads any other text as ISO 8601. A unit reads the
   * text as a number in that unit, and nothing else.
   */
  readonly unit?: "auto" | TimestampUnit;
}

/**
 * One instant, in every form {@link parseTimestamp} gives. The Unix forms
 * are exact decimal strings, because nanoseconds since 1970 pass
 * `Number.MAX_SAFE_INTEGER`: whole numbers have no point, and others have
 * only the digits they need, such as `"1700000000.5"`. Pass one to
 * `Number()` or `BigInt()` as the host needs.
 *
 * @public
 */
export interface ParsedTimestamp {
  /** How the text was read: as a number in a unit, or as an ISO 8601 date-time. */
  readonly readAs: TimestampUnit | "iso-8601";
  /** Seconds since 1970-01-01T00:00:00Z. */
  readonly seconds: string;
  /** Milliseconds since 1970-01-01T00:00:00Z, as `Date` counts them. */
  readonly milliseconds: string;
  /** Microseconds since 1970-01-01T00:00:00Z. */
  readonly microseconds: string;
  /** Nanoseconds since 1970-01-01T00:00:00Z, always a whole number. */
  readonly nanoseconds: string;
  /**
   * The instant in UTC, in ISO 8601's extended form, such as
   * `"2023-11-14T22:13:20Z"`, with a fraction of a second, in groups of
   * three digits, only when it has one: `"…20.500Z"`, `"…20.000001Z"`.
   */
  readonly iso: string;
}

const EXPONENTS: Readonly<Record<TimestampUnit, number>> = {
  seconds: 9,
  milliseconds: 6,
  microseconds: 3,
  nanoseconds: 0,
};

/** 0000-01-01T00:00:00Z and 9999-12-31T23:59:59.999999999Z, in nanoseconds. */
const MIN = -62_167_219_200n * 1_000_000_000n;
const MAX = 253_402_300_799n * 1_000_000_000n + 999_999_999n;
const BILLION = 1_000_000_000n;

/** No ISO 8601 text longer than this, trimmed, is one this package reads. */
const MAX_LENGTH = 64;

/** A string of digits without its leading zeros. Linear, unlike a regular expression. */
function trimLeadingZeros(digits: string): string {
  let start = 0;
  while (start < digits.length && digits.charCodeAt(start) === 0x30) start++;
  return digits.slice(start);
}

/** A string of digits without its trailing zeros. */
function trimTrailingZeros(digits: string): string {
  let end = digits.length;
  while (end > 0 && digits.charCodeAt(end - 1) === 0x30) end--;
  return digits.slice(0, end);
}

const invalid = (reason: TimestampReason) =>
  fail("INVALID_TIMESTAMP", `Not a timestamp: ${reason}.`, { reason });

/**
 * Reads a Unix timestamp, in seconds, milliseconds, microseconds or
 * nanoseconds, or an ISO 8601 date-time, and gives the instant in all of
 * those forms. The result never depends on the machine's time zone, locale
 * or clock.
 *
 * ASCII white space at either end is ignored (no other, such as U+00A0).
 * Then:
 *
 * - **A number** is a text that, after an optional `+` or `-`, has only
 *   digits and a decimal point, such as `1700000000` or `-1.5`; exponents
 *   and digit separators aren't read. With `unit: "auto"`, its unit is told
 *   from the number of digits before the point, leading zeros aside: up to
 *   11 is seconds, 12 to 14 milliseconds, 15 to 17 microseconds, and 18 or
 *   more nanoseconds. So a timestamp of any instant from
 *   1973-03-03T09:46:40Z up to, but not including, 5138-11-16T09:46:40Z, or from
 *   1966-10-31T14:13:20Z back to year 0, is read in its own unit; outside
 *   that, a time in milliseconds before 1973-03-03, say, reads as seconds:
 *   pass `unit` when the unit is known. Digits finer than a nanosecond must
 *   be zeros.
 * - **Anything else** is read as an ISO 8601 date-time in extended form:
 *   `YYYY-MM-DD`, then `T` (or `t` or a space), `hh:mm`, optionally `:ss`
 *   and a fraction after `.` or `,` whose digits past the ninth (finer than
 *   a nanosecond) are zeros, and then `Z` or an
 *   offset from UTC, `±hh:mm`, `±hhmm` or `±hh`. A date alone means
 *   midnight UTC. A date and time without `Z` or an offset is refused with
 *   `missing-offset`, rather than read in the machine's time zone as
 *   `Date.parse` would. Leap seconds (`:60`), `24:00`, week and ordinal
 *   dates and years beyond four digits aren't read.
 *
 * Instants from 0000-01-01T00:00:00Z to 9999-12-31T23:59:59.999999999Z are
 * accepted, in any form; anything outside is `out-of-range`. Failures are
 * `INVALID_TIMESTAMP`, with a `details.reason` ({@link TimestampReason}).
 * Linear in the text's length, and bounded: an ISO 8601 text longer than 64
 * characters, trimmed, is refused without being read, and a number's
 * digits are counted before any arithmetic.
 *
 * @example
 * ```ts
 * parseTimestamp("1700000000123");
 * // { ok: true, value: { readAs: "milliseconds", seconds: "1700000000.123",
 * //   milliseconds: "1700000000123", microseconds: "1700000000123000",
 * //   nanoseconds: "1700000000123000000", iso: "2023-11-14T22:13:20.123Z" } }
 *
 * parseTimestamp("2023-11-14T23:13:20+01:00").ok; // true: the same instant, to the second
 * ```
 *
 * @param text - A Unix timestamp or an ISO 8601 date-time.
 * @param options - The unit, when it mustn't be guessed.
 * @returns The instant in each form, or why the text isn't one.
 * @throws `TypeError` for a `unit` that isn't a string, and `RangeError` for
 * an unknown one.
 * @public
 */
export function parseTimestamp(
  text: string,
  options: ParseTimestampOptions = {},
): DataResult<ParsedTimestamp, "INVALID_TIMESTAMP"> {
  const unit = options.unit ?? "auto";
  if (typeof unit !== "string") {
    throw new TypeError(`unit must be a string, not ${typeof unit}.`);
  }
  if (unit !== "auto" && !Object.hasOwn(EXPONENTS, unit)) {
    throw new RangeError(`Unknown unit ${JSON.stringify(unit)}.`);
  }
  let start = 0;
  let end = text.length;
  while (start < end && isAsciiWhiteSpace(text.charCodeAt(start))) start++;
  while (end > start && isAsciiWhiteSpace(text.charCodeAt(end - 1))) end--;
  if (start === end) {
    return invalid("empty");
  }
  if (unit !== "auto" || looksNumeric(text, start, end)) {
    return fromNumber(text.slice(start, end), unit === "auto" ? undefined : unit);
  }
  if (end - start > MAX_LENGTH) {
    return invalid("invalid-date-time");
  }
  return fromIso(text.slice(start, end));
}

/** Whether a string is one or more ASCII digits. */
function allDigits(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    if (!isDigit(value.charCodeAt(index))) {
      return false;
    }
  }
  return value.length > 0;
}

/** Whether a text is, after an optional sign, only digits and decimal points. */
function looksNumeric(text: string, start: number, end: number): boolean {
  let index = start;
  const first = text.charCodeAt(index);
  if (first === 0x2b || first === 0x2d) {
    index++;
  }
  for (; index < end; index++) {
    const unit = text.charCodeAt(index);
    if (!isDigit(unit) && unit !== 0x2e) {
      return false;
    }
  }
  return true;
}

function fromNumber(
  text: string,
  forced: TimestampUnit | undefined,
): DataResult<ParsedTimestamp, "INVALID_TIMESTAMP"> {
  let index = 0;
  let negative = false;
  if (text.charCodeAt(0) === 0x2b || text.charCodeAt(0) === 0x2d) {
    negative = text.charCodeAt(0) === 0x2d;
    index = 1;
  }
  const point = text.indexOf(".", index);
  const whole = text.slice(index, point < 0 ? text.length : point);
  const fraction = point < 0 ? "" : text.slice(point + 1);
  if (!allDigits(whole) || (point >= 0 && !allDigits(fraction))) {
    return invalid("invalid-number");
  }
  const digits = trimLeadingZeros(whole);
  const unit: TimestampUnit =
    forced ??
    (digits.length <= 11
      ? "seconds"
      : digits.length <= 14
        ? "milliseconds"
        : digits.length <= 17
          ? "microseconds"
          : "nanoseconds");
  const exponent = EXPONENTS[unit];
  const significant = trimTrailingZeros(fraction);
  if (significant.length > exponent) {
    return invalid("too-precise");
  }
  // Within range, nanoseconds have at most 21 digits.
  if (digits.length + exponent > 21) {
    return invalid("out-of-range");
  }
  const magnitude = BigInt(`${digits || "0"}${significant.padEnd(exponent, "0")}`);
  return fromNanoseconds(negative ? -magnitude : magnitude, unit);
}

/** The instant at a count of nanoseconds since 1970, in every form, if it's in range. */
export function fromNanoseconds(
  nanoseconds: bigint,
  readAs: ParsedTimestamp["readAs"],
): DataResult<ParsedTimestamp, "INVALID_TIMESTAMP"> {
  if (nanoseconds < MIN || nanoseconds > MAX) {
    return invalid("out-of-range");
  }
  return success({
    readAs,
    seconds: decimal(nanoseconds, 9),
    milliseconds: decimal(nanoseconds, 6),
    microseconds: decimal(nanoseconds, 3),
    nanoseconds: nanoseconds.toString(),
    iso: isoString(nanoseconds),
  });
}

/** Nanoseconds as an exact decimal in a unit of 10^exponent nanoseconds. */
function decimal(nanoseconds: bigint, exponent: number): string {
  const sign = nanoseconds < 0n ? "-" : "";
  const magnitude = (nanoseconds < 0n ? -nanoseconds : nanoseconds)
    .toString()
    .padStart(exponent + 1, "0");
  const whole = magnitude.slice(0, magnitude.length - exponent);
  const fraction = trimTrailingZeros(magnitude.slice(magnitude.length - exponent));
  return `${sign}${whole}${fraction === "" ? "" : `.${fraction}`}`;
}

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

/** The instant in UTC, in ISO 8601's extended form. */
function isoString(nanoseconds: bigint): string {
  // Floor division, so instants before 1970 count back from the second after.
  let seconds = nanoseconds / BILLION;
  let rest = nanoseconds % BILLION;
  if (rest < 0n) {
    seconds -= 1n;
    rest += BILLION;
  }
  const total = Number(seconds);
  const days = Math.floor(total / 86_400);
  const ofDay = total - days * 86_400;
  const { year, month, day } = civilFromDays(days);
  const fraction = pad(Number(rest), 9);
  const shown =
    rest === 0n
      ? ""
      : fraction.endsWith("000000")
        ? `.${fraction.slice(0, 3)}`
        : fraction.endsWith("000")
          ? `.${fraction.slice(0, 6)}`
          : `.${fraction}`;
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}T${pad(Math.floor(ofDay / 3600), 2)}:${pad(
    Math.floor(ofDay / 60) % 60,
    2,
  )}:${pad(ofDay % 60, 2)}${shown}Z`;
}

/**
 * Days since 1970-01-01 of a date in the proleptic Gregorian calendar, by
 * Howard Hinnant's `days_from_civil`.
 */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

/** The date of a count of days since 1970-01-01, by Howard Hinnant's `civil_from_days`. */
function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const dayOfEra = z - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36_524) -
      Math.floor(dayOfEra / 146_096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shifted = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1;
  const month = shifted < 10 ? shifted + 3 : shifted - 9;
  return { year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** A cursor over a short ISO 8601 text. */
class Reader {
  index = 0;
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }

  get done(): boolean {
    return this.index >= this.text.length;
  }

  peek(): number {
    return this.text.charCodeAt(this.index);
  }

  /** Reads exactly `count` digits, or returns -1 and reads nothing. */
  digits(count: number): number {
    let value = 0;
    for (let offset = 0; offset < count; offset++) {
      const unit = this.text.charCodeAt(this.index + offset);
      if (!isDigit(unit)) {
        return -1;
      }
      value = value * 10 + (unit - 0x30);
    }
    this.index += count;
    return value;
  }

  /** Reads `unit` if it's next. */
  accept(...units: number[]): boolean {
    if (!this.done && units.includes(this.peek())) {
      this.index++;
      return true;
    }
    return false;
  }
}

function fromIso(text: string): DataResult<ParsedTimestamp, "INVALID_TIMESTAMP"> {
  const read = new Reader(text);
  const year = read.digits(4);
  if (year < 0 || !read.accept(0x2d)) return invalid("invalid-date-time");
  const month = read.digits(2);
  if (month < 1 || month > 12 || !read.accept(0x2d)) return invalid("invalid-date-time");
  const day = read.digits(2);
  if (day < 1 || day > daysInMonth(year, month)) return invalid("invalid-date-time");
  const days = daysFromCivil(year, month, day);
  if (read.done) {
    return fromNanoseconds(BigInt(days) * 86_400n * BILLION, "iso-8601");
  }
  // T, t or a space.
  if (!read.accept(0x54, 0x74, 0x20)) return invalid("invalid-date-time");
  const hour = read.digits(2);
  if (hour < 0 || hour > 23 || !read.accept(0x3a)) return invalid("invalid-date-time");
  const minute = read.digits(2);
  if (minute < 0 || minute > 59) return invalid("invalid-date-time");
  let second = 0;
  let fraction = "";
  if (read.accept(0x3a)) {
    second = read.digits(2);
    if (second < 0 || second > 59) return invalid("invalid-date-time");
    if (read.accept(0x2e, 0x2c)) {
      const from = read.index;
      while (!read.done && isDigit(read.peek())) read.index++;
      fraction = text.slice(from, read.index);
      if (fraction.length === 0) return invalid("invalid-date-time");
    }
  }
  if (read.done) {
    return invalid("missing-offset");
  }
  let offsetMinutes = 0;
  if (!read.accept(0x5a, 0x7a)) {
    const sign = read.peek();
    if (!read.accept(0x2b, 0x2d)) return invalid("invalid-date-time");
    const hours = read.digits(2);
    if (hours < 0 || hours > 23) return invalid("invalid-date-time");
    let minutes = 0;
    if (!read.done) {
      read.accept(0x3a);
      minutes = read.digits(2);
      if (minutes < 0 || minutes > 59) return invalid("invalid-date-time");
    }
    offsetMinutes = (sign === 0x2d ? -1 : 1) * (hours * 60 + minutes);
  }
  if (!read.done) {
    return invalid("invalid-date-time");
  }
  const significant = trimTrailingZeros(fraction);
  if (significant.length > 9) {
    return invalid("too-precise");
  }
  const seconds = days * 86_400 + hour * 3600 + minute * 60 + second - offsetMinutes * 60;
  return fromNanoseconds(
    BigInt(seconds) * BILLION + BigInt(significant.padEnd(9, "0")),
    "iso-8601",
  );
}
