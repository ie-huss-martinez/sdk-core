# @hussmartinez/text-sdk

## 0.1.0

### Minor Changes

- [#274](https://github.com/ie-huss-martinez/sdk-core/pull/274) [`34d8d55`](https://github.com/ie-huss-martinez/sdk-core/commit/34d8d55fc3ce5f4e0b72fe159c83c360478a918e) Thanks [@hussmartinez](https://github.com/hussmartinez)! - The first release of `@hussmartinez/text-sdk`: text tools as pure functions, with no dependencies, no DOM and no network, for browsers, servers and React Native.
  
  - **`countText(text, options?)`** counts characters (with and without white space), words, sentences, lines and paragraphs, and estimates the reading time. It segments with `Intl.Segmenter` in the `locale` you pass, and where the platform has none, such as Hermes, with documented basic rules instead of throwing; `segmentation` in the result says which it used, and `segmentation: "basic"` asks for the same counts on every platform.
  - **`transformLines(text, options?)`** trims lines, removes empty lines and duplicates (keeping the first), and sorts in natural order with `Intl.Collator`, ascending or descending, case-sensitive or not. The steps run in a fixed, documented order, and the text's own line break is kept unless `lineEnding` asks for `"lf"`, `"crlf"` or `"cr"`.
  - **`convertCase(text, to, options?)`** converts to upper, lower, title, sentence, camel, pascal, snake, kebab or constant case, in a locale's case rules when you pass one. The identifier cases split words at existing separators, case changes, acronyms and numbers, line by line.
  
  No text makes them throw or hang: they take linear time (plus `O(n log n)` comparisons to sort), and lone surrogates are handled. Language-neutral conformance vectors in the repository pin down every rule.
