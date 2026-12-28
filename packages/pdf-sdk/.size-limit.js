import { entryBudget, importBudget } from "@hussmartinez/sdk-config/size";

/**
 * Size budgets (sdk-core ADR 0015, ADR 0055 and ADR 0056), in brotli.
 *
 * - **Entry ceilings** measure each built entry and the chunks it loads up
 *   front, as built. They bound what any application receives.
 * - **Import budgets** measure what an application ships when it imports
 *   part of an entry: bundled and minified, without React, the family's
 *   packages and the entry's lazy chunks. Each entry that comes apart has a
 *   floor, each export well above it, and a typical application's set.
 *   A floor's limit is its measurement rounded up to the next 0.1 kB, and
 *   any other to the next 0.5 kB. A floor that moves is a leak to fix,
 *   never a budget to raise.
 * - **Lazy chunks** have budgets of their own, measured as built: worker,
 *   WebAssembly and pdf.js code loads with import(), in dist/lazy.
 *
 * The element entry registers nothing yet, so it has only a ceiling.
 */

/**
 * An import budget, bundled as a host's bundler would: without this
 * repository's tsconfig, whose paths point the package's own imports, such
 * as #hm-pdf-render-worker, at the source for TypeScript. A host resolves
 * them through package.json's imports, to the lazy chunks the budget leaves
 * out (sdk-core ADR 0060).
 */
const forHosts = (budget) =>
  importBudget({
    ...budget,
    modifyEsbuildConfig: (config) => ({ ...config, tsconfigRaw: "{}" }),
  });

/** A budget measured on the built files, not bundled by esbuild. */
const built = (budget) => ({ ...budget, brotli: true, disablePlugins: ["@size-limit/esbuild"] });

