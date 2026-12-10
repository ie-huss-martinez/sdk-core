import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seededSource } from "../../../test/sources.js";
import {
  type GeneratePasswordOptions,
  generatePassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  type PasswordCharacterSet,
} from "./generate-password.js";

/**
 * The exact mapping from random bytes to characters is in the conformance
 * vectors. These check determinism, the distribution under a seeded source,
 * the entropy against an independent count, and the options' bounds.
 */

const SETS: Record<PasswordCharacterSet, string> = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~",
};
const ALL = Object.keys(SETS) as PasswordCharacterSet[];
const LOOK_ALIKES = [..."Il1|O0o`'"];

const anySets = fc
  .subarray(ALL, { minLength: 1 })
  .chain((sets) => fc.shuffledSubarray(sets, { minLength: sets.length }));

/**
 * The number of passwords of `length` characters from these groups that hold
 * each group, counted exactly with BigInt by going through the positions one
 * at a time and tracking which groups have been seen: a different method from
 * the inclusion and exclusion the package uses.
 */
function countHoldingEach(length: number, sizes: readonly number[]): bigint {
  const full = (1 << sizes.length) - 1;
  let ways = new Array<bigint>(full + 1).fill(0n);
  ways[0] = 1n;
  for (let position = 0; position < length; position++) {
    const next = new Array<bigint>(full + 1).fill(0n);
    for (let seen = 0; seen <= full; seen++) {
      for (const [index, size] of sizes.entries()) {
        const to = seen | (1 << index);
        next[to] = (next[to] as bigint) + (ways[seen] as bigint) * BigInt(size);
      }
    }
    ways = next;
  }
  return ways[full] as bigint;
}

function log2Big(value: bigint): number {
  const digits = value.toString(2).length;
  const shift = Math.max(0, digits - 60);
  return Math.log2(Number(value >> BigInt(shift))) + shift;
}

