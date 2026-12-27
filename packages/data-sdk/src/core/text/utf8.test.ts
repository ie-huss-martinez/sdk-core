import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeUtf8, encodeUtf8, findLoneSurrogate, utf8Length } from "./utf8.js";

/** The platform's own UTF-8, as an independent implementation to compare with. */
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function platformDecode(bytes: Uint8Array): string | undefined {
  try {
    return decoder.decode(bytes);
  } catch {
    return undefined;
  }
}

describe("UTF-8", () => {
  it("encodes well-formed text as TextEncoder does", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme" }), (text) => {
        expect(findLoneSurrogate(text)).toBe(-1);
        expect(utf8Length(text)).toBe(encoder.encode(text).length);
        expect([...encodeUtf8(text)]).toEqual([...encoder.encode(text)]);
      }),
    );
  });

  it("finds lone surrogates, high or low, alone or swapped", () => {
    expect(findLoneSurrogate("a\ud800")).toBe(1);
    expect(findLoneSurrogate("a\udc00b")).toBe(1);
    expect(findLoneSurrogate("\udc00\ud800")).toBe(0);
    expect(findLoneSurrogate("🚀\ud800")).toBe(2);
  });

  it("decodes exactly the bytes TextDecoder's fatal mode accepts, to the same text", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 40 }), (bytes) => {
        const decoded = decodeUtf8(bytes);
        const expected = platformDecode(bytes);
        expect(typeof decoded === "string" ? decoded : undefined).toBe(expected);
      }),
      { numRuns: 2000 },
    );
  });

  it("refuses overlong forms, surrogates, code points past U+10FFFF and cut sequences", () => {
    expect(decodeUtf8(new Uint8Array([0x61, 0xc0, 0x80]))).toBe(1);
    expect(decodeUtf8(new Uint8Array([0xe0, 0x80, 0x80]))).toBe(0);
    expect(decodeUtf8(new Uint8Array([0xed, 0xa0, 0x80]))).toBe(0);
    expect(decodeUtf8(new Uint8Array([0xf4, 0x90, 0x80, 0x80]))).toBe(0);
    expect(decodeUtf8(new Uint8Array([0x61, 0x62, 0xe2, 0x82]))).toBe(2);
    expect(decodeUtf8(new Uint8Array([0xf0, 0x9f, 0x9a, 0x80]))).toBe("🚀");
  });
});
