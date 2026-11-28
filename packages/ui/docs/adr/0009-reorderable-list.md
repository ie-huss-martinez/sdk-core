# 0009. A reorderable list: a grid of rows with one Tab stop

- **Status:** Accepted
- **Date:** 2026-11-17
- **Accepted:** 2026-11-29, on what real screen readers said in the scheduled runs ([sdk-core ADR 0066](../../../../docs/adr/0066-real-screen-readers-on-a-schedule.md)), in place of the manual pass this record waited for. [Run 46184282244](https://github.com/ie-huss-martinez/sdk-core/actions/runs/46184282244), on `main`, is the evidence. See "What real screen readers said"
- **Amended:** 2026-11-23: focus stays on cells, never on a row's control, since NVDA leaves focus mode on a button ([#202](https://github.com/ie-huss-martinez/sdk-core/issues/202)); and focus from outside enters at the Tab stop ([#201](https://github.com/ie-huss-martinez/sdk-core/issues/201)). 2026-11-17, twice. After [ADR 0011](0011-timeline.md)'s finding, the tests claim a prevented default and no scrolling, not "no navigation". Before that, with the component. Ctrl or ⌘ with an arrow moves focus without selecting, as in pdf-sdk's thumbnails, and so do Ctrl or ⌘ with Home and End, so that modifier never changes the selection. `classNames` is split between the list (`root`) and its items (`root`, `item`, `control`). With focus elsewhere, the Tab stop follows a selection made elsewhere

## Context

Two SDKs have a list whose items the user selects, reorders and removes:

- **image-sdk's layers panel** ([image-sdk#75](https://github.com/ie-huss-martinez/image-sdk/pull/75)) is a list of buttons today, because `ui` has nothing better. Each row has a button that selects the layer and one that shows or hides it, so every layer is two Tab stops, and a document with twenty layers puts forty stops before the fields below the list.
- **pdf-sdk's thumbnails** are a listbox the SDK wrote itself. Its [ADR 0008](https://github.com/ie-huss-martinez/pdf-sdk/blob/main/docs/adr/0008-page-organisation-in-the-editor.md) chose the keys for moving and deleting pages, checked them against every browser's and system's shortcuts, and set the rules for focus afterwards.

audio-sdk's and video-sdk's track lists will need the same. The decisions in pdf-sdk's record aren't about PDFs, so they belong in `ui`, once.

The component has to give:

- **One Tab stop for the whole list,** however many rows it has.
- **A control in each row,** such as a visibility toggle, reachable by keyboard.
- **Reordering without a pointer and without dragging** (WCAG 2.1.1 and 2.5.7), on keys that no browser or system takes.
- **Focus that keeps its place** after a move or a removal, and never falls to the body.
- **Screen readers that pass the keys through.** In a document's ordinary reading mode, NVDA and JAWS keep the arrow keys for themselves. Only a composite widget role switches them to the mode that sends keys to the page.

## Decision

### The pattern: a grid, not a listbox

`ReorderableList` is a WAI-ARIA **grid** with one column of rows, as in the Authoring Practices' layout grid examples.

- **A listbox can't hold the row's control.** An option's descendants are presentational, so a toggle inside one isn't exposed as a toggle. That's why image-sdk fell back to buttons.
- **A grid can.** Each row is a `row` with `aria-selected`. Its first cell is the row itself: its content and its accessible name. Each further cell holds exactly one control.
- **A grid is a composite widget,** so screen readers send it the arrow keys, and it has one Tab stop by definition.
  - **Amended, 2026-11-23: only while focus is on a cell.** NVDA, with its default settings, leaves focus mode for its browse mode when focus lands on a button, even inside a grid. The list used to move focus onto a row's control with →, and from there NVDA kept the arrows, and Alt with them, for itself. The list couldn't be reordered, and Chrome sometimes opened its own menu on the Alt ([#202](https://github.com/ie-huss-martinez/sdk-core/issues/202), found by the real screen-reader workflow of [sdk-core ADR 0066](../../../../docs/adr/0066-real-screen-readers-on-a-schedule.md)). So **focus stays on cells.** A control is part of its cell: the cell takes focus, is named after the control, from its `aria-label`, `aria-labelledby` or text, and its `aria-pressed` or `aria-checked` state ("Visible, pressed"). The cell keeps that name in step with the control, even when the control changes its state alone. It passes Space, Enter and clicks to the control. The control itself has no Tab stop, and focus that lands on it, from a click for instance, moves to its cell. **A text field is the exception:** a press leaves focus in it, so it can be typed into, with Delete and Backspace its own. Space or Enter on its cell puts focus in it, and Escape returns to the cell.
  - **Measured** with NVDA 2026.3 in Chrome 157 and Firefox 160 ([run 45148635369](https://github.com/ie-huss-martinez/sdk-core/actions/runs/45148635369)). With focus on the control's cell, → says "Show Photo, pressed", Space "Show Photo, not pressed", and Alt+↓ "Shape moved to position 4 of 4". Before ([run 45147427419](https://github.com/ie-huss-martinez/sdk-core/actions/runs/45147427419)), Alt+↓ said "blank", and nothing moved.
  - **The alternatives,** probed in the same runs. A `role="application"` region around the list broke it outright: NVDA's first Tab went past the list. A control with another role was set aside, since any button a host passes in would bring the problem back. VoiceOver in Safari never had the problem.

```html
<div role="grid" aria-label="Layers" class="hm-reorderable-list">
  <div role="row" aria-selected="true" class="hm-reorderable-list-row">
    <div role="gridcell" tabindex="0" class="hm-reorderable-list-item">Title</div>
    <div role="gridcell" class="hm-reorderable-list-control">
      <button aria-pressed="true" aria-label="Visible" tabindex="-1">…</button>
    </div>
  </div>
  …
</div>
```

### The API

```tsx
<ReorderableList
  label={t("layers.label")}
  selectedId={selected}
  onSelectedChange={select}
  onMove={(id, toIndex) => session.moveLayer(id, toIndex)}
  onRemove={(id) => session.deleteLayer(id)}
>
  {layers.map((layer) => (
    <ReorderableListItem
      key={layer.id}
      id={layer.id}
      label={layer.name}
      controls={[
        <ToggleButton key="visible" label={t("layers.visible")} icon={<VisibleIcon />} … />,
      ]}
    >
      <LayerPreview layer={layer} /> {layer.name}
    </ReorderableListItem>
  ))}
</ReorderableList>
```

- **The host owns the order.** The list never reorders anything itself: it calls `onMove(id, toIndex)`, and the host renders the items in the new order, or doesn't, when the move isn't allowed. The same goes for `onRemove`. Both are optional; without `onMove` the list is a plain selectable list with row controls.
- **Order is the order shown.** "Up" is towards the first row. image-sdk shows the top layer first, so up the list is up the stack; that mapping is the host's.
- **`label` on an item is required** and is the row's accessible name, because its content can be anything, such as a thumbnail.
- **One row is selected, or none.** Several at once, as pdf-sdk's thumbnails have, is a later addition (see below).
- **The component contract applies** ([ADR 0003](0003-component-contract.md)): `className`, `classNames`, `unstyled`, refs, and component tokens with semantic fallbacks. The list's `classNames` has `root`; an item's has `root` for its row, `item` and `control`.

### Keys

They work only while focus is inside the list, and never when the target is a text field. Every key the list handles has its default prevented, **including a move at the first or last row,** so the page never scrolls instead. image-sdk measured that: Chromium on Linux scrolls the page for Alt with ↑ or ↓.

| Key | Action |
|---|---|
| ↑ / ↓ | Focus the same cell in the previous or next row, and select that row |
| Ctrl+↑ / Ctrl+↓ (⌘ on macOS) | The same, without selecting, as in pdf-sdk's thumbnails |
| ← / → | Focus the previous or next cell in the row, following the reading direction |
| Home / End | Focus the row's first or last cell |
| Ctrl+Home / Ctrl+End (⌘ on macOS) | Focus the first or last row, without selecting |
| Space or Enter, on a row's first cell | Select the row |
| Space or Enter, on a control | The control's own action |
| **Alt+↑ / Alt+↓** (Option on macOS) | Move the focused row up or down one place |
| **Delete, Backspace** | Remove the focused row, when the host passes `onRemove` |

- **The move and remove keys are pdf-sdk ADR 0008's,** with its table of what each browser and system reserves. This record doesn't repeat that check; it adopts the result. There is no key to move to the start or end, for that record's reason: Alt+Home opens the home page in Chrome and Firefox.
- **Selection follows focus between rows,** as in a single-selection listbox and in pdf-sdk's thumbnails, so an editor's stage shows the row the user is on. Ctrl or ⌘ never changes the selection, and nor does moving between a row's cells. Either modifier works on every platform, so the list doesn't have to detect one.
- **A pointer press on a row selects it;** a press on a control only acts on the control.

### Focus

- **The Tab stop** is the cell that last had focus; before that, the selected row's first cell; with no selection, the first row's. While focus is outside the list, a selection made elsewhere, such as on an editor's stage, moves the Tab stop to that row. The controls inside rows are taken out of the Tab order by the list, the way `Toolbar` manages its items, so the server renders no `tabindex` on them and hydration can't mismatch.
  - **Amended, 2026-11-23: focus from outside enters at the Tab stop.** Under NVDA's browse mode, Tab went to the first row's cell, which has `tabindex="-1"`, instead of the Tab stop on the selected row. And since selection follows focus, entering the list selected that row ([#201](https://github.com/ie-huss-martinez/sdk-core/issues/201)). NVDA's browse mode moves focus to the next element it can focus; the page can't tell that from a `focus()` call. So focus that arrives from outside the list, on a cell that isn't the Tab stop, goes to the Tab stop. **Entering never selects,** even onto the Tab stop itself, when Ctrl has moved it off the selected row or nothing is selected; before, Tab into a list with nothing selected selected its first row. A pointer press keeps the cell it pressed, and `focusReorderableListItem(list, id)`, new in `@hussmartinez/ui/react`, focuses and selects the item it names. A `focus()` from inside the list behaves as before.
  - **Versioning, a deliberate exception:** this narrows a documented rule, "the selection follows focus however it reaches an item, including your own `focus()`", which under 0.x would be a minor. It's released as a patch instead. Nothing in the family focuses an item that isn't the Tab stop from outside the list: image-sdk's layers and frames panels focus `[data-hm-tab-stop]`, and its end-to-end test focuses the selected row. ui is consumed only by the family, and a minor would take every SDK's range off it and release them all for no change of theirs. The search is in the pull request that made the change.
- **After a move,** focus stays on the same cell of the moved row.
- **After a removal,** focus goes to the same cell of the row now at that position, or of the new last row. When the list becomes empty, the host decides where focus goes, because only it knows what's next to the list.
- **Focus is restored only after a real change, and only if it was dropped or is still in the list.** image-sdk found the bug this rule prevents: a move key at the top set "put focus back", nothing rendered, and the next render pulled focus from wherever the user had gone.
- **A control that can't act stays focusable,** with `aria-disabled`, as `focusableWhenDisabled` does for buttons, so arrowing along a column never skips a row.

### Announcements

Moving a row doesn't move focus, so a screen reader says nothing by itself. After the host renders the new order, the list announces it through `ui`'s announcer, with the new message `reorderableList.moved`: "{label} moved to position {position} of {count}". A move the host refused isn't announced.

`announceMoves={false}` turns that off for a host that announces in its own words, as pdf-sdk does ("Moved 1 page to position 3."). Removal isn't announced by the list: focus lands on another row, which is read out, and the host knows what was removed.

### The path that always works

The keys are an addition. **A host that passes `onMove` must also offer buttons that move the selected row,** as pdf-sdk's toolbar and image-sdk's panel do, with `aria-keyshortcuts` naming the keys. They're the path for touch, for switch access and for users who don't know the keys. The list doesn't render them itself, because where they go, and what they're called, is the editor's design. The README says so, and the stories show it.

### Tests

As pdf-sdk ADR 0008 requires of its listbox, on Chromium, Firefox and WebKit:

- **Every key in the table** does its action and has its default prevented, including the move keys at both ends.
- **The page doesn't scroll:** the test page is taller than the window. The tests don't show that a key can't navigate: a shortcut such as Back belongs to the browser's own interface, which automation doesn't have, so the page stays whatever it does ([ADR 0011](0011-timeline.md)). They show `defaultPrevented`, which is what stops the browser.
- **A key typed in a text field does nothing,** and nor does a key with another modifier.
- **Focus** after each move and removal, the stale-restore case above, and one Tab stop into and out of the list.
- **axe** on every story, and the end-to-end examples with a role locator next to it.

### Later, as additions

- **Several selected rows,** with Shift and Ctrl or ⌘ as in pdf-sdk's thumbnails, through a `selectionMode` prop. pdf-sdk can adopt the list then.
- **Dragging,** with pointer events, an insertion line, one `onMove` per drop and Escape to cancel. It adds no new callback, so hosts get it without changing code.
- **A horizontal list,** for thumbnails in a strip.

## Alternatives considered

- **A listbox with the controls beside it,** each option paired with a button outside the listbox: the control isn't part of its row for a screen reader, and it's a Tab stop of its own again.
- **A plain list with a roving Tab stop,** as `Toolbar` has: `list` isn't a widget role, so NVDA and JAWS keep the arrow keys in reading mode and the list's keys never arrive.
- **A tree:** it adds expanding and levels that a flat list doesn't have, and its items can't hold controls either.
- **A "grab" mode,** where Space picks a row up and the arrows carry it: rejected in pdf-sdk ADR 0008. Space already selects, and a mode is easy to get lost in.
- **The list reordering its own state:** it would hide a refused move, and editors keep order in a document model with undo, not in a component.
- **Rendering the move buttons inside each row:** two more cells in every row, mostly repeating each other, when one pair acting on the selection does the same.

## Consequences

- image-sdk's layers panel goes from two Tab stops a layer to one for the list, and the track lists get the same keys and focus rules as pdf-sdk's pages.
- **A grid is announced as a table by some screen readers,** with "row 2 of 5" rather than "2 of 5". That's the accepted cost of rows that hold controls.
- **The design was untried with a real screen reader when this was written.** The claim that a grid receives these keys came from the Authoring Practices and from pdf-sdk's record for a listbox, and the browser tests can't check it. It has been tried since: see "What real screen readers said".
- The React entry was at 14.43 kB of 15 kB. With the list it measures 15.9 kB, so its budget is 16 kB.
- A row's controls are limited to one control per cell. A text field in a row, for renaming in place, needs an editing mode (Enter or F2 to edit, Escape to leave) and its own record.

## What real screen readers said

Added on 2026-11-29, with the record's acceptance. The [Screen readers workflow](../../../../.github/workflows/screen-readers.yml) plays [the manual pass](../testing/manual-pass.md)'s list table in real browsers, pressing each key as a person would, and saves what's said. The maintainer asked that these runs replace the manual pass wherever they can, so the record is accepted on them.

**The evidence** is [run 46184282244](https://github.com/ie-huss-martinez/sdk-core/actions/runs/46184282244), on `main`, with NVDA 2026.3 in Chrome 158 and Firefox 160 on Windows Server 2025, and VoiceOver in Safari 27.2 on macOS 26.7. Its transcripts are the run's artifacts. VoiceOver's part was run again three times each in [run 46189894641](https://github.com/ie-huss-martinez/sdk-core/actions/runs/46189894641), once the runner could tell its silence from speech, and said the same each time.

| The design's claim | NVDA, as said in Chrome | VoiceOver, Safari |
|---|---|---|
| A grid gets the arrow keys without the reader being told to | Tab lands on the selected row, "Photo, row 2", and every key after it reaches the list, with NVDA's default settings | The same: "Photo, Layers, table 2 columns, 4 rows", then each row as it's reached |
| Selection follows focus, and is heard | "Shape, row 3, selected" | The row's name only: see below |
| → reaches a row's control, with its state | "Show Photo, pressed, column 2" | "Show Photo, pressed" |
| Space changes it, and the change is heard | "Show Photo, not pressed", then "pressed" | Nothing is said. The item reads "Show Photo, not pressed", then "pressed" |
| A move is announced, and focus stays on the row | "Shape moved to position 4 of 4", then "3 of 4" | The same words |
| After a delete, focus is on the row at its place | "Background, selected" | "Background" |
| The buttons name their keys | "Move up, button, Alt plus Arrow Up" | "Move up button. Shortcuts available: Alt+ArrowUp" |

NVDA in Firefox passes the same steps. It says "selected" more often, such as "Photo, selected, row 2, column 1" on the way in.

**What differs, and stays open:**

- **A row focused without selecting it isn't read as unselected** ([#208](https://github.com/ie-huss-martinez/sdk-core/issues/208)). NVDA in Chrome says "selected" for a selected row and nothing for another; in Firefox it says "selected" for that row too, which is wrong. VoiceOver says no row's selection at all, selected or not. The runs mark the step as a known failure, which fails them if it starts passing.
- **VoiceOver says nothing when a row's control is pressed.** That's VoiceOver's own way with a control that changes while it has focus, not this component's: the new state is on the item, where the runs now look for it (sdk-core ADR 0066).
- **A grid is read as a table,** as the Consequences expected: "row 2", "column 2", "table 2 columns, 4 rows".

**What the runs can't judge,** and [the manual pass](../testing/manual-pass.md) still asks of a person:

- **Whether the wording is clear.** The runs check that a name, a role, a state and an announcement are said, not that they make sense together or stay bearable on the tenth hearing.
- **The voice.** They read the screen reader's text, not its sound.
- **Scrolling at high zoom:** that Alt+↑ and Alt+↓ don't scroll a page zoomed to 400%. The runs' pages don't scroll.
