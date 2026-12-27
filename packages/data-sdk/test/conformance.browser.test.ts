import { describe, expect, it } from "vitest";
import base64Vectors from "../conformance/hm-data-base64.json" with { type: "json" };
import jsonVectors from "../conformance/hm-data-json.json" with { type: "json" };
import timestampVectors from "../conformance/hm-data-timestamp.json" with { type: "json" };
import urlVectors from "../conformance/hm-data-url.json" with { type: "json" };
import uuidVectors from "../conformance/hm-data-uuid.json" with { type: "json" };
import {
  type Base64Input,
  type JsonInput,
  runBase64,
  runJson,
  runTimestamp,
  runUrl,
  runUuid,
  type TimestampInput,
  type UrlInput,
  type UuidInput,
} from "./conformance/subjects.js";

/**
 * The conformance vectors in each browser engine (sdk-core ADR 0070). data-sdk
 * uses nothing an engine supplies beyond the language, so every engine must
 * give exactly the same results. sdk-config's conformance runner reads files
 * with node:fs, so the vectors are imported here instead, and compared with
 * toEqual. They hold no lone-surrogate escapes, which Vite's JSON loader
 * refuses: such text is given as UTF-16 code units.
 */

interface Case {
  readonly name: string;
  readonly input: unknown;
  readonly expected: unknown;
}

const subjects: ReadonlyArray<readonly [string, readonly Case[], (input: unknown) => unknown]> = [
  ["hm-data-json", jsonVectors.cases, (input) => runJson(input as JsonInput)],
  ["hm-data-base64", base64Vectors.cases, (input) => runBase64(input as Base64Input)],
  ["hm-data-url", urlVectors.cases, (input) => runUrl(input as UrlInput)],
  ["hm-data-timestamp", timestampVectors.cases, (input) => runTimestamp(input as TimestampInput)],
  ["hm-data-uuid", uuidVectors.cases, (input) => runUuid(input as UuidInput)],
];

for (const [subject, cases, run] of subjects) {
  describe(`${subject} in this browser`, () => {
    it.each(cases.map((vector) => [vector.name, vector] as const))("%s", (_, vector) => {
      expect(run(vector.input)).toEqual(vector.expected);
    });
  });
}
