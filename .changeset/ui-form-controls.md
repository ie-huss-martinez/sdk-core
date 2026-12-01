---
"@hussmartinez/ui": patch
---

Add `Select`, `Switch`, `Checkbox` and `CheckboxGroup` to `@hussmartinez/ui/react` (ui ADR 0018): the browser's own form controls, styled like the family's fields.

- **`Select`:** a native `<select>` with `<option>` and `<optgroup>` children. `label` names it, or a `Field` around it gives it a label, description and error. `size="small"` is a small button's height, for toolbars and filters. `onValueChange(value)` is called with `onChange`; `indicator` replaces the chevron. Native props and the ref go to the `<select>`, `className` to the element around it.
- **`Switch`:** an `<input type="checkbox" role="switch">` with its `label` (or children) and an optional `description`, for a setting that's on or off. `onCheckedChange(checked)` is called with `onChange`.
- **`Checkbox`:** a native checkbox with the same label and description, for consent or one of several choices. `indeterminate` shows it mixed, such as a "Select all" over a partial selection, and is yours to control.
- **`CheckboxGroup`:** a `<fieldset>` with a `<legend>` from `label`, and an optional `description` and `error` that are read with the group's name. An error marks the group and its checkboxes invalid.
- **New tokens:** `--hm-select-*`, `--hm-checkbox-*` and `--hm-switch-*`. `uiMessages` doesn't change.
