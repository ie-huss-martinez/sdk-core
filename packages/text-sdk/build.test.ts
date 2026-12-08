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
    // No dependency of any kind: the core is self-contained.
    expect(manifest.dependencies ?? {}).toEqual({});
    expect(manifest.peerDependencies ?? {}).toEqual({});
  });

  it("imports nothing, emits no CSS and no client directive", () => {
    expect(files.filter((file) => file.fileName.endsWith(".css"))).toEqual([]);
    for (const chunk of chunks) {
      expect(
        chunk.imports.filter((name) => !name.startsWith("shared/")),
        chunk.fileName,
      ).toEqual([]);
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
    expect(Object.keys(module).sort()).toEqual(["convertCase", "countText", "transformLines"]);
    expect(module.countText("Hello there.").words).toBe(2);
    expect(module.convertCase("Hello there", "kebab")).toBe("hello-there");
    expect(module.transformLines("b\na", { sort: "ascending" })).toBe("a\nb");
    for (const stub of network) {
      expect(stub).not.toHaveBeenCalled();
    }
  });
});

describe("running on Hermes (sdk-core ADR 0069)", () => {
  it("works in a bare realm, with no Intl, and falls back to its documented rules", async () => {
    const entry = join(await temporaryBuild, "index.js");
    const result = await runInBareRealm({
      entry: fileURLToPath(pathToFileURL(entry)),
      probe: `(sdk) => ({
        intl: typeof Intl,
        counts: sdk.countText("Caf\\u00e9 au lait. Merci !\\n\\nNext"),
        sorted: sdk.transformLines("b\\nB\\na\\n", { sort: "ascending", caseSensitive: false }),
        snake: sdk.convertCase("XMLHttpRequest status", "snake"),
        title: sdk.convertCase("hello wORLD", "title"),
      })`,
    });
    expect(result).toEqual({
      intl: "undefined",
      // The basic rules, which Intl.Segmenter's absence selects, and says so.
      counts: {
        characters: 27,
        charactersWithoutSpaces: 21,
        words: 5,
        sentences: 3,
        lines: 3,
        paragraphs: 2,
        readingTimeSeconds: 2,
        segmentation: "basic",
      },
      // Without Intl.Collator: code units, case folded, and stable.
      sorted: "a\nb\nB\n",
      snake: "xml_http_request_status",
      title: "Hello World",
    });
  });
});
