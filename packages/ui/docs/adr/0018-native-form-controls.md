# 0018. Native form controls: a select, a switch, a checkbox and a checkbox group

- **Status:** Accepted
- **Date:** 2026-12-01
- **Builds on:** [ADR 0003](0003-component-contract.md), the component contract, and [ADR 0017](0017-search-field-and-filter-chips.md), whose search field reads the text field's tokens

## Context

`ui` has text fields, a number field, a slider, a segmented control and toggle buttons, but no select, no checkbox and no switch. Hosts write their own: the Field story wraps a bare `<select>` through function children, the editor frame's settings use ad hoc toggles, and an application's settings page needs all three. Each hand-written copy looks different, and each has to get the same things right:

- **The name.** A checkbox or a switch is named by its label; text beside it that isn't its label is read as nothing.
- **What a screen reader says.** A setting that's on or off and a box someone ticks are different controls: "on, off" against "checked, not checked".
- **The mixed state.** "Select all" over a partial selection is neither checked nor unchecked. HTML has no attribute for it: it's only the `indeterminate` DOM property.
- **A group's error.** "Choose at least one" belongs to the group, not to one checkbox, and must be heard when focus enters the group.
- **Touch.** Every control keeps 44 px targets on coarse pointers, as the rest of the kit does ([ADR 0001](0001-design-tokens-and-theme-scoping.md)).

## Decision

### Native controls, styled

- **Each component is the browser's own control,** with ui's look around it: a `<select>` with its `<option>`s, and an `<input type="checkbox">` for both the checkbox and the switch. Keys, focus, form submission, `required`, autofill, reset and the accessibility tree are the browser's. ui adds the styling, the label and description wiring, and nothing else.
- **`Select` takes `<option>` and `<optgroup>` children,** not an array of options. Its list is the platform's: a native picker on phones, type-to-select, and the browser's own keyboard. `multiple` and the native `size` aren't props, because a select here is a drop-down of one choice; `size` is `medium` or `small`, as `Button`'s, for toolbars and filters. The select has `appearance: none`, and a chevron from ui's icon set sits over its end, in the same grid cell, and lets presses through; `indicator` replaces it. It looks like a text field, with the text field's tokens, as `SearchField` does, and three of its own. As in `SearchField`, the border, background and focus ring are drawn by a box around the select, which the select fills: Chromium's anti-aliasing of a `<select>`'s own rounded corners differs from one run to the next, which the visual tests can't allow. In a `Field` it takes the label, description and error; on its own it takes `label`, its `aria-label`.
- **`Checkbox` and `Switch` put the native input, invisible, over what shows its state:** a box with a tick or a dash, and a track with a thumb. The input is the size of that box or track, so pressing it presses the input, and the whole `<label>` around it, with the label text, is the target, at least 24 px, and 44 px on coarse pointers. The focus ring is drawn around the box or the track when the input has focus. Their structure, target and focus rules are one set of CSS; their looks are their own. With `unstyled`, the box, the track and the thumb keep an outline or fill in `currentColor`, and the tick, the dash and the thumb's place still show the state, so the control stays visible and usable until the host styles it.
- **The label is required,** as `label` or as children, by the props' type and by a development warning. It's inside the `<label>`, so it's the name. The optional `description` is outside it, and the input's `aria-describedby` points at it, so it's read after the name instead of inside it.
- **Refs go to the native control** (the `<select>` or the `<input>`), so a host can focus it, read it or set its validity, and native props go there too. `className` goes on the element around it, as `SearchField`'s does.

### A switch is a setting, a checkbox is a choice

- **`Switch` is `<input type="checkbox" role="switch">`.** Screen readers say "switch" and "on" or "off". It's for a setting that takes effect, such as "Snap to grid". Whether it applies at once or when a form is saved is the host's decision, and its page should say which; the switch only holds the state.
- **`Checkbox` is a plain checkbox,** which says "checked" or "not checked". It's for consent, such as "I agree", and for choices among several in a `CheckboxGroup`. The docs point to each from the other.
- **A switch has no mixed state.** A setting that's partly on is two settings.

### The mixed state

- **`indeterminate` is a prop the host controls.** HTML has no attribute for it, so the component sets the input's `indeterminate` property in an effect after every render, never during one ([sdk-core ADR 0063](../../../../docs/adr/0063-a-lint-for-what-react-components-do-while-rendering.md)). A press clears the property in the browser; the component sets it back before calling `onChange` and `onCheckedChange`, so the checkbox stays mixed until the host's next render says otherwise. A host that renders inside those callbacks, such as with `flushSync`, has the last word. The host decides, in `onCheckedChange`, what "Select all" does.
- **It's announced as the browser announces it,** "mixed" or "partially checked", because it's the native property, not an ARIA attribute. `aria-checked="mixed"` on a native checkbox is what ARIA in HTML says not to do.
- **The dash wins over the tick:** a mixed checkbox that's also checked shows a dash.
- **Before hydration, there's no mixed state,** since there's no attribute to render. A server-rendered "Select all" shows its checked state until the component runs. The README says so.

