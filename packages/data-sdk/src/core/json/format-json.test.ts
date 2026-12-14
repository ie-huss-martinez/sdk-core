import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isDataError } from "../errors/data-error.js";
import { formatJson } from "./format-json.js";

/** The value of a success, or the test fails. */
function formatted(text: string, options?: Parameters<typeof formatJson>[1]): string {
  const result = formatJson(text, options);
  if (!result.ok) {
    throw new Error(`Expected JSON, got ${result.error.code}: ${result.error.message}`);
  }
  return result.value;
}

/** The failure's code, reason and position. */
function failure(text: string, options?: Parameters<typeof formatJson>[1]) {
  const result = formatJson(text, options);
  if (result.ok) {
    throw new Error("Expected a failure.");
  }
  return {
    code: result.error.code,
    reason: result.error.details?.["reason"],
    ...result.position,
  };
}

describe("formatJson", () => {
  it("indents with two spaces by default, one member per line", () => {
    expect(formatted('{"a":1,"b":[true,false,null],"c":{}}')).toBe(
      '{\n  "a": 1,\n  "b": [\n    true,\n    false,\n    null\n  ],\n  "c": {}\n}',
    );
  });

  it("indents with tabs or any number of spaces, and minifies with 0", () => {
    const text = ' [ 1 , { "k" : [ ] } ] ';
    expect(formatted(text, { indent: "tab" })).toBe('[\n\t1,\n\t{\n\t\t"k": []\n\t}\n]');
    expect(formatted(text, { indent: 4 })).toBe('[\n    1,\n    {\n        "k": []\n    }\n]');
    expect(formatted(text, { indent: 0 })).toBe('[1,{"k":[]}]');
  });

  it("keeps every token as written", () => {
    const text =
      '{"big":9007199254740993,"huge":1e400,"zero":-0.0,"exp":1E+2,"s":"\\u00e9\\n\\/","s":"dup"}';
    expect(formatted(text, { indent: 0 })).toBe(text);
    expect(formatted(text)).toContain('"big": 9007199254740993');
    expect(formatted(text)).toContain('"huge": 1e400');
    expect(formatted(text)).toContain('"zero": -0.0');
    expect(formatted(text)).toContain('"s": "\\u00e9\\n\\/"');
    expect(formatted(text)).toContain('"s": "dup"');
  });

  it("formats a scalar at the top level, and keeps lone surrogates in strings", () => {
    expect(formatted("  42  ")).toBe("42");
    expect(formatted('"\ud800"')).toBe('"\ud800"');
  });

  it("says where and why a text isn't JSON", () => {
    expect(failure("")).toEqual({
      code: "INVALID_JSON",
      reason: "empty",
      offset: 0,
      line: 1,
      column: 1,
    });
    expect(failure(" \n ")).toMatchObject({ reason: "empty", offset: 3, line: 2, column: 2 });
    expect(failure("[1, 2,]")).toMatchObject({ reason: "trailing-comma", offset: 6, column: 7 });
    expect(failure('{"a":1,}')).toMatchObject({ reason: "trailing-comma", offset: 7 });
    expect(failure('{"a":1}\n{"b":2}')).toMatchObject({
      reason: "trailing-content",
      line: 2,
      column: 1,
    });
    expect(failure("[1,\r\n 2")).toMatchObject({ reason: "unexpected-end", line: 2, column: 3 });
    expect(failure("{'a':1}")).toMatchObject({ reason: "unexpected-character", offset: 1 });
    expect(failure("[01]")).toMatchObject({ reason: "invalid-number", offset: 2 });
    expect(failure("[1.x]")).toMatchObject({ reason: "invalid-number", offset: 3 });
    expect(failure("-")).toMatchObject({ reason: "unexpected-end", offset: 1 });
    expect(failure('"a\\x"')).toMatchObject({ reason: "invalid-escape", offset: 3 });
    expect(failure('"\\u12G4"')).toMatchObject({ reason: "invalid-escape", offset: 5 });
    expect(failure('"a\tb"')).toMatchObject({ reason: "control-character", offset: 2 });
    expect(failure("[1}")).toMatchObject({ reason: "unexpected-character", offset: 2 });
    expect(failure("tru")).toMatchObject({ reason: "unexpected-end", offset: 3 });
    expect(failure("nul!")).toMatchObject({ reason: "unexpected-character", offset: 3 });
    expect(failure("\uFEFF{}")).toMatchObject({ reason: "unexpected-character", offset: 0 });
    // Columns count code points: the emoji before the error is one column.
    expect(failure('["😀" x]')).toMatchObject({ offset: 6, column: 6 });
  });

  it("puts the position in the error's details too, for its message", () => {
    const result = formatJson("[1,]");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(isDataError(result.error, "INVALID_JSON")).toBe(true);
      expect(result.error.details).toEqual({
        reason: "trailing-comma",
        offset: 3,
        line: 1,
        column: 4,
      });
    }
  });

  it("stops at maxJsonDepth, at the bracket that passes it", () => {
    expect(formatted("[[[]]]", { limits: { maxJsonDepth: 3 } })).toBe("[\n  [\n    []\n  ]\n]");
    expect(failure("[[[[]]]]", { limits: { maxJsonDepth: 3 } })).toEqual({
      code: "JSON_TOO_DEEP",
      reason: undefined,
      offset: 3,
      line: 1,
      column: 4,
    });
    const deep = formatJson(`${"[".repeat(1001)}${"]".repeat(1001)}`);
    expect(!deep.ok && deep.error.details).toMatchObject({
      limit: "maxJsonDepth",
      maximum: 1000,
      actual: 1001,
    });
    // A fractional maximum allows the levels up to it, and not the next.
    expect(formatted("[]", { limits: { maxJsonDepth: 1.5 } })).toBe("[]");
    expect(failure("[[]]", { limits: { maxJsonDepth: 1.5 } })).toMatchObject({
      code: "JSON_TOO_DEEP",
      offset: 1,
    });
  });

  it("stops at maxOutputLength, reporting the whole length, but reports a syntax error first", () => {
    const text = "[1,[2,3]]";
    const { length } = formatted(text);
    expect(length).toBe(29);
    expect(formatted(text, { limits: { maxOutputLength: length } })).toHaveLength(length);
    for (const maximum of [length - 1, 10, 4, 1]) {
      const result = formatJson(text, { limits: { maxOutputLength: maximum } });
      expect(!result.ok && result.error.code).toBe("OUTPUT_TOO_LARGE");
      expect(!result.ok && result.error.details).toMatchObject({ actual: length, maximum });
    }
    expect(failure("[1,2,3,]", { limits: { maxOutputLength: 1 } })).toMatchObject({
      code: "INVALID_JSON",
    });
  });

  it("throws for a misused option", () => {
    expect(() => formatJson("1", { indent: 11 })).toThrow(RangeError);
    expect(() => formatJson("1", { indent: 1.5 })).toThrow(RangeError);
    expect(() => formatJson("1", { indent: "  " as never })).toThrow(RangeError);
    expect(() => formatJson("1", { limits: { maxDepth: 1 } as never })).toThrow(TypeError);
  });
});

