import { describe, expect, it } from "vitest";
import base64Vectors from "../conformance/hm-data-base64.json" with { type: "json" };
import jsonVectors from "../conformance/hm-data-json.json" with { type: "json" };
import timestampVectors from "../conformance/hm-data-timestamp.json" with { type: "json" };
import urlVectors from "../conformance/hm-data-url.json" with { type: "json" };
import {
  type Base64Input,
  type JsonInput,
  runBase64,
  runJson,
  runTimestamp,
  runUrl,
  type TimestampInput,
  type UrlInput,
} from "./conformance/subjects.js";

/**
 * The conformance vectors in each browser engine (sdk-core ADR 0070). data-sdk
 * uses nothing an engine supplies beyond the language, so every engine must
 * give exactly the same results. sdk-config's conformance runner reads files
 * with node:fs, so the vectors are imported here instead, and compared with
 * toEqual.
 */

const subjects = [
  ["hm-data-json", jsonVectors.cases, (input: unknown) => runJson(input as JsonInput)],
  ["hm-data-base64", base64Vectors.cases, (input: unknown) => runBase64(input as Base64Input)],
  ["hm-data-url", urlVectors.cases, (input: unknown) => runUrl(input as UrlInput)],
  [
    "hm-data-timestamp",
    timestampVectors.cases,
    (input: unknown) => runTimestamp(input as TimestampInput),
  ],
] as const;

for (const [subject, cases, run] of subjects) {
  describe(`${subject} in this browser`, () => {
    it.each(cases.map((vector) => [vector.name, vector] as const))("%s", (_, vector) => {
      expect(run(vector.input)).toEqual(vector.expected);
    });
  });
}
