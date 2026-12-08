/**
 * Character classes shared by counting, lines and case. Each test looks at
 * one code point, or one UTF-16 unit where every member of the class is in
 * the Basic Multilingual Plane, so every caller stays linear in the length
 * of the text.
 *
 * The regular expressions below are single character classes with no
 * quantifier, so they can't backtrack.
 */

/**
 * Whether a UTF-16 unit is a code point with Unicode's `White_Space`
 * property (PropList.txt): tab to carriage return, space, next line,
 * no-break space, ogham space mark, the spaces from en quad to hair space,
 * line and paragraph separators, narrow no-break space, medium mathematical
 * space and ideographic space. Every one of them is in the Basic Multilingual
 * Plane, so a surrogate is never white space.
 *
 * It's the property, not JavaScript's `\s`: the byte order mark U+FEFF isn't
 * white space here.
 */
export function isWhiteSpaceUnit(unit: number): boolean {
  if (unit <= 0x20) {
    return unit === 0x20 || (unit >= 0x09 && unit <= 0x0d);
  }
  if (unit < 0x85) {
    return false;
  }
  return (
    unit === 0x85 ||
    unit === 0xa0 ||
    unit === 0x1680 ||
    (unit >= 0x2000 && unit <= 0x200a) ||
    unit === 0x2028 ||
    unit === 0x2029 ||
    unit === 0x202f ||
    unit === 0x205f ||
    unit === 0x3000
  );
}

/** Whether every UTF-16 unit of a non-empty string is white space. */
export function isWhiteSpaceOnly(text: string): boolean {
  if (text.length === 0) {
    return false;
  }
  for (let index = 0; index < text.length; index += 1) {
    if (!isWhiteSpaceUnit(text.charCodeAt(index))) {
      return false;
    }
  }
  return true;
}

/** Whether a string is empty or only white space. */
export function isBlank(text: string): boolean {
  return text.length === 0 || isWhiteSpaceOnly(text);
}

/** Removes white space, as {@link isWhiteSpaceUnit} defines it, from both ends. */
export function trimWhiteSpace(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && isWhiteSpaceUnit(text.charCodeAt(start))) {
    start += 1;
  }
  while (end > start && isWhiteSpaceUnit(text.charCodeAt(end - 1))) {
    end -= 1;
  }
  return start === 0 && end === text.length ? text : text.slice(start, end);
}

/** Whether a UTF-16 unit is a line break: line feed or carriage return. */
export function isLineBreakUnit(unit: number): boolean {
  return unit === 0x0a || unit === 0x0d;
}

const LETTER = /^\p{L}$/u;
const LETTER_OR_NUMBER = /^[\p{L}\p{N}]$/u;
const NUMBER = /^\p{N}$/u;
const MARK = /^\p{M}$/u;
const UPPER = /^[\p{Lu}\p{Lt}]$/u;
const LOWER = /^\p{Ll}$/u;

const isAsciiLetter = (unit: number): boolean =>
  (unit >= 0x41 && unit <= 0x5a) || (unit >= 0x61 && unit <= 0x7a);
const isAsciiDigit = (unit: number): boolean => unit >= 0x30 && unit <= 0x39;

/** Whether one code point, as a string, is a letter (`\p{L}`). */
export function isLetter(char: string): boolean {
  const unit = char.charCodeAt(0);
  return unit < 0x80 ? isAsciiLetter(unit) : LETTER.test(char);
}

/** Whether one code point, as a string, is a letter or a number (`\p{L}` or `\p{N}`). */
export function isLetterOrNumber(char: string): boolean {
  const unit = char.charCodeAt(0);
  return unit < 0x80 ? isAsciiLetter(unit) || isAsciiDigit(unit) : LETTER_OR_NUMBER.test(char);
}

/** Whether one code point, as a string, is a number (`\p{N}`). */
export function isNumber(char: string): boolean {
  const unit = char.charCodeAt(0);
  return unit < 0x80 ? isAsciiDigit(unit) : NUMBER.test(char);
}

/** Whether one code point, as a string, is a combining mark (`\p{M}`). */
export function isMark(char: string): boolean {
  return char.charCodeAt(0) >= 0x300 && MARK.test(char);
}

/** Whether one code point, as a string, is an upper-case or title-case letter. */
export function isUpper(char: string): boolean {
  const unit = char.charCodeAt(0);
  return unit < 0x80 ? unit >= 0x41 && unit <= 0x5a : UPPER.test(char);
}

/** Whether one code point, as a string, is a lower-case letter (`\p{Ll}`). */
export function isLower(char: string): boolean {
  const unit = char.charCodeAt(0);
  return unit < 0x80 ? unit >= 0x61 && unit <= 0x7a : LOWER.test(char);
}

/**
 * Sentence terminators: full stop, exclamation and question marks, the
 * horizontal ellipsis, the doubled marks, and their ideographic, full-width
 * and half-width forms.
 */
const TERMINATORS = new Set([".", "!", "?", "…", "‼", "⁇", "⁈", "⁉", "。", "！", "．", "？", "｡"]);

/** Terminators that end a sentence without white space after them, as in Chinese and Japanese. */
const CLOSED_TERMINATORS = new Set(["。", "！", "？", "｡"]);

/** Closing quotes and brackets, which may follow a terminator inside its sentence. */
const CLOSERS = new Set(['"', "'", ")", "]", "}", "»", "’", "”", "›", "」", "』", "）"]);

/** Whether one code point ends a sentence when white space or the end follows it. */
export function isTerminator(char: string): boolean {
  return TERMINATORS.has(char);
}

/** Whether one code point ends a sentence even when text follows it directly. */
export function isClosedTerminator(char: string): boolean {
  return CLOSED_TERMINATORS.has(char);
}

/** Whether one code point is a closing quote or bracket. */
export function isCloser(char: string): boolean {
  return CLOSERS.has(char);
}

/** Apostrophes, which word splitting drops rather than splitting at. */
export function isApostrophe(char: string): boolean {
  return char === "'" || char === "’";
}
