import { splitLines } from "../lines/split-lines.js";
import {
  isBlank,
  isClosedTerminator,
  isCloser,
  isLetterOrNumber,
  isLineBreakUnit,
  isLower,
  isTerminator,
  isWhiteSpaceOnly,
  isWhiteSpaceUnit,
} from "../unicode/characters.js";
import { localeList, type TextLocale } from "../unicode/locale.js";

/**
 * How text was split into characters, words and sentences:
 *
 * - `"unicode"`: with the platform's `Intl.Segmenter`, by Unicode's text
 *   segmentation rules (UAX #29) and the locale's own, such as its
 *   dictionary for Thai or Japanese words. Results can differ slightly
 *   between platforms whose Unicode data differs.
 * - `"basic"`: with the rules {@link countText} documents, which are the
 *   same on every platform, need no `Intl.Segmenter`, and ignore the locale.
 *
 * @public
 */
export type TextSegmentation = "unicode" | "basic";

/**
 * Options for {@link countText}.
 *
 * @public
 */
export interface CountTextOptions {
  /**
   * The locale whose segmentation rules split words and sentences. The
   * platform's default locale when it's omitted. `"basic"` segmentation
   * ignores it.
   */
  readonly locale?: TextLocale;
  /**
   * `"auto"`, the default, segments with `Intl.Segmenter` where the platform
   * has it, and with the basic rules where it doesn't, such as on Hermes,
   * React Native's engine, which had no `Intl.Segmenter` when this was
   * written. `"basic"` always uses the basic rules, so every platform gives
   * the same counts.
   */
  readonly segmentation?: "auto" | "basic";
  /**
   * The reading speed behind `readingTimeSeconds`, in words per minute: a
   * finite number above zero. 238 by default, the average for silent reading
   * of non-fiction in English (Brysbaert, 2019).
   */
  readonly wordsPerMinute?: number;
}

/**
 * What {@link countText} counted.
 *
 * @public
 */
export interface TextCounts {
  /**
   * Characters as a reader sees them: grapheme clusters with `"unicode"`
   * segmentation, so `"é"` written with a combining accent, a flag or a
   * family emoji is one; code points with `"basic"`, where each of those is
   * two or more. White space and line breaks count, and `\r\n` is one.
   */
  readonly characters: number;
  /** `characters`, without those made only of white space, line breaks included. */
  readonly charactersWithoutSpaces: number;
  /**
   * Words. With `"unicode"` segmentation, the segments `Intl.Segmenter`
   * calls word-like, so `"don't"` is one word and `"e-mail"` two, and words
   * in scripts without spaces, such as Chinese, are found by dictionary.
   * With `"basic"`, runs of characters between white space that hold at
   * least one letter or number, so a dash on its own isn't a word, and a run
   * of Chinese is one word.
   */
  readonly words: number;
  /**
   * Sentences: the segments that hold something other than white space.
   * With `"basic"` segmentation, a sentence ends at a line break, and at a
   * terminator (`.`, `!`, `?`, `…`, and their doubled and full-width forms),
   * with any closing quotes or brackets after it, that is followed by white
   * space and then something other than a lower-case letter, or by the end
   * of the text. `。`, `！` and `？` end a sentence without white space after
   * them.
   */
  readonly sentences: number;
  /**
   * Lines, split at `\r\n`, `\n` and `\r`. A final line break ends the last
   * line rather than starting an empty one, so `""` has 0 lines, `"a"` and
   * `"a\n"` have 1, and `"a\n\n"` has 2.
   */
  readonly lines: number;
  /** Paragraphs: runs of lines that aren't blank, separated by one or more blank lines. */
  readonly paragraphs: number;
  /** The time to read `words` at `wordsPerMinute`, in whole seconds, rounded up. */
  readonly readingTimeSeconds: number;
  /** How the text was segmented: `"unicode"` or `"basic"`. */
  readonly segmentation: TextSegmentation;
}

/** The average silent reading speed for non-fiction in English (Brysbaert, 2019). */
const DEFAULT_WORDS_PER_MINUTE = 238;

/** Whether the platform has `Intl.Segmenter`. Read on each call, so tests can remove it. */
function hasSegmenter(): boolean {
  return typeof Intl !== "undefined" && typeof Intl.Segmenter === "function";
}

interface CharacterCounts {
  readonly characters: number;
  readonly charactersWithoutSpaces: number;
}

function unicodeCharacters(text: string, locales: string[] | undefined): CharacterCounts {
  let characters = 0;
  let spaces = 0;
  for (const { segment } of new Intl.Segmenter(locales, { granularity: "grapheme" }).segment(
    text,
  )) {
    characters += 1;
    if (isWhiteSpaceOnly(segment)) {
      spaces += 1;
    }
  }
  return { characters, charactersWithoutSpaces: characters - spaces };
}

function basicCharacters(text: string): CharacterCounts {
  let characters = 0;
  let spaces = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    // A surrogate pair is one code point; a lone surrogate counts as one too.
    if (unit >= 0xdc00 && unit <= 0xdfff && index > 0) {
      const previous = text.charCodeAt(index - 1);
      if (previous >= 0xd800 && previous <= 0xdbff) {
        continue;
      }
    }
    characters += 1;
    // \r\n is one character, as one grapheme cluster is.
    if (unit === 0x0a && index > 0 && text.charCodeAt(index - 1) === 0x0d) {
      characters -= 1;
      continue;
    }
    if (isWhiteSpaceUnit(unit)) {
      spaces += 1;
    }
  }
  return { characters, charactersWithoutSpaces: characters - spaces };
}

