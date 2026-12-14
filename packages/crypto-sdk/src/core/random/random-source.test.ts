import { afterEach, describe, expect, it, vi } from "vitest";
import { recordingSource } from "../../../test/sources.js";
import { isCryptoError } from "../errors/crypto-error.js";
import {
  type RandomSource,
  randomBytes,
  randomIndices,
  resolveRandomSource,
} from "./random-source.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveRandomSource", () => {
  it("uses the caller's source as it is", () => {
    const source = recordingSource();
    expect(resolveRandomSource(source)).toBe(source);
  });

  it("uses the platform's crypto.getRandomValues, called on crypto, by default", () => {
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues");
    const bytes = new Uint8Array(8);
    resolveRandomSource(undefined).getRandomValues(bytes);
    expect(spy).toHaveBeenCalledWith(bytes);
    expect(spy.mock.contexts[0]).toBe(globalThis.crypto);
    spy.mockRestore();
  });

  it("looks for the platform's source when it's called, not when it's imported", () => {
    const fill = vi.fn((bytes: Uint8Array) => bytes.fill(7));
    vi.stubGlobal("crypto", { getRandomValues: fill });
    const bytes = new Uint8Array(2);
    resolveRandomSource(undefined).getRandomValues(bytes);
    expect([...bytes]).toEqual([7, 7]);
  });

  it.each([
    ["no crypto", undefined],
    ["crypto without getRandomValues", { subtle: {} }],
    ["crypto that isn't an object", "crypto"],
  ])("fails with UNSUPPORTED_ENVIRONMENT with %s, and never falls back", (_, value) => {
    vi.stubGlobal("crypto", value);
    const random = vi.spyOn(Math, "random");
    let thrown: unknown;
    try {
      resolveRandomSource(undefined);
    } catch (error) {
      thrown = error;
    }
    expect(isCryptoError(thrown, "UNSUPPORTED_ENVIRONMENT")).toBe(true);
    expect((thrown as { details: unknown }).details).toEqual({ feature: "crypto.getRandomValues" });
    expect(random).not.toHaveBeenCalled();
  });

  it.each([null, {}, { getRandomValues: "yes" }, "crypto"])(
    "refuses a random option that isn't a source: %j",
    (value) => {
      expect(() => resolveRandomSource(value as never)).toThrow(TypeError);
    },
  );
});

describe("randomBytes", () => {
  it("asks for at most 65,536 bytes at a time, the platform's limit", () => {
    const source = recordingSource();
    expect(randomBytes(source, 150_000)).toHaveLength(150_000);
    expect(source.calls).toEqual([65_536, 65_536, 18_928]);
  });

  it("works with the platform's source past its limit", () => {
    expect(randomBytes(resolveRandomSource(undefined), 70_000)).toHaveLength(70_000);
  });
});

describe("randomIndices", () => {
  /** A source that gives each byte value once, in order, as many times over as needed. */
  function everyByte() {
    let next = 0;
    return {
      getRandomValues(bytes: Uint8Array<ArrayBuffer>) {
        for (let index = 0; index < bytes.length; index++) {
          bytes[index] = next++ % 256;
        }
      },
    };
  }

  it.each([2, 3, 8, 10, 26, 36, 62, 85, 94, 100, 129, 255, 256])(
    "maps the 256 byte values to 0 to %i - 1 with no bias: each exactly as often",
    (range) => {
      const accepted = 256 - (256 % range);
      // Every byte value once accepts exactly `accepted` of them.
      const indices = randomIndices(everyByte(), accepted, range);
      const counts = new Array<number>(range).fill(0);
      for (const index of indices) {
        counts[index] = (counts[index] as number) + 1;
      }
      expect(new Set(counts)).toEqual(new Set([accepted / range]));
    },
  );

  it("discards bytes at or above the largest multiple of the range, and takes the next", () => {
    const bytes = [250, 255, 3, 251, 9];
    const source = {
      getRandomValues(target: Uint8Array<ArrayBuffer>) {
        target.set(bytes.splice(0, target.length));
      },
    };
    expect(randomIndices(source, 2, 10)).toEqual([3, 9]);
    expect(bytes).toEqual([]);
  });

  it("calls a source that only gives rejected bytes broken, instead of looping", () => {
    const stuck = {
      getRandomValues(bytes: Uint8Array<ArrayBuffer>) {
        bytes.fill(255);
      },
    };
    expect(() => randomIndices(stuck, 4, 10)).toThrow(TypeError);
  });
});

describe("the RandomSource port", () => {
  it("fits the platform's crypto as it is", () => {
    const source: RandomSource = globalThis.crypto;
    expect(randomBytes(source, 4)).toHaveLength(4);
  });
});
