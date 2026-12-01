import { virtual } from "@guidepup/virtual-screen-reader";
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as previewAnnotations from "../.storybook/preview.js";
import * as stories from "../src/components/Checkbox.stories.js";
import { play, type RunnableStory } from "./steps.js";

// What's heard on checkboxes and their groups (ui's docs/adr/0018), with
// the virtual screen reader (sdk-core ADR 0065).
//
// Two gaps of the virtual screen reader, so the browser's own accessibility
// tree is checked beside it, as Playwright reads it:
// - it reads a native checkbox's state from its `checked` attribute, which is
//   the state it started in, not the state after a press;
// - it reads a mixed state only from an `indeterminate` attribute, which
//   HTML doesn't have. Browsers expose the `indeterminate` property as mixed:
//   NVDA says "half checked" and VoiceOver "mixed".
setProjectAnnotations([previewAnnotations]);
const { States, SelectAll, GroupWithError } = composeStories(stories) as unknown as {
  States: RunnableStory;
  SelectAll: RunnableStory;
  GroupWithError: RunnableStory;
};

/** Renders a story for the accessibility tree checks, removed after the test. */
async function show(story: RunnableStory): Promise<HTMLElement> {
  const canvasElement = document.createElement("div");
  document.body.append(canvasElement);
  await story.run({ canvasElement });
  return canvasElement;
}

describe("Checkbox, spoken", () => {
  it("reads each checkbox with its label and state", async () => {
    await play(States, [
      ["Tab to the first.", "{Tab}", ["checkbox, Include notes, not checked"]],
      ["Tab on.", "{Tab}", ["checkbox, Include comments, checked"]],
      // NVDA: "Include pages, check box, half checked".
      ["Tab to the mixed one.", "{Tab}", ["checkbox, Include pages, not checked"]],
    ]);
  });

  it("exposes unchecked, checked and mixed to assistive technology", async () => {
    const canvas = await show(States);
    try {
      await expect.element(page.elementLocator(canvas)).toMatchAriaInlineSnapshot(`
        - checkbox "Include notes"
        - checkbox "Include comments" [checked]
        - checkbox "Include pages" [checked=mixed]
      `);
    } finally {
      canvas.remove();
    }
  });

  it("exposes Select all as mixed, then checked once it's pressed, then unchecked", async () => {
    const canvas = await show(SelectAll);
    try {
      const all = page.getByRole("checkbox", { name: "Select all" });
      await expect.element(all).toBePartiallyChecked();
      await userEvent.click(all, { force: true });
      await expect.element(page.elementLocator(canvas)).toMatchAriaInlineSnapshot(`
        - group "Pages to export":
          - text: Pages to export
          - checkbox "Select all" [checked]
          - checkbox "Cover" [checked]
          - checkbox "Contents" [checked]
          - checkbox "Chapter 1" [checked]
      `);
      await userEvent.click(all, { force: true });
      await expect.element(all).not.toBeChecked();
      await expect.element(all).not.toBePartiallyChecked();
    } finally {
      canvas.remove();
    }
  });
});

describe("CheckboxGroup, spoken", () => {
  it("reads the legend, the description, each checkbox as invalid, and the error", async () => {
    await play(GroupWithError, [
      // Entering the group, its name with its description and error.
      [
        "Read into the group.",
        () => virtual.next(),
        ["group, Notify me by, We only send what you ask for. Choose at least one channel."],
      ],
      ["Read on.", () => virtual.next(), ["Notify me by"]],
      ["Read on.", () => virtual.next(), ["We only send what you ask for."]],
      ["Read on.", () => virtual.next(), ["checkbox, Email, not checked, invalid"]],
      ["Read on.", () => virtual.next(), ["Email"]],
      ["Read on.", () => virtual.next(), ["checkbox, Push, not checked, invalid"]],
      ["Read on.", () => virtual.next(), ["Push"]],
      ["Read on.", () => virtual.next(), ["Choose at least one channel."]],
      // The group's name and its description, which holds the error too.
      [
        "Read on, out of the group.",
        () => virtual.next(),
        ["end of group, Notify me by, We only send what you ask for. Choose at least one channel."],
      ],
    ]);
  });

  it("reads the first checkbox as invalid when Tab enters the group", async () => {
    await play(GroupWithError, [
      // NVDA says the group first: "Notify me by, grouping, We only send what
      // you ask for. Choose at least one channel."
      ["Tab into the group.", "{Tab}", ["checkbox, Email, not checked, invalid"]],
    ]);
  });

  it("names and describes the group in the accessibility tree", async () => {
    const canvas = await show(GroupWithError);
    try {
      const group = page.getByRole("group", { name: "Notify me by" });
      await expect
        .element(group)
        .toHaveAccessibleDescription("We only send what you ask for. Choose at least one channel.");
      await expect.element(group).toHaveAttribute("aria-invalid", "true");
      await userEvent.click(page.getByRole("checkbox", { name: "Email" }), { force: true });
      await expect.element(group).toHaveAccessibleDescription("We only send what you ask for.");
      await expect.element(group).not.toHaveAttribute("aria-invalid");
      await expect
        .element(page.getByRole("checkbox", { name: "Push" }))
        .not.toHaveAttribute("aria-invalid");
    } finally {
      canvas.remove();
    }
  });
});
