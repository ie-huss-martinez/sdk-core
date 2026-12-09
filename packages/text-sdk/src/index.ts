/**
 * Text tools for the `@hussmartinez` family: counting, line operations and
 * case conversion. Pure, synchronous functions with no dependencies, which
 * need no DOM and make no request, so they run in browsers, on servers and
 * in React Native alike (sdk-core ADR 0070).
 *
 * @packageDocumentation
 */

export type { ConvertCaseOptions, TextCase } from "./core/case/convert-case.js";
export { convertCase } from "./core/case/convert-case.js";
export type {
  CountTextOptions,
  TextCounts,
  TextSegmentation,
} from "./core/count/count-text.js";
export { countText } from "./core/count/count-text.js";
export type { LineEnding } from "./core/lines/split-lines.js";
export type { TransformLinesOptions } from "./core/lines/transform-lines.js";
export { transformLines } from "./core/lines/transform-lines.js";
export type { TextLocale } from "./core/unicode/locale.js";
