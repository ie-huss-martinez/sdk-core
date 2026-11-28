// Tests .github/screen-readers/steps.mjs: how the real screen readers' runs
// check what was said, and wait for speech to stop (ADR 0066).
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { changeIsSilent } from "../.github/screen-readers/conventions.mjs";
import {
  expectedOn,
  missingFragments,
  newSpeech,
  normalize,
  outcome,
  platformKey,
  saidAnyway,
  stepsFor,
  waitForSpeech,
} from "../.github/screen-readers/steps.mjs";

describe("missingFragments", () => {
  it("finds fragments across a step's phrases, whatever the punctuation and case", () => {
    const said = ["Show Photo, toggle button,", "PRESSED"];
    expect(missingFragments(said, ["show photo", "Toggle button", "pressed"])).toEqual([]);
  });

  it("names what wasn't said", () => {
    expect(missingFragments(["Mute, toggle button"], ["Mute", "not pressed"])).toEqual([
      "not pressed",
    ]);
  });

  it("finds Thai text as it is", () => {
    expect(missingFragments(["กิน, to eat, toggle button, not pressed"], ["กิน", "to eat"])).toEqual(
      [],
    );
  });

  it("takes any one of a fragment's alternatives, and names them all when none was said", () => {
    expect(
      missingFragments(["Show Photo selected toggle button"], [["pressed", "selected"]]),
    ).toEqual([]);
    expect(missingFragments(["Show Photo toggle button"], [["pressed", "selected"]])).toEqual([
      "pressed or selected",
    ]);
  });

  it('doesn\'t take a state from its opposite: "pressed" isn\'t in "not pressed"', () => {
    expect(missingFragments(["Mute, toggle button, not pressed"], ["pressed"])).toEqual([
      "pressed",
    ]);
    expect(missingFragments(["Mute, toggle button, not pressed"], ["not pressed"])).toEqual([]);
    expect(missingFragments(["Photo, not selected"], [["pressed", "selected"]])).toEqual([
      "pressed or selected",
    ]);
    expect(missingFragments(["Show Photo, toggle button, pressed"], ["pressed"])).toEqual([]);
  });

  it("finds a shortcut as each reader says it, and not another key", () => {
    const shortcut = [["Alt plus Arrow Up", "Alt+ArrowUp"]];
    expect(missingFragments(["Move up, button, unavailable, Alt plus Arrow Up"], shortcut)).toEqual(
      [],
    );
    expect(
      missingFragments(["Move up button. Shortcuts available: 'Alt+ArrowUp'"], shortcut),
    ).toEqual([]);
    expect(missingFragments(["Move up, button, Alt plus Arrow Down"], shortcut)).toEqual([
      "Alt plus Arrow Up or Alt+ArrowUp",
    ]);
  });

  it("matches whole words only", () => {
    expect(missingFragments(["unpressed"], ["pressed"])).toEqual(["pressed"]);
    expect(missingFragments(["Voice 12"], ["Voice 1"])).toEqual(["Voice 1"]);
    expect(missingFragments(["3.33 seconds"], ["3.33"])).toEqual([]);
  });

  it("finds Thai words, with their marks, between other words", () => {
    expect(
      missingFragments(["rice toggle button Choices for question 2 น้ำ group"], ["น้ำ"]),
    ).toEqual([]);
  });

  it("asks nothing of a step that expects nothing", () => {
    expect(missingFragments([], [])).toEqual([]);
  });

  it("doesn't let a fragment match across a word's punctuation into another word", () => {
    expect(normalize("Shape moved to position 4 of 4.")).toBe("shape moved to position 4 of 4");
    expect(missingFragments(["position 4 of 4"], ["position 3 of 4"])).toEqual(["position 3 of 4"]);
  });
});

/** A clock and a phrase count that grows on a schedule, in milliseconds. */
function fakeReader(times) {
  let clock = 0;
  return {
    count: async () => times.filter((time) => time <= clock).length,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
  };
}

const TIMING = { firstMs: 2000, quietMs: 500, pollMs: 100 };

