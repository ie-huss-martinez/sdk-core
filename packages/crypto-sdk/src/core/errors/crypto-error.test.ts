import { deserializeError, isSdkError, SdkError, serializeError } from "@hussmartinez/sdk-core";
import { describe, expect, it } from "vitest";
import { CryptoError, isCryptoError, unsupported } from "./crypto-error.js";

describe("CryptoError", () => {
  it("is an SdkError with a code and details, and keeps them when serialised", () => {
    const error = unsupported("crypto.getRandomValues", "No secure random source.");
    expect(error).toBeInstanceOf(SdkError);
    expect(error).toMatchObject({
      name: "CryptoError",
      code: "UNSUPPORTED_ENVIRONMENT",
      details: { feature: "crypto.getRandomValues" },
    });
    const received = JSON.parse(JSON.stringify(serializeError(error)));
    const rebuilt = deserializeError(received, { errorClasses: { CryptoError } });
    expect(isCryptoError(rebuilt, "UNSUPPORTED_ENVIRONMENT")).toBe(true);
    expect(rebuilt.details).toEqual(error.details);
  });
});

describe("isCryptoError", () => {
  it("recognises a CryptoError, and checks its code when given one", () => {
    const error = new CryptoError("UNKNOWN", "Web Crypto failed.");
    expect(isCryptoError(error)).toBe(true);
    expect(isCryptoError(error, "UNKNOWN")).toBe(true);
    expect(isCryptoError(error, "UNSUPPORTED_ENVIRONMENT")).toBe(false);
    expect(isSdkError(error, "UNKNOWN")).toBe(true);
  });

  it("rejects other errors and forgeries", () => {
    expect(isCryptoError(new SdkError("UNKNOWN", "Other."))).toBe(false);
    expect(isCryptoError({ name: "CryptoError", code: "UNKNOWN", message: "forged" })).toBe(false);
    expect(isCryptoError(new Error("UNKNOWN"))).toBe(false);
    expect(isCryptoError(undefined)).toBe(false);
  });
});
