import { createMessages, sdkCoreMessages } from "@hussmartinez/sdk-core";
import { describe, expect, it } from "vitest";
import { decodeBase64 } from "../core/base64/base64.js";
import type {
  Base64Reason,
  DataErrorCode,
  JsonSyntaxReason,
  TimestampReason,
  UuidReason,
} from "../core/errors/data-error.js";
import { formatJson } from "../core/json/format-json.js";
import { parseTimestamp } from "../core/timestamp/parse-timestamp.js";
import { decodeUrlComponent } from "../core/url/url-component.js";
import { dataMessages } from "./en.js";

// Listing every code and reason here makes the type checker fail when one is
// added without being listed, and the test fail when its text is missing.
const ALL_CODES: Record<DataErrorCode, true> = {
  UNKNOWN: true,
  ABORTED: true,
  TIMEOUT: true,
  WORKER_START_FAILED: true,
  WORKER_PROTOCOL_MISMATCH: true,
  WORKER_CRASHED: true,
  WORKER_TERMINATED: true,
  WORKER_METHOD_NOT_FOUND: true,
  WORKER_DATA_NOT_CLONEABLE: true,
  UNSUPPORTED_ENVIRONMENT: true,
  FILE_TOO_LARGE: true,
  TOO_MANY_FILES: true,
  DECODED_SIZE_TOO_LARGE: true,
  PROCESSING_TIME_EXCEEDED: true,
  INVALID_JSON: true,
  JSON_TOO_DEEP: true,
  INVALID_BASE64: true,
  INVALID_UTF8: true,
  LONE_SURROGATE: true,
  INVALID_PERCENT_ENCODING: true,
  INVALID_TIMESTAMP: true,
  INVALID_UUID: true,
  OUTPUT_TOO_LARGE: true,
};
const JSON_REASONS: Record<JsonSyntaxReason, true> = {
  empty: true,
  "unexpected-end": true,
  "unexpected-character": true,
  "trailing-comma": true,
  "trailing-content": true,
  "invalid-number": true,
  "invalid-escape": true,
  "control-character": true,
};
const BASE64_REASONS: Record<Base64Reason, true> = {
  "invalid-character": true,
  "mixed-alphabet": true,
  "invalid-padding": true,
  "invalid-length": true,
  "trailing-bits": true,
};
const TIMESTAMP_REASONS: Record<TimestampReason, true> = {
  empty: true,
  "invalid-number": true,
  "invalid-date-time": true,
  "missing-offset": true,
  "too-precise": true,
  "out-of-range": true,
};
const UUID_REASONS: Record<UuidReason, true> = {
  "invalid-character": true,
  "invalid-length": true,
  "unclosed-brace": true,
};

describe("dataMessages", () => {
  it("has text for every code and every reason", () => {
    for (const code of Object.keys(ALL_CODES)) {
      expect(dataMessages, code).toHaveProperty([`errors.${code}`]);
    }
    for (const [code, reasons] of [
      ["INVALID_JSON", JSON_REASONS],
      ["INVALID_BASE64", BASE64_REASONS],
      ["INVALID_TIMESTAMP", TIMESTAMP_REASONS],
      ["INVALID_UUID", UUID_REASONS],
    ] as const) {
      for (const reason of Object.keys(reasons)) {
        expect(dataMessages, reason).toHaveProperty([`errors.${code}.${reason}`]);
      }
    }
  });

  it("holds only sdk-core's text and errors: no interface text (sdk-core ADR 0059)", () => {
    const core = new Set(Object.keys(sdkCoreMessages));
    const stray = Object.keys(dataMessages).filter(
      (key) => !core.has(key) && !key.startsWith("errors."),
    );
    expect(stray).toEqual([]);
  });

  it("is a valid catalogue", () => {
    expect(() => createMessages(dataMessages)).not.toThrow();
  });

  it("describes failures from their details, with where they are", () => {
    const messages = createMessages(dataMessages, { locale: "en" });
    const text = (result: { ok: boolean; error?: unknown }) => messages.error(result.error);
    expect(text(formatJson("[1,\n 2,]"))).toBe(
      "Remove the comma before the closing bracket at line 2, column 4.",
    );
    expect(text(formatJson("[[]]", { limits: { maxJsonDepth: 1 } }))).toBe(
      "This JSON nests too deeply at line 1, column 2. The most levels allowed is 1.",
    );
    expect(text(decodeBase64("+/-_"))).toContain("line 1, column 3");
    expect(text(decodeUrlComponent("100%"))).toContain("line 1, column 4");
    expect(text(parseTimestamp("2023-11-14T22:13:20"))).toContain("Add a time zone");
    expect(text(formatJson("1234", { indent: 0, limits: { maxOutputLength: 2 } }))).toBe(
      "The result would be 4 characters long, which is over the limit of 2.",
    );
  });
});
