// A probe, not a pass: whether VoiceOver hears any announcement on learn's
// page. It doesn't say a check's result, with focus on a choice, on Check,
// or on a control the check doesn't change. Placing a word in the third
// exercise is announced the same way, with nothing else changing much.

/** @type {import("../steps.mjs").Script} */
export default {
  name: "learn-probe",
  site: "learn",
  path: "/",
  steps: [
    { does: "Tab into the player.", keys: ["Tab"], expect: ["to eat"] },
    { does: "Tab to the second question.", keys: ["Tab"], expect: ["rice"] },
    { does: "Tab to the toolbar, onto Previous.", keys: ["Tab"], expect: ["Previous"] },
    {
      does: "Press → four times, to Next.",
      keys: ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"],
      expect: ["Next"],
    },
    { does: "Press Space on Next.", keys: ["Space"], expect: ["At the market"] },
    { does: "Tab to the gap.", keys: ["Tab"], expect: [] },
    { does: "Tab to the gap's choices.", keys: ["Tab"], expect: [] },
    { does: "Tab to the toolbar again.", keys: ["Tab"], expect: [] },
    {
      does: "Press → four times again.",
      keys: ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"],
      expect: [],
    },
    { does: "Press Space on Next again.", keys: ["Space"], expect: ["First sentences"] },
    { does: "Tab to the words.", keys: ["Tab"], expect: [] },
    { does: "Press Enter on the first word.", keys: ["Enter"], expect: ["placed"] },
    { does: "Press → to the next word.", keys: ["ArrowRight"], expect: [] },
    { does: "Press Enter on the second word.", keys: ["Enter"], expect: ["placed"] },
  ],
};
