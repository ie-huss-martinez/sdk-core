/**
 * Size budgets, of two kinds (sdk-core ADR 0055 and ADR 0056), in brotli.
 *
 * The entry budget (`entryBudget`) is a ceiling: the size of the built entry
 * as built, unminified, with everything in it. sdk-core, its one
 * dependency, stays an import and isn't counted.
 *
 * Import budgets (`importBudget`) are what an application ships when it
 * imports part of the entry: bundled and minified with esbuild, without the
 * family's packages. The floor is a constant, which must cost next to
 * nothing: it catches module-level code that every import would carry, as
 * an `Object.keys` call once did. Then each tool's function on its own, and
 * what a tools site imports. Import limits are the measurement rounded up
 * to the next 0.1 kB, and the entry's to the next 0.5 kB; a floor that moves
 * is a leak to fix, never a budget to raise. Measured at 0.1.0: the entry
 * 4.41 kB, MAX_UUID_COUNT 32 B, compareDigest 0.65 kB, computeDigest
 * 1.1 kB, generateUuids 1.13 kB, generatePassword 1.24 kB, and everything
 * a tools site uses 3.17 kB.
 * `pnpm exec hm-size --exports dist/index.js` lists every export's cost.
 */
import { entryBudget, importBudget } from "@hussmartinez/sdk-config/size";

const core = "dist/index.js";

export default [
  entryBudget({ name: "Core (.), as built", entry: core, limit: "4.5 kB" }),
  importBudget({
    name: "Core: the floor, a constant",
    entry: core,
    imports: "{ MAX_UUID_COUNT }",
    limit: "0.1 kB",
  }),
  importBudget({
    name: "Core: compareDigest",
    entry: core,
    imports: "{ compareDigest }",
    limit: "0.7 kB",
  }),
  importBudget({
    name: "Core: computeDigest",
    entry: core,
    imports: "{ computeDigest }",
    limit: "1.2 kB",
  }),
  importBudget({
    name: "Core: generateUuids",
    entry: core,
    imports: "{ generateUuids }",
    limit: "1.2 kB",
  }),
  importBudget({
    name: "Core: generatePassword",
    entry: core,
    imports: "{ generatePassword }",
    limit: "1.3 kB",
  }),
  importBudget({
    // What a tools site imports: the three tools, their errors' text and
    // the check for them.
    name: "Core: a tools site",
    entry: core,
    imports:
      "{ compareDigest, computeDigest, cryptoMessages, generatePassword, generateUuids, isCryptoError }",
    limit: "3.3 kB",
  }),
];
