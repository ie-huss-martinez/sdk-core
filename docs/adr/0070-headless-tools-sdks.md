# 0070. Headless tools SDKs: `text-sdk`, `data-sdk` and `crypto-sdk`

- **Status:** Accepted
- **Date:** 2026-12-09
- **Refines:** [ADR 0035](0035-ai-core-and-host-configured-network.md), whose `<kind>` is a product area "with its own UI": a tools SDK is a kind without one
- **Amends:** [ADR 0004](0004-entry-points-and-module-format.md), whose entry table a tools SDK meets with its `.` entry alone until a host needs another; [ADR 0069](0069-react-native-entry-points.md), whose rule that a `.` entry runs on Hermes a tools SDK meets from its first release, with documented deterministic fallbacks where 0069 asks for an exact one or `UNSUPPORTED_ENVIRONMENT`

## Context

The editor apps' apex site, `apps/hub` in `editor-apps`, is to grow into a site of many small browser-only tools, one page each. Alongside the media tools, which run on the existing SDKs, it needs small text and developer tools: a word counter, a case converter, line sorting, a JSON formatter, Base64 and URL encoding, timestamps, hashes, UUIDs and passwords. Huss decided on 2026-12-09 that these get SDKs of their own in this repository, rather than living as code in the app, so that they're tested, versioned and reusable. A React Native app may use them later, so their cores must run without a DOM.

The family's standards were written for editors. `STANDARDS.md`'s package shape has `./react`, `./element`, `./styles.css` and `./standalone`; its layout has a session, commands, ports, adapters, workers and features; every SDK has an error class and a message catalogue, example applications, end-to-end and visual tests. A function that counts words has none of these to offer. `ai-core` is the precedent for a package that renders nothing and keeps the rules that apply to it ([ADR 0035](0035-ai-core-and-host-configured-network.md)).

[ADR 0069](0069-react-native-entry-points.md) already says how the family reaches React Native: a `./native` entry for what only React Native can use, and a `.` entry that imports and runs on Hermes, where `Intl` and `String.prototype.normalize` can't be counted on, checked by running the built entry in a bare realm.

These tools also sit where hostile input is ordinary: people paste megabytes of text, text with lone surrogates, or text built to make a regular expression backtrack ([ADR 0012](0012-hostile-input-and-no-network.md)). And the results must be the same wherever the cores run, in each browser engine and, later, on Hermes, React Native's engine, which lacks some of `Intl`.

## Decision

### Three packages, by what they need

| Package | What it holds | What it needs from the platform |
|---|---|---|
| `@hussmartinez/text-sdk` | Text as people write it: counting characters, words, sentences, lines and reading time; line operations such as sorting and removing duplicates; case conversion | `Intl` for segmentation, collation and case, with a documented fallback where it's missing |
| `@hussmartinez/data-sdk` | Data formats and encodings machines exchange: JSON, Base64, URL encoding, timestamps | Nothing beyond ES2022 |
| `@hussmartinez/crypto-sdk` | Anything that needs Web Crypto or a secure random source: hashes, UUIDs, passwords | `crypto.subtle` and `crypto.getRandomValues`, never a substitute |

- **A function goes to the package of its hardest requirement.** Anything that needs secure randomness or Web Crypto is in `crypto-sdk`, so a random UUID belongs there even though a UUID is also a data format; a parser or encoder of a machine format is in `data-sdk`; text read as language is in `text-sdk`.
- **None of the three depends on another,** or on any other package at runtime unless it rejects input (see "Errors and messages" below).
- **Their names follow `<kind>-sdk`** ([ADR 0003](0003-hm-namespace.md)), with the area as the kind. The editor's names (`<Kind>Editor`, `<Kind>Engine`, `<Kind>Processor`) don't apply. Functions are verbs for what they do, such as `countText` and `convertCase`, and types take the area as a prefix where a bare name would be vague, such as `TextCase`.
- **`text-sdk` comes first and sets the pattern.** `data-sdk` and `crypto-sdk` follow, each in its own pull request.

### Only the `.` entry, until a host needs another

