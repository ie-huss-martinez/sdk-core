import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { convertCase, countText, type TextCase, transformLines } from "./index.js";

/**
 * Every input is hostile (sdk-core ADR 0012): no text makes a function throw
 * or hang. The functions use no regular expression that can backtrack, so
 * their time is linear in the text's length; these tests check the cases
 * that would expose a quadratic or catastrophic path, with the test's own
 * clock (ADR 0057).
 */

const CASES: readonly TextCase[] = [
  "upper",
  "lower",
  "title",
  "sentence",
  "camel",
  "pascal",
  "snake",
  "kebab",
  "constant",
];

/** Any string of UTF-16 units: lone surrogates, controls, marks and separators included. */
const anyText = fc.string({ unit: "binary", maxLength: 200 });
const anyUnits = fc.string({
  unit: fc.constantFrom(
    "a",
    "A",
    "1",
    " ",
    "\n",
    "\r",
    ".",
    "'",
    "ß",
    "İ",
    "\u0301",
    "\u200D",
    "\u2028",
    "。",
    "\ud800",
    "\udfff",
    "\uFEFF",
    "🚀",
  ),
  maxLength: 200,
});

describe("any text", () => {
  it("never makes countText throw, and its counts stay consistent", () => {
    fc.assert(
      fc.property(fc.oneof(anyText, anyUnits), fc.constantFrom("auto", "basic"), (text, mode) => {
        const counts = countText(text, { segmentation: mode as "auto" | "basic" });
        expect(counts.characters).toBeLessThanOrEqual(text.length);
        expect(counts.charactersWithoutSpaces).toBeLessThanOrEqual(counts.characters);
        expect(counts.words).toBeLessThanOrEqual(counts.charactersWithoutSpaces);
        expect(counts.paragraphs).toBeLessThanOrEqual(counts.lines);
      }),
    );
  });

  it("never makes transformLines throw, and only removes lines", () => {
    fc.assert(
      fc.property(fc.oneof(anyText, anyUnits), fc.boolean(), fc.boolean(), (text, trim, dedupe) => {
        const result = transformLines(text, {
          trim,
          removeDuplicates: dedupe,
          removeEmpty: true,
          sort: "ascending",
          caseSensitive: !dedupe,
        });
        expect(countText(result).lines).toBeLessThanOrEqual(countText(text).lines);
      }),
    );
  });

  it("never makes convertCase throw, and identifier cases keep every line break", () => {
    const breaks = (value: string): string => value.replace(/[^\r\n]/g, "");
    fc.assert(
      fc.property(fc.oneof(anyText, anyUnits), fc.constantFrom(...CASES), (text, to) => {
        const result = convertCase(text, to);
        expect(typeof result).toBe("string");
        if (
          to === "camel" ||
          to === "pascal" ||
          to === "snake" ||
          to === "kebab" ||
          to === "constant"
        ) {
          expect(breaks(result)).toBe(breaks(text));
        }
      }),
    );
  });

  it("keeps a lone carriage return and a line feed around a line with no word", () => {
    // The breaks stay as they were, code unit by code unit, so they now read
    // as one CRLF: the property above once found this.
    expect(convertCase("\r.\n", "snake")).toBe("\r\n");
  });

  it("is idempotent where it should be", () => {
    fc.assert(
      fc.property(anyUnits, fc.constantFrom(...CASES), (text, to) => {
        const once = convertCase(text, to);
        if (
          to === "upper" ||
          to === "lower" ||
          to === "snake" ||
          to === "kebab" ||
          to === "constant"
        ) {
          expect(convertCase(once, to)).toBe(once);
        }
      }),
    );
  });
});

describe("long and pathological text", () => {
  /** Runs `work` and fails if it takes longer than `limit` milliseconds. */
  function within(limit: number, work: () => unknown): void {
    const start = performance.now();
    work();
    expect(performance.now() - start).toBeLessThan(limit);
  }

  // Each of these takes well under a second on a quiet machine; the limits
  // leave room for a busy one, and catch only a quadratic path, which would
  // take minutes at these sizes.
  const LIMIT = 10_000;
  const n = 250_000;

  it.each([
    ["one word a quarter of a million letters long", "a".repeat(n)],
    ["a quarter of a million line breaks", "\r\n".repeat(n / 2)],
    ["a quarter of a million terminators and spaces", ". ".repeat(n / 2)],
    ["a quarter of a million lone surrogates", "\ud800".repeat(n)],
    ["a quarter of a million combining marks on one letter", `a${"\u0301".repeat(n)}`],
    ["a quarter of a million combining marks inside an acronym", `AA${"\u0301".repeat(n)}b`],
    ["repeating capitals and apostrophes", "A'".repeat(n / 2)],
    ["sixty thousand zero-width joiners between emoji", "🚀\u200D".repeat(n / 4)],
    ["a quarter of a million capitals", "A".repeat(n)],
    ["alternating case", "aB".repeat(n / 2)],
  ])("handles %s", (_, text) => {
    within(LIMIT, () => countText(text));
    within(LIMIT, () => countText(text, { segmentation: "basic" }));
    within(LIMIT, () =>
      transformLines(text, {
        trim: true,
        removeEmpty: true,
        removeDuplicates: true,
        sort: "ascending",
      }),
    );
    for (const to of CASES) {
      within(LIMIT, () => convertCase(text, to));
    }
  });

  it("sorts a hundred thousand distinct lines", () => {
    const lines = Array.from({ length: 100_000 }, (_, index) => `line ${(index * 7919) % 100_000}`);
    within(LIMIT, () => transformLines(lines.join("\n"), { sort: "descending" }));
  });
});
