import { describe, expect, it } from "vitest";
import { splitLines } from "./split-lines.js";

describe("splitLines", () => {
  it.each([
    ["", [], undefined, false],
    ["a", ["a"], undefined, false],
    ["a\n", ["a"], "lf", true],
    ["\n", [""], "lf", true],
    ["a\n\n", ["a", ""], "lf", true],
    ["a\r\nb\rc\nd", ["a", "b", "c", "d"], "crlf", false],
    ["a\rb\r\n", ["a", "b"], "cr", true],
    ["\r\r\n", ["", ""], "cr", true],
  ] as const)("splits %j", (text, lines, firstEnding, endsWithBreak) => {
    expect(splitLines(text)).toEqual({ lines, firstEnding, endsWithBreak });
  });

  it("keeps other separators inside the line", () => {
    expect(splitLines("a\u2028b\u2029c\u0085d\u000be").lines).toEqual([
      "a\u2028b\u2029c\u0085d\u000be",
    ]);
  });
});
