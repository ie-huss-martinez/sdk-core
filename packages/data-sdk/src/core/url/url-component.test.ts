import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeUrlComponent, encodeUrlComponent } from "./url-component.js";

function value(result: { ok: true; value: string } | { ok: false; error: Error }): string {
  if (!result.ok) {
    throw result.error;
  }
  return result.value;
}

/**
 * encodeURIComponent, with the five characters it leaves that aren't
 * unreserved in RFC 3986 escaped too: an independent implementation of the
 * same rule.
 */
const rfc3986 = (text: string): string =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

describe("encodeUrlComponent", () => {
  it("leaves exactly RFC 3986's unreserved characters as they are", () => {
    const unreserved = "ABCXYZabcxyz0189-._~";
    expect(value(encodeUrlComponent(unreserved))).toBe(unreserved);
    expect(value(encodeUrlComponent("!'()* +/?#&=%"))).toBe(
      "%21%27%28%29%2A%20%2B%2F%3F%23%26%3D%25",
    );
    expect(value(encodeUrlComponent("café 🚀"))).toBe("caf%C3%A9%20%F0%9F%9A%80");
  });

  it("writes a space as + when asked, and + itself always escaped", () => {
    expect(value(encodeUrlComponent("a b+c", { spaceAsPlus: true }))).toBe("a+b%2Bc");
  });

  it("matches encodeURIComponent, with RFC 3986's stricter set, for any text", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme" }), (text) => {
        expect(value(encodeUrlComponent(text))).toBe(rfc3986(text));
      }),
    );
  });

  it("refuses a lone surrogate where encodeURIComponent throws", () => {
    const result = encodeUrlComponent("a\nb\udfff");
    expect(!result.ok && result.error.code).toBe("LONE_SURROGATE");
    expect(!result.ok && result.position).toEqual({ offset: 3, line: 2, column: 2 });
  });

  it("refuses a result over maxOutputLength before building it", () => {
    expect(value(encodeUrlComponent("é", { limits: { maxOutputLength: 6 } }))).toBe("%C3%A9");
    const result = encodeUrlComponent("é", { limits: { maxOutputLength: 5 } });
    expect(!result.ok && result.error.details).toMatchObject({ actual: 6, maximum: 5 });
  });
});

describe("decodeUrlComponent", () => {
  it("decodes escapes in either case, and keeps everything else", () => {
    expect(value(decodeUrlComponent("caf%c3%A9 + %2B ~"))).toBe("café + + ~");
    expect(value(decodeUrlComponent("a+b%2Bc", { plusAsSpace: true }))).toBe("a b+c");
    expect(value(decodeUrlComponent("déjà vu"))).toBe("déjà vu");
  });

  it("reports a malformed escape at its %", () => {
    for (const [text, offset] of [
      ["100%", 3],
      ["%4", 0],
      ["a%G1", 1],
      ["%41%", 3],
    ] as const) {
      const result = decodeUrlComponent(text);
      expect(!result.ok && result.error.code, text).toBe("INVALID_PERCENT_ENCODING");
      expect(!result.ok && result.position?.offset, text).toBe(offset);
    }
  });

  it("reports escapes that aren't UTF-8 at the % that starts them", () => {
    for (const [text, offset] of [
      ["%FF", 0],
      ["ok%C3", 2],
      ["%41%C3x", 3],
      ["%ED%A0%80", 0],
      ["%C3%A9%E2%82", 6],
    ] as const) {
      const result = decodeUrlComponent(text);
      expect(!result.ok && result.error.code, text).toBe("INVALID_UTF8");
      expect(!result.ok && result.position?.offset, text).toBe(offset);
    }
  });

  it("refuses a lone surrogate, so the result is always well-formed", () => {
    expect(decodeUrlComponent("\ud800").ok).toBe(false);
  });

  it("agrees with decodeURIComponent wherever both succeed, and round-trips", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme" }), fc.boolean(), (text, plus) => {
        const encoded = value(encodeUrlComponent(text, { spaceAsPlus: plus }));
        expect(value(decodeUrlComponent(encoded, { plusAsSpace: plus }))).toBe(text);
        expect(value(decodeUrlComponent(encoded.replace(/\+/g, "%20")))).toBe(
          decodeURIComponent(encoded.replace(/\+/g, "%20")),
        );
      }),
    );
    fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom("%", "C", "3", "A", "9", "F", "a", "%E2%82%AC") }),
        (text) => {
          let expected: string | undefined;
          try {
            expected = decodeURIComponent(text);
          } catch {
            expected = undefined;
          }
          const result = decodeUrlComponent(text);
          expect(result.ok ? result.value : undefined).toBe(expected);
        },
      ),
    );
  });
});
