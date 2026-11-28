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

## The steps the runs play

For reference, and for doing a step by hand when a run reads oddly. These are this pass's tables as a person once followed them, and they're what the scripts and the catalogue's `screen-reader` tests mean by "the manual pass's list table", "lanes table" and "moving-clips table". The scripts are the current word: a step that changes, changes there.

Open the stories on their own, as in part 2, at `components-reorderablelist--default`, `components-timeline--lanes` and `components-timeline--moving-clips`. With NVDA, don't switch modes yourself: whether it goes to focus mode by itself is part of each step. With VoiceOver in Safari, turn on Safari › Settings › Advanced › "Press Tab to highlight each item on a webpage", keep Quick Nav off, and use Tab and the arrow keys, not the VoiceOver cursor; Alt is Option, Ctrl is ⌘, and Delete is the key other keyboards call Backspace. Wording varies between screen readers, so "selected", "checked" and "pressed" all count, and VoiceOver's own ways are in [sdk-core ADR 0066](../../../../docs/adr/0066-real-screen-readers-on-a-schedule.md).

**List.**

| Do | Expect to hear | Pass if |
|---|---|---|
| Tab from the top of the page into the list. | The grid "Layers", then "Photo", selected, with its row (2 of 4). | NVDA is now in focus mode: the next keys reach the list. |
| Press ↓, then ↑ twice. | "Shape", selected; "Photo", selected; "Title", selected. | Each row is read, and the selection follows. |
| Press Ctrl+↓. | "Photo", not selected. | Focus moves without selecting. |
| Press →. | "Show Photo", toggle button, pressed. | The control in the row is reached. |
| Press Space, then Space again. | Not pressed, then pressed. | Photo's eye icon changes each time. |
| Press ←, then ↓ to Shape. Press Alt+↓. | "Shape moved to position 4 of 4". | The move is announced, and focus stays on Shape. |
| Press Alt+↑. | "Shape moved to position 3 of 4". | |
| Press Delete. | "Background", selected. | Shape is gone, and focus is on the row now at its place. |
| Press Tab. | "Move up" button, with its shortcut Alt+Up Arrow. | The buttons name their keys. |

**Lanes.** In this story, Music 1 is selected and the Effects track is muted.

| Do | Expect to hear | Pass if |
|---|---|---|
| Tab from the top of the page. | The region "Timeline", then "Playhead", slider, 3.33 seconds. | **With NVDA, the first Tab goes past the page's first control,** to "Mute": press Shift+Tab to reach the playhead. NVDA does it to whatever comes first on the page (#203). |
| Press → twice. | The playhead's time, larger each time. | |
| Tab. | The group "Track 1, Voice", the toolbar "Track 1, Voice", then "Mute", toggle button, not pressed. | |
| Press →. | "Voice gain", slider, 0 decibels. | Focus moves along the toolbar. **If NVDA stays in browse mode here, → reads the page instead.** Note it: it's the risk image-sdk#67 describes. |
| Tab. | The list "Voice clips", then "Voice 1", not selected, 1 of 3. | NVDA is in focus mode in the clips. The place is read once, by the screen reader: clip names leave it out (#205). |
| Press →. | "Voice 2", 2 of 3. | |
| Press ↓. | The group "Track 2, Music", then the Music clip nearest in time. | Focus moves to the lane below, and the new lane is named. |
| Press ↓ again. | "Track 3, Effects, muted", then an Effects clip. | The lane's state is heard. |
| Press Space. | "Effects 2, not selected". | The clip was selected when focus reached it, so Space takes it out of the selection, and the clips announce it (#204). |
| Press Insert+Space, then ↓ and ↑ a few times (browse mode). | The lanes, their headers and their clips, read as a page. | The structure makes sense to read. Note anything read twice or out of order. Press Insert+Space again to go back to focus mode. |

**Moving clips.** Without restarting NVDA.

| Do | Expect to hear | Pass if |
|---|---|---|
| Press Tab until you reach the clips. | "voice-2, from 4.00 seconds", selected. | |
| Press Alt+←. | Possibly "voice-2, from 3.83 seconds". | The clip moves, and focus stays on it. **This story doesn't announce moves itself,** so silence isn't a failure, but note it, because the SDKs announce in their own words. |
| Press Alt+↓. | Possibly the music lane's name. | The clip moves to the music lane, and focus stays on it. |

## Recording the result

Open an issue in this repository for anything that fails or confuses, with:

- the operating system, browser and screen reader, with versions;
- the story, the step and what happened instead;
- for part 1, the run's address and the step's row.

If the fix changes what's said, the scripts' expected fragments change in the same pull request, and the workflow runs on it.
