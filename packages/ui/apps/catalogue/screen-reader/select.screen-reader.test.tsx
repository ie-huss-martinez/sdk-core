import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { describe, it } from "vitest";
import * as previewAnnotations from "../.storybook/preview.js";
import * as stories from "../src/components/Select.stories.js";
import { play, type RunnableStory } from "./steps.js";

// What's heard on reaching a select in a field (ui's docs/adr/0018), with
// the virtual screen reader (sdk-core ADR 0065). The list that opens is the
// platform's, so the test stops at the select.
setProjectAnnotations([previewAnnotations]);
const { InAField, WithError } = composeStories(stories) as unknown as {
  InAField: RunnableStory;
  WithError: RunnableStory;
};

describe("Select, spoken", () => {
  it("reads the field's label and description with the select", async () => {
    await play(InAField, [
      // It reads the selected option's value; NVDA and VoiceOver read its
      // text, "A4".
      [
        "Tab to the select.",
        "{Tab}",
        ["combobox, Page size, a4, For new documents., has popup listbox, not expanded"],
      ],
    ]);
  });

  it("reads the error, and the select as invalid", async () => {
    await play(WithError, [
      [
        "Tab to the select.",
        "{Tab}",
        [
          "combobox, Page size, Choose a page size., has popup listbox, not expanded, invalid, required",
        ],
      ],
    ]);
  });
});
