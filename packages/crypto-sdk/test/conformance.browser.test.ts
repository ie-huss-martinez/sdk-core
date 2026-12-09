import { describe, expect, it } from "vitest";
import compareVectors from "../conformance/hm-crypto-compare.json" with { type: "json" };
import digestVectors from "../conformance/hm-crypto-digest.json" with { type: "json" };
import passwordVectors from "../conformance/hm-crypto-password.json" with { type: "json" };
import uuidVectors from "../conformance/hm-crypto-uuid.json" with { type: "json" };
import { computeDigest, generatePassword, generateUuid } from "../src/index.js";
import {
  type CompareInput,
  type DigestInput,
  type PasswordInput,
  runCompare,
  runDigest,
  runPassword,
  runUuid,
  type UuidInput,
} from "./conformance/run.js";

/**
 * The conformance vectors in each browser engine. Digests come from the
 * engine's own Web Crypto, which Node's OpenSSL doesn't speak for, and
 * random values from its own crypto.getRandomValues. sdk-config's
 * conformance runner reads files with node:fs, so the vectors are imported
 * here instead.
 */

describe("hm-crypto-digest in this browser", () => {
  it.each(digestVectors.cases.map((vector) => [vector.name, vector] as const))(
    "%s",
    async (_, vector) => {
      expect(await runDigest(vector.input as DigestInput)).toEqual(vector.expected);
    },
  );
});

describe("hm-crypto-compare in this browser", () => {
  it.each(compareVectors.cases.map((vector) => [vector.name, vector] as const))(
    "%s",
    (_, vector) => {
      expect(runCompare(vector.input as CompareInput)).toEqual(vector.expected);
    },
  );
});

describe("hm-crypto-uuid in this browser", () => {
  it.each(uuidVectors.cases.map((vector) => [vector.name, vector] as const))("%s", (_, vector) => {
    expect(runUuid(vector.input as unknown as UuidInput)).toEqual(vector.expected);
  });
});

describe("hm-crypto-password in this browser", () => {
  it.each(passwordVectors.cases.map((vector) => [vector.name, vector] as const))(
    "%s",
    (_, vector) => {
      const result = runPassword(vector.input as PasswordInput) as typeof vector.expected;
      expect(result.password).toBe(vector.expected.password);
      expect(result.entropyBits).toBeCloseTo(vector.expected.entropyBits, 9);
    },
  );
});

describe("the platform's own sources in this browser", () => {
  it("has Web Crypto and a secure random source, so the defaults ran", async () => {
    expect((await computeDigest("abc")).hex).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(generateUuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(generatePassword().password).toHaveLength(20);
  });
});
