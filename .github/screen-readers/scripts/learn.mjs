// learn-sdk's screen-reader pass, its first exercise: the multiple-choice
// table, with the Thai prompts. Run where a Thai voice is installed.
import { changeIsSilent, UNPRESSED_IS_UNSAID, VOICEOVER } from "../conventions.mjs";

/** NVDA in both browsers: where its default browse mode diverges (see the issues). */
const NVDA = ["nvda-chrome", "nvda-firefox"];
const known = (issue, on = NVDA, fragments = undefined) => [
  { on, issue: `https://github.com/ie-huss-martinez/sdk-core/issues/${issue}`, fragments },
];
// NVDA in Firefox sometimes misses a script's first keys: the runner's
// problem, so it's reported there, not judged (#213).
const FIREFOX_START = [
  { on: ["nvda-firefox"], issue: "https://github.com/ie-huss-martinez/sdk-core/issues/213" },
];

/** @type {import("../steps.mjs").Script} */
export default {
  name: "learn",
  site: "learn",
  path: "/",
  steps: [
    {
      does: "Tab from the top of the page into the player.",
      keys: ["Tab"],
      expect: ["กิน", "to eat", "toggle button", "not pressed"],
      // NVDA doesn't read the group's description, the prompt กิน (#217):
      // only that is expected to be missing. In Firefox, NVDA sometimes
      // misses the first keys, so it's reported there (#213).
      knownFailures: known(217, ["nvda-chrome"], ["กิน"]),
      reportOnly: FIREFOX_START,
      conventions: [UNPRESSED_IS_UNSAID],
    },
    {
      does: "Press Enter on “to eat”.",
      keys: ["Enter"],
      expect: [["pressed", "selected"]],
      reportOnly: FIREFOX_START,
      conventions: [changeIsSilent(["pressed", "selected"], "selected")],
    },
    {
      does: "Tab to the second question.",
      keys: ["Tab"],
      expect: ["น้ำ", "rice", "not pressed"],
      knownFailures: known(217, NVDA, ["น้ำ"]),
      conventions: [UNPRESSED_IS_UNSAID],
    },
    {
      does: "Choose “rice” with Space.",
      keys: ["Space"],
      expect: [["pressed", "selected"]],
      conventions: [changeIsSilent(["pressed", "selected"], "selected")],
    },
    {
      does: "Press Control+Enter, ⌘Enter on a Mac.",
      keys: ["Mod+Enter"],
      expect: ["1 of 2 right"],
      // VoiceOver says nothing of a check's result, though the check runs
      // and it says the same announcer's other words (#269).
      knownFailures: known(269, VOICEOVER),
    },
  ],
};