### The group's described-by wiring

- **`CheckboxGroup` is a `<fieldset>` whose `<legend>` is the group's name.** Its `description` and `error` are elements after the legend, and the fieldset's own `aria-describedby` points at them. Screen readers read a group's description with its name when focus enters it, so "Notifications, Choose at least one, Choose a channel" is heard once, at the group, not repeated on every checkbox.
- **An error marks the group invalid:** `aria-invalid="true"` on the fieldset, and on each checkbox inside, through context, unless a checkbox sets its own. Screen readers that don't read invalid groups still hear it on the checkbox, and each box takes the error's border.
- **`disabled` is the fieldset's own,** which disables every checkbox inside without a prop on each.
- **The legend stays the fieldset's own,** with a margin of the group's gap after it, and no border is drawn round the group. Floating it into the group's grid instead lays it out differently in WebKit.

### Text, React and size

- **No text of ui's own.** The label, description and error are the host's; the indicators are decorative. `uiMessages` doesn't change.
- **The contract as usual:** `/* @__PURE__ */` on each `forwardRef` and the group's context, ids from `useId`, nothing read from the browser while rendering, and no React 19-only API.
- **Each component has an import budget of its own** ([ADR 0012](0012-size-budgets-per-import.md)), though each is under 2 kB, so a change that pulls something into a simple control shows.

## Alternatives considered

- **A custom listbox for `Select`,** with a popover in the top layer ([ADR 0006](0006-overlays-in-the-top-layer.md)): any markup in options, and the same look in every browser. It's the combobox pattern, the hardest ARIA pattern to get right across screen readers, and on phones it replaces the platform's picker with something worse. A searchable or rich picker can be its own component later; a select isn't that.
- **`options` as an array on `Select`:** typed values and less markup. It hides `<optgroup>`, `disabled` options and anything else HTML already has, and `SegmentedControl` already covers a few choices shown side by side.
- **`<button role="switch">` and `<div role="checkbox">`:** full control of the look. They need their own keys, form value, reset and `required`, none of which a native input needs, and a `div` checkbox doesn't submit.
- **`appearance: none` on the input itself, drawn with pseudo-elements:** fewer elements. Firefox and Safari differ on pseudo-elements of inputs, and the thumb and the mark need to be parts a host can style through `classNames`.
- **The description inside the `<label>`:** simpler markup, and the description becomes part of the name, read every time the control is.
- **`aria-checked="mixed"` for the mixed state:** an attribute, so it would render on the server. On a native checkbox it conflicts with the checked state the browser reports, and ARIA in HTML forbids it.
- **The group's error only on each checkbox,** or only on the fieldset: on each alone, it's repeated as focus moves through the group and isn't heard with the group's name; on the fieldset alone, screen readers that ignore a group's `aria-invalid` never say the choice is wrong. The description goes on the fieldset, and the invalid state on both.
- **A `Switch` and a `Checkbox` as one component with a `variant`:** they share CSS and props, but not their roles, what's announced, or the mixed state, and a host would pick one by its look rather than its meaning.
- **Field around a checkbox:** `Field` names one labelable control with an outside label, and a checkbox's label is beside it. `CheckboxGroup` is the field for a set of them.

## Consequences

- Hosts get a select, a switch, a checkbox and a group whose names, states and errors are decided and tested once: unit tests of the server markup, browser tests on three engines, the catalogue's stories with axe in three themes and two densities, and a virtual screen-reader test of what's heard.
- **Four components, their props' types and 21 component tokens,** `--hm-select-*`, `--hm-checkbox-*` and `--hm-switch-*`. Each costs an application about 1 kB or less: `Select` 0.93 kB, `Switch` 0.60 kB, `Checkbox` 1.05 kB, and a `CheckboxGroup` of `Checkbox`es 1.23 kB, minified and compressed. The floors don't move; the stylesheet grows by 1.49 kB. The select and the group also read the text field's and the field's tokens, so restyling fields restyles them.
- **Each select is the platform's,** so its open list looks different in each browser, and can't be themed beyond what the browser takes from the select's colours and `color-scheme`.
- **`:has()` draws the focus ring and the checked look** of the box and the track. It's in every supported browser ([sdk-core ADR 0013](../../../../docs/adr/0013-browser-and-react-support.md)).
- **A mixed checkbox needs the component to run,** as above.
- **What's heard is checked in two ways.** The virtual screen reader ([sdk-core ADR 0065](../../../../docs/adr/0065-screen-reader-tests-with-a-virtual-screen-reader.md)) hears the names, roles, descriptions, the invalid state and the group's name with its description and error. It reads a native checkbox's state from its `checked` attribute, the state it started in, and the mixed state only from an `indeterminate` attribute, which HTML doesn't have; it also says "checked" for a switch where NVDA and VoiceOver say "on". So the tests check the browser's own accessibility tree beside it, as Playwright reads it, for the state after a press and for the mixed state, and the manual pass remains the check of real screen readers.
- **Follow-up, if asked for:** a radio group as native radios in the same fieldset, and a searchable picker as its own component.
