import { describeConformance } from "@hussmartinez/sdk-config/testing/conformance";
import {
  type ConvertCaseOptions,
  type CountTextOptions,
  convertCase,
  countText,
  type TextCase,
  type TransformLinesOptions,
  transformLines,
} from "../../src/index.js";

/**
 * The conformance vectors (sdk-core ADR 0045, ADR 0069): the same files a
 * port in another language runs, checked here against text-sdk. Their
 * expected values were worked out by hand from the rules the README and the
 * TSDoc state, not printed by this implementation.
 */

interface CountInput {
  readonly text: string;
  readonly options: CountTextOptions;
}

describeConformance<CountInput>(
  new URL("../../conformance/hm-text-count.json", import.meta.url),
  ({ text, options }) => countText(text, options),
);

interface LinesInput {
  readonly text: string;
  readonly options: TransformLinesOptions;
}

describeConformance<LinesInput>(
  new URL("../../conformance/hm-text-lines.json", import.meta.url),
  ({ text, options }) => transformLines(text, options),
);

interface CaseInput {
  readonly text: string;
  readonly to: TextCase;
  readonly options?: ConvertCaseOptions;
}

describeConformance<CaseInput>(
  new URL("../../conformance/hm-text-case.json", import.meta.url),
  ({ text, to, options }) => convertCase(text, to, options),
);