describe("waitForSpeech", () => {
  it("waits for speech that starts late, then for the quiet time after it", async () => {
    // NVDA's log arriving 1.8 s after the key, as on the hosted runner.
    const reader = fakeReader([1800, 1900]);
    const result = await waitForSpeech(reader.count, { ...reader, ...TIMING });
    expect(result).toEqual({ count: 2, settled: true });
    expect(reader.now()).toBeGreaterThanOrEqual(2400);
  });

  it("ends a step that says nothing after firstMs", async () => {
    const reader = fakeReader([]);
    const result = await waitForSpeech(reader.count, { ...reader, ...TIMING });
    expect(result).toEqual({ count: 0, settled: true });
    expect(reader.now()).toBe(2000);
  });

  it("counts from the step's start, so speech before the first look still counts", async () => {
    const reader = fakeReader([0]);
    const result = await waitForSpeech(reader.count, { ...reader, ...TIMING, since: 0 });
    expect(result).toEqual({ count: 1, settled: true });
  });

  it("gives up, unsettled, when speech goes on past the timeout", async () => {
    const reader = fakeReader(Array.from({ length: 100 }, (_, index) => index * 200));
    const result = await waitForSpeech(reader.count, { ...reader, ...TIMING, timeoutMs: 3000 });
    expect(result.settled).toBe(false);
    expect(reader.now()).toBeLessThanOrEqual(3100);
  });

  it("sees a log that grows in place, since it counts afresh each time", async () => {
    const log = [];
    let clock = 0;
    const result = await waitForSpeech(async () => log.length, {
      ...TIMING,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
        if (clock === 200) {
          log.push("Moved to position 2 of 3");
        }
      },
    });
    expect(result).toEqual({ count: 1, settled: true });
  });
});

describe("a screen reader's conventions", () => {
  const step = {
    does: "Tab to Mute.",
    keys: ["Tab"],
    expect: ["Mute", "toggle button", "not pressed"],
    conventions: [
      {
        on: ["voiceover-safari"],
        unsaid: ["not pressed"],
        never: ["pressed", "selected"],
        why: "VoiceOver names a toggle's state only when it's pressed.",
      },
    ],
  };

  it("drops what a reader doesn't say by convention, there and nowhere else", () => {
    expect(expectedOn(step, "voiceover-safari")).toEqual({
      expect: ["Mute", "toggle button"],
      never: ["pressed", "selected"],
      item: [],
    });
    expect(expectedOn(step, "nvda-chrome")).toEqual({ expect: step.expect, never: [], item: [] });
  });

  it("drops a fragment's alternatives together", () => {
    const either = { ...step, expect: [["pressed", "selected"]] };
    either.conventions = [{ on: ["voiceover-safari"], unsaid: ["selected"], why: "" }];
    expect(expectedOn(either, "voiceover-safari").expect).toEqual([]);
  });

  it("looks on the item for a change the reader keeps to itself", () => {
    const pressed = {
      does: "Press Enter.",
      keys: ["Enter"],
      expect: [["pressed", "selected"]],
      conventions: [changeIsSilent(["pressed", "selected"], "selected")],
    };
    expect(expectedOn(pressed, "voiceover-safari")).toEqual({
      expect: [],
      never: [],
      item: ["selected"],
    });
    expect(missingFragments(["to eat selected toggle button"], ["selected"])).toEqual([]);
    expect(missingFragments(["to eat toggle button"], ["selected"])).toEqual(["selected"]);
  });

  it("still tells the state from its opposite, by what must not be said", () => {
    expect(
      saidAnyway(["Mute toggle button Track 1, Voice group"], ["pressed", "selected"]),
    ).toEqual([]);
    expect(saidAnyway(["Mute, selected, toggle button"], ["pressed", "selected"])).toEqual([
      'not "selected"',
    ]);
    // "not pressed" doesn't say "pressed".
    expect(saidAnyway(["Mute, toggle button, not pressed"], ["pressed"])).toEqual([]);
  });
});

