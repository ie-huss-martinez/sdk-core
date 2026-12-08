# text-sdk

Text tools for the `@hussmartinez` family: counting characters, words, sentences, lines, paragraphs and reading time; line operations such as natural sort and removing duplicates; and case conversion, from upper case to `snake_case`.

They're pure, synchronous functions with no dependencies. They need no DOM, make no request and keep no state, so they run in browsers, on servers and in React Native alike. Every rule they follow is written down here and in their TSDoc, and checked by language-neutral [conformance vectors](#conformance-vectors).

This folder publishes **`@hussmartinez/text-sdk`**. It follows the family standards in [`STANDARDS.md`](https://github.com/ie-huss-martinez/sdk-core/blob/main/STANDARDS.md), and in particular the decisions on [headless tools SDKs](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0070-headless-tools-sdks.md) and [hostile input](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0012-hostile-input-and-no-network.md). It's pre-1.0, so a minor version can change the API; the changelog says how to migrate.

```sh
pnpm add @hussmartinez/text-sdk
```

- [Counting](#counting)
- [Lines](#lines)
- [Case](#case)
- [Locales](#locales)
- [Platforms and React Native](#platforms-and-react-native)
- [Hostile input](#hostile-input)
- [Conformance vectors](#conformance-vectors)
- [Development](#development)

## Counting

```ts
import { countText } from "@hussmartinez/text-sdk";

const counts = countText("Hello, world! How are you?", { locale: "en" });
// {
//   characters: 26, charactersWithoutSpaces: 22, words: 5, sentences: 2,
//   lines: 1, paragraphs: 1, readingTimeSeconds: 2, segmentation: "unicode",
// }
```

`countText(text, options?)` counts everything in one call. Its options are `locale`, `segmentation` (`"auto"` or `"basic"`) and `wordsPerMinute` (238 by default, the average for silent reading of non-fiction in English).

Characters, words and sentences are found in one of two ways, and `segmentation` in the result says which:

| | `"unicode"` | `"basic"` |
|---|---|---|
| Used | By default, where the platform has `Intl.Segmenter` | Where it doesn't, or when you pass `segmentation: "basic"` |
| Characters | Grapheme clusters: `é` with a combining accent, a flag and a family emoji are one each | Code points: each of those is two or more |
| Words | The segments `Intl.Segmenter` calls word-like, in the locale: `don't` is one word, `e-mail` two, and Chinese, Japanese and Thai words are found by dictionary | Runs between white space that hold a letter or a number: a dash alone isn't a word, `e-mail` is one, and a run of Chinese is one |
| Sentences | Unicode's sentence boundaries, in the locale | A line break ends one, and so do `.`, `!`, `?`, `…` and their doubled and full-width forms, with any closing quotes or brackets, when white space and then anything but a lower-case letter follows, or the text ends. `。`, `！` and `？` need no white space after them |
| Same on every platform | Nearly: each engine has its own Unicode data | Exactly |

Engines' Unicode segmentation differs at the edges. Firefox, for one, doesn't count a word that ends in a separate combining accent, such as `café` typed as `e` and U+0301, when more text follows it; Chromium and WebKit do. Text normalised to NFC, as most keyboards produce, avoids it.

Both count the same lines and paragraphs, and `\r\n` is one character in both:

- **Lines** are split at `\r\n`, `\n` and `\r`. A final line break ends the last line rather than starting an empty one, so `""` has 0 lines, `"a"` and `"a\n"` have 1, and `"a\n\n"` has 2.
- **Paragraphs** are runs of lines that aren't blank, separated by one or more blank lines.
- **White space** is Unicode's `White_Space` property, so no-break and ideographic spaces count as spaces, and the byte order mark doesn't.
- **Reading time** is `words` at `wordsPerMinute`, in whole seconds, rounded up.

## Lines

```ts
import { transformLines } from "@hussmartinez/text-sdk";

transformLines("item 10\r\nitem 2\r\nItem 2\r\n", {
  removeDuplicates: true,
  caseSensitive: false,
  sort: "ascending",
});
// "item 2\r\nitem 10\r\n"
```

`transformLines(text, options?)` returns a new text. Every step is off unless you ask for it, and the steps always run in this order, whatever order you write the options in:

1. **Split** the text into lines at `\r\n`, `\n` and `\r`. Other separators, such as U+2028, stay inside their line.
2. **`trim`** white space from both ends of each line.
3. **`removeEmpty`** lines, which drops lines that are empty or only white space.
4. **`removeDuplicates`**, keeping the first of each.
5. **`sort`**, `"ascending"` or `"descending"`, in natural order, so `item 2` comes before `item 10`, with `Intl.Collator` in the `locale`. The sort is stable: lines that compare equal keep their order.
6. **Join** the lines with `lineEnding`.

- **`caseSensitive`,** `true` by default, applies to sorting and to duplicates. When it's `true`, duplicates are compared exactly, code unit by code unit, and sorting tells `a`, `A` and `á` apart. When it's `false`, duplicates are compared lower-cased, upper-cased and lower-cased again in the locale, which folds case as Unicode does for the common cases, so `Straße`, `STRASSE` and `STRAẞE` are the same; sorting then ignores case but not accents.
- **`lineEnding`** is `"auto"` by default: the text's first line break, or `\n` when it has none, so a Windows text keeps `\r\n` throughout and mixed line breaks become one kind. `"lf"`, `"crlf"` and `"cr"` choose one.
- **A final line break stays at the end:** the result ends with one when the text did and a line is left, so sorting `"b\na\n"` gives `"a\nb\n"`, not `"\na\nb"`.

## Case

```ts
import { convertCase } from "@hussmartinez/text-sdk";

convertCase("XMLHttpRequest status", "snake"); // "xml_http_request_status"
convertCase("hello WORLD. how are you?", "sentence"); // "Hello world. How are you?"
convertCase("istanbul", "upper", { locale: "tr" }); // "İSTANBUL"
```

`convertCase(text, to, options?)` converts to `"upper"`, `"lower"`, `"title"`, `"sentence"`, `"camel"`, `"pascal"`, `"snake"`, `"kebab"` or `"constant"`.

- **Upper and lower case** map every letter, and can change the length of the text: `ß` upper-cases to `SS`.
- **Title case** lower-cases the text, then upper-cases the first letter of each run between white space, after any leading punctuation, unless a number comes first: `"(hello) don't 2nd"` becomes `"(Hello) Don't 2nd"`.
- **Sentence case** lower-cases the text, then upper-cases the first letter of each sentence. A sentence starts the text, follows a line break, or follows a terminator with any closing quotes and white space, as in [counting](#counting). It doesn't know names or the English "I".
- **Title and sentence case lose capitals** of acronyms and names, because they lower-case first.
- **The identifier cases** (`camel`, `pascal`, `snake`, `kebab` and `constant`) work line by line: each line becomes one identifier, a line with no word becomes empty, and line breaks are kept as they are. Words are split:
  - at white space, punctuation, symbols and existing separators such as `_`, `-`, `.` and `/`; emoji are dropped;
  - at an upper-case letter after a lower-case one (`fooBar`), or after a number that follows a letter (`html5Parser`);
  - before the last capital of an acronym followed by a lower-case letter (`XMLHttp` is `XML`, `Http`), looking past that capital's combining marks and any apostrophe.
  - Apostrophes are dropped, so `don't` is `dont`. Numbers stay with the word before them (`version2`), or with the letters after them when they start a word (`3DModel` is `3D`, `Model`). Combining marks stay with their letter, and caseless scripts, such as Japanese, are kept as they are.
  - Acronyms are cased like any word: `XMLHttpRequest` is `xmlHttpRequest` in camel case.

## Locales

`locale` takes a BCP 47 tag, such as `"en-GB"`, or a list of them in order of preference, and an invalid tag throws a `RangeError`, as `Intl` does.

- **Counting and sorting** use the platform's default locale when you omit it. Pass the page's language for words and sentences in languages with their own rules.
- **Case conversion** uses Unicode's default case mapping when you omit it, which is the same on every machine, rather than the platform's locale. A Turkish machine therefore doesn't turn `title` into `TİTLE` unless you pass `"tr"`.

## Platforms and React Native

The package targets ES2022, the family's browsers ([ADR 0013](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0013-browser-and-react-support.md)) and Node 24. It uses:

- **`Intl.Segmenter`** for counting, where it exists. Hermes, React Native's engine, had none when this was written: there, and anywhere else without it, `countText` uses the basic rules instead of throwing, and says so in `segmentation`. Pass `segmentation: "basic"` everywhere when a web page and an app must show the same counts.
- **`Intl.Collator`** for sorting. Without it, lines sort by UTF-16 code units, folded when case is ignored.
- **`toLocaleUpperCase` and `toLocaleLowerCase`** for case in a locale.
- **Unicode property escapes in regular expressions** (`\p{L}`, ES2018) to tell letters, numbers and marks apart.

React Native imports the `.` entry as it is: a test runs the built entry in a realm with the ECMAScript language and nothing else, no `Intl` included, and checks the fallbacks above ([ADR 0069](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0069-react-native-entry-points.md)). There, `toLocaleUpperCase` and `toLocaleLowerCase` may ignore the locale, as the language allows without `Intl`.

## Hostile input

Every text is treated as hostile ([ADR 0012](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0012-hostile-input-and-no-network.md)):

- **Nothing throws for any text,** lone surrogates, unassigned code points, controls and separators included. Only invalid options throw, with a `RangeError`, because they're programming errors.
- **Time is linear** in the text's length for `countText` and `convertCase`, and for `transformLines` apart from sorting, which takes `O(n log n)` comparisons of `n` lines. No function uses a regular expression that can backtrack.
- **Memory is linear** too: lines are held as an array to sort them, and identifiers are built line by line.

Property tests with arbitrary strings and tests with a quarter of a million characters of pathological text, such as one long word, combining marks or lone surrogates, check these promises.

## Conformance vectors

[`conformance/`](conformance) holds the package's behaviour as language-neutral cases ([ADR 0045](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0045-portable-formats-and-conformance-vectors.md)), in `hm-conformance` files:

| File | Subject | Input | Expected |
|---|---|---|---|
| `hm-text-count.json` | `countText` | `{ text, options }` | The counts |
| `hm-text-lines.json` | `transformLines` | `{ text, options }` | The text it returns |
| `hm-text-case.json` | `convertCase` | `{ text, to, options? }` | The text it returns |

Their expected values were worked out from the rules above, not printed by this implementation. The package's tests run them in Node and in Chromium, Firefox and WebKit, whose Unicode data differs from Node's. A port to another language runs the same files: the basic cases are exact on every platform, and the Unicode cases use only text every supported engine segments alike. They aren't published with the package.

## Development

From the repository's root:

```sh
pnpm --filter @hussmartinez/text-sdk test         # unit tests and conformance vectors, in Node
pnpm --filter @hussmartinez/text-sdk test:browser # the vectors in the pinned browser image
pnpm --filter @hussmartinez/text-sdk api:update   # rewrite api/text-sdk.api.md after an API change
pnpm --filter @hussmartinez/text-sdk verify       # everything CI runs for this package
```

## License

[Apache-2.0](LICENSE)
