import { browserInstances } from "@hussmartinez/sdk-config/testing/browser-instances";
import { testBrowsers } from "@hussmartinez/sdk-config/testing/browsers";
import { browserTimeouts, unitTimeouts } from "@hussmartinez/sdk-config/testing/timeouts";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Unit tests run in Node, without a DOM. The browser project runs the
// conformance vectors in each engine, because counting and sorting rest on
// the engine's own Intl.Segmenter and Intl.Collator: Chromium locally, all
// three in CI or with --mode all-browsers, Chromium only on a draft pull
// request (sdk-config's testBrowsers, sdk-core ADR 0068).
export default defineConfig(({ mode }) => {
  const browsers = testBrowsers({ all: mode === "all-browsers" });
  return {
    test: {
      projects: [
        {
          test: {
            name: "unit",
            // The family's limits (sdk-core ADR 0057): only a hang fails.
            ...unitTimeouts,
            // build.test.ts checks the built package, so it sits next to the
            // Vite config rather than in src/. test/ holds the conformance
            // vectors' runner.
            include: ["src/**/*.test.ts", "*.test.ts", "test/**/*.test.ts"],
            exclude: ["**/*.browser.test.ts"],
            environment: "node",
          },
        },
        {
          test: {
            name: "browser",
            ...browserTimeouts,
            // Refuses to start outside the pinned browser test image or CI
            // (sdk-core ADR 0049). The unit project above still runs anywhere.
            globalSetup: ["@hussmartinez/sdk-config/testing/require-image"],
            include: ["test/**/*.browser.test.ts"],
            browser: {
              enabled: true,
              headless: true,
              provider: playwright(),
              instances: browserInstances(browsers),
            },
          },
        },
      ],
    },
  };
});
