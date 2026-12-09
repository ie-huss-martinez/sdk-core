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
  parseUuid,
} from "../../src/index.js";

/**
 * How each conformance subject runs against data-sdk, and how a result is
 * written in the vectors' language-neutral shape: `{ value }`, with bytes as
 * lower-case hexadecimal, or `{ failure }` with the error's code, its
 * details' reason, where it is, and a limit's actual and maximum. A text
 * holding a lone surrogate, in an input or a value, is written as
 * `{ utf16: [code units] }` (or `utf16` in place of an input's `text`),
 * because RFC 8259 leaves such escapes to each parser, and Vite's refuses
 * them. A port to another language writes the same adapter.
 */

/** Whether a string holds a lone surrogate. */
function hasLoneSurrogate(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        index++;
        continue;
      }
      return true;
    }
    if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true;
    }
  }
  return false;
}

/** An input's text: `text`, or its UTF-16 code units in `utf16`. */
const textOf = (input: { readonly text?: string; readonly utf16?: readonly number[] }): string =>
  input.utf16 === undefined ? (input.text ?? "") : String.fromCharCode(...input.utf16);

const portableValue = (value: unknown): unknown => {
  if (value instanceof Uint8Array) {
    return hex(value);
  }
  if (typeof value === "string" && hasLoneSurrogate(value)) {
    return { utf16: Array.from({ length: value.length }, (_, index) => value.charCodeAt(index)) };
  }
  return value;
};

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const fromHex = (text: string): Uint8Array =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

const FAILURE_DETAILS = ["reason", "offset", "line", "column", "byteOffset", "actual", "maximum"];

/** A result in the vectors' shape. */
export function portable(result: DataResult<unknown>): unknown {
  if (result.ok) {
    return { value: portableValue(result.value) };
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

interface TextInput {
  readonly text?: string;
  readonly utf16?: readonly number[];
}

export interface JsonInput extends TextInput {
  readonly options?: FormatJsonOptions;
}

export const runJson = (input: JsonInput): unknown =>
  portable(formatJson(textOf(input), input.options));

export interface Base64Input extends TextInput {
  readonly operation: "encode" | "decode" | "decodeToText";
  readonly bytes?: string;
  readonly options?: EncodeBase64Options & DecodeBase64Options;
}

export function runBase64(input: Base64Input): unknown {
  const { operation, bytes, options } = input;
  if (operation === "encode") {
    return portable(encodeBase64(bytes === undefined ? textOf(input) : fromHex(bytes), options));
  }
  const decode = operation === "decode" ? decodeBase64 : decodeBase64ToText;
  return portable(decode(textOf(input), options));
}

export interface UrlInput extends TextInput {
  readonly operation: "encode" | "decode";
  readonly options?: EncodeUrlComponentOptions & DecodeUrlComponentOptions;
}

export function runUrl(input: UrlInput): unknown {
  const text = textOf(input);
  return portable(
    input.operation === "encode"
      ? encodeUrlComponent(text, input.options)
      : decodeUrlComponent(text, input.options),
  );
}

export interface TimestampInput {
  readonly text: string;
  readonly options?: ParseTimestampOptions;
}

export const runTimestamp = ({ text, options }: TimestampInput): unknown =>
  portable(parseTimestamp(text, options));

export interface UuidInput {
  readonly text: string;
}

export const runUuid = ({ text }: UuidInput): unknown => portable(parseUuid(text));
