/**
 * A value as an error message shows it: a string or a number as it is, and
 * anything else by its type, so a hostile object's `toString` is never
 * called.
 */
export function shown(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? JSON.stringify(value)
    : typeof value;
}
