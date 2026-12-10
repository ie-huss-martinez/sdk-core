import type { Clock, RandomSource } from "../src/index.js";

/**
 * Deterministic random sources, for tests only. None of them is secure, and
 * none is reachable from the package: they live outside src/, and the build
 * test checks that the built package contains no other random source than
 * the platform's (sdk-core ADR 0070).
 */

/** A source that hands out these bytes in order, and fails once they run out. */
export interface ByteSource extends RandomSource {
  /** How many bytes haven't been asked for yet. */
  remaining(): number;
}

/** A source of exactly the bytes a hex string spells. */
export function byteSource(hex: string): ByteSource {
  const bytes = Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
  let at = 0;
  return {
    getRandomValues(target) {
      if (at + target.length > bytes.length) {
        throw new Error(
          `The test source ran out: ${target.length} bytes asked for, ${bytes.length - at} left.`,
        );
      }
      target.set(bytes.subarray(at, at + target.length));
      at += target.length;
    },
    remaining: () => bytes.length - at,
  };
}

/**
 * A seeded pseudo-random source, SplitMix32, for statistical tests that must
 * give the same result on every run. Not secure.
 */
export function seededSource(seed: number): RandomSource {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
  return {
    getRandomValues(target) {
      for (let index = 0; index < target.length; index += 4) {
        const word = next();
        for (let byte = 0; byte < 4 && index + byte < target.length; byte++) {
          target[index + byte] = (word >>> (byte * 8)) & 0xff;
        }
      }
    },
  };
}

/** A source that records how many bytes each call asked for, and fills them with zeros. */
export function recordingSource(): RandomSource & { readonly calls: number[] } {
  const calls: number[] = [];
  return {
    calls,
    getRandomValues(target) {
      calls.push(target.length);
      target.fill(0);
    },
  };
}

/** A clock that reads these times in order, and fails once they run out. */
export function listClock(times: readonly number[]): Clock & { remaining(): number } {
  let at = 0;
  return {
    now() {
      const time = times[at];
      if (time === undefined) {
        throw new Error("The test clock ran out.");
      }
      at++;
      return time;
    },
    remaining: () => times.length - at,
  };
}
