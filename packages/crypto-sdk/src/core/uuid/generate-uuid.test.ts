import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { byteSource, listClock, seededSource } from "../../../test/sources.js";
import { generateUuid, generateUuids, MAX_UUID_COUNT } from "./generate-uuid.js";

/**
 * The exact layouts are in the conformance vectors, with RFC 9562's
 * examples. These check the properties that must hold for every random
 * source and clock, and the options' bounds.
 */

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A UUID's 48-bit timestamp, in milliseconds. */
const timestampOf = (uuid: string): number =>
  Number.parseInt(uuid.slice(0, 13).replace("-", ""), 16);

describe("generateUuid and generateUuids", () => {
  it("makes version 4 UUIDs from the platform by default, all different", () => {
    const uuids = generateUuids(1000);
    expect(uuids.every((uuid) => V4.test(uuid))).toBe(true);
    expect(new Set(uuids).size).toBe(1000);
    expect(generateUuid()).toMatch(V4);
  });

  it("makes version 7 UUIDs with the current time by default", () => {
    const before = Date.now();
    const uuid = generateUuid({ version: 7 });
    expect(uuid).toMatch(V7);
    expect(timestampOf(uuid)).toBeGreaterThanOrEqual(before);
    expect(timestampOf(uuid)).toBeLessThanOrEqual(Date.now());
  });

  it("gives exactly the same UUIDs for the same seed and clock", () => {
    const make = () =>
      generateUuids(50, { version: 7, random: seededSource(7), clock: { now: () => 1e12 } });
    expect(make()).toEqual(make());
    expect(generateUuids(5, { random: seededSource(1) })).toEqual(
      generateUuids(5, { random: seededSource(1) }),
    );
  });

  it("never reads the clock for version 4", () => {
    const clock = listClock([]);
    expect(generateUuids(3, { version: 4, random: seededSource(2), clock })).toHaveLength(3);
  });

  it("makes version 7 UUIDs of one call strictly increasing, whatever the clock does", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 }),
        fc.array(fc.integer({ min: 0, max: 2 ** 40 }), { minLength: 1, maxLength: 200 }),
        (seed, times) => {
          const uuids = generateUuids(times.length, {
            version: 7,
            random: seededSource(seed),
            clock: listClock(times),
          });
          for (const [index, uuid] of uuids.entries()) {
            expect(uuid).toMatch(V7);
            if (index > 0) {
              expect(uuid > (uuids[index - 1] as string)).toBe(true);
            }
          }
        },
      ),
    );
  });

  it("keeps the timestamp no earlier than the clock, and ahead of it only after an overflow", () => {
    const uuids = generateUuids(4, {
      version: 7,
      random: byteSource(`${"ff".repeat(10)}00000000${"00".repeat(10)}${"00000000".repeat(2)}`),
      clock: listClock([5, 5, 3, 6]),
    });
    expect(uuids.map(timestampOf)).toEqual([5, 6, 6, 6]);
  });

  it("makes a version 7 UUID in each millisecond sort after those of the one before", () => {
    const uuids = generateUuids(3, {
      version: 7,
      random: byteSource(`${"ff".repeat(10)}${"00".repeat(20)}`),
      clock: listClock([1, 2, 3]),
    });
    expect([...uuids].sort()).toEqual(uuids);
  });

  it.each([0, -1, 1.5, Number.NaN, MAX_UUID_COUNT + 1, Number.POSITIVE_INFINITY, "2"])(
    "refuses a count of %j",
    (count) => {
      expect(() => generateUuids(count as number, { random: seededSource(0) })).toThrow(RangeError);
    },
  );

  it("makes up to MAX_UUID_COUNT at once", () => {
    expect(generateUuids(MAX_UUID_COUNT, { random: seededSource(0) })).toHaveLength(MAX_UUID_COUNT);
  });

  it.each([1, 3, 5, 6, 8, "4"])("refuses version %j", (version) => {
    expect(() => generateUuid({ version: version as 4, random: seededSource(0) })).toThrow(
      RangeError,
    );
  });

  it.each([
    ["-1", -1],
    ["2^48", 2 ** 48],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["null", null],
    ["undefined", undefined],
    ["false", false],
    ["true", true],
    ["empty string", ""],
    ["numeric string", "1000"],
    ["empty array", []],
    ["BigInt", 1000n],
  ])("refuses a clock that reads %s", (_, time) => {
    expect(() =>
      generateUuid({
        version: 7,
        random: seededSource(0),
        clock: { now: () => time as unknown as number },
      }),
    ).toThrow(RangeError);
  });

  it.each([null, 42, "7", []])("refuses non-object options %j with a TypeError", (options) => {
    expect(() => generateUuid(options as never)).toThrow(TypeError);
  });

  it("refuses a clock that isn't one", () => {
    expect(() => generateUuid({ version: 7, random: seededSource(0), clock: {} as never })).toThrow(
      TypeError,
    );
  });

  it("refuses to move the timestamp past 2^48 - 1", () => {
    expect(() =>
      generateUuids(2, {
        version: 7,
        random: byteSource(`${"ff".repeat(10)}00000000`),
        clock: { now: () => 2 ** 48 - 1 },
      }),
    ).toThrow(RangeError);
  });
});
