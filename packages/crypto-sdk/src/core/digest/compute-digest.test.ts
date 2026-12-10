import { createHash } from "node:crypto";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isCryptoError } from "../errors/crypto-error.js";
import { computeDigest, type DigestAlgorithm } from "./compute-digest.js";

/**
 * computeDigest against an independent implementation, node:crypto's
 * createHash, and its contract around inputs and platform failures. The
 * known answers are in the conformance vectors.
 */

const ALGORITHMS: readonly DigestAlgorithm[] = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];
const NODE_NAMES = {
  "SHA-1": "sha1",
  "SHA-256": "sha256",
  "SHA-384": "sha384",
  "SHA-512": "sha512",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected a rejection");
}

describe("computeDigest", () => {
  it("gives createHash's digest of any bytes and any text, in each algorithm", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.string({ unit: "binary", maxLength: 200 }), fc.uint8Array({ maxLength: 300 })),
        fc.constantFrom(...ALGORITHMS),
        async (input, algorithm) => {
          const expected = createHash(NODE_NAMES[algorithm])
            .update(typeof input === "string" ? Buffer.from(input, "utf8") : input)
            .digest();
          const result = await computeDigest(input as string | Uint8Array<ArrayBuffer>, {
            algorithm,
          });
          expect(result).toEqual({
            algorithm,
            bytes: new Uint8Array(expected),
            hex: expected.toString("hex"),
            base64: expected.toString("base64"),
          });
        },
      ),
    );
  });

  it("uses SHA-256 by default", async () => {
    expect((await computeDigest("")).algorithm).toBe("SHA-256");
  });

  it("hashes only a view's own bytes, and passes the view to Web Crypto without copying it", async () => {
    const buffer = new Uint8Array([1, 2, 3, 97, 98, 99, 4, 5]).buffer;
    const view = new Uint8Array(buffer, 3, 3);
    const digest = vi.spyOn(globalThis.crypto.subtle, "digest");
    const abc = await computeDigest("abc");
    expect(await computeDigest(view)).toEqual(abc);
    expect(digest).toHaveBeenLastCalledWith("SHA-256", view);
    expect(await computeDigest(new DataView(buffer, 3, 3))).toEqual(abc);
    expect(await computeDigest(buffer.slice(3, 6))).toEqual(abc);
  });

  it("returns a new byte array each time", async () => {
    const first = await computeDigest("abc");
    first.bytes.fill(0);
    expect((await computeDigest("abc")).hex).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it.each([
    ["a number", 42],
    ["null", null],
    ["a plain array", [97, 98, 99]],
    ["a SharedArrayBuffer", new SharedArrayBuffer(4)],
    ["a view of a SharedArrayBuffer", new Uint8Array(new SharedArrayBuffer(4))],
  ])("refuses %s with a TypeError", async (_, input) => {
    expect(await rejection(computeDigest(input as never))).toBeInstanceOf(TypeError);
  });

  it("refuses a detached ArrayBuffer and a view of one with a TypeError", async () => {
    const buffer = new ArrayBuffer(4);
    structuredClone(buffer, { transfer: [buffer] });
    expect(await rejection(computeDigest(buffer))).toBeInstanceOf(TypeError);

    const backing = new ArrayBuffer(8);
    const view = new Uint8Array(backing, 2, 4);
    const dataView = new DataView(backing, 2, 4);
    structuredClone(backing, { transfer: [backing] });
    expect(await rejection(computeDigest(view))).toBeInstanceOf(TypeError);
    expect(await rejection(computeDigest(dataView))).toBeInstanceOf(TypeError);
  });

  it.each([null, 42, "SHA-256", []])(
    "refuses non-object options %j with a TypeError",
    async (options) => {
      expect(await rejection(computeDigest("abc", options as never))).toBeInstanceOf(TypeError);
    },
  );

  it.each(["MD5", "sha-256", "SHA256", "SHA-224", "SHA3-256", "__proto__", "toString"])(
    "refuses the algorithm %j with a RangeError",
    async (algorithm) => {
      expect(
        await rejection(computeDigest("abc", { algorithm: algorithm as DigestAlgorithm })),
      ).toBeInstanceOf(RangeError);
    },
  );

  it.each([
    ["no crypto", undefined],
    ["crypto without subtle, as on a page that isn't a secure context", { getRandomValues() {} }],
    ["subtle without digest", { subtle: {} }],
  ])("fails with UNSUPPORTED_ENVIRONMENT with %s", async (_, value) => {
    vi.stubGlobal("crypto", value);
    const error = await rejection(computeDigest("abc"));
    expect(isCryptoError(error, "UNSUPPORTED_ENVIRONMENT")).toBe(true);
    expect((error as { details: unknown }).details).toEqual({ feature: "crypto.subtle.digest" });
  });

  it("names the algorithm when Web Crypto refuses it", async () => {
    vi.spyOn(globalThis.crypto.subtle, "digest").mockRejectedValue(
      new DOMException("SHA-1 is disabled", "NotSupportedError"),
    );
    const error = await rejection(computeDigest("abc", { algorithm: "SHA-1" }));
    expect(isCryptoError(error, "UNSUPPORTED_ENVIRONMENT")).toBe(true);
    expect((error as { details: unknown }).details).toEqual({
      feature: "crypto.subtle.digest(SHA-1)",
    });
  });

  it("reports any other failure as UNKNOWN, with the platform's error as cause and no input", async () => {
    const failure = new DOMException("Operation failed", "OperationError");
    vi.spyOn(globalThis.crypto.subtle, "digest").mockRejectedValue(failure);
    const secret = "correct horse battery staple";
    const error = await rejection(computeDigest(secret));
    expect(isCryptoError(error, "UNKNOWN")).toBe(true);
    expect((error as Error).cause).toBe(failure);
    expect(
      JSON.stringify({ ...(error as object), message: (error as Error).message }),
    ).not.toContain("horse");
  });
});
