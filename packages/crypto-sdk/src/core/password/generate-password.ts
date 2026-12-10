import { type RandomSource, randomIndices, resolveRandomSource } from "../random/random-source.js";
import { shown } from "../shown.js";

/**
 * A set of characters a password can be made of, all of them ASCII:
 *
 * - `lowercase`: `a` to `z`, 26 characters.
 * - `uppercase`: `A` to `Z`, 26.
 * - `digits`: `0` to `9`, 10.
 * - `symbols`: the 32 printable ASCII characters that are neither letters
 *   nor digits, from `!` to `~`, without the space.
 *
 * @public
 */
export type PasswordCharacterSet = "lowercase" | "uppercase" | "digits" | "symbols";

/**
 * Options of {@link generatePassword}.
 *
 * @public
 */
export interface GeneratePasswordOptions {
  /**
   * How many characters, from {@link MIN_PASSWORD_LENGTH} to
   * {@link MAX_PASSWORD_LENGTH}. 20 by default.
   */
  readonly length?: number;
  /**
   * Which sets to draw from, each at most once, in any order. All four by
   * default.
   */
  readonly characterSets?: readonly PasswordCharacterSet[];
  /**
   * Leave out characters that are easy to mistake for others when a
   * password is read or typed by hand: `I`, `l`, `1` and `|`; `O`, `0` and
   * `o`; and the grave accent (U+0060) and the apostrophe (`'`). `false` by
   * default.
   */
  readonly avoidLookAlikes?: boolean;
  /**
   * Whether the password must hold at least one character of each set.
   * `true` by default. See {@link generatePassword} for what it costs.
   */
  readonly requireEachSet?: boolean;
  /**
   * Where random bytes come from: the platform's secure
   * `crypto.getRandomValues` by default.
   */
  readonly random?: RandomSource;
}

/**
 * A generated password, with its strength.
 *
 * @public
 */
export interface GeneratedPassword {
  /** The password. */
  readonly password: string;
  /**
   * Its entropy in bits: the base-2 logarithm of how many passwords the same
   * options could have made, each as likely as the others. It measures how
   * hard the password is to guess for someone who knows the options, and
   * isn't rounded.
   */
  readonly entropyBits: number;
}

/**
 * The shortest password {@link generatePassword} makes: enough for one
 * character of each of the four sets.
 *
 * @public
 */
export const MIN_PASSWORD_LENGTH = 4;

/**
 * The longest password {@link generatePassword} makes. Far longer than
 * any use needs, and short enough that no length can make it use much
 * memory or time.
 *
 * @public
 */
export const MAX_PASSWORD_LENGTH = 1024;

/** Each set's characters, in ASCII order. The order of the sets is the alphabet's. */
const SETS: Readonly<Record<PasswordCharacterSet, string>> = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~",
};

/** The sets in the alphabet's order: a literal, not `Object.keys`, so bundlers can drop it. */
const SET_ORDER: readonly PasswordCharacterSet[] = ["lowercase", "uppercase", "digits", "symbols"];

const LOOK_ALIKES = "Il1|O0o`'";

/**
 * How many candidates {@link generatePassword} draws, at most, before it
 * calls the random source broken. Every candidate holds every set with a
 * probability of at least 6%, so a secure source fails this many times
 * with a probability below 10^-27.
 */
const MAX_CANDIDATES = 1000;

/**
 * Generates a random password from the platform's secure random source.
 *
 * **How characters are drawn.** The alphabet is the chosen sets'
 * characters, the look-alikes left out when asked, in this order whatever
 * order the options list the sets in: lower case, upper case, digits, then
 * symbols, each in ASCII order. Each character takes the next random byte:
 * a byte at or above the largest multiple of the alphabet's size that fits
 * in 256 is discarded, and the next one taken, and a byte below it picks the
 * character at `byte % size`. Every character is exactly as likely as every
 * other, with no modulo bias, and positions are independent.
 *
 * **At least one of each set.** With `requireEachSet`, a password that
 * lacks a set is thrown away whole and another drawn, until one has them
 * all. Every password that holds each set is then exactly as likely as every
 * other, and none that lacks one can appear. That costs some entropy, and
 * `entropyBits` counts it exactly: it's the logarithm of the number of
 * passwords that hold every set, by inclusion and exclusion. The loss is
 * largest for short passwords: 4 characters from all four sets keep about
 * 22.3 bits of 26.2, and 20 keep 130.9 of 131.1.
 *
 * Time and memory are linear in `length`. A secure source needs on average
 * fewer than 1.5 bytes a character, and fewer than 17 candidates even for 4
 * characters of four sets.
 *
 * The password never appears in an error.
 *
 * @example
 * ```ts
 * generatePassword({ length: 16, avoidLookAlikes: true });
 * // such as { password: "x7Q#cv9ePbn!Tk4R", entropyBits: 102.19… }
 * generatePassword({ length: 6, characterSets: ["digits"] });
 * // such as { password: "402917", entropyBits: 19.93… }
 * ```
 *
 * @param options - Length, character sets and random source.
 * @returns The password and its entropy.
 * @throws `RangeError` for a length out of range, or character sets that
 *   are empty, unknown or repeated; `TypeError` for a random source that
 *   isn't one, or one that keeps returning bytes that are rejected.
 * @throws {@link CryptoError} `UNSUPPORTED_ENVIRONMENT` without a random
 *   source: no `random` option and no `crypto.getRandomValues`.
 * @public
 */
