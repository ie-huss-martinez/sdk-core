import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compareDigest } from "./compare-digest.js";
import { computeDigest, type DigestAlgorithm } from "./compute-digest.js";

/**
 * compareDigest's reading rules are in the conformance vectors. These check
 * that it agrees with plain equality for any pair, and that it reads every
 * form of a digest it promises to.
 */

describe("compareDigest", () => {
  it("matches a digest's own hex and Base64, in each algorithm", async () => {
    for (const algorithm of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"] as const) {
      const digest = await computeDigest("abc", { algorithm });
      const expected = { matches: true, algorithm };
      expect(compareDigest(digest, digest.hex)).toEqual({ ...expected, encoding: "hex" });
      expect(compareDigest(digest, digest.hex.toUpperCase())).toEqual({
        ...expected,
        encoding: "hex",
      });
      expect(compareDigest(digest, digest.base64)).toEqual({ ...expected, encoding: "base64" });
    }
  });

  it("matches exactly when the bytes are equal, for any two byte arrays", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 70 }), fc.uint8Array({ maxLength: 70 }), (a, b) => {
        const digest = { algorithm: "SHA-256" as DigestAlgorithm, bytes: a, hex: "", base64: "" };
        const equal = a.length === b.length && a.every((byte, index) => byte === b[index]);
        const hex = Buffer.from(b).toString("hex");
        expect(compareDigest(digest as never, hex).matches).toBe(equal && b.length > 0);
      }),
    );
  });

  it("never throws for any expected text", async () => {
    const digest = await computeDigest("abc");
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 200 }), (text) => {
        const result = compareDigest(digest, text);
        expect(typeof result.matches).toBe("boolean");
      }),
    );
  });

  it("refuses non-string expected values and malformed or detached digests with a TypeError", async () => {
    const digest = await computeDigest("abc");
    for (const bad of [null, undefined, 1234, {}, []]) {
      expect(() => compareDigest(digest, bad as never)).toThrow(TypeError);
    }
    for (const badDigest of [null, undefined, {}, { bytes: "abc" }, { bytes: [1, 2] }]) {
      expect(() => compareDigest(badDigest as never, digest.hex)).toThrow(TypeError);
    }
    const backing = new ArrayBuffer(32);
    const detached = new Uint8Array(backing);
    structuredClone(backing, { transfer: [backing] });
    expect(() => compareDigest({ ...digest, bytes: detached }, digest.hex)).toThrow(TypeError);
  });
});