function unicodeWords(text: string, locales: string[] | undefined): number {
  let words = 0;
  for (const { isWordLike } of new Intl.Segmenter(locales, { granularity: "word" }).segment(text)) {
    if (isWordLike === true) {
      words += 1;
    }
  }
  return words;
}

function basicWords(text: string): number {
  let words = 0;
  let inRun = false;
  let runHasWord = false;
  for (const char of text) {
    if (isWhiteSpaceUnit(char.charCodeAt(0))) {
      inRun = false;
      continue;
    }
    if (!inRun) {
      inRun = true;
      runHasWord = false;
    }
    if (!runHasWord && isLetterOrNumber(char)) {
      runHasWord = true;
      words += 1;
    }
  }
  return words;
}

function unicodeSentences(text: string, locales: string[] | undefined): number {
  let sentences = 0;
  for (const { segment } of new Intl.Segmenter(locales, { granularity: "sentence" }).segment(
    text,
  )) {
    if (!isBlank(segment)) {
      sentences += 1;
    }
  }
  return sentences;
}

/**
 * The basic sentence rules, as a state machine over code points:
 * - `"none"`: between sentences;
 * - `"open"`: inside a sentence;
 * - `"ending"`: after a terminator and any closers, before white space;
 * - `"ended"`: after a terminator and white space, waiting to see whether a
 *   lower-case letter continues the sentence, as in "e.g. this";
 * - `"closed"`: after `。`, `！` or `？`, whose sentence is already counted,
 *   while closing quotes or brackets may still follow it.
 */
function basicSentences(text: string): number {
  let sentences = 0;
  let state: "none" | "open" | "ending" | "ended" | "closed" = "none";
  for (const char of text) {
    const unit = char.charCodeAt(0);
    if (isLineBreakUnit(unit)) {
      if (state !== "none" && state !== "closed") {
        sentences += 1;
      }
      state = "none";
      continue;
    }
    if (isWhiteSpaceUnit(unit)) {
      if (state === "ending") {
        state = "ended";
      } else if (state === "closed") {
        state = "none";
      }
      continue;
    }
    if (state === "ended") {
      if (isLower(char)) {
        state = "open";
        continue;
      }
      // Anything else starts the next sentence: count this one, then read
      // the character as the first of the next.
      sentences += 1;
      state = "none";
    }
    if ((state === "ending" || state === "closed") && (isCloser(char) || isTerminator(char))) {
      // Closing quotes and brackets, and more terminators, stay in the
      // sentence they end.
    } else if (isClosedTerminator(char)) {
      // 。！？ end their sentence here: what follows starts the next one.
      sentences += 1;
      state = "closed";
    } else if (isTerminator(char)) {
      state = "ending";
    } else {
      state = "open";
    }
  }
  return state === "none" || state === "closed" ? sentences : sentences + 1;
}

function countParagraphs(lines: readonly string[]): number {
  let paragraphs = 0;
  let inParagraph = false;
  for (const line of lines) {
    const blank = isBlank(line);
    if (!blank && !inParagraph) {
      paragraphs += 1;
    }
    inParagraph = !blank;
  }
  return paragraphs;
}

/**
 * Counts a text's characters, words, sentences, lines and paragraphs, and
 * estimates its reading time.
 *
 * It's pure and synchronous, never throws for any text, lone surrogates and
 * unassigned code points included, and takes time and memory linear in the
 * text's length: it uses no regular expression that could backtrack.
 *
 * @example
 * ```ts
 * const counts = countText("Hello, world! How are you?", { locale: "en" });
 * counts.words; // 5
 * counts.sentences; // 2
 * ```
 *
 * @param text - The text to count.
 * @param options - The locale, segmentation and reading speed.
 * @returns The counts, and which segmentation produced them.
 * @throws `RangeError` if `wordsPerMinute` isn't a finite number above zero,
 * `segmentation` isn't one of its values, or `locale` isn't a valid
 * language tag when the text is segmented with `Intl.Segmenter`.
 * @public
 */
export function countText(text: string, options: CountTextOptions = {}): TextCounts {
  const wordsPerMinute = options.wordsPerMinute ?? DEFAULT_WORDS_PER_MINUTE;
  if (!Number.isFinite(wordsPerMinute) || wordsPerMinute <= 0) {
    throw new RangeError(
      `wordsPerMinute must be a finite number above zero, received ${wordsPerMinute}.`,
    );
  }
  const mode = options.segmentation ?? "auto";
  if (mode !== "auto" && mode !== "basic") {
    throw new RangeError(`Unknown segmentation ${JSON.stringify(mode)}.`);
  }
  const segmentation: TextSegmentation = mode === "auto" && hasSegmenter() ? "unicode" : "basic";
  const locales = localeList(options.locale);

  const characterCounts =
    segmentation === "unicode" ? unicodeCharacters(text, locales) : basicCharacters(text);
  const words = segmentation === "unicode" ? unicodeWords(text, locales) : basicWords(text);
  const sentences =
    segmentation === "unicode" ? unicodeSentences(text, locales) : basicSentences(text);
  const { lines } = splitLines(text);

  return {
    ...characterCounts,
    words,
    sentences,
    lines: lines.length,
    paragraphs: countParagraphs(lines),
    readingTimeSeconds: Math.ceil((words * 60) / wordsPerMinute),
    segmentation,
  };
}