describe("formatJson against JSON.parse", () => {
  const parses = (text: string): boolean => {
    try {
      JSON.parse(text);
      return true;
    } catch {
      return false;
    }
  };

  // Text made of JSON's own pieces, so many cases are valid and the invalid
  // ones are near misses.
  const pieces = fc.string({
    unit: fc.constantFrom(
      "{",
      "}",
      "[",
      "]",
      ",",
      ":",
      " ",
      "\n",
      '"',
      '"a"',
      "\\",
      "\\u00e9",
      "1",
      "0",
      "-",
      ".",
      "e",
      "true",
      "null",
      "\t",
      "\ud800",
    ),
    maxLength: 30,
  });

  it("accepts exactly what JSON.parse accepts", () => {
    fc.assert(
      fc.property(fc.oneof(pieces, fc.json(), fc.string({ unit: "binary" })), (text) => {
        expect(formatJson(text).ok).toBe(parses(text));
      }),
      { numRuns: 2000 },
    );
  });

  it("changes only white space: the result parses to the same value, in every layout", () => {
    fc.assert(
      fc.property(fc.json(), fc.constantFrom<0 | 2 | 7 | "tab">(0, 2, 7, "tab"), (text, indent) => {
        const result = formatted(text, { indent });
        expect(JSON.parse(result)).toEqual(JSON.parse(text));
        expect(formatted(result, { indent: 0 })).toBe(formatted(text, { indent: 0 }));
        expect(formatted(result, { indent })).toBe(result);
      }),
    );
  });

  it("matches JSON.stringify's layout for what it writes", () => {
    fc.assert(
      fc.property(fc.jsonValue(), fc.constantFrom(0, 2, 4), (value, indent) => {
        const minified = JSON.stringify(value);
        expect(formatted(minified, { indent })).toBe(JSON.stringify(value, null, indent));
      }),
    );
  });
});
