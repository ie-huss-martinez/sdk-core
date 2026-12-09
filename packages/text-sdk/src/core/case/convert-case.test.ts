import { describe, expect, it } from "vitest";
import { convertCase, identifierWords } from "./convert-case.js";

describe("identifierWords", () => {
  it.each([
    ["fooBar", ["foo", "Bar"]],
    ["FooBar", ["Foo", "Bar"]],
    ["XMLHttpRequest", ["XML", "Http", "Request"]],
    ["getURLs", ["get", "UR", "Ls"]],
    ["html5Parser", ["html5", "Parser"]],
    ["3DModel", ["3D", "Model"]],
    ["v2Api 2FA", ["v2", "Api", "2FA"]],
    [
      "JSONE\u0301ditor JSON\u00c9ditor JSONE'ditor",
      ["JSON", "E\u0301ditor", "JSON", "\u00c9ditor", "JSON", "Editor"],
    ],
    ["snake_case-and kebab.case/path", ["snake", "case", "and", "kebab", "case", "path"]],
    ["  --__  ", []],
    ["\u0301 foo \u0301 \u0301bar", ["foo", "bar"]],
    ["l'été don’t", ["lété", "dont"]],
  ])("splits %j", (text, words) => {
    expect(identifierWords(text)).toEqual(words);
  });
});

describe("convertCase", () => {
  const text = "The quick_brown-fox jumpsOver 2 lazyDogs";

  it.each([
    ["upper", "THE QUICK_BROWN-FOX JUMPSOVER 2 LAZYDOGS"],
    ["lower", "the quick_brown-fox jumpsover 2 lazydogs"],
    ["title", "The Quick_brown-fox Jumpsover 2 Lazydogs"],
    ["sentence", "The quick_brown-fox jumpsover 2 lazydogs"],
    ["camel", "theQuickBrownFoxJumpsOver2LazyDogs"],
    ["pascal", "TheQuickBrownFoxJumpsOver2LazyDogs"],
    ["snake", "the_quick_brown_fox_jumps_over_2_lazy_dogs"],
    ["kebab", "the-quick-brown-fox-jumps-over-2-lazy-dogs"],
    ["constant", "THE_QUICK_BROWN_FOX_JUMPS_OVER_2_LAZY_DOGS"],
  ] as const)("converts to %s", (to, expected) => {
    expect(convertCase(text, to)).toBe(expected);
  });

  it("uses Unicode's default mapping without a locale, whatever the platform's locale", () => {
    expect(convertCase("title", "upper")).toBe("TITLE");
    expect(convertCase("title", "upper", { locale: "tr" })).toBe("TİTLE");
    expect(convertCase("I", "lower", { locale: ["tr", "en"] })).toBe("ı");
  });

  it("keeps blank lines and line breaks in identifier cases", () => {
    expect(convertCase("a b\n\n\r\nc d", "kebab")).toBe("a-b\n\n\r\nc-d");
  });

  it("drops stray combining marks without a base letter in identifier cases", () => {
    expect(convertCase("\u0301", "snake")).toBe("");
    expect(convertCase("foo \u0301 bar", "snake")).toBe("foo_bar");
    expect(convertCase("foo \u0301bar", "camel")).toBe("fooBar");
  });

  it("rejects an unknown case and an invalid locale", () => {
    expect(() => convertCase("a", "spongebob" as "upper")).toThrow(RangeError);
    expect(() => convertCase("a", "upper", { locale: "not a locale" })).toThrow(RangeError);
  });
});
