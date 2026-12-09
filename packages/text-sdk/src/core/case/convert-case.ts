import {
  isApostrophe,
  isClosedTerminator,
  isCloser,
  isLetter,
  isLetterOrNumber,
  isLineBreakUnit,
  isLower,
  isMark,
  isNumber,
  isTerminator,
  isUpper,
  isWhiteSpaceUnit,
} from "../unicode/characters.js";
import { type TextLocale, toLower, toUpper } from "../unicode/locale.js";

/**
 * A case {@link convertCase} converts to.
 *
 * - `"upper"`, `"lower"`: every letter.
 * - `"title"`: The First Letter Of Each Word Upper-Cased, The Rest Lower.
 * - `"sentence"`: The first letter of each sentence upper-cased. The rest lower.
 * - `"camel"`, `"pascal"`, `"snake"`, `"kebab"`, `"constant"`: identifiers,
 *   `camelCase`, `PascalCase`, `snake_case`, `kebab-case` and `CONSTANT_CASE`.
 *
 * @public
 */
export type TextCase =
  | "upper"
  | "lower"
  | "title"
  | "sentence"
  | "camel"
  | "pascal"
  | "snake"
  | "kebab"
  | "constant";

/**
 * Options for {@link convertCase}.
 *
 * @public
 */
export interface ConvertCaseOptions {
  /**
   * The locale whose case rules apply, such as `"tr"`, where `i` upper-cases
   * to `İ`. When it's omitted, Unicode's default case mapping applies, which
   * is the same on every machine, rather than the platform's locale.
   */
  readonly locale?: TextLocale;
}

const TEXT_CASES: ReadonlySet<string> = new Set<TextCase>([
  "upper",
  "lower",
  "title",
  "sentence",
  "camel",
  "pascal",
  "snake",
  "kebab",
  "constant",
]);

/**
 * Title case: lower-cases the text, then upper-cases the first letter of each
 * run of characters between white space, unless a number comes first, so
 * `"(hello"` gives `"(Hello"`, `"don't"` gives `"Don't"` and `"2nd"` stays.
 */
function titleCase(text: string, locale: TextLocale | undefined): string {
  const parts: string[] = [];
  let atStart = true;
  for (const char of toLower(text, locale)) {
    if (isWhiteSpaceUnit(char.charCodeAt(0))) {
      atStart = true;
      parts.push(char);
    } else if (atStart && isLetter(char)) {
      atStart = false;
      parts.push(toUpper(char, locale));
    } else {
      if (isNumber(char)) {
        atStart = false;
      }
      parts.push(char);
    }
  }
  return parts.join("");
}

/**
 * Sentence case: lower-cases the text, then upper-cases the first letter of
 * each sentence. A sentence starts the text, follows a line break, or
 * follows a terminator (`.`, `!`, `?`, `…` and their doubled and full-width
 * forms), with any closing quotes or brackets, and white space; `。`, `！`
 * and `？` need no white space after them. A number before the first letter
 * means the sentence needs no capital, so `"3 apples"` stays.
 */
function sentenceCase(text: string, locale: TextLocale | undefined): string {
  const parts: string[] = [];
  let capitalise = true;
  let ending = false;
  for (const char of toLower(text, locale)) {
    const unit = char.charCodeAt(0);
    if (isLineBreakUnit(unit)) {
      capitalise = true;
      ending = false;
    } else if (isWhiteSpaceUnit(unit)) {
      if (ending) {
        capitalise = true;
        ending = false;
      }
    } else if (isClosedTerminator(char)) {
      capitalise = true;
      ending = false;
    } else if (isTerminator(char)) {
      ending = true;
    } else if (ending && isCloser(char)) {
      // A closing quote or bracket stays in the sentence it closes.
    } else {
      ending = false;
      if (capitalise && isLetter(char)) {
        capitalise = false;
        parts.push(toUpper(char, locale));
        continue;
      }
      if (isNumber(char)) {
        capitalise = false;
      }
    }
    parts.push(char);
  }
  return parts.join("");
}

/**
 * Splits one line into the words of an identifier. Words are runs of
 * letters, numbers and combining marks; everything else separates them, and
 * apostrophes are dropped, so `"don't stop"` gives `dont` and `stop`.
 * Within a run, a word also starts at an upper-case letter after a
 * lower-case letter (`fooBar`), after a number that follows a letter
 * (`html5Parser`), and at the last upper-case letter of an acronym before a
 * lower-case one (`XMLHttp`). Numbers stay with the word before them
 * (`version2`), and a number that starts a word keeps the letters after it
 * (`2fast`, `3DModel` is `3D` and `Model`).
 */
