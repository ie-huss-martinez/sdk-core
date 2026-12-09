/**
 * Size budgets, of two kinds (sdk-core ADR 0055 and ADR 0056), in brotli.
 *
 * The entry budget (`entryBudget`) is a ceiling: the size of the built entry
 * as built, unminified, with everything in it but sdk-core, which stays an
 * import.
 *
 * Import budgets (`importBudget`) are what an application ships when it
 * imports part of the entry: bundled and minified with esbuild, without the
 * family's packages. The floor is the cheapest export, `DataError`; no
 * export costs 2 kB on its own, so each tool page's import is measured
 * instead, and what a page of every tool imports. Import limits are the
 * measurement rounded up to the next 0.1 kB, and the entry's to the next
 * 0.5 kB; a floor that moves is a leak to fix, never a budget to raise.
 * Measured at 0.1.0: the entry 8.53 kB, DataError 0.1 kB, formatJson
 * 1.77 kB, Base64 2.13 kB, URL encoding 1.64 kB, parseTimestamp 1.78 kB,
 * parseUuid 1.46 kB, and everything with dataMessages 6.73 kB.
 * `pnpm exec hm-size --exports dist/index.js` lists every export's cost.
 */
import { entryBudget, importBudget } from "@hussmartinez/sdk-config/size";

const core = "dist/index.js";

export default [
  entryBudget({ name: "Core (.), as built", entry: core, limit: "9 kB" }),
  importBudget({
    name: "Core: floor (DataError)",
    entry: core,
    imports: "{ DataError }",
    limit: "0.2 kB",
  }),
  importBudget({ name: "Core: JSON", entry: core, imports: "{ formatJson }", limit: "1.8 kB" }),
  importBudget({
    name: "Core: Base64",
    entry: core,
    imports: "{ encodeBase64, decodeBase64, decodeBase64ToText }",
    limit: "2.2 kB",
  }),
  importBudget({
    name: "Core: URL encoding",
    entry: core,
    imports: "{ encodeUrlComponent, decodeUrlComponent }",
    limit: "1.7 kB",
  }),
  importBudget({
    name: "Core: timestamps",
    entry: core,
    imports: "{ parseTimestamp }",
    limit: "1.8 kB",
  }),
  importBudget({ name: "Core: UUIDs", entry: core, imports: "{ parseUuid }", limit: "1.5 kB" }),
  importBudget({
    // A page of every tool, showing failures with the catalogue.
    name: "Core: every tool and dataMessages",
    entry: core,
    imports:
      "{ formatJson, encodeBase64, decodeBase64, decodeBase64ToText, encodeUrlComponent, decodeUrlComponent, parseTimestamp, parseUuid, dataMessages }",
    limit: "6.8 kB",
  }),
];
