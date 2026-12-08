import { describe, expect, it } from "vitest";
import {
  isBlank,
  isLetter,
  isLower,
  isMark,
  isUpper,
  isWhiteSpaceUnit,
  trimWhiteSpace,
} from "./characters.js";

describe("isWhiteSpaceUnit", () => {
  // Unicode's White_Space property (PropList.txt): exactly these 25 code points.
  const whiteSpace = [
    0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
    0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
  ];

  it("matches Unicode's White_Space property over the whole Basic Multilingual Plane", () => {
    const found: number[] = [];
    for (let unit = 0; unit <= 0xffff; unit += 1) {
      if (isWhiteSpaceUnit(unit)) {
        found.push(unit);
      }
    }
    expect(found).toEqual(whiteSpace);
    // The platform's own property escape agrees.
    const property = /^\p{White_Space}$/u;
    expect(found.every((unit) => property.test(String.fromCharCode(unit)))).toBe(true);
  });

  it("doesn't count the byte order mark or the zero-width space, unlike \\s", () => {
    expect(isWhiteSpaceUnit(0xfeff)).toBe(false);
    expect(isWhiteSpaceUnit(0x200b)).toBe(false);
  });
});

describe("trimWhiteSpace", () => {
  it("trims Unicode white space from both ends and keeps the inside", () => {
    expect(trimWhiteSpace("\u3000\t a b \u00A0\r\n")).toBe("a b");
  });

  it("keeps a byte order mark, which isn't white space", () => {
    expect(trimWhiteSpace("\uFEFFa ")).toBe("\uFEFFa");
  });

  it("returns the same string when there is nothing to trim, and empty for white space only", () => {
    const text = "abc";
    expect(trimWhiteSpace(text)).toBe(text);
    expect(trimWhiteSpace(" \n ")).toBe("");
  });
});

describe("character classes", () => {
  it("tells letters, cases and marks apart, beyond ASCII", () => {
    expect([isLetter("a"), isLetter("é"), isLetter("日"), isLetter("1")]).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect([isUpper("A"), isUpper("É"), isUpper("ǅ"), isUpper("a")]).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect([isLower("a"), isLower("ß"), isLower("A"), isLower("日")]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect([isMark("\u0301"), isMark("a")]).toEqual([true, false]);
  });

  it("treats a lone surrogate as no letter", () => {
    expect(isLetter("\ud800")).toBe(false);
    expect(isUpper("\udfff")).toBe(false);
  });

  it("calls empty and white-space-only strings blank", () => {
    expect([isBlank(""), isBlank(" \t"), isBlank(" a ")]).toEqual([true, true, false]);
  });
});
