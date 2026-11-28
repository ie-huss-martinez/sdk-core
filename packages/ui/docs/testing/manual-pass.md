# Manual pass: ReorderableList and Timeline

Most of this pass is now run by machines. What's left here is what they can't judge, and it takes a person about ten minutes.

[ADR 0009](../adr/0009-reorderable-list.md) (`ReorderableList`) and [ADR 0011](../adr/0011-timeline.md) (`Timeline`) were accepted on 2026-11-29 on the automated runs' evidence. This pass no longer decides their status. Do it before a release that changes either component's keys, roles, names or announcements, and whenever a run's transcript reads oddly.

## What the automated runs cover

Two sets of tests play the steps this pass used to script, and check what's said after each:

- **A virtual screen reader, on every pull request** ([sdk-core ADR 0065](../../../../docs/adr/0065-screen-reader-tests-with-a-virtual-screen-reader.md)): the catalogue's `screen-reader` tests, on Chromium, Firefox and WebKit.
- **Real screen readers, weekly and on request** ([sdk-core ADR 0066](../../../../docs/adr/0066-real-screen-readers-on-a-schedule.md)): the [Screen readers workflow](../../../../.github/workflows/screen-readers.yml), with NVDA in real Chrome and Firefox on Windows, and VoiceOver in real Safari on macOS. Every run saves a transcript per script, with what was said at each step. Its scripts are in [`.github/screen-readers/scripts`](../../../../.github/screen-readers/scripts).

| What this pass used to ask | Where it's checked now |
|---|---|
| The list: Tab into the grid, the arrow keys, Ctrl with an arrow, a row's control and its state, Alt+↑ and Alt+↓ with their announcements, Delete, and the buttons naming their keys | `list` and `list-controls`: asserted with NVDA in Chrome and Firefox, reported with VoiceOver |
| The lanes: the region, the playhead and its value, a lane's toolbar, Mute's state, the gain, the clips with their place, ↑ and ↓ between lanes with the lane's name and state, and Space on a selected clip | `lanes`: asserted with NVDA in Chrome and Firefox, reported with VoiceOver |
| Moving clips: Alt+←, Alt+→, Alt+↓ and Alt+↑ move the clip, and focus stays on it | `moving-clips`: asserted with NVDA in Chrome, reported with VoiceOver. With NVDA in Firefox it's reported and not judged, until [#213](https://github.com/ie-huss-martinez/sdk-core/issues/213) |
| Alt+← and Alt+→ don't go Back or Forward | `moving-clips` in Chrome: the story has a page on each side in its history, and a step fails if the tab leaves the story. Firefox is below |
| NVDA switches to focus mode by itself in the grid, the toolbar and the clips | Every NVDA step above: the keys reach the component with NVDA's default settings, or the step fails |

Known differences are marked in the scripts with their issues, and fail the run if they stop failing: a row focused without selecting it isn't read as unselected ([#208](https://github.com/ie-huss-martinez/sdk-core/issues/208)), and VoiceOver says no row's selection at all, which is the same issue.

## What still needs a person

The runs compare words. They can't tell whether the words are clear, in what voice they're said, or what a page is like to read.

### 1. Read a transcript (2 minutes)

Open the latest run of the Screen readers workflow, and read the `list` and `lanes` tables on its summary page for each reader, as sentences.

| Ask yourself | Note |
|---|---|
| Would someone who can't see the page know where they are after each step, and what just happened? | Anything said twice, in a confusing order, or missing a word that would help. |
| Is anything long enough to be tiring on the tenth hearing? | NVDA names the region, the group, the toolbar and the control on each move between lanes. |
| With VoiceOver, pressing a row's control or a choice says nothing: the new state is only there when the item is read again. Is that enough? | It's VoiceOver's own way with every toggle on the web ([sdk-core ADR 0066](../../../../docs/adr/0066-real-screen-readers-on-a-schedule.md)). Say if a component should announce the change itself. |

### 2. Reading the timeline as a page, with NVDA (3 minutes)

The runs stay in focus mode. Browse mode, where NVDA reads the structure like a document, is a person's to judge.

Serve the catalogue (`pnpm install`, `pnpm build`, then `pnpm --filter @hussmartinez/ui-catalogue dev`), and open the Lanes story on its own, not inside Storybook: <http://localhost:6006/iframe.html?id=components-timeline--lanes&viewMode=story>. Start NVDA, then Firefox or Chrome.

| Do | Pass if |
|---|---|
| Tab into the clips. Press Insert+Space, then ↓ and ↑ a few times. | The lanes, their headers and their clips read as a page whose structure makes sense. Note anything read twice or out of order. Insert+Space again goes back to focus mode. |

### 3. Alt and the arrow keys in Firefox, and scrolling (5 minutes)

Chrome's Back and Forward are checked by the runs. Firefox's aren't: the runs open it through the system, with no history to go back to. Scrolling at high zoom isn't checked in any browser.

No screen reader for this part. In Firefox on Windows or Linux, give the story history in both directions: open any other page, then <http://localhost:6006/iframe.html?id=components-timeline--moving-clips&viewMode=story>, then another page, and press Back once to return to the story.

| Do | Pass if |
|---|---|
| Press Tab until voice-2 has focus. Press Alt+← three times, then Alt+→ three times. | voice-2 moves each time. The address and the page stay the same. |
| Press ← to focus voice-1. Hold Alt and press ← until it stops moving, then twice more. | voice-1 stops at the start of the track. The page stays, including on the presses that move nothing. |

Then, in Firefox and in Chrome, zoom the page to 400% with Ctrl and +, so it can scroll:

| Do | Pass if |
|---|---|
| In the Moving clips story, focus voice-2 and press Alt+↓ twice, then Alt+↑ twice. | The clip changes lane, then stays. The page doesn't scroll. |
| In the List story (`components-reorderablelist--default`), Tab into the list. Press Alt+↑ until Photo is first, then twice more, and the same with Alt+↓. | Photo moves, then stays. The page doesn't scroll. |

In Safari on macOS, with the page at 400% (⌘+): Option+↑ and Option+↓ on a clip or a row must not scroll the page.

### 4. The voice

The runs read text, not sound. Where a component speaks another language, such as learn-sdk's Thai prompts, only a person can tell whether it's said in that language's voice. That's in [learn-sdk's pass](../../../learn-sdk/docs/testing/screen-reader-pass.md).

## Recording the result

Open an issue in this repository for anything that fails or confuses, with:

- the operating system, browser and screen reader, with versions;
- the story, the step and what happened instead;
- for part 1, the run's address and the step's row.

If the fix changes what's said, the scripts' expected fragments change in the same pull request, and the workflow runs on it.
