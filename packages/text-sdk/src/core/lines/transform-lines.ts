import { isBlank, trimWhiteSpace } from "../unicode/characters.js";
import { localeList, type TextLocale, toLower, toUpper } from "../unicode/locale.js";
import { LINE_ENDINGS, type LineEnding, splitLines } from "./split-lines.js";

/**
 * What {@link transformLines} does to the lines of a text. Every step is off
 * unless its option is set, so `transformLines(text)` returns the text as it
 * was, except that mixed line breaks all become its first one.
 *
 * @public
 */
export interface TransformLinesOptions {
  /** Removes white space from both ends of each line. Off by default. */
  readonly trim?: boolean;
  /**
   * Removes lines that are empty or hold only white space. Off by default.
   */
  readonly removeEmpty?: boolean;
  /**
   * Removes every line that repeats an earlier one, keeping the first. Lines
   * are compared exactly, code unit by code unit, or ignoring case when
   * `caseSensitive` is `false`: then they're compared lower-cased,
   * upper-cased and lower-cased again in the locale, so `ß`, `ẞ` and `SS`
   * are the same. Off by default.
   */
  readonly removeDuplicates?: boolean;
  /**
   * Sorts the lines in natural order, so `"item 2"` comes before `"item 10"`,
   * with the locale's collation: `"ascending"` or `"descending"`. The sort is
   * stable: lines that compare equal keep their order. Where the platform has
   * no `Intl.Collator`, lines sort by UTF-16 code units, folded when
   * `caseSensitive` is `false`. Unsorted by default.
   */
  readonly sort?: "ascending" | "descending";
  /**
   * Whether sorting and removing duplicates tell upper from lower case.
   * `true` by default. When `false`, `"Apple"` and `"apple"` sort together in
   * their original order, and only the first of them is kept as a duplicate.
   */
  readonly caseSensitive?: boolean;
  /**
   * The locale whose collation sorts the lines and whose case rules compare
   * them when `caseSensitive` is `false`. The platform's default locale
   * sorts when it's omitted, and case is then compared with Unicode's
   * default mapping.
   */
  readonly locale?: TextLocale;
  /**
   * The line break between the lines of the result. `"auto"`, the default,
   * uses the text's first line break, or `"lf"` when it has none, so a
   * Windows text keeps `\r\n` throughout.
   */
  readonly lineEnding?: "auto" | LineEnding;
}

/** A comparison of two lines, for a stable sort. */
type Compare = (left: string, right: string) => number;

/**
 * Natural order, through `Intl.Collator` with numeric collation. Where the
 * platform has no `Intl.Collator`, lines compare by UTF-16 code units, case
 * folded when the sort ignores case.
 */
function collation(options: TransformLinesOptions, fold: (line: string) => string): Compare {
  const caseSensitive = options.caseSensitive ?? true;
  if (typeof Intl === "undefined" || typeof Intl.Collator !== "function") {
    return (left, right) => {
      const a = caseSensitive ? left : fold(left);
      const b = caseSensitive ? right : fold(right);
      return a < b ? -1 : a > b ? 1 : 0;
    };
  }
  return new Intl.Collator(localeList(options.locale), {
    numeric: true,
    // "accent" tells a from á but not a from A; "variant" tells all three apart.
    sensitivity: caseSensitive ? "variant" : "accent",
    usage: "sort",
  }).compare;
}

/**
 * Applies line operations to a text, and returns the new text. The steps
 * always run in this order, whatever order the options are written in:
 *
 * 1. split the text into lines at `\r\n`, `\n` and `\r`;
 * 2. `trim` each line;
 * 3. `removeEmpty` lines;
 * 4. `removeDuplicates`, keeping the first of each;
 * 5. `sort`;
 * 6. join the lines with `lineEnding`.
 *
 * A final line break ends the last line rather than starting an empty one:
 * the result ends with a line break when the text did and a line is left,
 * so sorting `"b\na\n"` gives `"a\nb\n"`. Other separators, such as U+2028,
 * stay inside their line.
 *
 * It never throws for any text, lone surrogates included. It takes time
 * linear in the text's length, plus `O(n log n)` comparisons of lines to
 * sort `n` lines, and keeps the lines in memory.
 *
 * @example
 * ```ts
 * transformLines("b\r\na\r\nb\r\n", { removeDuplicates: true, sort: "ascending" });
 * // "a\r\nb\r\n"
 * ```
 *
 * @param text - The text, with any line breaks.
 * @param options - The steps to apply.
 * @returns The text with its lines transformed.
 * @throws `RangeError` if `locale` isn't a valid language tag, or `sort` or
 * `lineEnding` isn't one of its values.
 * @public
 */
export function transformLines(text: string, options: TransformLinesOptions = {}): string {
  const ending = options.lineEnding ?? "auto";
  if (ending !== "auto" && !Object.hasOwn(LINE_ENDINGS, ending)) {
    throw new RangeError(`Unknown lineEnding ${JSON.stringify(ending)}.`);
  }
  if (options.sort !== undefined && options.sort !== "ascending" && options.sort !== "descending") {
    throw new RangeError(`Unknown sort ${JSON.stringify(options.sort)}.`);
  }
  const split = splitLines(text);
  let lines = split.lines;
  // Lower, upper, then lower again: close to Unicode's full case folding,
  // so ß, ẞ and SS all fold to ss, and ﬁ to fi, in the locale's rules.
  const fold = (line: string): string =>
    toLower(toUpper(toLower(line, options.locale), options.locale), options.locale);

  if (options.trim === true) {
    lines = lines.map(trimWhiteSpace);
  }
  if (options.removeEmpty === true) {
    lines = lines.filter((line) => !isBlank(line));
  }
  if (options.removeDuplicates === true) {
    const key = options.caseSensitive === false ? fold : (line: string) => line;
    const seen = new Set<string>();
    lines = lines.filter((line) => {
      const value = key(line);
      if (seen.has(value)) {
        return false;
      }
      seen.add(value);
      return true;
    });
  }
  if (options.sort !== undefined) {
    const compare = collation(options, fold);
    const direction = options.sort === "descending" ? -1 : 1;
    // Array.prototype.sort is stable (ES2019), so equal lines keep their order
    // in both directions.
    lines = [...lines].sort((left, right) => direction * compare(left, right));
  }

  const separator = LINE_ENDINGS[ending === "auto" ? (split.firstEnding ?? "lf") : ending];
  if (lines.length === 0) {
    return "";
  }
  return lines.join(separator) + (split.endsWithBreak ? separator : "");
}
