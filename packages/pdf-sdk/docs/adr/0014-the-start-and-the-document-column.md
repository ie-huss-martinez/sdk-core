# 0014. The start screen and the document column

- **Status:** Accepted
- **Date:** 2026-12-29
- **Refines:** [ADR 0012](0012-the-editor-on-ui-s-frame.md), which gave the editor no properties panel, and [ADR 0009](0009-saving-the-document.md)'s download, under [sdk-core ADR 0067](https://github.com/ie-huss-martinez/sdk-core/blob/main/docs/adr/0067-editor-frame-modes-and-host-owned-preferences.md). The frame, the modes, the tools, the keys and the start cards stand.

## Context

People who come to a PDF tool from ilovepdf.com expect its flow, not its brand: a start screen with one obvious button and nothing else, the pages in the middle, and a column at the end with what the document is and one big action at its foot. The editor on ui's frame already has the pages, the modes, the start cards and a Download in the top bar. It lacks two things of that flow:

- **The start is a small box.** Only a dashed rectangle takes a dropped file, and its button is as small as any other.
- **No column at the end.** ADR 0012 left the properties panel out because the page tools act at once and have no options. So nothing says what is open, what was saved, or what to do next, and the one primary action is a small button in the top bar.

The brand isn't part of it: no red, no copied icons or wording. Everything stays on ui's tokens and the family's theme, and the editor stays on `EditorFrame`.

## Decision

- **The start fills the stage.** It's one large primary "Select PDF file" button, "or drop a PDF here" under it, and "Files never leave this device." The whole stage is the drop zone, and its outline shows only while a file is dragged over it, so nothing moves. The button stays the keyboard and screen reader path, and it's described by both lines. A document that's already open doesn't take a drop: replacing it by mistake would lose edits.
- **A properties column once a document is open,** through the frame's `properties`, in every mode. It holds the file's name, the page count and how many pages are selected, and where saving is: "No changes yet", "Edited · not saved yet", or, once the current pages are saved, "Downloaded · safe to leave" ("Exported" when the host took the bytes through `onExport`). Its state is the plan that was saved, so after a save any other plan, from an edit, an insert or an undo, even back to the plan the file opened with, is "Edited" again.
- **One big primary action after them:** "Download PDF", the download tool, which stays after a save so the file can be saved again. Once saved, "Edit another PDF" (the open tool, where the host kept it) follows it. The top bar's Download stays, the one that's always there, on a phone too. A host that leaves the tools out keeps the facts and loses only these actions.
- **The content is as tall as it is,** never the column's full height: the frame measures it to decide whether the host's footer fits under it, and a panel that fills the column would hide the footer.
- **The tools stay where they are.** They have no options, so they're not repeated in the column: the tools panel keeps them, as ADR 0012 says.
- **The column's state is a preference:** the frame's toggle in the top bar, and "Properties panel" in the settings, are on now, and `preferences.properties` is the host's, as for the image editor.
- **The host's footer** (`propertiesFooter`, editor-apps ADR 0011) is the frame's, in the same column under the panel. It's unchanged, and an editor with no document open still shows just the footer.
- **Nothing in the column is a live region.** The toasts already say what an edit or a save did, and a second voice would say it twice.
- **API:** additive. `classNames.panel` styles the column's content; the message catalogue has new keys (`editor.start.privacy` and `panel.*`), and the texts of `editor.start.choose`, `editor.start.retry` and `editor.start.hint` change. No key goes.

## Alternatives considered

- **Moving Download out of the top bar:** it's the guaranteed path (ADR 0012), and the column hides on a narrow frame or when the person hides it.
- **Making the tools the column's content,** as iLovePDF's options: it would repeat the tools panel, or empty it.
- **A drop zone over an open document,** to replace it, as the start does: a mistaken drop would lose unsaved work. Adding pages is the insert tool's.
- **Announcing the save state:** it would say the toast's words twice.

## Consequences

- The editor's screenshots change for every state with a document, and the empty one.
- The start's texts change, which hosts that override them see as the new default behind their overrides; nothing breaks.
- **Not in this record:** the page grid, a view of large page cards next to the reading view, with the arrows, Alt+arrows and Delete as its keyboard equivalent of dragging, and as Easy mode's default. It's the biggest part of iLovePDF's flow and gets its own change and record.
