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
  it("has one entry, the headless core, and depends on sdk-core alone (sdk-core ADR 0070)", async () => {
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
    // sdk-core, for DataError's base class, limits and messages (ADR 0070),
    // and nothing else.
    expect(Object.keys(manifest.dependencies ?? {})).toEqual(["@hussmartinez/sdk-core"]);
    expect(manifest.peerDependencies ?? {}).toEqual({});
  });

  it("imports only sdk-core's root entry, and emits no CSS and no client directive", () => {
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
      ]) {
        expect(chunk.code, `${chunk.fileName} contains ${name}`).not.toContain(name);
      }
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
      "DataError",
      "dataLimitDefinitions",
      "dataLimits",
      "dataMessages",
      "decodeBase64",
      "decodeBase64ToText",
      "decodeUrlComponent",
      "encodeBase64",
      "encodeUrlComponent",
      "formatJson",
      "isDataError",
      "parseTimestamp",
      "parseUuid",
    ]);
    expect(module.formatJson("[1]", { indent: 0 })).toEqual({ ok: true, value: "[1]" });
    expect(module.encodeBase64("hi")).toEqual({ ok: true, value: "aGk=" });
    for (const stub of network) {
      expect(stub).not.toHaveBeenCalled();
    }
  });
});

describe("running on Hermes (sdk-core ADR 0069)", () => {
  it("works in a bare realm, with no TextEncoder, atob, Intl or URL, exactly as in Node", async () => {
    const entry = join(await temporaryBuild, "index.js");
    const result = await runInBareRealm({
      entry: fileURLToPath(pathToFileURL(entry)),
      probe: `(sdk) => {
        const shape = (result) => result.ok
          ? { value: result.value instanceof Uint8Array ? Array.from(result.value) : result.value }
          : { code: result.error.code, name: result.error.name, details: result.error.details, data: sdk.isDataError(result.error) };
        return {
          globals: [typeof Intl, typeof TextEncoder, typeof TextDecoder, typeof atob, typeof URL],
          json: shape(sdk.formatJson('{"n":9007199254740993,"e":"\\\\u00e9"}')),
          badJson: shape(sdk.formatJson("[1,\\n 2,]")),
          base64: shape(sdk.encodeBase64("h\u00e9llo \ud83d\ude80")),
          bytes: shape(sdk.decodeBase64("-_8")),
          text: shape(sdk.decodeBase64ToText("aMOpbGxvIPCfmoA=")),
          badText: shape(sdk.decodeBase64ToText("/w==")),
          url: shape(sdk.encodeUrlComponent("caf\u00e9 & co")),
          badUrl: shape(sdk.decodeUrlComponent("%C3")),
          time: shape(sdk.parseTimestamp("2023-11-14T23:13:20.5+01:00")),
          uuid: shape(sdk.parseUuid("017F22E2-79B0-7CC3-98C4-DC0C0C07398F")),
        };
      }`,
    });
    expect(result).toEqual({
      globals: ["undefined", "undefined", "undefined", "undefined", "undefined"],
      json: { value: '{\n  "n": 9007199254740993,\n  "e": "\\u00e9"\n}' },
      badJson: {
        code: "INVALID_JSON",
        name: "DataError",
        details: { reason: "trailing-comma", offset: 7, line: 2, column: 4 },
        data: true,
      },
      base64: { value: "aMOpbGxvIPCfmoA=" },
      bytes: { value: [251, 255] },
      text: { value: "h\u00e9llo \ud83d\ude80" },
      badText: { code: "INVALID_UTF8", name: "DataError", details: { byteOffset: 0 }, data: true },
      url: { value: "caf%C3%A9%20%26%20co" },
      badUrl: {
        code: "INVALID_UTF8",
        name: "DataError",
        details: { offset: 0, line: 1, column: 1 },
        data: true,
      },
      time: {
        value: {
          readAs: "iso-8601",
          seconds: "1700000000.5",
          milliseconds: "1700000000500",
          microseconds: "1700000000500000",
          nanoseconds: "1700000000500000000",
          iso: "2023-11-14T22:13:20.500Z",
        },
      },
      uuid: {
        value: {
          uuid: "017f22e2-79b0-7cc3-98c4-dc0c0c07398f",
          version: 7,
          variant: "rfc9562",
          timestamp: {
            readAs: "milliseconds",
            seconds: "1645557742",
            milliseconds: "1645557742000",
            microseconds: "1645557742000000",
            nanoseconds: "1645557742000000000",
            iso: "2022-02-22T19:22:22Z",
          },
        },
      },
    });
  });
});
