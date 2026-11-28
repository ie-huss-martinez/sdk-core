// learn-sdk's screen-reader pass, its first exercise checked from the
// toolbar: the "every exercise" table's toolbar rows, and the check's result
// with focus on the Check button, not on a choice. The learn script checks
// with the shortcut instead.
import { changeIsSilent, UNPRESSED_IS_UNSAID, VOICEOVER } from "../conventions.mjs";

/** @type {import("../steps.mjs").Script} */
export default {
  name: "learn-check",
  site: "learn",
  path: "/",
  steps: [
    {
      does: "Tab from the top of the page into the player.",
      keys: ["Tab"],
      expect: ["to eat", "toggle button", "not pressed"],
      conventions: [UNPRESSED_IS_UNSAID],
    },
    {
      does: "Press Enter on “to eat”.",
      keys: ["Enter"],
      expect: [["pressed", "selected"]],
      conventions: [changeIsSilent(["pressed", "selected"], "selected")],
    },
    {
      does: "Tab to the second question.",
      keys: ["Tab"],
      expect: ["rice", "not pressed"],
      conventions: [UNPRESSED_IS_UNSAID],
    },
    {
      does: "Choose “rice” with Space.",
      keys: ["Space"],
      expect: [["pressed", "selected"]],
      conventions: [changeIsSilent(["pressed", "selected"], "selected")],
    },
    // NVDA names the toolbar, "Exercise actions"; VoiceOver names the region
    // around it instead, so only the button is expected of both.
    { does: "Tab to the toolbar.", keys: ["Tab"], expect: ["Previous", "button"] },
    { does: "Press → to Check.", keys: ["ArrowRight"], expect: ["Check", "button"] },
    {
      does: "Press Space on Check.",
      keys: ["Space"],
      expect: ["1 of 2 right"],
      // As with the shortcut: VoiceOver says nothing of the result (#269).
      knownFailures: [
        { on: VOICEOVER, issue: "https://github.com/ie-huss-martinez/sdk-core/issues/269" },
      ],
    },
  ],
};
