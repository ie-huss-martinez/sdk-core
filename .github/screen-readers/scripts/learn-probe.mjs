// A probe, not a pass: learn's check with focus on a control the check
// doesn't change. VoiceOver doesn't say the check's result when the focused
// choice or the Check button becomes dimmed with it. Previous is dimmed
// before and after, so this tells that cause from any other.
import { changeIsSilent, UNPRESSED_IS_UNSAID } from "../conventions.mjs";

/** @type {import("../steps.mjs").Script} */
export default {
  name: "learn-probe",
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
    { does: "Tab to the toolbar, onto Previous.", keys: ["Tab"], expect: ["Previous"] },
    {
      does: "Press Control+Enter, ⌘Enter on a Mac, with focus on Previous.",
      keys: ["Mod+Enter"],
      expect: ["1 of 2 right"],
    },
  ],
};
