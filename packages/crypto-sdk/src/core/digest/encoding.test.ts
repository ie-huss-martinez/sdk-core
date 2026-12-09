import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { encodeUtf8, fromBase64, fromHex, toBase64, toHex } from "./encoding.js";

/**
 * The encodings against independent ones: TextEncoder for UTF-8, and Node's
 * Buffer for hex and Base64.
 */

describe("encodeUtf8", () => {
  it("gives TextEncoder's bytes for any string, lone surrogates included", () => {
    const encoder = new TextEncoder();
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (text) => {
        expect(encodeUtf8(text)).toEqual(encoder.encode(text));
      }),
      { numRuns: 2000 },
    );
  });

  it("encodes the edges of each length exactly", () => {
    const text = "\u007f\u0080߿ࠀ￿𐀀􏿿𐏿";
    expect(encodeUtf8(text)).toEqual(new TextEncoder().encode(text));
  });

  it("is allocated at its exact size", () => {
    expect(encodeUtf8("aé€🚀").buffer.byteLength).toBe(10);
  });
});

describe("hex and Base64", () => {
  it("write what Buffer writes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 100 }), (bytes) => {
        expect(toHex(bytes)).toBe(Buffer.from(bytes).toString("hex"));
        expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
      }),
    );
  });

  it("read back what they write, in either case and alphabet", () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 100 }), (bytes) => {
        expect(fromHex(toHex(bytes))).toEqual(bytes);
        expect(fromHex(toHex(bytes).toUpperCase())).toEqual(bytes);
        expect(fromBase64(toBase64(bytes))).toEqual(bytes);
        expect(fromBase64(Buffer.from(bytes).toString("base64url"))).toEqual(bytes);
      }),
    );
  });

  it.each(["", "a", "abc", "0g", "zz", "-1", "١٢"])("refuses %j as hex", (text) => {
    expect(fromHex(text)).toBeUndefined();
  });

  it.each(["", "Q", "QR==", "QQ=", "Q===", "QQ==QQ==", "QQ=A", "QQ A", "Q.Q=", "ab+_", "ab-/"])(
    "refuses %j as Base64",
    (text) => {
      expect(fromBase64(text)).toBeUndefined();
    },
  );
});
