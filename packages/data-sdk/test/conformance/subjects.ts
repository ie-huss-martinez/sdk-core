import {
  type DataResult,
  type DecodeBase64Options,
  type DecodeUrlComponentOptions,
  decodeBase64,
  decodeBase64ToText,
  decodeUrlComponent,
  type EncodeBase64Options,
  type EncodeUrlComponentOptions,
  encodeBase64,
  encodeUrlComponent,
  type FormatJsonOptions,
  formatJson,
  type ParseTimestampOptions,
  parseTimestamp,
} from "../../src/index.js";

/**
 * How each conformance subject runs against data-sdk, and how a result is
 * written in the vectors' language-neutral shape: `{ value }`, with bytes as
 * lower-case hexadecimal, or `{ failure }` with the error's code, its
 * details' reason, where it is, and a limit's actual and maximum. A port to
 * another language writes the same adapter.
 */

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const fromHex = (text: string): Uint8Array =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

const FAILURE_DETAILS = ["reason", "offset", "line", "column", "byteOffset", "actual", "maximum"];

/** A result in the vectors' shape. */
export function portable(result: DataResult<unknown>): unknown {
  if (result.ok) {
    return { value: result.value instanceof Uint8Array ? hex(result.value) : result.value };
  }
  const failure: Record<string, unknown> = { code: result.error.code };
  for (const key of FAILURE_DETAILS) {
    const value = result.error.details?.[key];
    if (value !== undefined) {
      failure[key] = value;
    }
  }
  return { failure };
}

export interface JsonInput {
  readonly text: string;
  readonly options?: FormatJsonOptions;
}

export const runJson = ({ text, options }: JsonInput): unknown =>
  portable(formatJson(text, options));

export interface Base64Input {
  readonly operation: "encode" | "decode" | "decodeToText";
  readonly text?: string;
  readonly bytes?: string;
  readonly options?: EncodeBase64Options & DecodeBase64Options;
}

export function runBase64({ operation, text, bytes, options }: Base64Input): unknown {
  if (operation === "encode") {
    return portable(encodeBase64(bytes === undefined ? (text ?? "") : fromHex(bytes), options));
  }
  const decode = operation === "decode" ? decodeBase64 : decodeBase64ToText;
  return portable(decode(text ?? "", options));
}

export interface UrlInput {
  readonly operation: "encode" | "decode";
  readonly text: string;
  readonly options?: EncodeUrlComponentOptions & DecodeUrlComponentOptions;
}

export const runUrl = ({ operation, text, options }: UrlInput): unknown =>
  portable(
    operation === "encode" ? encodeUrlComponent(text, options) : decodeUrlComponent(text, options),
  );

export interface TimestampInput {
  readonly text: string;
  readonly options?: ParseTimestampOptions;
}

export const runTimestamp = ({ text, options }: TimestampInput): unknown =>
  portable(parseTimestamp(text, options));
