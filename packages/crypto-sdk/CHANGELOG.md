# @hussmartinez/crypto-sdk

## 0.1.0

### Minor Changes

- [#277](https://github.com/ie-huss-martinez/sdk-core/pull/277) [`571ebbb`](https://github.com/ie-huss-martinez/sdk-core/commit/571ebbb18daa38e3530ecd3346590cf5a6a0d6f2) Thanks [@hussmartinez](https://github.com/hussmartinez)! - The first release of `@hussmartinez/crypto-sdk`: digests, UUIDs and passwords for browsers, servers and React Native, as a thin layer over the platform's Web Crypto and secure random source. It implements no cryptographic primitive, and where the platform lacks what it needs it fails with `UNSUPPORTED_ENVIRONMENT`, never falling back to `Math.random` or anything weaker.
  
  - **`computeDigest(input, options?)`** hashes text (as UTF-8) or bytes with SHA-256, SHA-384, SHA-512 or SHA-1, and resolves to `{ algorithm, bytes, hex, base64 }`. SHA-1 is offered only to check old published checksums. Web Crypto's digest is one-shot, so a file is hashed whole, in memory; the README says what that costs.
  - **`compareDigest(digest, expected)`** checks a digest against a checksum pasted as hex or Base64, and names the algorithm the checksum's length belongs to. It isn't constant-time, which checking a public checksum doesn't need; the README says why, and what to use for secrets.
  - **`generateUuid(options?)` and `generateUuids(count, options?)`** make RFC 9562 version 4 and version 7 UUIDs. Version 7 UUIDs of one call are strictly increasing, by the RFC's "monotonic random" method.
  - **`generatePassword(options?)`** makes a password of 4 to 1,024 characters from lower case, upper case, digits and symbols, optionally without look-alike characters and with at least one of each set, by rejection sampling, with no modulo bias. It reports the password's exact entropy in bits.
  - **`RandomSource` and `Clock`** are ports: pass a native secure random source in React Native, where Hermes has no `crypto`, or a deterministic one in tests.
  - **`CryptoError`, `isCryptoError` and `cryptoMessages`** follow the family's errors and message catalogues.
  
  Language-neutral conformance vectors in the repository pin down every rule, with FIPS 180-4's, RFC 6234's and RFC 9562's examples.
