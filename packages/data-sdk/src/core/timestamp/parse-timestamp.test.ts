import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type ParsedTimestamp, parseTimestamp } from "./parse-timestamp.js";

function parsed(text: string, options?: Parameters<typeof parseTimestamp>[1]): ParsedTimestamp {
  const result = parseTimestamp(text, options);
  if (!result.ok) {
    throw result.error;
  }
  return result.value;
}

function reason(text: string, options?: Parameters<typeof parseTimestamp>[1]): unknown {
  const result = parseTimestamp(text, options);
  return result.ok ? "ok" : result.error.details?.["reason"];
}

/** 0000-01-01T00:00:00Z and 9999-12-31T23:59:59.999Z in milliseconds, as Date counts them. */
const FIRST_MS = Date.parse("0000-01-01T00:00:00.000Z");
const LAST_MS = Date.parse("9999-12-31T23:59:59.999Z");

describe("parseTimestamp", () => {
  it("gives every form of an instant", () => {
    expect(parsed("1700000000123")).toEqual({
      readAs: "milliseconds",
      seconds: "1700000000.123",
      milliseconds: "1700000000123",
      microseconds: "1700000000123000",
      nanoseconds: "1700000000123000000",
      iso: "2023-11-14T22:13:20.123Z",
    });
    expect(parsed("-1.5")).toEqual({
      readAs: "seconds",
      seconds: "-1.5",
      milliseconds: "-1500",
      microseconds: "-1500000",
      nanoseconds: "-1500000000",
      iso: "1969-12-31T23:59:58.500Z",
    });
    expect(parsed("0").iso).toBe("1970-01-01T00:00:00Z");
  });

  it("tells the unit from the number of digits, or takes the caller's", () => {
    expect(parsed("99999999999").readAs).toBe("seconds");
    expect(parsed("100000000000").readAs).toBe("milliseconds");
    expect(parsed("99999999999999").readAs).toBe("milliseconds");
    expect(parsed("100000000000000").readAs).toBe("microseconds");
    expect(parsed("99999999999999999").readAs).toBe("microseconds");
    expect(parsed("100000000000000000").readAs).toBe("nanoseconds");
    expect(parsed("-62167219200").readAs).toBe("seconds");
    expect(parsed("-100000000000").readAs).toBe("milliseconds");
    expect(parsed("00000000000100").readAs).toBe("seconds");
    expect(parsed("1700000000123456").readAs).toBe("microseconds");
    expect(parsed("1700000000123456789").iso).toBe("2023-11-14T22:13:20.123456789Z");
    expect(parsed("1700000000123456789").readAs).toBe("nanoseconds");
    expect(parsed("86400000", { unit: "milliseconds" }).iso).toBe("1970-01-02T00:00:00Z");
    expect(parsed("86400000").iso).toBe("1972-09-27T00:00:00Z");
  });

  it("reads ISO 8601 date-times in UTC, with any offset", () => {
    expect(parsed("2023-11-14T23:13:20+01:00").seconds).toBe("1700000000");
    expect(parsed("2023-11-14 22:13:20z").seconds).toBe("1700000000");
    expect(parsed("2023-11-14t17:43:20-0430").seconds).toBe("1700000000");
    expect(parsed("2023-11-15T00:13:20,5+02").seconds).toBe("1700000000.5");
    expect(parsed("2023-11-14T22:13Z").seconds).toBe("1699999980");
    expect(parsed("2024-02-29").iso).toBe("2024-02-29T00:00:00Z");
    expect(parsed("  2023-11-14T22:13:20.000000001Z \n")).toMatchObject({
      readAs: "iso-8601",
      nanoseconds: "1700000000000000001",
      iso: "2023-11-14T22:13:20.000000001Z",
    });
  });

  it("accepts exactly the years 0000 to 9999", () => {
    expect(parsed("0000-01-01T00:00:00Z").seconds).toBe("-62167219200");
    expect(parsed("9999-12-31T23:59:59.999999999Z").nanoseconds).toBe("253402300799999999999");
    expect(parsed("-62167219200", { unit: "seconds" }).iso).toBe("0000-01-01T00:00:00Z");
    expect(reason("-62167219200.000000001", { unit: "seconds" })).toBe("out-of-range");
    expect(reason("0000-01-01T00:00:00+00:01")).toBe("out-of-range");
    expect(reason("9999-12-31T23:59:59-00:01")).toBe("out-of-range");
    expect(reason("253402300800")).toBe("ok");
    expect(reason("253402300800", { unit: "seconds" })).toBe("out-of-range");
    expect(reason(`1${"0".repeat(40)}`)).toBe("out-of-range");
  });

  it("says why a text isn't a timestamp", () => {
    expect(reason("")).toBe("empty");
    expect(reason(" \t")).toBe("empty");
    expect(reason("1.")).toBe("invalid-number");
    expect(reason(".5")).toBe("invalid-number");
    expect(reason("+")).toBe("invalid-number");
    expect(reason("1.2.3")).toBe("invalid-number");
    expect(reason("2023-11-14", { unit: "seconds" })).toBe("invalid-number");
    expect(reason("1.0000000001")).toBe("too-precise");
    expect(reason("1.0000000000")).toBe("ok");
    expect(reason("1.5", { unit: "nanoseconds" })).toBe("too-precise");
    expect(reason("2023-11-14T22:13:20.1234567891Z")).toBe("too-precise");
    expect(reason("2023-11-14T22:13:20")).toBe("missing-offset");
    expect(reason("2023-02-29")).toBe("invalid-date-time");
    expect(reason("2023-11-14T24:00:00Z")).toBe("invalid-date-time");
    expect(reason("2016-12-31T23:59:60Z")).toBe("invalid-date-time");
    expect(reason("2023-11-14T22:13:20+1")).toBe("invalid-date-time");
    expect(reason("2023-11-14Z")).toBe("invalid-date-time");
    expect(reason("+002023-11-14T00:00Z")).toBe("invalid-date-time");
    expect(reason("1e9")).toBe("invalid-date-time");
    expect(reason("now")).toBe("invalid-date-time");
    expect(reason(`2023-11-14T22:13:20.${"0".repeat(60)}Z`)).toBe("invalid-date-time");
  });

  it("agrees with Date for any millisecond it can represent in range", () => {
    fc.assert(
      fc.property(fc.integer({ min: FIRST_MS, max: LAST_MS }), (milliseconds) => {
        const fromNumber = parsed(String(milliseconds), { unit: "milliseconds" });
        const iso = new Date(milliseconds).toISOString();
        expect(fromNumber.milliseconds).toBe(String(milliseconds));
        expect(Date.parse(fromNumber.iso)).toBe(milliseconds);
        expect(parsed(iso).milliseconds).toBe(String(milliseconds));
      }),
      { numRuns: 2000 },
    );
  });

  it("throws for an unknown unit", () => {
    expect(() => parseTimestamp("1", { unit: "days" as never })).toThrow(RangeError);
    expect(() => parseTimestamp("1", { unit: ["seconds"] as never })).toThrow(TypeError);
    expect(() => parseTimestamp("1", { unit: null as never })).toThrow(TypeError);
    expect(() => parseTimestamp("1", { unit: "toString" as never })).toThrow(RangeError);
  });
});