describe("newSpeech", () => {
  it("takes an entry as said when nothing came before, or it differs from what did", () => {
    expect(newSpeech("Photo Photo", undefined)).toBe("Photo Photo");
    expect(newSpeech("Shape Shape", "Photo Photo")).toBe("Shape Shape");
  });

  it("hears silence in an entry that repeats the one before", () => {
    // VoiceOver said nothing for a move the story doesn't announce.
    const clip = "voice-2, from 4.00 seconds selected (2 of 2) voice track group";
    expect(newSpeech(clip, clip)).toBe("");
  });

  it("hears silence in an entry that repeats the last phrase of the one before", () => {
    expect(newSpeech("1 of 2 right.", "rice toggle button. 1 of 2 right.")).toBe("");
    expect(
      newSpeech(
        "Shortcuts available: 'Alt+ArrowUp'",
        "Move up button. Shortcuts available: 'Alt+ArrowUp'",
      ),
    ).toBe("");
  });

  it("keeps what follows the repeated phrase", () => {
    expect(newSpeech("rice toggle button. 1 of 2 right.", "rice toggle button")).toBe(
      "1 of 2 right.",
    );
  });

  it("doesn't take a phrase that only starts like the one before for a repeat", () => {
    expect(newSpeech("Photo Photo Layers", "Photo Photo")).toBe("Photo Photo Layers");
  });
});

describe("platformKey", () => {
  it("makes Mod Command on macOS and Control elsewhere", () => {
    expect(platformKey("Mod+Enter", "darwin")).toBe("Command+Enter");
    expect(platformKey("Mod+Enter", "win32")).toBe("Control+Enter");
    expect(platformKey("Alt+ArrowDown", "darwin")).toBe("Alt+ArrowDown");
  });
});

describe("outcome", () => {
  const issue = "https://github.com/ie-huss-martinez/sdk-core/issues/1";
  const step = {
    does: "Press Alt+↓.",
    keys: ["Alt+ArrowDown"],
    expect: ["moved"],
    knownFailures: [{ on: ["nvda-chrome", "nvda-firefox"], issue }],
  };

  it("passes or fails an unmarked step on what was said", () => {
    const plain = { ...step, knownFailures: undefined };
    expect(outcome(plain, [], "nvda-chrome")).toEqual({ outcome: "pass" });
    expect(outcome(plain, ["moved"], "nvda-chrome")).toEqual({ outcome: "fail" });
  });

  it("expects a marked step to fail on the pairings it names", () => {
    expect(outcome(step, ["moved"], "nvda-firefox")).toEqual({
      outcome: "expected failure",
      issue,
    });
  });

  it("flags a marked step that passes, so the fix removes the marker", () => {
    expect(outcome(step, [], "nvda-chrome")).toEqual({ outcome: "unexpected pass", issue });
  });

  it("reports a step the runner keeps from being judged, without failing, on the pairings it names", () => {
    const runner = "https://github.com/ie-huss-martinez/sdk-core/issues/2";
    const reported = {
      ...step,
      knownFailures: undefined,
      reportOnly: [{ on: ["nvda-firefox"], issue: runner }],
    };
    expect(outcome(reported, ["moved"], "nvda-firefox")).toEqual({
      outcome: "reported",
      issue: runner,
    });
    expect(outcome(reported, [], "nvda-firefox")).toEqual({ outcome: "pass" });
    expect(outcome(reported, ["moved"], "nvda-chrome")).toEqual({ outcome: "fail" });
  });

  it("fails a marked step on a missing fragment that its bug doesn't cover", () => {
    const prompt = {
      does: "Tab into the question.",
      keys: ["Tab"],
      expect: ["กิน", "to eat", "not pressed"],
      knownFailures: [{ on: ["nvda-chrome"], issue, fragments: ["กิน"] }],
    };
    expect(outcome(prompt, ["กิน"], "nvda-chrome")).toEqual({ outcome: "expected failure", issue });
    expect(outcome(prompt, ["กิน", "not pressed"], "nvda-chrome")).toEqual({ outcome: "fail" });
    expect(outcome(prompt, ["to eat"], "nvda-chrome")).toEqual({ outcome: "fail" });
    expect(outcome(prompt, [], "nvda-chrome")).toEqual({ outcome: "unexpected pass", issue });
  });

  it("judges a step normally on a pairing its marker doesn't name", () => {
    expect(outcome(step, ["moved"], "voiceover-safari")).toEqual({ outcome: "fail" });
    expect(outcome(step, [], "voiceover-safari")).toEqual({ outcome: "pass" });
  });
});

