import { afterEach, describe, expect, it } from "vitest";
import { countText } from "./count-text.js";

describe("countText", () => {
  it("counts every measure of a short text", () => {
    expect(countText("One two. Three!\n\nFour", { locale: "en" })).toEqual({
      characters: 21,
      charactersWithoutSpaces: 17,
      words: 4,
      sentences: 3,
      lines: 3,
      paragraphs: 2,
      readingTimeSeconds: 2,
      segmentation: "unicode",
    });
  });

  it("finds words in scripts without spaces with Unicode segmentation, and not with basic", () => {
    const japanese = "私は猫が好きです";
    expect(countText(japanese, { locale: "ja" }).words).toBeGreaterThan(1);
    expect(countText(japanese, { segmentation: "basic" }).words).toBe(1);
  });

  it("counts lines and paragraphs the same way with both segmentations", () => {
    const text = "a\r\n\r\nb\rc\n";
    const unicode = countText(text);
    const basic = countText(text, { segmentation: "basic" });
    expect([unicode.lines, unicode.paragraphs]).toEqual([4, 2]);
    expect([basic.lines, basic.paragraphs]).toEqual([4, 2]);
  });

  it("rounds reading time up to whole seconds", () => {
    expect(countText("word", { wordsPerMinute: 60 }).readingTimeSeconds).toBe(1);
    expect(countText("one two three", { wordsPerMinute: 120 }).readingTimeSeconds).toBe(2);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects %s words per minute",
    (wordsPerMinute) => {
      expect(() => countText("a", { wordsPerMinute })).toThrow(RangeError);
    },
  );

  it("rejects an unknown segmentation", () => {
    expect(() => countText("a", { segmentation: "icu" as "basic" })).toThrow(RangeError);
  });

  it("rejects an invalid locale when it segments with Intl, as Intl does", () => {
    expect(() => countText("a", { locale: "not a locale" })).toThrow(RangeError);
  });

  describe("without Intl.Segmenter, as on Hermes", () => {
    const segmenter = Intl.Segmenter;
    afterEach(() => {
      Object.defineProperty(Intl, "Segmenter", { value: segmenter, configurable: true });
    });

    it("falls back to basic segmentation, says so, and gives the basic counts", () => {
      const text = "Café au lait. Merci !";
      const basic = countText(text, { segmentation: "basic" });
      Object.defineProperty(Intl, "Segmenter", { value: undefined, configurable: true });
      const fallback = countText(text, { locale: "fr" });
      expect(fallback.segmentation).toBe("basic");
      expect(fallback).toEqual(basic);
    });
  });
});
