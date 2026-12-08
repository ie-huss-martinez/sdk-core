/**
 * A BCP 47 language tag, such as `"en-GB"`, or a list of them in order of
 * preference, as `Intl` takes them. An invalid tag throws a `RangeError`, as
 * `Intl` does.
 *
 * @public
 */
export type TextLocale = string | readonly string[];

/** The locale as `Intl` and `toLocale*Case` take it: a mutable list, or `undefined`. */
export function localeList(locale: TextLocale | undefined): string[] | undefined {
  if (locale === undefined) {
    return undefined;
  }
  return typeof locale === "string" ? [locale] : [...locale];
}

/**
 * Upper-cases text: with the locale's rules when one is given, such as
 * Turkish's dotted capital I, and otherwise with Unicode's default mapping,
 * which is the same on every machine.
 */
export function toUpper(text: string, locale: TextLocale | undefined): string {
  return locale === undefined ? text.toUpperCase() : text.toLocaleUpperCase(localeList(locale));
}

/** Lower-cases text, as {@link toUpper} upper-cases it. */
export function toLower(text: string, locale: TextLocale | undefined): string {
  return locale === undefined ? text.toLowerCase() : text.toLocaleLowerCase(localeList(locale));
}
