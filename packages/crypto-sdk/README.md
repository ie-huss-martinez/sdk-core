# crypto-sdk

Crypto tools for the `@hussmartinez` family: SHA-256, SHA-384, SHA-512 and SHA-1 digests of text or files, checked against a published checksum; version 4 and version 7 UUIDs; and random passwords, with their entropy.

They're a thin layer over the platform. Digests come from Web Crypto's `crypto.subtle.digest`, and every random value from `crypto.getRandomValues`, or from a secure source you pass. The package implements no cryptographic primitive, and where the platform lacks what it needs it fails, never falling back to anything weaker, such as `Math.random`. It needs no DOM and makes no request, so it runs in browsers, on servers and in React Native alike. Every rule it follows is written down here and in its TSDoc, and checked by language-neutral [conformance vectors](#conformance-vectors).

This folder publishes **`@hussmartinez/crypto-sdk`**. It follows the family standards in [`STANDARDS.md`](https://github.com/ie-huss-martinez/sdk-core/blob/main/STANDARDS.md), and in particular the decisions on [headless tools SDKs](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0070-headless-tools-sdks.md) and [hostile input](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0012-hostile-input-and-no-network.md). It's pre-1.0, so a minor version can change the API; the changelog says how to migrate.

```sh
pnpm add @hussmartinez/crypto-sdk
```

- [Digests](#digests)
- [UUIDs](#uuids)
- [Passwords](#passwords)
- [Random sources and clocks](#random-sources-and-clocks)
- [Errors](#errors)
- [Threat model](#threat-model)
- [Platforms and React Native](#platforms-and-react-native)
- [Hostile input](#hostile-input)
- [Conformance vectors](#conformance-vectors)
- [Development](#development)

## Digests

```ts
import { compareDigest, computeDigest } from "@hussmartinez/crypto-sdk";

const digest = await computeDigest(await file.arrayBuffer(), { algorithm: "SHA-256" });
// { algorithm: "SHA-256", bytes: Uint8Array(32), hex: "ba78…15ad", base64: "ungW…Fa0=" }

compareDigest(digest, publishedChecksum);
// { matches: true, encoding: "hex", algorithm: "SHA-256" }
```

`computeDigest(input, options?)` hashes text or bytes, and resolves to the digest as bytes, lower-case hex and padded Base64.

- **Algorithms:** `"SHA-256"` (the default), `"SHA-384"` and `"SHA-512"`, from SHA-2, and `"SHA-1"`.
- **SHA-1 is broken.** Different files with the same SHA-1 digest have been made in practice since 2017. It's offered only to check a download against an old published SHA-1 checksum. Never rely on it where an attacker could choose the file.
- **No MD5.** Web Crypto doesn't have it, and this package implements no algorithm of its own. Adding one would take its own decision record and an audited implementation.
- **Text is hashed as UTF-8,** with each lone surrogate as U+FFFD, the replacement character, as `TextEncoder` does, so the same text hashes the same in every engine. To check a file, hash its bytes, not its text.
- **Bytes** are an `ArrayBuffer` or any view of one, such as a `Uint8Array` or a `DataView`, and only the view's own bytes are hashed. They go to Web Crypto as they are, with no copy of this package's. A `SharedArrayBuffer`, a detached `ArrayBuffer`, or a view of either is refused with a `TypeError`.

### Large files

Web Crypto's digest is one-shot. There's no streaming API, so:

- **the whole file must be in memory,** as one buffer;
- **Web Crypto copies it** before hashing, so hashing takes about twice the file's size in memory, plus the copy `file.arrayBuffer()` makes when the file is read;
- **there's no progress and no cancelling:** the promise resolves when the whole digest is done;
- **one buffer has a ceiling,** of a few gigabytes depending on the engine, and a phone runs out of memory well before that.

A page that hashes files should set a size limit, such as a few hundred megabytes, and say why. Hashing in slices doesn't help: a digest of slices isn't the digest of the file.

### Comparing with a published checksum

`compareDigest(digest, expected)` reads the expected digest, as a person types or pastes it, and compares the bytes:

1. ASCII white space anywhere is removed, so a checksum split into groups or over lines still reads.
2. It's hex when what's left is an even number of hex digits, in either case.
3. Otherwise it's Base64, standard or URL-safe, with or without padding, when it's exactly one: padding must be right when it's there, and unused bits zero.
4. Otherwise it's `"unreadable"`, and doesn't match.

`algorithm` in the result names the algorithm whose digests have as many bytes as the expected one: 20 for SHA-1, 32 for SHA-256, 48 for SHA-384 and 64 for SHA-512. When it's not the digest's, the checksum was most likely made with that one, and the page can say so. Nothing but the digest is read: pass it without a file name or a prefix such as `sha256-`.

**The comparison is not constant-time, and checking a checksum doesn't need it to be.** It looks at every byte, with no early exit, but JavaScript makes no promise about timing, as the engine's compiler may change the code, and Web Crypto has no function that compares two values. A timing attack recovers a secret one guess at a time, and a published checksum and the digest of a file the user holds are both public: there's nothing to recover. Never use `compareDigest` to check a secret, such as a message authentication code or a token. Check those with `crypto.subtle.verify`, which compares inside the platform, on a server.

## UUIDs

```ts
import { generateUuid, generateUuids } from "@hussmartinez/crypto-sdk";

generateUuid(); // a version 4 UUID, such as "919108f7-52d1-4320-9bac-f847db4148a8"
generateUuids(100, { version: 7 }); // 100 version 7 UUIDs, each greater than the one before
```

`generateUuid(options?)` makes one UUID, and `generateUuids(count, options?)` up to `MAX_UUID_COUNT`, 10,000, in the lower-case canonical form. Both follow [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562):

- **Version 4** (section 5.4) takes 16 random bytes and overwrites the top four bits of byte 6 with the version, `0100`, and the top two of byte 8 with the variant, `10`, leaving 122 random bits.
- **Version 7** (section 5.7) puts the clock's time, in whole milliseconds since 1970, in bytes 0 to 5, big-endian, and takes 10 random bytes for bytes 6 to 15, whose version (`0111`) and variant bits are then set. That leaves 74 random bits: 12 in `rand_a` and 62 in `rand_b`. Version 7 UUIDs sort by the time they were made, which suits database keys, and reveal that time.

**Version 7 UUIDs of one call are strictly increasing,** by section 6.2's "monotonic random" method:

- when the clock reads a later millisecond than the last UUID's, the UUID takes that time and 10 fresh random bytes;
- otherwise, in the same millisecond or when the clock has gone back, it keeps the last UUID's timestamp, and its 74 random bits, read as one big-endian number, are the last UUID's plus a random step from 1 to 2^32: four random bytes, read as a big-endian number, plus one. The step is random so that the next UUID can't be worked out from the last;
- when that sum passes 2^74 − 1, the UUID takes the last timestamp plus one millisecond, ahead of the clock, with 10 fresh random bytes.

Separate calls share no state, so two UUIDs from two calls in the same millisecond are ordered by their random bits. Make UUIDs that must sort in order in one call.

Parsing and validating a UUID isn't here: the family's headless tools decision puts parsers of machine formats in `data-sdk`, and only what needs a secure random source in this package.

## Passwords

```ts
import { generatePassword } from "@hussmartinez/crypto-sdk";

generatePassword({ length: 16, avoidLookAlikes: true });
// such as { password: "x7Q#cv9ePbn!Tk4R", entropyBits: 102.19… }
```

`generatePassword(options?)` returns a password and its entropy in bits. Its options:

| Option | Default | |
|---|---|---|
| `length` | `20` | From `MIN_PASSWORD_LENGTH`, 4, to `MAX_PASSWORD_LENGTH`, 1,024 |
| `characterSets` | All four | Any of `"lowercase"` (`a` to `z`), `"uppercase"` (`A` to `Z`), `"digits"` (`0` to `9`) and `"symbols"` (the 32 printable ASCII characters that are neither letters nor digits, without the space), each at most once |
| `avoidLookAlikes` | `false` | Leave out `I`, `l`, `1`, `\|`, `O`, `0`, `o`, the grave accent and the apostrophe |
| `requireEachSet` | `true` | At least one character of each chosen set |
| `random` | The platform's | A [random source](#random-sources-and-clocks) |

**How characters are drawn.** The alphabet is the chosen sets' characters, in the order lower case, upper case, digits, symbols, each in ASCII order, whatever order the option lists them in. Each character takes the next random byte. A byte at or above the largest multiple of the alphabet's size that fits in 256 is discarded and the next one taken; a byte below it picks the character at `byte % size`. That's rejection sampling: every character is exactly as likely as every other, with no modulo bias, and every position is independent of the others. It needs fewer than 1.5 bytes a character on average.

**At least one of each set.** With `requireEachSet`, a password that lacks a set is thrown away whole and another drawn. Every password that holds each set is then exactly as likely as every other, and none that lacks one appears. That's a smaller set of passwords, so it costs entropy, and `entropyBits` counts it exactly, as the base-2 logarithm of how many passwords hold every set. The cost is largest when the password is short:

| Characters, from all four sets | Without `requireEachSet` | With it |
|---|---|---|
| 4 | 26.2 bits | 22.3 bits |
| 8 | 52.4 bits | 51.3 bits |
| 20 | 131.1 bits | 130.9 bits |

Placing one character of each set and shuffling, as some generators do, isn't uniform, and its entropy is harder to state, so it isn't used.

**Entropy** measures how hard the password is to guess for an attacker who knows the options it was made with, which is the honest assumption. It isn't rounded; round it to show it.

**Bounds.** No length can exhaust memory or time: 1,024 characters is the most, far more than any use needs, and a secure source needs fewer than 17 tries on average even for 4 characters from four sets. A source that keeps returning rejected bytes, or 1,000 passwords that each lack a set, is called broken with a `TypeError` rather than looping; a secure source does that with a probability below 10^-27.

## Random sources and clocks

Every function that draws random values takes a `random` option, a `RandomSource`: an object with `getRandomValues(bytes)`, which fills a `Uint8Array` in place, as the platform's does. By default it's the platform's `crypto.getRandomValues`, looked up when it's called, and `{ random: crypto }` is the same thing made explicit. It's asked for at most 65,536 bytes at a time, the platform's limit.

Pass your own only for a secure source the platform doesn't put on `globalThis`, such as a React Native module backed by the operating system's secure random generator, or, in tests, a deterministic source, so that generated passwords and UUIDs can be checked exactly. The package exports no insecure source, not even for tests.

Version 7 UUIDs also take a `clock`, a `Clock` with `now()`, in milliseconds since 1970, which is `Date.now` by default. Fractions are dropped, and it must be from 0 to 2^48 − 1.

## Errors

The package rejects with `CryptoError`, an `SdkError` from `@hussmartinez/sdk-core`, with a stable `code`:

- **`UNSUPPORTED_ENVIRONMENT`:** the platform lacks what's needed, and `details.feature` names it: `crypto.getRandomValues` for a function that draws random values with no `random` option, or `crypto.subtle.digest` for a digest. A browser has no `crypto.subtle` on a page that isn't a secure context, such as one served over plain HTTP. When Web Crypto exists but refuses an algorithm, the feature names it, as in `crypto.subtle.digest(SHA-1)`.
- **`UNKNOWN`:** Web Crypto failed in another way, with its error as `cause`.

Show users `cryptoMessages`' text for the error, through `createMessages` from `@hussmartinez/sdk-core`, never its `message`:

```ts
import { createMessages } from "@hussmartinez/sdk-core";
import { cryptoMessages, isCryptoError } from "@hussmartinez/crypto-sdk";

const messages = createMessages(cryptoMessages, { locale: "en" });
if (isCryptoError(error)) show(messages.error(error));
```

Misused options, such as a length out of range, an unknown algorithm or a random option that isn't a source, are programming errors, and throw a `TypeError` or `RangeError`.

## Threat model

What the package protects, and what it doesn't:

- **The random values are as good as the platform's.** Every random byte comes from `crypto.getRandomValues`, a cryptographically secure generator in every supported browser and in Node, or from the source the host passes, which the host is responsible for. No code path reaches `Math.random` or a generator of the package's own: tests run every function with `Math.random` made to throw, check the source and the built file for any other random source, and check that without `crypto` every function fails with `UNSUPPORTED_ENVIRONMENT` instead.
- **Choices are unbiased.** Characters are picked by rejection sampling, never `byte % n` alone, and a test feeds every byte value through it to prove each choice exactly as likely.
- **Secrets stay with the caller.** A generated password, a random value or a digest's input never appears in an error's `message`, `details` or `cause`. The package keeps nothing: no state between calls, no logging, no storage and no request.
- **Digests are the platform's.** A digest is as correct as the engine's Web Crypto, which the conformance vectors check, with FIPS 180-4's and RFC 6234's known answers, in Chromium, Firefox, WebKit and Node.
- **Out of scope:** a compromised device, browser or extension, which can read the page and its memory; a host that passes an insecure random source; the strength of a password the user chooses to shorten; side channels, including timing, which JavaScript can't control (see [comparing](#comparing-with-a-published-checksum)); and the safety of SHA-1, which is broken.
- **A UUID is not a secret.** Version 4 UUIDs have 122 random bits, but RFC 9562 advises against using any UUID as a security capability, and version 7 UUIDs reveal when they were made and how they're ordered. Use a password or a token for anything that grants access.

## Platforms and React Native

The package targets ES2022, the family's browsers ([ADR 0013](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0013-browser-and-react-support.md)) and Node 24. It uses:

- **`crypto.getRandomValues`** for random values, unless you pass a source.
- **`crypto.subtle.digest`** for digests. It has no substitute: without it, digests fail.
- Nothing else from the platform: UTF-8, hex and Base64 are encoded by a few lines of its own, since Hermes can lack `TextEncoder` and `btoa`.

React Native imports the `.` entry as it is. Hermes has no `crypto` of its own, so pass a `random` source backed by a native module that reads the operating system's secure random generator. Digests fail there with `UNSUPPORTED_ENVIRONMENT` until a host installs a Web Crypto `crypto.subtle` on `globalThis`. A test runs the built entry in a realm with the ECMAScript language and nothing else, no `crypto` included, and checks both: generators work with a source passed, and fail without one ([ADR 0069](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0069-react-native-entry-points.md)).

## Hostile input

Every input is treated as hostile ([ADR 0012](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0012-hostile-input-and-no-network.md)):

- **Nothing fails but as documented,** whatever the value: a misused option throws a `TypeError` or a `RangeError`, without calling a hostile object's `toString`, and a platform failure is a `CryptoError`. Any text, lone surrogates included, can be hashed and compared.
- **Time is linear** in the input for `computeDigest` and `compareDigest`, and in the length or count for the generators, whose bounds keep both small. No function uses a regular expression.

Property tests with arbitrary values and tests with hundreds of thousands of characters of pathological text check these promises.

## Conformance vectors

[`conformance/`](conformance) holds the package's behaviour as language-neutral cases ([ADR 0045](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0045-portable-formats-and-conformance-vectors.md)), in `hm-conformance` files:

| File | Subject | Input | Expected |
|---|---|---|---|
| `hm-crypto-digest.json` | `computeDigest` | `{ text }`, `{ utf16 }` (code units, for text with lone surrogates, which JSON parsers may refuse), `{ hex }` or `{ repeat: { text, count } }`, and `algorithm` | `{ algorithm, hex, base64 }` |
| `hm-crypto-compare.json` | `compareDigest` | `{ digest: { algorithm, hex }, expected }` | The comparison |
| `hm-crypto-uuid.json` | `generateUuids` | `{ count, options, random, clock? }`, the random bytes in hex and the clock's readings | The UUIDs |
| `hm-crypto-password.json` | `generatePassword` | `{ options, random }`, the random bytes in hex | `{ password, entropyBits }` |

The digest cases are the known answers of [FIPS 180-4's example values](https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values) and [RFC 6234 section 8.5](https://www.rfc-editor.org/rfc/rfc6234#section-8.5), with UTF-8 cases computed with OpenSSL. The UUID cases reproduce RFC 9562's examples, in appendices A.4 and A.6, from their random bits. The rest were worked out from the rules above by an independent implementation, not printed by this one. A case fails unless it uses every random byte and clock reading it gives, so the vectors fix how many bytes each result takes as well as what it is. The package's tests run them in Node and in Chromium, Firefox and WebKit, each with its own Web Crypto. A port to another language runs the same files. They aren't published with the package.

## Development

From the repository's root:

```sh
pnpm --filter @hussmartinez/crypto-sdk test         # unit tests and conformance vectors, in Node
pnpm --filter @hussmartinez/crypto-sdk test:browser # the vectors in the pinned browser image
pnpm --filter @hussmartinez/crypto-sdk api:update   # rewrite api/crypto-sdk.api.md after an API change
pnpm --filter @hussmartinez/crypto-sdk verify       # everything CI runs for this package
```

## License

[Apache-2.0](LICENSE)
