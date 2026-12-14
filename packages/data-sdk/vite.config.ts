import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const manifest = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8")) as {
  dependencies?: Record<string, string>;
};

/**
 * The packages the build leaves to the application, so it installs one copy
 * of each: sdk-core, for `DataError`'s base class, limits and messages.
 */
export const externalPackages = Object.keys(manifest.dependencies ?? {});
const isExternal = (id: string): boolean =>
  externalPackages.some((name) => id === name || id.startsWith(`${name}/`));

/**
 * One built file per public entry point (ADR 0004). data-sdk has one: the
 * headless core (sdk-core ADR 0070).
 */
export const entries = {
  index: "src/index.ts",
} as const;

// Library build: unminified ES modules with source maps, so that consumers'
// bundlers can tree-shake and minify them. There is no CSS: data-sdk renders
// nothing.
export default defineConfig({
  build: {
    lib: {
      entry: entries,
      formats: ["es"],
    },
    target: "es2022",
    minify: false,
    sourcemap: true,
    rolldownOptions: {
      external: isExternal,
      output: {
        chunkFileNames: "shared/[name]-[hash].js",
        // TSDoc reaches users through the .d.ts files and the source maps, so
        // the JavaScript keeps only legal and @__PURE__ annotation comments.
        comments: { legal: true, annotation: true, jsdoc: false },
      },
    },
  },
});
