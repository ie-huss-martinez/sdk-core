/** Whether a UTF-16 code unit is an ASCII digit, `0` to `9`. */
export const isDigit = (unit: number): boolean => unit >= 0x30 && unit <= 0x39;

/**
 * Whether a UTF-16 code unit is ASCII white space as `atob` and the HTML
 * standard count it: tab, line feed, form feed, carriage return and space.
 */
export const isAsciiWhiteSpace = (unit: number): boolean =>
  unit === 0x20 || unit === 0x09 || unit === 0x0a || unit === 0x0c || unit === 0x0d;
