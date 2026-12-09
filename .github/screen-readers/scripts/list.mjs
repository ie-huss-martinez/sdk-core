// ui's manual pass, the List story: part 2's list table.
import { changeIsSilent, VOICEOVER } from "../conventions.mjs";

/** NVDA in both browsers: where its default browse mode diverges (see the issues). */
const NVDA = ["nvda-chrome", "nvda-firefox"];
const known = (issue, on = NVDA) => [
  { on, issue: `https://github.com/ie-huss-martinez/sdk-core/issues/${issue}` },
];

/** @type {import("../steps.mjs").Script} */
export default {
  name: "list",
  site: "catalogue",
  path: "/iframe.html?id=components-reorderablelist--default&viewMode=story",
  steps: [
    {
      does: "Tab from the top of the page into the list.",
      keys: ["Tab"],
      expect: ["Layers", "Photo"],
    },
    { does: "Press ↓.", keys: ["ArrowDown"], expect: ["Shape"] },
    { does: "Press ↑.", keys: ["ArrowUp"], expect: ["Photo"] },
    { does: "Press ↑ again.", keys: ["ArrowUp"], expect: ["Title"] },
    {
      // ⌘↓ on a Mac, as the manual pass says: there Control+↓ is the
      // system's own, for an application's windows, and took focus out of
      // the page in one run of three.
      does: "Press Ctrl+↓, ⌘↓ on a Mac.",
      keys: ["Mod+ArrowDown"],
      expect: ["Photo", "not selected"],
      // VoiceOver says no row's selection, selected or not, nor has its
      // item any: the same bug, heard another way.
      knownFailures: known(208, [...NVDA, ...VOICEOVER]),
    },
    {
      does: "Press →.",
      keys: ["ArrowRight"],
      expect: ["Show Photo", ["pressed", "selected"]],
    },
    {
      does: "Press Space.",
      keys: ["Space"],
      expect: ["not pressed"],
      conventions: [changeIsSilent(["not pressed"], "not pressed")],
    },
    {
      does: "Press Space again.",
      keys: ["Space"],
      expect: [["pressed", "selected"]],
      conventions: [changeIsSilent(["pressed", "selected"], "pressed")],
    },
    { does: "Press ←.", keys: ["ArrowLeft"], expect: ["Photo"] },
    {
      does: "Press ↓ to Shape.",
      keys: ["ArrowDown"],
      expect: ["Shape"],
    },
    {
      does: "Press Alt+↓.",
      keys: ["Alt+ArrowDown"],
      expect: ["Shape moved to position 4 of 4"],
    },
    {
      does: "Press Alt+↑.",
      keys: ["Alt+ArrowUp"],
      expect: ["Shape moved to position 3 of 4"],
    },
    { does: "Press Delete.", keys: ["Delete"], expect: ["Background"] },
  ],
};
