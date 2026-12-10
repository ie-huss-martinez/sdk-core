import { createMessages, sdkCoreMessages } from "@hussmartinez/sdk-core";
import { describe, expect, it } from "vitest";
import { unsupported } from "../core/errors/crypto-error.js";
import { cryptoMessages } from "./en.js";

describe("cryptoMessages", () => {
  it("holds sdk-core's keys and nothing else (STANDARDS: <kind>Messages)", () => {
    expect(Object.keys(cryptoMessages).sort()).toEqual(Object.keys(sdkCoreMessages).sort());
  });

  it("says what usually causes UNSUPPORTED_ENVIRONMENT here", () => {
    const messages = createMessages(cryptoMessages, { locale: "en" });
    expect(messages.error(unsupported("crypto.subtle.digest", "No Web Crypto."))).toBe(
      "This device can't make secure random values or hashes here. In a browser, open the page over HTTPS, or update the browser.",
    );
  });
});