export function identifierWords(line: string): string[] {
  const words: string[] = [];
  const chars = Array.from(line);
  let word = "";
  let wordHasLetter = false;
  let previous: "upper" | "lower" | "number" | "other" | undefined;
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index] as string;
    if (isApostrophe(char)) {
      continue;
    }
    if (isMark(char)) {
      if (word !== "") {
        word += char;
      }
      continue;
    }
    if (!isLetterOrNumber(char)) {
      if (word !== "") {
        words.push(word);
      }
      word = "";
      wordHasLetter = false;
      previous = undefined;
      continue;
    }
    const kind = isUpper(char)
      ? "upper"
      : isLower(char)
        ? "lower"
        : isNumber(char)
          ? "number"
          : "other";
    if (word !== "" && kind === "upper") {
      // The next letter after this one's combining marks and any apostrophe,
      // which belong to the same word.
      let after = index + 1;
      while (
        after < chars.length &&
        (isMark(chars[after] as string) || isApostrophe(chars[after] as string))
      ) {
        after += 1;
      }
      const next = chars[after];
      const startsWord =
        previous === "lower" ||
        (previous === "number" && wordHasLetter) ||
        (previous === "upper" && next !== undefined && isLower(next));
      if (startsWord) {
        words.push(word);
        word = "";
        wordHasLetter = false;
      }
    }
    word += char;
    wordHasLetter ||= kind !== "number";
    previous = kind;
  }
  if (word !== "") {
    words.push(word);
  }
  return words;
}

/** Upper-cases a word's first code point and lower-cases the rest. */
function capitalise(word: string, locale: TextLocale | undefined): string {
  const first = String.fromCodePoint(word.codePointAt(0) as number);
  return toUpper(first, locale) + toLower(word.slice(first.length), locale);
}

function identifier(line: string, to: TextCase, locale: TextLocale | undefined): string {
  const words = identifierWords(line);
  switch (to) {
    case "camel":
      return words
        .map((word, index) => (index === 0 ? toLower(word, locale) : capitalise(word, locale)))
        .join("");
    case "pascal":
      return words.map((word) => capitalise(word, locale)).join("");
    case "snake":
      return words.map((word) => toLower(word, locale)).join("_");
    case "kebab":
      return words.map((word) => toLower(word, locale)).join("-");
    default:
      return words.map((word) => toUpper(word, locale)).join("_");
  }
}

/**
 * Converts a text to another case.
 *
 * `"upper"` and `"lower"` map every letter, and can change the text's length,
 * as `"ß"` upper-cases to `"SS"`. `"title"` and `"sentence"` lower-case the
 * text first, so acronyms and names lose their capitals; JavaScript has no
 * title-case mapping, so a digraph such as `ǆ` starting a word becomes `Ǆ`.
 *
 * The identifier cases work line by line: each line becomes one identifier,
 * and line breaks are kept as they are, code unit by code unit; a line with
 * no word becomes empty. Words are runs of letters and numbers (with their
 * combining marks),
 * split at spaces, punctuation, symbols and existing separators such as `_`
 * and `-`, at an upper-case letter after a lower-case letter or after a
 * number that follows a letter (`"html5Parser"`), and before the last capital of an acronym followed by a lower-case
 * letter, so `"XMLHttpRequest"` is `xml`, `http`, `request`. Apostrophes are
 * dropped (`"don't"` is `dont`), numbers stay with the word before them
 * (`"version2"`) or the letters after them (`"3DModel"` is `3d`, `model`),
 * and acronyms are cased like other words
 * (`"xmlHttpRequest"`).
 *
 * It never throws for any text, lone surrogates included: they aren't
 * letters, so they're kept by the text cases and dropped from identifiers.
 * It takes time and memory linear in the text's length.
 *
 * @example
 * ```ts
 * convertCase("XMLHttpRequest status", "snake"); // "xml_http_request_status"
 * convertCase("istanbul", "upper", { locale: "tr" }); // "İSTANBUL"
 * ```
 *
 * @param text - The text to convert.
 * @param to - The case to convert to.
 * @param options - The locale whose case rules apply.
 * @returns The converted text.
 * @throws `RangeError` if `to` isn't a {@link TextCase}, or `locale` isn't a
 * valid language tag.
 * @public
 */
export function convertCase(text: string, to: TextCase, options: ConvertCaseOptions = {}): string {
  if (!TEXT_CASES.has(to)) {
    throw new RangeError(`Unknown case ${JSON.stringify(to)}.`);
  }
  const { locale } = options;
  switch (to) {
    case "upper":
      return toUpper(text, locale);
    case "lower":
      return toLower(text, locale);
    case "title":
      return titleCase(text, locale);
    case "sentence":
      return sentenceCase(text, locale);
    default:
      // Each run of characters between line breaks is one line, and the
      // breaks are kept code unit by code unit. A line with no word becomes
      // empty, so "\r.\n" gives "\r\n". The pattern is one negated
      // character class, so it can't backtrack.
      return text.replace(/[^\r\n]+/g, (line) => identifier(line, to, locale));
  }
}
