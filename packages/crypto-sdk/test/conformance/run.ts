import {
  compareDigest,
  computeDigest,
  type DigestAlgorithm,
  type DigestResult,
  type GeneratePasswordOptions,
  type GenerateUuidOptions,
  generatePassword,
  generateUuids,
} from "../../src/index.js";
import { byteSource, listClock } from "../sources.js";

/**
 * How each subject's cases run: shared by the Node runner, which reads the
 * files with sdk-config's conformance helper, and the browser runner, which
 * imports them. Random bytes and clock readings come from the case, and a
 * case fails unless it uses every one of them, so the vectors pin down how
 * many bytes each result takes, not only what it is.
 */

export interface DigestInput {
  readonly text?: string;
  /**
   * Text as UTF-16 code units, for text with lone surrogates: JSON parsers
   * may refuse them as escapes (RFC 8259 section 8.2), and Vite's does.
   */
  readonly utf16?: readonly number[];
  readonly hex?: string;
  readonly repeat?: { readonly text: string; readonly count: number };
  readonly algorithm?: DigestAlgorithm;
}

export async function runDigest(input: DigestInput): Promise<unknown> {
  const message =
    input.hex !== undefined
      ? fromHex(input.hex)
      : input.utf16 !== undefined
        ? String.fromCharCode(...input.utf16)
        : input.repeat !== undefined
          ? input.repeat.text.repeat(input.repeat.count)
          : (input.text as string);
  const options = input.algorithm === undefined ? {} : { algorithm: input.algorithm };
  const { algorithm, hex, base64 } = await computeDigest(message, options);
  return { algorithm, hex, base64 };
}

export interface CompareInput {
  readonly digest: { readonly algorithm: DigestAlgorithm; readonly hex: string };
  readonly expected: string;
}

export function runCompare(input: CompareInput): unknown {
  // A digest as computeDigest returns it, built from the case's bytes; only
  // its bytes are compared.
  const digest: DigestResult = {
    algorithm: input.digest.algorithm,
    bytes: fromHex(input.digest.hex),
    hex: input.digest.hex,
    base64: "",
  };
  return compareDigest(digest, input.expected);
}

export interface UuidInput {
  readonly count: number;
  readonly options: Omit<GenerateUuidOptions, "random" | "clock">;
  readonly random: string;
  readonly clock?: readonly number[];
}

export function runUuid(input: UuidInput): unknown {
  const random = byteSource(input.random);
  const clock = listClock(input.clock ?? []);
  const uuids = generateUuids(input.count, { ...input.options, random, clock });
  expectAllUsed(random.remaining(), clock.remaining());
  return uuids;
}

export interface PasswordInput {
  readonly options: Omit<GeneratePasswordOptions, "random">;
  readonly random: string;
}

export function runPassword(input: PasswordInput): unknown {
  const random = byteSource(input.random);
  const result = generatePassword({ ...input.options, random });
  expectAllUsed(random.remaining(), 0);
  return result;
}

function expectAllUsed(bytes: number, readings: number): void {
  if (bytes !== 0 || readings !== 0) {
    throw new Error(`${bytes} random bytes and ${readings} clock readings were left unused.`);
  }
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}
