import { describe, expect, it } from "vitest";
import caseVectors from "../conformance/hm-text-case.json" with { type: "json" };
import countVectors from "../conformance/hm-text-count.json" with { type: "json" };
import linesVectors from "../conformance/hm-text-lines.json" with { type: "json" };
import {
  type ConvertCaseOptions,
  type CountTextOptions,
  convertCase,
  countText,
  type TextCase,
  type TransformLinesOptions,
  transformLines,
} from "../src/index.js";

/**
 * The conformance vectors in each browser engine. Counting, sorting and case
 * mapping rest on the engine's own Intl.Segmenter, Intl.Collator and case
 * tables, which Node's ICU doesn't speak for: Firefox, for one, segments
 * with ICU4X. sdk-config's conformance runner reads files with node:fs, so
 * the vectors are imported here instead, and compared with toEqual.
 */

describe("hm-text-count in this browser", () => {
  it.each(countVectors.cases.map((vector) => [vector.name, vector] as const))("%s", (_, vector) => {
    expect(countText(vector.input.text, vector.input.options as CountTextOptions)).toEqual(
      vector.expected,
    );
  });
});

describe("hm-text-lines in this browser", () => {
  it.each(linesVectors.cases.map((vector) => [vector.name, vector] as const))("%s", (_, vector) => {
    expect(transformLines(vector.input.text, vector.input.options as TransformLinesOptions)).toBe(
      vector.expected,
    );
  });
});

describe("hm-text-case in this browser", () => {
  it.each(caseVectors.cases.map((vector) => [vector.name, vector] as const))("%s", (_, vector) => {
    const input = vector.input as {
      readonly text: string;
      readonly to: TextCase;
      readonly options?: ConvertCaseOptions;
    };
    expect(convertCase(input.text, input.to, input.options)).toBe(vector.expected);
  });

  it("has Intl.Segmenter, so the unicode cases ran with it", () => {
    expect(countText("a").segmentation).toBe("unicode");
  });
});