- **A tools SDK's `.` entry is the whole package:** pure functions and their types, with no React, no DOM access and no request, server-safe as [ADR 0004](0004-entry-points-and-module-format.md) requires of every `.`.
- **No `./react`, `./element`, `./styles.css`, `./standalone` or `./native` until a host needs one.** The hub builds its own small components on these functions. When a second host needs the same component, the package adds the entry with an ADR of its own, and from then on it follows the package shape, the React API, styling, accessibility and the test applications ([ADR 0039](0039-test-applications-in-each-repository.md)) like any SDK. Adding an entry is additive, so it costs callers nothing.
- **The library compiles without DOM's types,** with `sdk-config`'s `tsconfig/base` preset rather than `tsconfig/browser`, so a DOM API can't creep in unnoticed. A build test imports the built entry in Node, with no `window` or `document`, and checks that it requests nothing and contains no DOM or network API.
- **It runs on Hermes from its first release** ([ADR 0069](0069-react-native-entry-points.md)). The build test also runs the built entry in `sdk-config`'s bare realm, with no `Intl` and nothing but the ECMAScript language, and checks that every function works there and gives its documented fallback results. A React Native application can then import `.` as it is; a tools SDK needs a `./native` entry only for components.
- **Its layout keeps only what it uses:** `src/core/<capability>/` with its tests beside it, shared helpers under `src/core/`, `src/index.ts`, `conformance/`, `test/` for the vectors' runners, and `api/`. The folders of `STANDARDS.md`'s layout that it has no use for, such as `adapters/`, `workers/`, `features/`, `react/` and `messages/`, aren't created empty. The `sdk-config` dependency-cruiser preset applies unchanged.

### What the family's rules mean without a session, commands, workers or files

- **Pure and synchronous,** unless the platform API a function wraps is asynchronous, as Web Crypto's `digest` is.
- **Every input is hostile** ([ADR 0012](0012-hostile-input-and-no-network.md)). A function is total over its input type, or rejects with a code. Its time is linear in its input, or its TSDoc states the bound, such as `O(n log n)` comparisons to sort lines. It uses no regular expression that can backtrack catastrophically, and lone surrogates and unassigned code points never make it throw. Property tests with arbitrary strings, and tests with inputs of hundreds of thousands of characters that would expose a quadratic path, check this.
- **Limits:** tools take text the host already holds, so the file policy ([ADR 0020](0020-file-policy.md)) doesn't apply. A function that builds a structure from its input, such as `data-sdk`'s JSON parser, bounds what it builds, such as nesting depth, with `defineLimits` from `sdk-core` and the limit's own error code.
- **Errors and messages.** A function that can't fail on any value of its input type defines no error, and its package has no error class and no message catalogue: `text-sdk` has neither, and no dependency at all. Misusing an option, such as a negative reading speed, is a programming error, and throws a `TypeError` or `RangeError` as `sdk-core` does for its own options; those never reach a user. A package whose functions reject user input, such as invalid JSON or Base64 in `data-sdk`, or a platform without Web Crypto in `crypto-sdk`, has the family's `<Kind>Error extends SdkError` with stable codes and `details.reason`, and `<kind>Messages` with their text ([ADR 0019](0019-message-catalogues.md), [ADR 0050](0050-error-text-by-reason-and-warning-text.md)), and depends on `sdk-core` for both.
- **Missing platform features degrade where an honest approximation exists, and fail where none does.** [ADR 0069](0069-react-native-entry-points.md) allows a fallback only where it's exact, and otherwise asks for `UNSUPPORTED_ENVIRONMENT`. A tools SDK may also fall back to documented, deterministic rules of its own where an honest approximation exists, verified in the bare realm. Where the fallback changes the metric a caller shows, such as counting without `Intl.Segmenter`, the fallback rules are also checked by the conformance vectors, reported in the result, and selectable by the caller: `text-sdk` counts with `Intl.Segmenter` where the platform has it and with its basic rules where it doesn't, says which in `segmentation`, and lets a host pass `segmentation: "basic"` for identical counts everywhere. Where a platform `Intl` service for ordering or locale case is absent (`Intl.Collator`, `toLocaleUpperCase`, `toLocaleLowerCase`), a tools SDK degrades to a documented deterministic order or ECMAScript's default case mapping (`text-sdk` sorts lines by UTF-16 code units, folded when case-insensitive, as its TSDoc says) without needing an extra option or result field. Failing instead would take a word counter or line sorter away from Hermes for want of `Intl` tables it can degrade without. A feature with no honest substitute, such as a secure random source or Web Crypto, still fails with `UNSUPPORTED_ENVIRONMENT`, naming it ([ADR 0013](0013-browser-and-react-support.md)).
- **Conformance vectors are the portable specification** ([ADR 0045](0045-portable-formats-and-conformance-vectors.md)). Every capability has an `hm-conformance` file of cases of its documented rules, with subjects named `hm-<area>-<capability>`, such as `hm-text-case`. Expected values are worked out from the documented rules or taken from an independent implementation, never printed by the package under test. A port to another language, such as a native module for the React Native app, runs the same files. Results that depend on the platform's Unicode data, such as `Intl.Segmenter`'s word breaks, are included only where every supported engine agrees; the platform-independent modes, such as `segmentation: "basic"`, are the exact contract.
- **The vectors run in every engine.** Unicode segmentation, collation and case tables come from each engine, not from Node's ICU, so a tools SDK's browser tests run its vectors in Chromium, Firefox and WebKit, as CI runs every package's browser tests.
- **No formats:** tools persist and exchange nothing of their own, so there are no `formats/` schemas until one does.
- **Everything else applies as written:** one API report per entry ([ADR 0033](0033-api-reports-for-several-entry-points.md)), entry and import size budgets with a floor ([ADR 0055](0055-what-the-size-budgets-measure.md), [ADR 0056](0056-size-budgets-for-what-applications-import.md)), TSDoc on the public API, changesets and releases ([ADR 0021](0021-version-and-release-with-changesets.md)), and CI's `verify`.

