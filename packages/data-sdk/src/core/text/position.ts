/**
 * A place in a text, as an offset for programs and a line and column for
 * people.
 *
 * @public
 */
export interface TextPosition {
  /**
   * The offset from the start of the text, in UTF-16 code units, as
   * `String.prototype.slice` and a text field's `setSelectionRange` count.
   */
  readonly offset: number;
  /**
   * The line, from 1. Lines break at `\n`, at `\r\n`, which is one break,
   * and at a `\r` alone; U+2028 and U+2029 don't break them.
   */
  readonly line: number;
  /**
   * The column, from 1, in code points: an emoji written as a surrogate
   * pair is one column, and so is a lone surrogate.
   */
  readonly column: number;
}

const LF = 0x0a;
const CR = 0x0d;

/**
 * The line and column of an offset in a text. Linear in the offset.
 *
 * @param text - The text.
 * @param offset - From 0 to the text's length.
 */
export function positionAt(text: string, offset: number): TextPosition {
  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < offset; index++) {
    const unit = text.charCodeAt(index);
    if (unit === LF || (unit === CR && text.charCodeAt(index + 1) !== LF)) {
      line++;
      lineStart = index + 1;
    }
  }
  let column = 1;
  for (let index = lineStart; index < offset; index++) {
    const unit = text.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < offset) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        index++;
      }
    }
    column++;
  }
  return { offset, line, column };
}
