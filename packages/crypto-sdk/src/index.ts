/**
 * Crypto tools for the `@hussmartinez` family: digests, UUIDs and passwords.
 * They wrap the platform's Web Crypto and secure random source, implement no
 * cryptographic primitive of their own, and fail rather than fall back to
 * anything weaker. They need no DOM and make no request, so they run in
 * browsers, on servers and in React Native alike (sdk-core ADR 0070).
 *
 * @packageDocumentation
 */

export type { DigestComparison, DigestEncoding } from "./core/digest/compare-digest.js";
export { compareDigest } from "./core/digest/compare-digest.js";
export type {
  ComputeDigestOptions,
  DigestAlgorithm,
  DigestInput,
  DigestResult,
} from "./core/digest/compute-digest.js";
export { computeDigest } from "./core/digest/compute-digest.js";
export type { CryptoErrorCode } from "./core/errors/crypto-error.js";
export { CryptoError, isCryptoError } from "./core/errors/crypto-error.js";
export type {
  GeneratedPassword,
  GeneratePasswordOptions,
  PasswordCharacterSet,
} from "./core/password/generate-password.js";
export {
  generatePassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "./core/password/generate-password.js";
export type { RandomSource } from "./core/random/random-source.js";
export type { Clock, GenerateUuidOptions, UuidVersion } from "./core/uuid/generate-uuid.js";
export { generateUuid, generateUuids, MAX_UUID_COUNT } from "./core/uuid/generate-uuid.js";
export { cryptoMessages } from "./messages/en.js";
