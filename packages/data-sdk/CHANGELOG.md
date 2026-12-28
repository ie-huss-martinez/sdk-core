# @hussmartinez/data-sdk

## 0.1.0

### Minor Changes

- [#278](https://github.com/ie-huss-martinez/sdk-core/pull/278) [`16f275d`](https://github.com/ie-huss-martinez/sdk-core/commit/16f275dc2c6650d15ae4ea71dc6f7597fba54424) Thanks [@hussmartinez](https://github.com/hussmartinez)! - The first release of `@hussmartinez/data-sdk`: data tools as pure functions, with no DOM, no network and nothing beyond ES2022, for browsers, servers and React Native, with identical results on each.
  
  Every function returns a `DataResult`, `{ ok: true, value }` or `{ ok: false, error, position? }`, so invalid input is never thrown. `error` is a `DataError` with a stable `code` and `details.reason`; show it with `messages.error()` from `dataMessages`. `position` gives the `offset`, `line` and `column` where the input goes wrong.
  
  - **`formatJson(text, options?)`** validates and lays out JSON with `indent` (0 to 10 spaces, `"tab"`, or `0` to minify), keeping every token as written: large integers such as `9007199254740993`, `1e400`, `-0.0`, escapes and duplicate keys. It accepts exactly what `JSON.parse` accepts, and an `INVALID_JSON` failure says where the text stops being JSON and why, such as `trailing-comma`.
  - **`encodeBase64(input, options?)`, `decodeBase64(text, options?)` and `decodeBase64ToText(text, options?)`** encode bytes or UTF-8 text in the `"base64"` or `"base64url"` alphabet, with or without padding, and decode either alphabet, ignoring ASCII white space and missing padding but refusing anything else. `decodeBase64` returns whatever bytes the text holds; `decodeBase64ToText` also requires them to be UTF-8, and refuses them otherwise.
  - **`encodeUrlComponent(text, options?)` and `decodeUrlComponent(text, options?)`** percent-encode everything but RFC 3986's unreserved characters, optionally with `+` for spaces, and decode strictly, reporting malformed escapes, invalid UTF-8 and lone surrogates.
  - **`parseTimestamp(text, options?)`** reads a Unix timestamp in seconds, milliseconds, microseconds or nanoseconds, telling the unit from its digits unless you pass `unit`, or an ISO 8601 date-time with `Z` or an offset, and returns the instant as exact decimal strings in every unit and in UTC ISO 8601, from year 0000 to 9999.
  - **`parseUuid(text)`** reads a UUID (RFC 9562), with or without hyphens, in braces or as a `urn:uuid:` URN, and gives its canonical form, `version`, `variant`, whether it's the nil or max UUID, and for version 7 its timestamp. Generating UUIDs stays in `crypto-sdk`.
  
  Two limits, `maxJsonDepth` (1,000) and `maxOutputLength` (100,000,000 characters), bound what the functions build: `formatJson`, `encodeBase64` and `encodeUrlComponent` take `limits` to change them, and the other functions return nothing longer than their input, or of a fixed size. Time is linear in the input and the result. Language-neutral conformance vectors in the repository pin down every rule.
