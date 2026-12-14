import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInBareRealm } from "@hussmartinez/sdk-config/testing/bare-realm";
import { build, type Rolldown } from "vite";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { entries } from "./vite.config.js";

/**
 * Builds the package in memory with its real Vite config, so these checks see
 * exactly what dist/ would contain without writing to it.
 */
async function buildInMemory(): Promise<Array<Rolldown.OutputChunk | Rolldown.OutputAsset>> {
  const result = await build({
    configFile: fileURLToPath(new URL("vite.config.ts", import.meta.url)),
    logLevel: "silent",
    build: { write: false },
  });
  const outputs = Array.isArray(result) ? result : [result];
  return outputs.flatMap((output) => ("output" in output ? output.output : []));
}

const files = await buildInMemory();
const chunks = files.filter((file): file is Rolldown.OutputChunk => file.type === "chunk");

describe("the built package", () => {
  it("has one entry, the headless core, and exports nothing else (sdk-core ADR 0070)", async () => {
    expect(Object.keys(entries)).toEqual(["index"]);
    const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
      exports: Record<string, unknown>;
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    expect(manifest.exports).toEqual({
      ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
      "./package.json": "./package.json",
    });
    // Types come first in the condition (ADR 0004).
    expect(Object.keys(manifest.exports["."] as object)[0]).toBe("types");
    // sdk-core alone, for the family's error class and messages (sdk-core
    // ADR 0070), and no peer.
    expect(manifest.dependencies ?? {}).toEqual({ "@hussmartinez/sdk-core": "workspace:^" });
    expect(manifest.peerDependencies ?? {}).toEqual({});
  });

  it("imports only sdk-core's root entry, emits no CSS and no client directive", () => {
    expect(files.filter((file) => file.fileName.endsWith(".css"))).toEqual([]);
    for (const chunk of chunks) {
      expect(
        chunk.imports.filter((name) => !name.startsWith("shared/")),
        chunk.fileName,
      ).toEqual(["@hussmartinez/sdk-core"]);
      expect(chunk.dynamicImports, chunk.fileName).toEqual([]);
      expect(chunk.code, chunk.fileName).not.toContain("use client");
    }
  });

  it("generates no code and touches no DOM or network API", () => {
    for (const chunk of chunks) {
      for (const name of [
        "eval(",
        "new Function",
        "document",
        "window",
        "fetch(",
        "XMLHttpRequest",
        "WebSocket",
        "navigator",
        "localStorage",
      ]) {
        expect(chunk.code, `${chunk.fileName} contains ${name}`).not.toContain(name);
      }
    }
  });

  it("reaches no random source but the platform's crypto.getRandomValues (sdk-core ADR 0070)", () => {
    for (const chunk of chunks) {
      for (const pattern of [/Math\s*\.\s*random/, /Math\s*\[/, /randomUUID/, /require\(/]) {
        expect(chunk.code, `${chunk.fileName} matches ${pattern}`).not.toMatch(pattern);
      }
      // The platform's crypto is read in one place, when a function needs it.
      expect(chunk.code.match(/globalThis\.crypto/g) ?? [], chunk.fileName).toHaveLength(1);
    }
  });

  it("leaks no local paths", () => {
    for (const chunk of chunks) {
      expect(chunk.code, chunk.fileName).not.toContain(process.cwd());
    }
  });
});

/**
 * Builds the package to a temporary folder inside the package, so the built
 * file can be imported as an application would.
 */
const temporaryBuild = (async () => {
  const parent = join(process.cwd(), "temp");
  await mkdir(parent, { recursive: true });
  const directory = await mkdtemp(join(parent, "build-test-"));
  await build({
    configFile: fileURLToPath(new URL("vite.config.ts", import.meta.url)),
    logLevel: "silent",
    build: { outDir: directory, emptyOutDir: true },
  });
  return directory;
})();

afterAll(async () => {
  await rm(await temporaryBuild, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("importing on a server", () => {
  it("imports without browser APIs and without any request, and works (ADR 0004, ADR 0012)", async () => {
    // The unit project runs in Node, without a DOM, as a server would.
    expect(globalThis).not.toHaveProperty("window");
    expect(globalThis).not.toHaveProperty("document");
    const network = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map((name) => {
      const stub = vi.fn();
      vi.stubGlobal(name, stub);
      return stub;
    });
    const url = pathToFileURL(join(await temporaryBuild, "index.js")).href;
    const module = (await import(url)) as typeof import("./src/index.js");
    expect(Object.keys(module).sort()).toEqual([
      "CryptoError",
      "MAX_PASSWORD_LENGTH",
      "MAX_UUID_COUNT",
      "MIN_PASSWORD_LENGTH",
      "compareDigest",
      "computeDigest",
      "cryptoMessages",
      "generatePassword",
      "generateUuid",
      "generateUuids",
      "isCryptoError",
    ]);
    const digest = await module.computeDigest("abc");
    expect(digest.hex).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(module.compareDigest(digest, digest.base64).matches).toBe(true);
    expect(module.generateUuid({ version: 7 })).toHaveLength(36);
    expect(module.generatePassword().password).toHaveLength(20);
    for (const stub of network) {
      expect(stub).not.toHaveBeenCalled();
    }
  });
});

describe("running on Hermes (sdk-core ADR 0069)", () => {
  it("works in a bare realm with the host's random source, and fails without one", async () => {
    const entry = join(await temporaryBuild, "index.js");
    const result = await runInBareRealm({
      entry: fileURLToPath(pathToFileURL(entry)),
      // A deterministic source and clock, as a host would pass a native
      // secure random module: the bare realm has no crypto.
      probe: `async (sdk) => {
        let next = 0;
        const random = { getRandomValues(bytes) { for (let i = 0; i < bytes.length; i++) bytes[i] = next++ % 256; } };
        const failure = (run) => { try { run(); return "no error"; } catch (error) { return { code: error.code, details: error.details }; } };
        let digestFailure;
        try { await sdk.computeDigest("abc"); } catch (error) { digestFailure = { code: error.code, details: error.details }; }
        const digest = { algorithm: "SHA-1", bytes: new Uint8Array(20).fill(171), hex: "", base64: "" };
        return {
          crypto: typeof crypto,
          textEncoder: typeof TextEncoder,
          uuid4: sdk.generateUuid({ random }),
          uuid7: sdk.generateUuids(2, { version: 7, random, clock: { now: () => 1645557742000 } }),
          password: sdk.generatePassword({ length: 8, characterSets: ["digits"], random }),
          compared: sdk.compareDigest(digest, "ABABABABABABABABABABABABABABABABABABABAB"),
          passwordWithoutSource: failure(() => sdk.generatePassword()),
          uuidWithoutSource: failure(() => sdk.generateUuid()),
          digestFailure,
        };
      }`,
    });
    expect(result).toEqual({
      crypto: "undefined",
      textEncoder: "undefined",
      uuid4: "00010203-0405-4607-8809-0a0b0c0d0e0f",
      // Bytes 16 to 25 for the first; the second adds bytes 26 to 29, plus one.
      // The password then takes bytes 30 to 37.
      uuid7: ["017f22e2-79b0-7011-9213-141516171819", "017f22e2-79b0-7011-9213-141530323437"],
      password: { password: "01234567", entropyBits: 8 * Math.log2(10) },
      compared: { matches: true, encoding: "hex", algorithm: "SHA-1" },
      passwordWithoutSource: {
        code: "UNSUPPORTED_ENVIRONMENT",
        details: { feature: "crypto.getRandomValues" },
      },
      uuidWithoutSource: {
        code: "UNSUPPORTED_ENVIRONMENT",
        details: { feature: "crypto.getRandomValues" },
      },
      digestFailure: {
        code: "UNSUPPORTED_ENVIRONMENT",
        details: { feature: "crypto.subtle.digest" },
      },
    });
  });
});