describe("generatePassword", () => {
  it("makes a 20-character password of all four sets by default, from the platform", () => {
    const { password, entropyBits } = generatePassword();
    expect(password).toHaveLength(20);
    for (const set of Object.values(SETS)) {
      expect([...password].some((character) => set.includes(character))).toBe(true);
    }
    expect(entropyBits).toBeCloseTo(130.925867, 5);
  });

  it("gives exactly the same password for the same seed", () => {
    const options = { length: 32, random: seededSource(42) };
    expect(generatePassword(options)).toEqual(
      generatePassword({ ...options, random: seededSource(42) }),
    );
    expect(generatePassword(options).password).not.toBe(generatePassword(options).password);
  });

  it("uses only the chosen sets, holds each when asked, and leaves look-alikes out when asked", () => {
    fc.assert(
      fc.property(
        anySets,
        fc.integer({ min: MIN_PASSWORD_LENGTH, max: 64 }),
        fc.boolean(),
        fc.boolean(),
        fc.integer(),
        (sets, length, avoidLookAlikes, requireEachSet, seed) => {
          const { password } = generatePassword({
            length,
            characterSets: sets,
            avoidLookAlikes,
            requireEachSet,
            random: seededSource(seed),
          });
          expect(password).toHaveLength(length);
          const allowed = sets.map((set) => SETS[set]).join("");
          for (const character of password) {
            expect(allowed).toContain(character);
            if (avoidLookAlikes) {
              expect(LOOK_ALIKES).not.toContain(character);
            }
          }
          if (requireEachSet) {
            for (const set of sets) {
              expect([...password].some((character) => SETS[set].includes(character))).toBe(true);
            }
          }
        },
      ),
    );
  });

  it("reports the entropy that an independent count of the possible passwords gives", () => {
    for (const avoidLookAlikes of [false, true]) {
      for (const sets of [
        ["digits"],
        ["lowercase", "digits"],
        ALL,
        ["symbols", "uppercase"],
      ] as const) {
        for (const length of [4, 5, 8, 20, 64, 300, MAX_PASSWORD_LENGTH]) {
          const sizes = sets.map(
            (set) =>
              [...SETS[set]].filter((c) => !(avoidLookAlikes && LOOK_ALIKES.includes(c))).length,
          );
          const options = {
            length,
            characterSets: sets,
            avoidLookAlikes,
            random: seededSource(length),
          };
          expect(generatePassword(options).entropyBits).toBeCloseTo(
            log2Big(countHoldingEach(length, sizes)),
            8,
          );
          const total = sizes.reduce((sum, size) => sum + size, 0);
          expect(generatePassword({ ...options, requireEachSet: false }).entropyBits).toBeCloseTo(
            length * Math.log2(total),
            8,
          );
        }
      }
    }
  });

  it("picks every character equally often, by a chi-squared test under a seeded source", () => {
    // 85 characters, 100,000 draws with no set required: the statistic has
    // 84 degrees of freedom, so it's below 130 with a probability above
    // 99.9% for an unbiased generator. A modulo bias of 256 % 94 would push
    // it far past that.
    for (const avoidLookAlikes of [false, true]) {
      const counts = new Map<string, number>();
      const random = seededSource(2026);
      for (let index = 0; index < 1000; index++) {
        const { password } = generatePassword({
          length: 100,
          avoidLookAlikes,
          requireEachSet: false,
          random,
        });
        for (const character of password) {
          counts.set(character, (counts.get(character) ?? 0) + 1);
        }
      }
      const size = avoidLookAlikes ? 85 : 94;
      expect(counts.size).toBe(size);
      const expected = 100_000 / size;
      let statistic = 0;
      for (const count of counts.values()) {
        statistic += (count - expected) ** 2 / expected;
      }
      expect(statistic).toBeLessThan(size === 85 ? 130 : 142);
    }
  });

  it("makes every password that holds each set equally likely, by a chi-squared test", () => {
    // Two characters from "a" to "z" and "0" to "9" that hold both sets:
    // 26 × 10 × 2 = 520 passwords, each drawn about 192 times.
    const counts = new Map<string, number>();
    const random = seededSource(9);
    for (let index = 0; index < 100_000; index++) {
      const { password } = generatePassword({
        length: MIN_PASSWORD_LENGTH,
        characterSets: ["lowercase", "digits"],
        random,
      });
      const pair = password.slice(0, 2);
      counts.set(pair, (counts.get(pair) ?? 0) + 1);
    }
    // The first two characters of a 4-character password that holds both
    // sets aren't uniform, but their distribution is known exactly: a pair
    // with both sets can be followed by any two characters, and a pair with
    // one set only by the 36² − 26² or 36² − 10² pairs that bring the other.
    const weight = (pair: string): number => {
      const digits = [...pair].filter((c) => SETS.digits.includes(c)).length;
      return digits === 1 ? 36 ** 2 : digits === 0 ? 36 ** 2 - 26 ** 2 : 36 ** 2 - 10 ** 2;
    };
    let total = 0;
    for (const a of SETS.lowercase + SETS.digits) {
      for (const b of SETS.lowercase + SETS.digits) {
        total += weight(a + b);
      }
    }
    let statistic = 0;
    for (const a of SETS.lowercase + SETS.digits) {
      for (const b of SETS.lowercase + SETS.digits) {
        const expected = (100_000 * weight(a + b)) / total;
        statistic += ((counts.get(a + b) ?? 0) - expected) ** 2 / expected;
      }
    }
    // 1,295 degrees of freedom: below 1,450 with a probability above 99.8%.
    expect(statistic).toBeLessThan(1450);
  });

  it.each([0, 3, 1025, 4.5, Number.NaN, Number.POSITIVE_INFINITY, "8", -20])(
    "refuses a length of %j",
    (length) => {
      expect(() => generatePassword({ length: length as number, random: seededSource(0) })).toThrow(
        RangeError,
      );
    },
  );

  it("makes passwords of the shortest and the longest length", () => {
    expect(generatePassword({ length: MIN_PASSWORD_LENGTH }).password).toHaveLength(4);
    expect(generatePassword({ length: MAX_PASSWORD_LENGTH }).password).toHaveLength(1024);
  });

  it.each([
    ["no set", []],
    ["an unknown set", ["emoji"]],
    ["a set twice", ["digits", "digits"]],
    ["a hostile name", ["__proto__"]],
    ["a string", "digits"],
  ])("refuses %s", (_, characterSets) => {
    expect(() =>
      generatePassword({
        characterSets: characterSets as GeneratePasswordOptions["characterSets"] & object,
        random: seededSource(0),
      }),
    ).toThrow(RangeError);
  });

  it.each([null, 42, "20", []])("refuses non-object options %j with a TypeError", (options) => {
    expect(() => generatePassword(options as never)).toThrow(TypeError);
  });

  it.each([0, 1, "", "true", "false", null, {}])(
    "refuses non-boolean avoidLookAlikes or requireEachSet %j with a TypeError",
    (value) => {
      expect(() =>
        generatePassword({ avoidLookAlikes: value as never, random: seededSource(0) }),
      ).toThrow(TypeError);
      expect(() =>
        generatePassword({ requireEachSet: value as never, random: seededSource(0) }),
      ).toThrow(TypeError);
    },
  );

  it("calls a source that never gives every set broken, instead of looping", () => {
    const onlyZeros = {
      getRandomValues(bytes: Uint8Array<ArrayBuffer>) {
        bytes.fill(0);
      },
    };
    expect(() => generatePassword({ random: onlyZeros })).toThrow(TypeError);
  });
});
