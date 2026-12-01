import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { describe, it } from "vitest";
import * as previewAnnotations from "../.storybook/preview.js";
import * as stories from "../src/components/Switch.stories.js";
import { play, type RunnableStory } from "./steps.js";

// What's heard on reaching a switch (ui's docs/adr/0018), with the virtual
// screen reader (sdk-core ADR 0065). It names the role and reads the state
// as the specification words it, "checked" and "not checked"; NVDA and
// VoiceOver say "on" and "off" for a switch. It reads a native checkbox's
// state from its `checked` attribute, which is the state it started in, so
// the steps stop before a press: Switch.browser.test.tsx checks the state
// that follows.
setProjectAnnotations([previewAnnotations]);
const { States, WithDescription } = composeStories(stories) as unknown as {
  States: RunnableStory;
  WithDescription: RunnableStory;
};

describe("Switch, spoken", () => {
  it("reads each switch as a switch, with its label and state", async () => {
    await play(States, [
      // NVDA: "Snap to grid, switch, off".
      ["Tab to the first switch.", "{Tab}", ["switch, Snap to grid, not checked"]],
      // NVDA: "Show rulers, switch, on".
      ["Tab to the second.", "{Tab}", ["switch, Show rulers, checked"]],
      ["Shift+Tab back.", "{Shift>}{Tab}{/Shift}", ["switch, Snap to grid, not checked"]],
    ]);
  });

  it("reads the description after the name", async () => {
    await play(WithDescription, [
      [
        "Tab to the switch.",
        "{Tab}",
        ["switch, Autosave, Saves your changes every minute while you edit., checked"],
      ],
    ]);
  });
});
