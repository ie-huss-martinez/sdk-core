import { afterEach, describe, expect, it } from "vitest";
import { transformLines } from "./transform-lines.js";

describe("transformLines", () => {
  it("returns the text unchanged without options", () => {
    expect(transformLines("b\r\na\r\n")).toBe("b\r\na\r\n");
    expect(transformLines("")).toBe("");
  });

  it("runs its steps in a fixed order, whatever order the options are written in", () => {
    const text = "  b\nB \n\n a\nb\n";
    expect(
      transformLines(text, {
        sort: "ascending",
        removeDuplicates: true,
        removeEmpty: true,
        trim: true,
        caseSensitive: false,
        locale: "en",
      }),
    ).toBe("a\nb\n");
  });

  it("keeps the first of duplicates in the input's order, then sorts", () => {
    expect(
      transformLines("Beta\nalpha\nbeta\nAlpha", {
        removeDuplicates: true,
        caseSensitive: false,
        sort: "descending",
        locale: "en",
      }),
    ).toBe("Beta\nalpha");
  });

  it("sorts case-sensitively by default, telling a, A and á apart", () => {
    expect(transformLines("A\ná\na", { sort: "ascending", locale: "en" })).toBe("a\nA\ná");
  });

  it("normalises every line break to the one asked for", () => {
    expect(transformLines("a\r\nb\rc\n", { lineEnding: "lf" })).toBe("a\nb\nc\n");
    expect(transformLines("a\nb", { lineEnding: "crlf" })).toBe("a\r\nb");
  });

  it("uses LF for a text with no line break", () => {
    expect(transformLines("a", { lineEnding: "auto" })).toBe("a");
  });

  it("rejects an unknown sort or line ending, rather than joining with a comma", () => {
    expect(() => transformLines("a", { sort: "up" as "ascending" })).toThrow(RangeError);
    expect(() => transformLines("a", { lineEnding: "nl" as "lf" })).toThrow(RangeError);
    expect(() => transformLines("a", { lineEnding: "toString" as "lf" })).toThrow(RangeError);
  });

  it("rejects an invalid locale, as Intl does", () => {
    expect(() => transformLines("a", { sort: "ascending", locale: "not a locale" })).toThrow(
      RangeError,
    );
  });

  describe("without Intl.Collator", () => {
    const collator = Intl.Collator;
    afterEach(() => {
      Object.defineProperty(Intl, "Collator", { value: collator, configurable: true });
    });

    it("sorts by code units, folding case when asked to, and doesn't throw", () => {
      Object.defineProperty(Intl, "Collator", { value: undefined, configurable: true });
      expect(transformLines("b\nB\na", { sort: "ascending" })).toBe("B\na\nb");
      expect(transformLines("b\nB\na", { sort: "ascending", caseSensitive: false })).toBe(
        "a\nb\nB",
      );
    });
  });
});
