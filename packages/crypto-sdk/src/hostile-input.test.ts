import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seededSource } from "../test/sources.js";
import {
  compareDigest,
  computeDigest,
  generatePassword,
  generateUuids,
  isCryptoError,
  MAX_PASSWORD_LENGTH,
  MAX_UUID_COUNT,
} from "./index.js";

/**
 * Every input is hostile (sdk-core ADR 0012): no value makes a function
 * hang, and none makes it fail but with a TypeError or RangeError for a
 * misused option, or the family's error. Time is linear in the input, which
 * these tests check on inputs that would expose a quadratic path, with the
 * test's own clock (ADR 0057).
 */

function elapsed(run: () => unknown): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

async function failure(run: () => unknown): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  return undefined;
}

const expectedFailure = (error: unknown): boolean =>
  error === undefined ||
  error instanceof TypeError ||
  error instanceof RangeError ||
  isCryptoError(error);

describe("any value", () => {
  it("never makes computeDigest fail but as documented", async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), fc.anything(), async (input, options) => {
        expect(
          expectedFailure(await failure(() => computeDigest(input as never, options as never))),
        ).toBe(true);
      }),
    );
  });

  it("never makes compareDigest fail but as documented", async () => {
    const valid = await computeDigest("abc");
    await fc.assert(
      fc.asyncProperty(fc.anything(), fc.anything(), async (digest, expected) => {
        expect(
          expectedFailure(await failure(() => compareDigest(digest as never, expected as never))),
        ).toBe(true);
        expect(expectedFailure(await failure(() => compareDigest(valid, expected as never)))).toBe(
          true,
        );
      }),
    );
  });

  it("never makes the generators fail but as documented, or loop", async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), fc.anything(), async (count, options) => {
        const random = { random: seededSource(1) };
        const withSource =
          typeof options === "object" && options !== null && !Array.isArray(options)
            ? { ...options, ...random }
            : options;
        expect(expectedFailure(await failure(() => generatePassword(withSource as never)))).toBe(
          true,
        );
        expect(
          expectedFailure(await failure(() => generateUuids(count as never, withSource as never))),
        ).toBe(true);
      }),
    );
  });

  it("reads no option or input through a getter or a conversion it didn't ask for", async () => {
    const trap = {
      toString() {
        throw new Error("converted");
      },
      valueOf() {
        throw new Error("converted");
      },
    };
    const valid = await computeDigest("abc");
    expect(() => compareDigest(valid, trap as never)).toThrow(TypeError);
    expect(() => generatePassword({ length: trap as never, random: seededSource(0) })).toThrow(
      RangeError,
    );
    expect(() => generateUuids(trap as never, { random: seededSource(0) })).toThrow(RangeError);
    expect(() =>
      generateUuids(1, {
        version: 7,
        random: seededSource(0),
        clock: { now: () => trap as never },
      }),
    ).toThrow(RangeError);
    expect(() =>
      generatePassword({ characterSets: [trap] as never, random: seededSource(0) }),
    ).toThrow(RangeError);
    await expect(computeDigest("a", { algorithm: trap as never })).rejects.toThrow(RangeError);
  });
});

describe("large and pathological input", () => {
  it("hashes 300,000 characters of lone surrogates, astral characters and ASCII in linear time", async () => {
    const units = ["\ud800", "\udfff", "🚀", "a", "é", "€"];
    const text = Array.from({ length: 300_000 }, (_, index) => units[index % units.length]).join(
      "",
    );
    const start = performance.now();
    const { hex } = await computeDigest(text);
    expect(performance.now() - start).toBeLessThan(2000);
    expect(hex).toBe(createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex"));
  });

  it("compares against a megabyte of white space and digits in linear time", async () => {
    const digest = await computeDigest("abc");
    const noise = " 0".repeat(500_000);
    expect(elapsed(() => compareDigest(digest, noise))).toBeLessThan(2000);
    expect(compareDigest(digest, `${noise}x`).encoding).toBe("unreadable");
    expect(compareDigest(digest, "=".repeat(1_000_000)).encoding).toBe("unreadable");
  });

  it("makes the longest password and the most UUIDs quickly", () => {
    expect(
      elapsed(() => generatePassword({ length: MAX_PASSWORD_LENGTH, random: seededSource(3) })),
    ).toBeLessThan(1000);
    expect(
      elapsed(() => generateUuids(MAX_UUID_COUNT, { version: 7, random: seededSource(3) })),
    ).toBeLessThan(2000);
  });
});