export default [
  // The server-safe core (.).
  // 14.8 kB, then 15.35 kB with passwords (docs/adr/0013): the session's and
  // the adapters' handling, and one error text.
  entryBudget({ name: "Core (.), as built", entry: "dist/index.js", limit: "15.5 kB" }),
  forHosts({
    // The floor: the error class, which a host uses to show the session's errors.
    name: "Core: the floor, PdfError",
    entry: "dist/index.js",
    imports: "{ PdfError }",
    limit: "0.1 kB",
  }),
  forHosts({
    // 6.36 kB, then 6.7 kB with passwords (docs/adr/0013): opening without
    // and then with one, the reason for a wrong one, and what an export keeps.
    name: "Core: createPdfSession",
    entry: "dist/index.js",
    imports: "{ createPdfSession }",
    limit: "7 kB",
  }),
  forHosts({
    name: "Core: createPdfJsEngine",
    entry: "dist/index.js",
    imports: "{ createPdfJsEngine }",
    limit: "4 kB",
  }),
  forHosts({
    name: "Core: readPdfPlanDocument",
    entry: "dist/index.js",
    imports: "{ readPdfPlanDocument }",
    limit: "3 kB",
  }),
  forHosts({
    // What a headless editor uses together: a session over the engine and
    // processor. 9.29 kB, then 9.71 kB with passwords (docs/adr/0013): the
    // session's 0.34 kB and the engine's 0.15 kB.
    name: "Core: an editor's set",
    entry: "dist/index.js",
    imports: "{ createPdfSession, createPdfJsEngine, createPdfProcessor }",
    limit: "10 kB",
  }),

  // The React entry (./react).
  entryBudget({ name: "React (./react), as built", entry: "dist/react.js", limit: "40 kB" }),
  forHosts({
    // The floor: the components' catalogue, which every component reads.
    // 1.66 kB, then 1.85 kB with the text of the password and download
    // dialogs (docs/adr/0013): fifteen sentences, and nothing but text. The
    // floor is the catalogue, so its text is what it measures, not a leak.
    // 1.95 kB with the properties column's and the start's text (docs/adr/0014):
    // fifteen more sentences.
    name: "React: the floor, pdfEditorMessages",
    entry: "dist/react.js",
    imports: "{ pdfEditorMessages }",
    limit: "2 kB",
  }),
  forHosts({
    // 4.17 kB, then 4.53 kB with the catalogue's text for the editor on ui's
    // frame (docs/adr/0012): levels, start cards and settings, about 0.3 kB.
    name: "React: PdfThumbnails",
    entry: "dist/react.js",
    imports: "{ PdfThumbnails }",
    limit: "5 kB",
  }),
  forHosts({
    // 4.86 kB, then 5.05 kB with the catalogue's text for the password and
    // download dialogs (docs/adr/0013), as the floor.
    name: "React: PdfViewer",
    entry: "dist/react.js",
    imports: "{ PdfViewer }",
    limit: "5.5 kB",
  }),
  forHosts({
    // A session from the provider brings the engine and processor factories.
    // 10.18 kB, then 10.57 kB with the catalogue's text for the editor on
    // ui's frame (docs/adr/0012), then 11.18 kB with passwords
    // (docs/adr/0013): the session's and the engine's 0.4 kB and 0.2 kB of text.
    name: "React: PdfSessionProvider",
    entry: "dist/react.js",
    imports: "{ PdfSessionProvider }",
    limit: "11.5 kB",
  }),
  forHosts({
    // What a typical application imports: the whole editor. 17.91 kB, then
    // 20.85 kB on ui's frame (docs/adr/0012): about 2.6 kB of the editor's
    // own code for the tools panel and palette lists, start cards that always
    // reach their tool, preferences the page's theme, density and motion
    // pass through until chosen, settings that show the values in effect,
    // and toasts, and 0.3 kB of text. ui's
    // components count in ui's budgets, not here. Then 22.35 kB with
    // passwords (docs/adr/0013): the password dialog and the prompt that
    // retries an open, the download's choice and notice, the session's and the engine's
    // 0.4 kB and 0.2 kB of text. Then 23 kB with the properties column
    // (docs/adr/0014): its component, the save state that feeds it, and 0.2 kB
    // of text.
    name: "React: PdfEditor",
    entry: "dist/react.js",
    imports: "{ PdfEditor }",
    limit: "23.5 kB",
  }),

  // The element entry (./element): it registers nothing yet.
  entryBudget({ name: "Element (./element), as built", entry: "dist/element.js", limit: "40 kB" }),

  built({ name: "Stylesheet (./styles.css)", path: "dist/styles.css", limit: "10 kB" }),
  built({
    // pdf.js's display layer, loaded on the first open (docs/adr/0001).
    // pdf.js 6.5.438 measures 124 kB; the budget leaves room for patch
    // releases, not for a second engine.
    name: "pdf.js display layer (lazy)",
    path: "dist/lazy/runtime-*.js",
    limit: "135 kB",
  }),
  built({
    // pdf.js's worker, inlined as a minified string (docs/adr/0002). It
    // measures 304 kB with pdf.js 6.5.438. Self-hosting applications never
    // load it.
    name: "pdf.js worker, inlined (lazy)",
    path: "dist/lazy/render-worker.js",
    limit: "330 kB",
  }),
  built({
    // The names of pdf.js's inlined data files, loaded the first time a
    // document needs one (docs/adr/0002). Each file is its own chunk, from
    // 0.2 kB to 70 kB, loaded only by the documents that need it.
    name: "pdf.js data index (lazy)",
    path: "dist/lazy/inline-data.js",
    limit: "4 kB",
  }),
  built({
    // The processing worker, inlined as a string, loaded on the first build:
    // qpdf's WebAssembly as base64, pdfstudio, pdf-lib and the pipeline
    // (docs/adr/0001, docs/adr/0002). It measures 893 kB, of which qpdf's
    // WebAssembly is about 690 kB.
    name: "Processing worker with qpdf, inlined (lazy)",
    path: "dist/lazy/processing-worker.js",
    limit: "980 kB",
  }),
  built({
    // The self-hosted processing worker, without qpdf.wasm, which it fetches
    // from its own directory (docs/adr/0007). It measures 226 kB.
    name: "Processing worker, self-hosted",
    path: "dist/assets/processing/processing.worker.js",
    limit: "250 kB",
  }),
];
