# data-sdk

Data tools for the `@hussmartinez` family: a JSON formatter and validator that keeps every token as written, Base64 and URL encoding, Unix and ISO 8601 timestamps, and a UUID reader.

They're pure, synchronous functions that need nothing beyond ES2022: no DOM, no `TextEncoder`, no `atob`, no `Intl` and no request. They keep no state, so they run in browsers, on servers and in React Native alike, with the same results everywhere. Invalid input is returned as a result, never thrown. Every rule they follow is written down here and in their TSDoc, and checked by language-neutral [conformance vectors](#conformance-vectors).

This folder publishes **`@hussmartinez/data-sdk`**. It follows the family standards in [`STANDARDS.md`](https://github.com/ie-huss-martinez/sdk-core/blob/main/STANDARDS.md), and in particular the decisions on [headless tools SDKs](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0070-headless-tools-sdks.md) and [hostile input](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0012-hostile-input-and-no-network.md). It's pre-1.0, so a minor version can change the API; the changelog says how to migrate.

```sh
pnpm add @hussmartinez/data-sdk
```

- [Results and errors](#results-and-errors)
- [JSON](#json)
- [Base64](#base64)
- [URL encoding](#url-encoding)
- [Timestamps](#timestamps)
- [UUIDs](#uuids)
- [Limits](#limits)
- [Platforms and React Native](#platforms-and-react-native)
- [Hostile input](#hostile-input)
- [Conformance vectors](#conformance-vectors)
- [Development](#development)

## Results and errors

Every function takes input that can be invalid, so every function returns a `DataResult`: `{ ok: true, value }`, or `{ ok: false, error, position? }`. A tool shows a failure as it shows any other result, and nothing needs a `try`.

```ts
import { createMessages } from "@hussmartinez/sdk-core";
import { dataMessages, formatJson } from "@hussmartinez/data-sdk";

const messages = createMessages(dataMessages, { locale: "en" });

const result = formatJson(input);
if (result.ok) {
  output = result.value;
} else {
  status = messages.error(result.error); // "Remove the comma before the closing bracket at line 3, column 1."
  if (result.position) textarea.setSelectionRange(result.position.offset, result.position.offset);
}
```

- **`error`** is a `DataError`, the family's `SdkError` with a stable `code` and `details` ([ADR 0019](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0019-message-catalogues.md)). Show `messages.error(error)` from `dataMessages`, never `error.message`, which is for developers. `details.reason` says why, where a code has reasons: `JsonSyntaxReason`, `Base64Reason`, `TimestampReason` and `UuidReason`.
- **`position`** says where in the text the problem is, when it's at one place: `offset` in UTF-16 code units, as `slice` and `setSelectionRange` count, and `line` and `column` from 1 for people. Lines break at `\n`, `\r\n` and a lone `\r`; columns count code points, so an emoji is one. `details` holds the same three numbers, for the messages.
- **Misusing an option is a programming error,** and throws a `TypeError` or `RangeError`, such as `indent: 11` or an unknown limit name. No input text ever throws.

| Code | From | Means |
|---|---|---|
| `INVALID_JSON` | `formatJson` | The text isn't JSON; `reason` and `position` say why and where |
| `JSON_TOO_DEEP` | `formatJson` | Nesting passes `maxJsonDepth`, at the bracket that passes it |
| `INVALID_BASE64` | `decodeBase64`, `decodeBase64ToText` | The text isn't Base64; `reason` and `position` say why and where |
| `INVALID_UTF8` | `decodeBase64ToText`, `decodeUrlComponent` | The decoded bytes aren't UTF-8 text; `details.byteOffset` from Base64, `position` of the escape from URL decoding |
| `LONE_SURROGATE` | `encodeBase64`, `encodeUrlComponent`, `decodeUrlComponent` | The text holds half of a UTF-16 surrogate pair, which no encoding of Unicode can carry |
| `INVALID_PERCENT_ENCODING` | `decodeUrlComponent` | A `%` without two hexadecimal digits after it |
| `INVALID_TIMESTAMP` | `parseTimestamp` | Not a timestamp, or out of range; `reason` says which |
| `INVALID_UUID` | `parseUuid` | Not a UUID; `reason` says why, and `position` where for a bad character or an unclosed brace |
| `OUTPUT_TOO_LARGE` | `formatJson`, `encodeBase64`, `encodeUrlComponent` | The result would pass `maxOutputLength` |

## JSON

```ts
import { formatJson } from "@hussmartinez/data-sdk";

formatJson('{"id":9007199254740993,"tags":[],"price":1e400}');
// { ok: true, value: '{\n  "id": 9007199254740993,\n  "tags": [],\n  "price": 1e400\n}' }

formatJson(text, { indent: "tab" }); // or 0 to minify, or 1 to 10 spaces
```

`formatJson(text, options?)` checks that a text is JSON and lays it out. It validates and formats in one pass, so a validator is `formatJson(text, { indent: 0 }).ok`.

- **Every token stays as written.** The text is never turned into JavaScript values, so numbers keep every digit (`9007199254740993`, `1e400` and `-0.0` stay as they are), strings keep their escapes (`\u00e9` isn't turned into `é`), and objects keep duplicate keys in their order.
- **Only white space between tokens changes:** with an indent, a line break and the indent before each value or member, one space after a colon, and nothing inside `[]` and `{}`; minified, none at all. Lines break with `\n`, and there's no final line break. For what `JSON.stringify` writes, the layout is the same as `JSON.stringify(value, null, indent)`.
- **It accepts exactly what `JSON.parse` accepts** (RFC 8259 and ECMA-404): no byte order mark, comments, single quotes or trailing commas, and white space is space, tab, `\n` and `\r`. A string may hold a lone surrogate, as `JSON.parse` allows.
- **A failure says where the text stops being JSON:** the end of the longest start of the text that some JSON text also starts with. That's the offending character, such as the `]` after a trailing comma, or the end of the text when it ends too soon. Its `reason` is `empty`, `unexpected-end`, `unexpected-character`, `trailing-comma`, `trailing-content`, `invalid-number`, `invalid-escape` or `control-character`.

## Base64

```ts
import { decodeBase64, decodeBase64ToText, encodeBase64 } from "@hussmartinez/data-sdk";

encodeBase64("héllo"); // { ok: true, value: "aMOpbGxv" }
encodeBase64(bytes, { alphabet: "base64url", omitPadding: true });
decodeBase64("-_8"); // { ok: true, value: Uint8Array [251, 255] }
decodeBase64ToText("aMOpbGxv"); // { ok: true, value: "héllo" }
```

The alphabets are RFC 4648's, named as `Uint8Array.prototype.toBase64` names them: `"base64"` ends with `+` and `/`, and `"base64url"` with `-` and `_`.

- **`encodeBase64(input, options?)`** takes bytes, or a text, which it encodes as UTF-8 without a byte order mark. It pads with `=` in either alphabet unless `omitPadding` is set.
- **`decodeBase64(text, options?)`** is tolerant where texts commonly differ, and strict about the rest:
  - ASCII white space (tab, line feed, form feed, carriage return and space) is ignored anywhere, and no other, so wrapped Base64, as in PEM and MIME, decodes;
  - padding is optional, but when there is some it must be complete and at the end: `QQ`, `QQ==` and `Q Q = =` decode, `QQ=` and `QQ==QQ` don't;
  - either alphabet is accepted, unless `alphabet` names one, but not both in one text;
  - anything else fails, with a `reason`: `invalid-character`, `mixed-alphabet`, `invalid-padding`, `invalid-length` (a final group of one character) or `trailing-bits` (a last character with bits set that no byte uses, which no encoder writes). So every text that decodes has one canonical form.
- **`decodeBase64ToText(text, options?)`** decodes, then reads the bytes as UTF-8 strictly, as `TextDecoder`'s fatal mode does: overlong forms, surrogates, code points above U+10FFFF and cut sequences are `INVALID_UTF8`, never a silent U+FFFD. A byte order mark is kept, as U+FEFF, so encoding the text again gives the same bytes.

## URL encoding

```ts
import { decodeUrlComponent, encodeUrlComponent } from "@hussmartinez/data-sdk";

encodeUrlComponent("café & crème (1)"); // { ok: true, value: "caf%C3%A9%20%26%20cr%C3%A8me%20%281%29" }
encodeUrlComponent("a b", { spaceAsPlus: true }); // { ok: true, value: "a+b" }
decodeUrlComponent("caf%C3%A9+au+lait", { plusAsSpace: true }); // { ok: true, value: "café au lait" }
```

- **`encodeUrlComponent(text, options?)`** leaves exactly RFC 3986's unreserved characters as they are: `A`–`Z`, `a`–`z`, `0`–`9`, `-`, `.`, `_` and `~`. Every other character is written as its UTF-8 bytes, each as `%` and two upper-case hexadecimal digits. That includes `!`, `'`, `(`, `)` and `*`, which `encodeURIComponent` leaves, so the result is safe in any component: a path segment, a query's name or value, or a fragment. A space is `%20`, or `+` with `spaceAsPlus`, as HTML forms write a query; `+` itself is always `%2B`.
- **`decodeUrlComponent(text, options?)`** decodes every `%` and two hexadecimal digits, in either case, and reads each run of escapes as UTF-8, strictly. Every other character is kept as it is, `+` included unless `plusAsSpace` is set, so text that was never encoded decodes to itself. A `%` without two hexadecimal digits is `INVALID_PERCENT_ENCODING` at that `%`, and escapes that aren't UTF-8, such as `%FF`, are `INVALID_UTF8` at the `%` that starts them, where `decodeURIComponent` throws a `URIError`.
- **Lone surrogates** are `LONE_SURROGATE` in both directions, where `encodeURIComponent` throws, so a decoded text is always well-formed.

## Timestamps

```ts
import { parseTimestamp } from "@hussmartinez/data-sdk";

parseTimestamp("1700000000123");
// { ok: true, value: {
//   readAs: "milliseconds", seconds: "1700000000.123", milliseconds: "1700000000123",
//   microseconds: "1700000000123000", nanoseconds: "1700000000123000000",
//   iso: "2023-11-14T22:13:20.123Z" } }

parseTimestamp("2023-11-14T23:13:20+01:00"); // the same instant, to the second, readAs "iso-8601"
parseTimestamp("86400000", { unit: "milliseconds" }); // 1970-01-02T00:00:00Z
```

`parseTimestamp(text, options?)` reads a Unix timestamp or an ISO 8601 date-time, and returns the instant in every form. Nothing depends on the machine's time zone, locale or clock. ASCII white space (tab, line feed, form feed, carriage return and space) at either end is ignored, and no other.

- **A number** is a text that, after an optional `+` or `-`, has only digits and a decimal point, such as `1700000000` or `-1.5`. Exponents and digit separators aren't read. The unit is told from the number of digits before the point, leading zeros aside: up to 11 is seconds, 12 to 14 milliseconds, 15 to 17 microseconds, and 18 or more nanoseconds. So a timestamp of any instant from 1973-03-03T09:46:40Z up to, but not including, 5138-11-16T09:46:40Z, or from 1966-10-31T14:13:20Z back to year 0, is read in its own unit, whichever that is. Outside that span, a time in milliseconds before 1973-03-03, say, reads as seconds: pass `unit` (`"seconds"`, `"milliseconds"`, `"microseconds"` or `"nanoseconds"`) when the unit is known. `readAs` in the result says which was used. Digits finer than a nanosecond must be zeros.
- **Anything else** is read as an ISO 8601 date-time in extended form: `YYYY-MM-DD`, then `T` (or `t` or a space), `hh:mm`, optionally `:ss` and a fraction after `.` or `,` whose digits past the ninth (finer than a nanosecond) must be zeros, and then `Z` or an offset from UTC, `±hh:mm`, `±hhmm` or `±hh`. A date alone means midnight UTC.
- **A date and time without `Z` or an offset is refused,** with `missing-offset`, rather than read in the machine's time zone as `Date.parse` would. Leap seconds (`:60`), `24:00`, week and ordinal dates and years beyond four digits aren't read.
- **The range is 0000-01-01T00:00:00Z to 9999-12-31T23:59:59.999999999Z,** the instants a four-digit year can write, in any form; anything outside is `out-of-range`.
- **The result's Unix forms are exact decimal strings,** because nanoseconds since 1970 pass `Number.MAX_SAFE_INTEGER`: whole numbers have no point, and others only the digits they need, such as `"1700000000.5"`. `nanoseconds` is always whole. `iso` is in UTC with a `Z`, and a fraction of a second in groups of three digits only when it has one. Pass a form to `Number()`, `BigInt()` or `new Date()` as you need, and format it for people with `Intl.DateTimeFormat` in your own code.

## UUIDs

```ts
import { parseUuid } from "@hussmartinez/data-sdk";

parseUuid("017F22E2-79B0-7CC3-98C4-DC0C0C07398F");
// { ok: true, value: {
//   uuid: "017f22e2-79b0-7cc3-98c4-dc0c0c07398f", version: 7, variant: "rfc9562",
//   timestamp: { readAs: "milliseconds", milliseconds: "1645557742000", iso: "2022-02-22T19:22:22Z", … } } }
```

`parseUuid(text)` reads a UUID (RFC 9562), checks it, and says what it is. It only reads: making a UUID needs a secure random source, which is `@hussmartinez/crypto-sdk`'s ([ADR 0070](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0070-headless-tools-sdks.md)).

- **What it reads:** 32 hexadecimal digits in either case, all together or as `8-4-4-4-12` with hyphens, optionally in braces (`{…}`, as Microsoft writes GUIDs) or after `urn:uuid:` in any case, with ASCII white space (tab, line feed, form feed, carriage return and space) at either end ignored, and no other, such as U+00A0. Anything else is `INVALID_UUID`: `invalid-character` at the first character that can't be where it is, `invalid-length`, or `unclosed-brace`, at the end, when a valid UUID opens a brace it doesn't close. A text longer than 64 characters, trimmed, is refused unread.
- **`uuid`** is the canonical form: lower case, with hyphens.
- **`variant`** comes from the top bits of the 17th digit: `"ncs"` (`0`–`7`), `"rfc9562"` (`8`–`b`), `"microsoft"` (`c`–`d`) or `"future"` (`e`–`f`).
- **`version`** is the 13th digit, from 0 to 15. It says how the UUID was made only for the `"rfc9562"` variant: 1 and 6 from a time and a node, 3 and 5 from a name's hash, 4 at random, 7 from a Unix time and random bits, 8 custom. Every version and variant is accepted, since each is a valid UUID of its kind.
- **`special`** is `"nil"` for `00000000-0000-0000-0000-000000000000` and `"max"` for `ffffffff-ffff-ffff-ffff-ffffffffffff`, and absent otherwise.
- **`timestamp`**, for a version 7 UUID of the `"rfc9562"` variant, is the Unix time in milliseconds of its first 48 bits, in the same forms as [`parseTimestamp`](#timestamps) gives. It's absent for other UUIDs, and when the time is after 9999-12-31, which 48 bits of milliseconds can reach.

## Limits

Two limits bound what the functions build ([ADR 0070](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0070-headless-tools-sdks.md)), with sdk-core's `defineLimits`. A call changes them with its `limits` option, such as `formatJson(text, { limits: { maxJsonDepth: 64 } })`; `Infinity` removes a protection against hostile input.

| Limit | Code | Default | Bounds |
|---|---|---|---|
| `maxJsonDepth` | `JSON_TOO_DEEP` | 1,000 | How deeply arrays and objects nest in `formatJson`'s input |
| `maxOutputLength` | `OUTPUT_TOO_LARGE` | 100,000,000 | The length, in UTF-16 code units, of the text `formatJson`, `encodeBase64` and `encodeUrlComponent` return |

`maxOutputLength` keeps a result below what every engine can hold in one string, and a formatted JSON from growing without bound: indenting a deeply nested text multiplies its length. The encoders work out the length before building anything; `formatJson` counts as it goes, stops building at the limit, and reports the whole length, unless the text turns out not to be JSON, which it reports first. Their failures' `details` name the `limit`, its `maximum`, the `actual` value and the `unit`.

## Platforms and React Native

The package targets ES2022, the family's browsers ([ADR 0013](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0013-browser-and-react-support.md)) and Node 24. It uses nothing a platform adds to the language: UTF-8, Base64, percent-encoding and calendar arithmetic are written in plain ECMAScript, and nanoseconds use `BigInt`. So there's no fallback to document, and the results are identical everywhere.

React Native imports the `.` entry as it is: a test runs the built entry, with sdk-core, in a realm with the ECMAScript language and nothing else, no `Intl`, `TextEncoder`, `atob` or `URL` included, and checks every function gives the same results as in Node ([ADR 0069](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0069-react-native-entry-points.md)). Showing a failure's text with `messages.error()` formats its numbers with `Intl.NumberFormat`, as every family catalogue does.

The package depends on `@hussmartinez/sdk-core`, for `DataError`'s base class, the limits and the messages. Use one copy of it with the family's other packages.

## Hostile input

Every input is treated as hostile ([ADR 0012](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0012-hostile-input-and-no-network.md)):

- **Nothing throws for any input text,** lone surrogates, controls and separators included. Invalid input is a failed result.
- **Time is linear** in the input's length and the result's. No function uses recursion or a regular expression on its input: JSON nesting is tracked on a stack bounded by `maxJsonDepth`, and an ISO 8601 text longer than 64 characters is refused unread.
- **Memory is linear** too. The results of `formatJson`, `encodeBase64` and `encodeUrlComponent` are bounded by `maxOutputLength`; the decoders return nothing longer than their input, and `parseTimestamp` and `parseUuid` a fixed size.

Property tests check every function against an independent implementation, `JSON.parse`, Node's `Buffer`, `TextDecoder`, `encodeURIComponent`, `Date` and fast-check's UUIDs, and against arbitrary strings; tests with a quarter of a million characters of pathological input, such as unclosed brackets, lone surrogates, percent signs or padding, check the time.

## Conformance vectors

[`conformance/`](conformance) holds the package's behaviour as language-neutral cases ([ADR 0045](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0045-portable-formats-and-conformance-vectors.md)), in `hm-conformance` files:

| File | Subject | Input | Expected |
|---|---|---|---|
| `hm-data-json.json` | `formatJson` | `{ text, options? }` | `{ value }`, or `{ failure }` |
| `hm-data-base64.json` | `encodeBase64`, `decodeBase64`, `decodeBase64ToText` | `{ operation, text or bytes, options? }` | `{ value }`, or `{ failure }` |
| `hm-data-url.json` | `encodeUrlComponent`, `decodeUrlComponent` | `{ operation, text, options? }` | `{ value }`, or `{ failure }` |
| `hm-data-timestamp.json` | `parseTimestamp` | `{ text, options? }` | `{ value }`, or `{ failure }` |
| `hm-data-uuid.json` | `parseUuid` | `{ text }` | `{ value }`, or `{ failure }` |

Bytes are lower-case hexadecimal. A `failure` holds the error's `code`, and those of its details that apply: `reason`, `offset`, `line`, `column`, `byteOffset`, `actual` and `maximum`. Expected values were worked out from the rules above, or taken from independent implementations (Python's `json`, `base64`, `urllib.parse`, `datetime` and `uuid`), not printed by this implementation. The package's tests run them in Node and in Chromium, Firefox and WebKit, and a port to another language runs the same files. A text that holds a lone surrogate, in an input or a value, is given as its UTF-16 code units, `{ "utf16": [97, 55296] }` (or `utf16` in place of an input's `text`), because RFC 8259 leaves `\ud800`-style escapes to each parser, and some refuse them. They aren't published with the package.

## Development

From the repository's root:

```sh
pnpm --filter @hussmartinez/data-sdk test         # unit tests and conformance vectors, in Node
pnpm --filter @hussmartinez/data-sdk test:browser # the vectors in the pinned browser image
pnpm --filter @hussmartinez/data-sdk api:update   # rewrite api/data-sdk.api.md after an API change
pnpm --filter @hussmartinez/data-sdk verify       # everything CI runs for this package
```

## License

[Apache-2.0](LICENSE)
