/**
 * Size budgets, of two kinds (sdk-core ADR 0055 and ADR 0056), in brotli.
 *
 * The entry budget (`entryBudget`) is a ceiling: the size of the built entry
 * as built, unminified, with everything in it.
 *
 * Import budgets (`importBudget`) are what an application ships when it
 * imports part of the entry: bundled and minified with esbuild. The three
 * functions share the Unicode character classes and the line splitter, and
 * have no dependency, so each is measured on its own, which also makes the
 * cheapest of them the floor. Import limits are the measurement rounded up
 * to the next 0.1 kB, and the entry's to the next 0.5 kB; a floor that moves
 * is a leak to fix, never a budget to raise. Measured at 0.1.0: the entry
 * 3.27 kB, transformLines 0.9 kB, convertCase 1.12 kB, countText 1.26 kB
 * and all three 2.37 kB.
 * `pnpm exec hm-size --exports dist/index.js` lists every export's cost.
 */
import { entryBudget, importBudget } from "@hussmartinez/sdk-config/size";

const core = "dist/index.js";

export default [
  entryBudget({ name: "Core (.), as built", entry: core, limit: "3.5 kB" }),
  importBudget({
    name: "Core: transformLines",
    entry: core,
    imports: "{ transformLines }",
    limit: "0.9 kB",
  }),
  importBudget({
    name: "Core: convertCase",
    entry: core,
    imports: "{ convertCase }",
    limit: "1.2 kB",
  }),
  importBudget({
    name: "Core: countText",
    entry: core,
    imports: "{ countText }",
    limit: "1.3 kB",
  }),
  importBudget({
    // What a text tools page imports: everything.
    name: "Core: all three functions",
    entry: core,
    imports: "{ convertCase, countText, transformLines }",
    limit: "2.4 kB",
  }),
];