export function generatePassword(options: GeneratePasswordOptions = {}): GeneratedPassword {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError("options must be an object.");
  }
  const length = options.length ?? 20;
  if (!Number.isInteger(length) || length < MIN_PASSWORD_LENGTH || length > MAX_PASSWORD_LENGTH) {
    throw new RangeError(
      `length must be a whole number from ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH}.`,
    );
  }
  const chosen = chosenSets(options.characterSets ?? SET_ORDER);
  if (options.avoidLookAlikes !== undefined && typeof options.avoidLookAlikes !== "boolean") {
    throw new TypeError("avoidLookAlikes must be a boolean.");
  }
  if (options.requireEachSet !== undefined && typeof options.requireEachSet !== "boolean") {
    throw new TypeError("requireEachSet must be a boolean.");
  }
  const avoid = options.avoidLookAlikes ?? false;
  const requireEach = options.requireEachSet ?? true;
  const groups = chosen.map((name) =>
    avoid
      ? [...SETS[name]].filter((character) => !LOOK_ALIKES.includes(character)).join("")
      : SETS[name],
  );
  const alphabet = groups.join("");
  // Which group each of the alphabet's characters belongs to.
  const groupOf = groups.flatMap((group, index) => Array.from(group, () => index));
  const random = resolveRandomSource(options.random);

  for (let candidate = 0; candidate < MAX_CANDIDATES; candidate++) {
    const indices = randomIndices(random, length, alphabet.length);
    if (!requireEach || holdsEveryGroup(indices, groupOf, groups.length)) {
      return {
        password: indices.map((index) => alphabet.charAt(index)).join(""),
        entropyBits: entropyBits(
          length,
          groups.map((group) => group.length),
          requireEach,
        ),
      };
    }
  }
  throw new TypeError(
    "The random source never gave a password with every character set. It must be a secure random source.",
  );
}

/** The chosen sets, in the alphabet's order. */
function chosenSets(sets: readonly PasswordCharacterSet[]): PasswordCharacterSet[] {
  if (!Array.isArray(sets) || sets.length === 0) {
    throw new RangeError("characterSets must name at least one set.");
  }
  for (const [index, name] of sets.entries()) {
    if (!SET_ORDER.includes(name)) {
      throw new RangeError(
        `characterSets may hold only ${SET_ORDER.join(", ")}, not ${shown(name)}.`,
      );
    }
    if (sets.indexOf(name) !== index) {
      throw new RangeError(`characterSets names ${shown(name)} twice.`);
    }
  }
  return SET_ORDER.filter((name) => sets.includes(name));
}

function holdsEveryGroup(
  indices: readonly number[],
  groupOf: readonly number[],
  count: number,
): boolean {
  const seen = new Set<number>();
  for (const index of indices) {
    seen.add(groupOf[index] as number);
  }
  return seen.size === count;
}

/**
 * The base-2 logarithm of how many passwords of `length` characters, from
 * groups of these sizes, can be made: all of them, or, with `requireEach`,
 * those that hold every group. The latter is the total times the
 * probability that a uniformly random password holds every group, which
 * inclusion and exclusion gives as the sum, over each subset `S` of the
 * groups, of `(-1)^|S| (1 - |S| / total)^length`, where `|S|` in the
 * fraction counts the subset's characters.
 */
function entropyBits(length: number, sizes: readonly number[], requireEach: boolean): number {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const all = length * Math.log2(total);
  if (!requireEach || sizes.length === 1) {
    return all;
  }
  let probability = 0;
  for (let subset = 0; subset < 1 << sizes.length; subset++) {
    let missing = 0;
    let members = 0;
    for (const [index, size] of sizes.entries()) {
      if (subset & (1 << index)) {
        missing += size;
        members++;
      }
    }
    probability += (members % 2 === 0 ? 1 : -1) * ((total - missing) / total) ** length;
  }
  return all + Math.log2(probability);
}
