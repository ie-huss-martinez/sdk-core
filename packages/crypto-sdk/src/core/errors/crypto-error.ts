import { isSdkError, type SdkCoreErrorCode, SdkError } from "@hussmartinez/sdk-core";

/**
 * Error codes of `@hussmartinez/crypto-sdk`: sdk-core's codes. The package
 * adds none of its own, and uses two (sdk-core ADR 0070):
 *
 * - `UNSUPPORTED_ENVIRONMENT`: the platform lacks what a function needs, and
 *   nothing weaker is used instead. `details.feature` names it:
 *   `crypto.getRandomValues` for a function that draws random values without
 *   a `random` source, or `crypto.subtle.digest` for a digest, which also
 *   names the algorithm when the platform has Web Crypto but refuses it, as
 *   in `crypto.subtle.digest(SHA-1)`. A browser has no `crypto.subtle` on a
 *   page that isn't a secure context, such as one served over plain HTTP.
 * - `UNKNOWN`: Web Crypto failed in another way. The platform's error is the
 *   `cause`.
 *
 * No error's `message`, `details` or `cause` contains a generated password,
 * a random value or the input of a digest.
 *
 * Misused options, such as a password length out of range, are programming
 * errors and throw a `TypeError` or `RangeError` instead, as sdk-core's own
 * options do.
 *
 * @public
 */
export type CryptoErrorCode = SdkCoreErrorCode;

/**
 * The error `@hussmartinez/crypto-sdk` throws and rejects with, with a stable
 * `code`, structured `details` and the underlying error as `cause`. Show
 * users the text for its code from {@link cryptoMessages}, never its
 * `message`, which is for developers.
 *
 * @example
 * ```ts
 * try {
 *   result = await computeDigest(text);
 * } catch (error) {
 *   if (isCryptoError(error, "UNSUPPORTED_ENVIRONMENT")) {
 *     show(messages.error(error));
 *   } else {
 *     throw error;
 *   }
 * }
 * ```
 *
 * @public
 */
export class CryptoError extends SdkError<CryptoErrorCode> {
  /** Always `"CryptoError"`, which survives minification and serialisation. */
  override readonly name = "CryptoError";
}

/**
 * Checks whether a value is a {@link CryptoError}, optionally with a given
 * code.
 *
 * Unlike `instanceof`, it recognises errors from another copy of this
 * package or another realm, and errors rebuilt after serialisation.
 *
 * @param value - Any thrown value.
 * @param code - When given, the error must also have this code.
 * @public
 */
export function isCryptoError<Code extends CryptoErrorCode = CryptoErrorCode>(
  value: unknown,
  code?: Code,
): value is CryptoError & { readonly code: Code } {
  return isSdkError(value, code) && value.name === "CryptoError";
}

/**
 * The error for a platform feature that's missing, naming it in
 * `details.feature`.
 */
export function unsupported(feature: string, message: string): CryptoError {
  return new CryptoError("UNSUPPORTED_ENVIRONMENT", message, { details: { feature } });
}