describe("stepsFor", () => {
  const tab = { does: "Tab.", keys: ["Tab"], expect: [] };
  const back = { does: "Shift+Tab.", keys: ["Shift+Tab"], expect: [], only: ["nvda-chrome"] };
  const script = { name: "s", site: "catalogue", path: "/", steps: [tab, back] };

  it("runs a step with `only` on the pairings it names, and every other step everywhere", () => {
    expect(stepsFor(script, "nvda-chrome")).toEqual([tab, back]);
    expect(stepsFor(script, "voiceover-safari")).toEqual([tab]);
  });
});

const PAIRINGS = ["nvda-chrome", "nvda-firefox", "voiceover-safari"];

describe("the scripts", () => {
  it("each have a site, a page and steps with keys", async () => {
    const dir = new URL("../.github/screen-readers/scripts/", import.meta.url);
    const files = readdirSync(dir).filter((file) => file.endsWith(".mjs"));
    expect(files.sort()).toEqual([
      "lanes.mjs",
      "learn-check.mjs",
      "learn-probe.mjs",
      "learn.mjs",
      "list-controls.mjs",
      "list.mjs",
      "moving-clips.mjs",
    ]);
    for (const file of files) {
      const { default: script } = await import(new URL(file, dir).href);
      expect(["catalogue", "learn"]).toContain(script.site);
      expect(script.path.startsWith("/")).toBe(true);
      expect(script.steps.length).toBeGreaterThan(0);
      // A step is named in issues and in failures by what it does.
      const labels = script.steps.map((step) => step.does);
      expect(new Set(labels).size, `${script.name}'s steps each say what they do`).toBe(
        labels.length,
      );
      for (const step of script.steps) {
        expect(step.keys.length, `${script.name}: ${step.does}`).toBeGreaterThan(0);
        expect(Array.isArray(step.expect)).toBe(true);
        if (step.only) {
          expect(step.only.length, `${script.name}: ${step.does}`).toBeGreaterThan(0);
          expect(step.only.every((pairing) => PAIRINGS.includes(pairing))).toBe(true);
        }
        for (const convention of step.conventions ?? []) {
          expect(convention.on.every((pairing) => PAIRINGS.includes(pairing))).toBe(true);
          expect(convention.why, `${script.name}: ${step.does} says why`).not.toBe("");
          // Only something the step expects can go unsaid.
          const expected = step.expect.flat();
          for (const fragment of convention.unsaid) {
            expect(expected, `${script.name}: ${step.does} expects ${fragment}`).toContain(
              fragment,
            );
          }
        }
        for (const failure of [...(step.knownFailures ?? []), ...(step.reportOnly ?? [])]) {
          expect(failure.on.length, `${script.name}: ${step.does}`).toBeGreaterThan(0);
          expect(failure.on.every((pairing) => PAIRINGS.includes(pairing))).toBe(true);
          for (const fragment of failure.fragments ?? []) {
            expect(step.expect, `${script.name}: ${step.does} expects ${fragment}`).toContain(
              fragment,
            );
          }
          expect(failure.issue).toMatch(
            /^https:\/\/github\.com\/ie-huss-martinez\/sdk-core\/issues\/\d+$/,
          );
          expect(
            step.expect.length,
            `${script.name}: ${step.does} asserts something`,
          ).toBeGreaterThan(0);
        }
        for (const fragment of step.expect) {
          const options = Array.isArray(fragment) ? fragment : [fragment];
          expect(options.every((option) => typeof option === "string" && option.length > 0)).toBe(
            true,
          );
        }
      }
    }
  });
});
