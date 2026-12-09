import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  compareDigest,
  computeDigest,
  generatePassword,
  generateUuid,
  generateUuids,
  isCryptoError,
} from "./index.js";

/**
 * No code path reaches a random source that isn't secure (sdk-core ADR
 * 0070). Three proofs:
 *
 * 1. The source never names one: no Math.random, and no global random
 *    source but crypto.getRandomValues (the build test checks the built
 *    file too).
 * 2. Every function that draws random values runs with Math.random made to
 *    throw.
 * 3. Without crypto.getRandomValues and without a random option, every such
 *    function fails with UNSUPPORTED_ENVIRONMENT, rather than producing
 *    anything.
 */

const SOURCE = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

const RANDOM_FUNCTIONS = {
  generatePassword: () => generatePassword(),
  "generatePassword, no set required": () => generatePassword({ requireEachSet: false }),
  generateUuid: () => generateUuid(),
  "generateUuid, version 7": () => generateUuid({ version: 7 }),
  generateUuids: () => generateUuids(3),
  "generateUuids, version 7": () => generateUuids(3, { version: 7 }),
};

const NON_CLOCK_FUNCTIONS = {
  generatePassword: () => generatePassword(),
  generateUuid: () => generateUuid(),
  generateUuids: () => generateUuids(3),
};

describe("the package's source", () => {
  it("names no random source but the platform's crypto.getRandomValues", () => {
    const files = sourceFiles(SOURCE);
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      // The code without its comments, which do name Math.random, to say
      // it's never used.
      const text = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      // Every Math reference in src/ must be one of the pure numeric helpers
      // below — blocking Math.random, Math["random"], destructuring or aliasing.
      for (const match of text.matchAll(/\bMath\b(?:\.(\w+))?/g)) {
        expect(match[1], `${file}: ${match[0]}`).toMatch(/^(?:floor|log2|min)$/);
      }
      expect(text, file).not.toMatch(/randomUUID|randomBytes\s*\(\s*\)|node:crypto|require\(/);
      expect(text, file).not.toMatch(/\bperformance\b/);
      if (!file.endsWith("generate-uuid.ts")) {
        expect(text, file).not.toMatch(/\bDate\b/);
      }
    }
  });
});

describe("with Math.random, Date.now and performance.now blocked", () => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random was called");
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(Object.entries(RANDOM_FUNCTIONS))("%s still works without Math.random", (_, run) => {
    expect(run).not.toThrow();
    expect(Math.random).not.toHaveBeenCalled();
  });

  it.each(Object.entries(NON_CLOCK_FUNCTIONS))(
    "%s never reads Date.now or performance.now",
    (_, run) => {
      vi.spyOn(Date, "now").mockImplementation(() => {
        throw new Error("Date.now was called");
      });
      vi.spyOn(performance, "now").mockImplementation(() => {
        throw new Error("performance.now was called");
      });
      expect(run).not.toThrow();
      expect(Date.now).not.toHaveBeenCalled();
      expect(performance.now).not.toHaveBeenCalled();
    },
  );

  it("digests still work", async () => {
    const digest = await computeDigest("abc");
    expect(compareDigest(digest, digest.hex).matches).toBe(true);
    expect(Math.random).not.toHaveBeenCalled();
  });
});

describe("without crypto", () => {
  beforeEach(() => {
    vi.stubGlobal("crypto", undefined);
    vi.spyOn(Math, "random");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(Object.entries(RANDOM_FUNCTIONS))("%s fails with UNSUPPORTED_ENVIRONMENT", (_, run) => {
    let thrown: unknown;
    try {
      run();
    } catch (error) {
      thrown = error;
    }
    expect(isCryptoError(thrown, "UNSUPPORTED_ENVIRONMENT")).toBe(true);
    expect((thrown as { details: unknown }).details).toEqual({ feature: "crypto.getRandomValues" });
    expect(Math.random).not.toHaveBeenCalled();
  });

  it("computeDigest fails with UNSUPPORTED_ENVIRONMENT", async () => {
    await expect(computeDigest("abc")).rejects.toSatisfy((error) =>
      isCryptoError(error, "UNSUPPORTED_ENVIRONMENT"),
    );
  });
});
