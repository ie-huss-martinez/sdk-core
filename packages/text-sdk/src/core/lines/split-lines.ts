/**
 * A line break: `"lf"` is `\n`, `"crlf"` is `\r\n` and `"cr"` is `\r`.
 *
 * @public
 */
export type LineEnding = "lf" | "crlf" | "cr";

/** The characters of each line ending. */
export const LINE_ENDINGS: Readonly<Record<LineEnding, string>> = {
  lf: "\n",
  crlf: "\r\n",
  cr: "\r",
};

/** Text split into lines. */
export interface SplitLines {
  /** Each line, without its line break. */
  readonly lines: string[];
  /** The text's first line break, or `undefined` when it has none. */
  readonly firstEnding: LineEnding | undefined;
  /** Whether the text ends with a line break. */
  readonly endsWithBreak: boolean;
}

/**
 * Splits text into lines, in one pass. Line breaks are `\r\n`, `\n` and `\r`;
 * other separators, such as U+2028, stay inside their line. A line break
 * ends the line before it, so a final line break doesn't start an empty
 * line: `""` has no lines, `"a"` and `"a\n"` have one, and `"\n"` has one
 * empty line.
 */
export function splitLines(text: string): SplitLines {
  const lines: string[] = [];
  let firstEnding: LineEnding | undefined;
  let start = 0;
  let index = 0;
  while (index < text.length) {
    const unit = text.charCodeAt(index);
    if (unit === 0x0a || unit === 0x0d) {
      lines.push(text.slice(start, index));
      const crlf = unit === 0x0d && text.charCodeAt(index + 1) === 0x0a;
      firstEnding ??= crlf ? "crlf" : unit === 0x0d ? "cr" : "lf";
      index += crlf ? 2 : 1;
      start = index;
    } else {
      index += 1;
    }
  }
  const endsWithBreak = text.length > 0 && start === text.length;
  if (!endsWithBreak && text.length > 0) {
    lines.push(text.slice(start));
  }
  return { lines, firstEnding, endsWithBreak };
}
