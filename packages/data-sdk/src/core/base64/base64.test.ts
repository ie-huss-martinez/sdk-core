import { Buffer } from "node:buffer";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeBase64, decodeBase64ToText, encodeBase64 } from "./base64.js";

function value<Value>(result: { ok: true; value: Value } | { ok: false; error: Error }): Value {
  if (!result.ok) {
    throw result.error;
  }
  return result.value;
}

function reason(result: ReturnType<typeof decodeBase64>) {
  return result.ok
    ? "ok"
    : { reason: result.error.details?.["reason"], offset: result.position?.offset };
}

describe("encodeBase64", () => {
  it("encodes RFC 4648's test vectors", () => {
    const vectors: Array<[string, string]> = [
      ["", ""],
      ["f", "Zg=="],
      ["fo", "Zm8="],
      ["foo", "Zm9v"],
      ["foob", "Zm9vYg=="],
      ["fooba", "Zm9vYmE="],
      ["foobar", "Zm9vYmFy"],
    ];
    for (const [text, base64] of vectors) {
      expect(value(encodeBase64(text))).toBe(base64);
      expect(value(encodeBase64(text, { omitPadding: true }))).toBe(base64.replace(/=+$/, ""));
    }
  });

  it("encodes text as UTF-8 and bytes as they are, in either alphabet", () => {
    expect(value(encodeBase64("héllo 🚀"))).toBe("aMOpbGxvIPCfmoA=");
    expect(value(encodeBase64(new Uint8Array([251, 255, 191])))).toBe("+/+/");
    expect(value(encodeBase64(new Uint8Array([251, 255, 191]), { alphabet: "base64url" }))).toBe(
      "-_-_",
    );
  });

  it("matches Node's Buffer for any bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 100 }), (bytes) => {
        const buffer = Buffer.from(bytes);
        expect(value(encodeBase64(bytes))).toBe(buffer.toString("base64"));
        expect(value(encodeBase64(bytes, { alphabet: "base64url", omitPadding: true }))).toBe(
          buffer.toString("base64url"),
        );
      }),
    );
  });

  it("refuses a lone surrogate rather than writing U+FFFD", () => {
    const result = encodeBase64("ok\ud800");
    expect(!result.ok && result.error.code).toBe("LONE_SURROGATE");
    expect(!result.ok && result.position).toEqual({ offset: 2, line: 1, column: 3 });
  });

  it("refuses a result over maxOutputLength before building it", () => {
    expect(value(encodeBase64("abcd", { limits: { maxOutputLength: 8 } }))).toBe("YWJjZA==");
    const result = encodeBase64("abcd", { limits: { maxOutputLength: 7 } });
    expect(!result.ok && result.error.details).toMatchObject({
      limit: "maxOutputLength",
      actual: 8,
    });
    expect(value(encodeBase64("abcd", { omitPadding: true, limits: { maxOutputLength: 6 } }))).toBe(
      "YWJjZA",
    );
  });

  it("throws for a misused option or input", () => {
    expect(() => encodeBase64("", { alphabet: "url" as never })).toThrow(RangeError);
    expect(() => encodeBase64("", { alphabet: null as never })).toThrow(RangeError);
    expect(() => decodeBase64("", { alphabet: null as never })).toThrow(RangeError);
    expect(() => encodeBase64([1, 2] as never)).toThrow(TypeError);
  });
});

describe("decodeBase64", () => {
  it("decodes either alphabet, with or without padding, around white space", () => {
    expect([...value(decodeBase64("+/+/"))]).toEqual([251, 255, 191]);
    expect([...value(decodeBase64("-_-_"))]).toEqual([251, 255, 191]);
    expect([...value(decodeBase64("Zg"))]).toEqual([102]);
    expect([...value(decodeBase64(" Z g = = \r\n"))]).toEqual([102]);
    expect([...value(decodeBase64("Zm9v\nYmFy\n"))]).toEqual([...Buffer.from("foobar")]);
    expect([...value(decodeBase64(""))]).toEqual([]);
    expect([...value(decodeBase64(" \t\f "))]).toEqual([]);
  });

  it("is strict about everything else", () => {
    expect(reason(decodeBase64("Zg=", {}))).toEqual({ reason: "invalid-padding", offset: 3 });
    expect(reason(decodeBase64("Zg==="))).toMatchObject({ reason: "invalid-padding" });
    expect(reason(decodeBase64("Zg==Zg=="))).toEqual({ reason: "invalid-padding", offset: 4 });
    expect(reason(decodeBase64("=Zg="))).toEqual({ reason: "invalid-padding", offset: 0 });
    expect(reason(decodeBase64("Zm9v="))).toEqual({ reason: "invalid-padding", offset: 4 });
    expect(reason(decodeBase64("Zm9vY"))).toEqual({ reason: "invalid-length", offset: 5 });
    expect(reason(decodeBase64("Zh=="))).toEqual({ reason: "trailing-bits", offset: 1 });
    expect(reason(decodeBase64("Zm9="))).toEqual({ reason: "trailing-bits", offset: 2 });
    expect(reason(decodeBase64("Zm9v*"))).toEqual({ reason: "invalid-character", offset: 4 });
    expect(reason(decodeBase64("Zm9vé"))).toEqual({ reason: "invalid-character", offset: 4 });
    expect(reason(decodeBase64("+/-_"))).toEqual({ reason: "mixed-alphabet", offset: 2 });
    expect(reason(decodeBase64("+/+/", { alphabet: "base64url" }))).toEqual({
      reason: "invalid-character",
      offset: 0,
    });
    expect(reason(decodeBase64("-_-_", { alphabet: "base64" }))).toMatchObject({
      reason: "invalid-character",
    });
  });

  it("round-trips any bytes, in either alphabet, with or without padding", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 100 }),
        fc.constantFrom<"base64" | "base64url">("base64", "base64url"),
        fc.boolean(),
        (bytes, alphabet, omitPadding) => {
          const text = value(encodeBase64(bytes, { alphabet, omitPadding }));
          expect([...value(decodeBase64(text))]).toEqual([...bytes]);
          expect([...value(decodeBase64(text, { alphabet }))]).toEqual([...bytes]);
        },
      ),
    );
  });

  it("accepts only what Node's strict reading would give back the same way", () => {
    // Whatever decodes must encode back to the same characters, once white
    // space and padding are set aside: no two texts decode to the same bytes.
    fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom("A", "Q", "g", "+", "_", "=", " ", "\n", "*") }),
        (text) => {
          const result = decodeBase64(text);
          if (result.ok) {
            const canonical = text.replace(/[\s=]/g, "").replace(/\+/g, "-").replace(/\//g, "_");
            const again = value(
              encodeBase64(result.value, { alphabet: "base64url", omitPadding: true }),
            );
            expect(again).toBe(canonical);
          }
        },
      ),
    );
  });
});

describe("decodeBase64ToText", () => {
  it("decodes UTF-8 text, keeping a byte order mark", () => {
    expect(value(decodeBase64ToText("aMOpbGxvIPCfmoA="))).toBe("héllo 🚀");
    expect(value(decodeBase64ToText("77u/YQ=="))).toBe("\uFEFFa");
  });

  it("refuses bytes that aren't UTF-8, saying where", () => {
    const result = decodeBase64ToText("YWL/");
    expect(!result.ok && result.error.code).toBe("INVALID_UTF8");
    expect(!result.ok && result.error.details).toEqual({ byteOffset: 2 });
    expect(decodeBase64ToText("*").ok).toBe(false);
  });
});
