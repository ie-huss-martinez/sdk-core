import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseUuid } from "./parse-uuid.js";

function reason(text: string): unknown {
  const result = parseUuid(text);
  return result.ok
    ? "ok"
    : { reason: result.error.details?.["reason"], offset: result.position?.offset };
}

describe("parseUuid", () => {
  it("reads RFC 9562's examples, with their versions and variants", () => {
    const examples: Array<[string, number]> = [
      ["C232AB00-9414-11EC-B3C8-9F6BDECED846", 1],
      ["5df41881-3aed-3515-88a7-2f4a814cf09e", 3],
      ["919108f7-52d1-4320-9bac-f847db4148a8", 4],
      ["2ed6657d-e927-568b-95e1-2665a8aea6a2", 5],
      ["1EC9414C-232A-6B00-B3C8-9F6BDECED846", 6],
      ["017F22E2-79B0-7CC3-98C4-DC0C0C07398F", 7],
      ["2489E9AD-2EE2-8E00-8EC9-32D5F69181C0", 8],
    ];
    for (const [text, version] of examples) {
      const result = parseUuid(text);
      expect(result.ok && result.value).toMatchObject({
        uuid: text.toLowerCase(),
        version,
        variant: "rfc9562",
      });
    }
  });

  it("gives a version 7 UUID's time", () => {
    const result = parseUuid("017F22E2-79B0-7CC3-98C4-DC0C0C07398F");
    expect(result.ok && result.value.timestamp).toMatchObject({
      readAs: "milliseconds",
      milliseconds: "1645557742000",
      iso: "2022-02-22T19:22:22Z",
    });
    expect(parseUuid("919108f7-52d1-4320-9bac-f847db4148a8")).not.toHaveProperty("value.timestamp");
    // A version 7 time past 9999 has no timestamp: the UUID is still valid.
    const late = parseUuid("ffffffff-ffff-7fff-bfff-ffffffffffff");
    expect(late.ok && late.value.version).toBe(7);
    expect(late.ok && "timestamp" in late.value).toBe(false);
  });

  it("names the nil and max UUIDs and their variants", () => {
    expect(parseUuid("00000000-0000-0000-0000-000000000000")).toMatchObject({
      ok: true,
      value: { version: 0, variant: "ncs", special: "nil" },
    });
    expect(parseUuid("FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF")).toMatchObject({
      ok: true,
      value: { version: 15, variant: "future", special: "max" },
    });
    const variant = (digit: string) => {
      const result = parseUuid(`00000000-0000-4000-${digit}000-000000000001`);
      return result.ok ? result.value.variant : undefined;
    };
    expect(["0", "7", "8", "b", "c", "d", "e", "f"].map(variant)).toEqual([
      "ncs",
      "ncs",
      "rfc9562",
      "rfc9562",
      "microsoft",
      "microsoft",
      "future",
      "future",
    ]);
  });

  it("reads the common wrappings, and gives the canonical form", () => {
    const canonical = "919108f7-52d1-4320-9bac-f847db4148a8";
    for (const text of [
      "919108F752D143209BACF847DB4148A8",
      "{919108f7-52d1-4320-9bac-f847db4148a8}",
      "URN:UUID:919108f7-52d1-4320-9bac-f847db4148a8",
      " \n919108f7-52d1-4320-9bac-f847db4148a8\t",
    ]) {
      const result = parseUuid(text);
      expect(result.ok && result.value.uuid, text).toBe(canonical);
    }
  });

  it("says where and why a text isn't a UUID", () => {
    expect(reason("")).toEqual({ reason: "invalid-length", offset: undefined });
    expect(reason("919108f7-52d1-4320-9bac-f847db4148a")).toMatchObject({
      reason: "invalid-length",
    });
    expect(reason("919108f7-52d1-4320-9bac-f847db4148a8a")).toMatchObject({
      reason: "invalid-length",
    });
    expect(reason("919108g7-52d1-4320-9bac-f847db4148a8")).toEqual({
      reason: "invalid-character",
      offset: 6,
    });
    expect(reason("919108f752d1-4320-9bac-f847db4148a8-")).toEqual({
      reason: "invalid-character",
      offset: 8,
    });
    expect(reason("{919108f7-52d1-4320-9bac-f847db4148a8")).toEqual({
      reason: "unclosed-brace",
      offset: 37,
    });
    expect(reason("{g19108f7-52d1-4320-9bac-f847db4148a8")).toEqual({
      reason: "invalid-character",
      offset: 1,
    });
    expect(reason("{919108f7-52d1-4320-9bac-f847db4148a8 ")).toEqual({
      reason: "unclosed-brace",
      offset: 37,
    });
    expect(reason("919108f7-52d1-4320-9bac-f847db4148a8}")).toMatchObject({
      reason: "invalid-character",
      offset: 36,
    });
    expect(reason("urn:uuid:{919108f7-52d1-4320-9bac-f847db4148a8}")).toMatchObject({
      reason: "invalid-character",
      offset: 9,
    });
    expect(reason(`${"a".repeat(100)}`)).toEqual({ reason: "invalid-length", offset: undefined });
  });

  it("agrees with the canonical form of any 128 bits", () => {
    fc.assert(
      fc.property(fc.uuid({ version: [1, 2, 3, 4, 5, 6, 7, 8] }), fc.boolean(), (uuid, upper) => {
        const result = parseUuid(upper ? uuid.toUpperCase() : uuid.replace(/-/g, ""));
        expect(result.ok && result.value.uuid).toBe(uuid);
        expect(result.ok && result.value.version).toBe(Number.parseInt(uuid.charAt(14), 16));
      }),
    );
  });
});
