import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type DataResult,
  decodeBase64,
  decodeBase64ToText,
  decodeUrlComponent,
  encodeBase64,
  encodeUrlComponent,
  formatJson,
  isDataError,
  parseTimestamp,
  parseUuid,
} from "./index.js";

/**
 * Every input is hostile (sdk-core ADR 0012, ADR 0070): no string makes a
 * function throw or hang. Invalid input comes back as a failed result with a
 * DataError, and no function uses a regular expression or recursion on its
 * input, so time is linear in the input's length and the result's. These
 * tests check the inputs that would expose a throw, a quadratic path or
 * unbounded output, with the test's own clock (ADR 0057).
 */

/** Any string of UTF-16 units: lone surrogates, controls and separators included. */
const anyText = fc.string({ unit: "binary", maxLength: 200 });
const nearMisses = fc.string({
  unit: fc.constantFrom(
    "{",
    "[",
    "]",
    '"',
    "\\",
    "%",
    "%C3",
    "%A9",
    "=",
    "+",
    "-",
    "_",
    "/",
    "A",
    "0",
    "9",
    ".",
    ":",
    "T",
    "Z",
    " ",
    "\n",
    "\ud800",
    "\udfff",
    "🚀",
  ),
  maxLength: 60,
});

/** Checks that a result is well-formed: a value, or a DataError with a code. */
function wellFormed(result: DataResult<unknown>): void {
  if (!result.ok) {
    expect(isDataError(result.error)).toBe(true);
    expect(result.error.code).toMatch(/^[A-Z0-9_]+$/);
    if (result.position !== undefined) {
      expect(result.position.offset).toBeGreaterThanOrEqual(0);
      expect(result.position.line).toBeGreaterThanOrEqual(1);
      expect(result.position.column).toBeGreaterThanOrEqual(1);
    }
  }
}

describe("any string", () => {
  it("never makes a function throw, and always gives a well-formed result", () => {
    fc.assert(
      fc.property(fc.oneof(anyText, nearMisses), (text) => {
        for (const result of [
          formatJson(text),
          formatJson(text, { indent: 0 }),
          formatJson(text, { indent: "tab", limits: { maxJsonDepth: 2, maxOutputLength: 10 } }),
          encodeBase64(text),
          decodeBase64(text),
          decodeBase64ToText(text, { alphabet: "base64url" }),
          encodeUrlComponent(text, { spaceAsPlus: true }),
          decodeUrlComponent(text, { plusAsSpace: true }),
          parseTimestamp(text),
          parseTimestamp(text, { unit: "nanoseconds" }),
          parseUuid(text),
        ]) {
          wellFormed(result);
        }
      }),
      { numRuns: 1000 },
    );
  });

  it("never gives a position beyond the text", () => {
    fc.assert(
      fc.property(fc.oneof(anyText, nearMisses), (text) => {
        for (const result of [
          formatJson(text),
          decodeBase64(text),
          decodeUrlComponent(text),
          encodeUrlComponent(text),
          parseUuid(text),
        ]) {
          if (!result.ok && result.position !== undefined) {
            expect(result.position.offset).toBeLessThanOrEqual(text.length);
          }
        }
      }),
    );
  });
});

describe("long and pathological input", () => {
  /** Runs `work` and fails if it takes longer than `limit` milliseconds. */
  function within(limit: number, work: () => unknown): void {
    const start = performance.now();
    work();
    expect(performance.now() - start).toBeLessThan(limit);
  }

  // Each takes well under a second on a quiet machine; the limit leaves room
  // for a busy one, and catches only a quadratic path, which would take
  // minutes at these sizes.
  const LIMIT = 10_000;
  const n = 250_000;

  it.each([
    ["a quarter of a million opening brackets", "[".repeat(n)],
    ["a quarter of a million nested arrays", `${"[".repeat(n / 2)}${"]".repeat(n / 2)}`],
    ["a long flat array", `[${"1,".repeat(n / 2)}1]`],
    ["one long string", `"${"a".repeat(n)}"`],
    ["one long string of escapes", `"${"\\u00e9".repeat(n / 6)}"`],
    ["an unterminated string", `"${"\\\\".repeat(n / 2)}`],
    ["one long number", "1".repeat(n)],
    ["a quarter of a million lone surrogates", "\ud800".repeat(n)],
    ["a quarter of a million percent signs", "%".repeat(n)],
    ["a quarter of a million escapes", "%C3%A9".repeat(n / 6)],
    ["Base64 with a quarter of a million line breaks", "QUJD\n".repeat(n / 5)],
    ["a quarter of a million padding characters", "=".repeat(n)],
    ["a quarter of a million digits", "9".repeat(n)],
    ["a quarter of a million zeros and a one", `${"0".repeat(n)}1`],
    ["a long date-like text", `2023-11-14T22:13:20.${"0".repeat(n)}Z`],
    [
      "a UUID wrapped in a quarter of a million spaces",
      `${" ".repeat(n)}{${"a".repeat(32)}}${" ".repeat(n)}`,
    ],
  ])("handles %s", (_, text) => {
    within(LIMIT, () => formatJson(text, { limits: { maxJsonDepth: Number.POSITIVE_INFINITY } }));
    within(LIMIT, () => formatJson(text, { indent: 0 }));
    within(LIMIT, () => encodeBase64(text));
    within(LIMIT, () => decodeBase64ToText(text));
    within(LIMIT, () => encodeUrlComponent(text));
    within(LIMIT, () => decodeUrlComponent(text));
    within(LIMIT, () => parseTimestamp(text));
    within(LIMIT, () => parseUuid(text));
  });

  it("bounds a formatted deep text by maxOutputLength, rather than building it", () => {
    // Indenting 100,000 levels by ten spaces would take about 100 billion
    // characters. It's counted, not built, and refused.
    const deep = `${"[".repeat(100_000)}${"]".repeat(100_000)}`;
    within(LIMIT, () => {
      const result = formatJson(deep, {
        indent: 10,
        limits: { maxJsonDepth: Number.POSITIVE_INFINITY },
      });
      expect(!result.ok && result.error.code).toBe("OUTPUT_TOO_LARGE");
      expect(!result.ok && result.error.details?.["actual"]).toBeGreaterThan(1e10);
    });
  });

  it("refuses a nesting past maxJsonDepth at once", () => {
    const result = formatJson("[".repeat(n));
    expect(!result.ok && result.error.code).toBe("JSON_TOO_DEEP");
    expect(!result.ok && result.position?.offset).toBe(1000);
  });

  it("round-trips a megabyte of bytes and of text", () => {
    const bytes = Uint8Array.from({ length: 1_000_000 }, (_, index) => (index * 7919) % 256);
    const text = "héllo, 🚀 wörld & co. ".repeat(50_000);
    within(LIMIT, () => {
      const encoded = encodeBase64(bytes);
      expect(encoded.ok && decodeBase64(encoded.value).ok).toBe(true);
    });
    within(LIMIT, () => {
      const encoded = encodeBase64(text);
      const decoded = encoded.ok ? decodeBase64ToText(encoded.value) : encoded;
      expect(decoded.ok && decoded.value === text).toBe(true);
    });
    within(LIMIT, () => {
      const encoded = encodeUrlComponent(text);
      const decoded = encoded.ok ? decodeUrlComponent(encoded.value) : encoded;
      expect(decoded.ok && decoded.value === text).toBe(true);
    });
  });
});