### `crypto-sdk` wraps the platform, and takes its random source as a port

- **It never implements a cryptographic primitive.** Digests come from `crypto.subtle.digest`, random bytes from `crypto.getRandomValues`, and random UUIDs from those bytes or `crypto.randomUUID`. An algorithm Web Crypto lacks, such as MD5, isn't offered; adding one would need its own ADR and an audited implementation.
- **Randomness comes through a port,** a `RandomSource` with `getRandomValues(bytes)`, which every function that draws random values takes as an option and which defaults to the platform's `crypto`. Tests pass a deterministic source, so generated passwords and UUIDs can be checked exactly and conformance vectors can fix the random bytes. A React Native host passes a source backed by a native secure random module, since Hermes has no `crypto` of its own.
- **Random choices are unbiased:** picking characters uses rejection sampling, never `byte % n`.
- **Without a secure random source or Web Crypto, it fails** with `UNSUPPORTED_ENVIRONMENT`, naming the feature. It never falls back to `Math.random` or to a JavaScript implementation.
- **Secrets stay with the caller:** generated passwords and the inputs of hashes never appear in an error's `message`, `details` or `cause`.

## Alternatives considered

- **One `tools-sdk` package:** it would grow without bound and mix risk profiles. `crypto-sdk` needs the strictest review and its own rules; a change to word counting shouldn't release, or be reviewed as, a crypto package. Tree-shaking makes the size the same either way, so the cost is only in reviews, versions and changelogs.
- **Folders in `sdk-core`:** `sdk-core` is the runtime the SDKs share, and must stay small and stable. Every SDK would carry, and be released with, tools none of them uses.
- **Code in the hub app:** not reusable by a React Native app or anyone else, not versioned, and without conformance vectors for a port.
- **Third-party libraries,** such as case-conversion and natural-sort packages: each adds a dependency for little code, and they differ from each other in how they treat Unicode, which the vectors pin down.
- **The editor's full package shape now:** a React layer, an element and stylesheets with no second host to use them would be speculative API, frozen by its first release.

## Consequences

- `STANDARDS.md` lists the tools SDKs in its package table, and its package shape, layout and errors say what a tools SDK keeps.
- The hub can build its text tools on `@hussmartinez/text-sdk` as soon as it's published. The first publish of each new package is a step of its own ([ADR 0064](0064-one-repository-for-the-family.md)): as for `notes-sdk`, the maintainer publishes the name once by hand and configures its trusted publisher before the release workflow publishes it.
- A tools SDK's TSDoc and README carry its rules, such as what counts as a word, and its vectors check them, so a change to a rule is a breaking change that shows in the vectors' diff.
- `data-sdk` and `crypto-sdk` follow in their own pull requests, and `crypto-sdk` adds its threat model to its README.
- Counting depends on each platform's Unicode data. Where engines disagree on a case outside the vectors, the counts differ slightly between browsers; hosts that need identical counts everywhere ask for the basic rules.
