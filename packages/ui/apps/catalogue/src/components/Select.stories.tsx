import { Button, Field, MoveDownIcon, Select } from "@hussmartinez/ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

/**
 * A drop-down of one choice: the browser's own `<select>`, styled like the
 * other fields, with `<option>` children (docs/adr/0018). The list that
 * opens is the platform's.
 */
const meta = {
  title: "Components/Select",
  component: Select,
  args: { label: "Page size", children: null },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

const column = { display: "grid", gap: "var(--hm-gap-loose)", maxInlineSize: "20rem" } as const;
const row = { display: "flex", alignItems: "center", gap: "var(--hm-gap-normal)" } as const;

const sizes = (
  <>
    <option value="a4">A4</option>
    <option value="a5">A5</option>
    <optgroup label="North America">
      <option value="letter">Letter</option>
      <option value="legal">Legal</option>
    </optgroup>
  </>
);

/** In a `Field`, the visible label names it and the description describes it. */
export const InAField: Story = {
  name: "In a field",
  render: () => (
    <div style={column}>
      <Field label="Page size" description="For new documents.">
        <Select defaultValue="a4">{sizes}</Select>
      </Field>
    </div>
  ),
};

/** The error is read after the description, and the select takes the error's border. */
export const WithError: Story = {
  name: "With an error",
  render: function WithError() {
    const [size, setSize] = useState("");
    return (
      <div style={column}>
        <Field label="Page size" error={size === "" ? "Choose a page size." : undefined}>
          <Select value={size} onValueChange={setSize} required>
            <option value="" disabled>
              Choose…
            </option>
            {sizes}
          </Select>
        </Field>
      </div>
    );
  },
};

/**
 * Small, as tall as a small button, for toolbars and filters. On its own,
 * `label` names it. On touch screens it keeps 44 px targets.
 */
export const Small: Story = {
  render: () => (
    <div style={row}>
      <Select label="Sort by" size="small" defaultValue="newest">
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="name">Name</option>
      </Select>
      <Button size="small" variant="secondary">
        Apply
      </Button>
    </div>
  ),
};

/** `indicator` replaces the chevron with any icon that draws with `currentColor`. */
export const CustomIndicator: Story = {
  name: "Custom indicator",
  render: () => (
    <div style={column}>
      <Select label="Sort by" defaultValue="name" indicator={<MoveDownIcon />}>
        <option value="name">Name</option>
        <option value="date">Date</option>
      </Select>
    </div>
  ),
};

export const Disabled: Story = {
  render: () => (
    <div style={column}>
      <Field label="Page size" description="Set by your organisation.">
        <Select defaultValue="letter" disabled>
          {sizes}
        </Select>
      </Field>
    </div>
  ),
};

/** Visual styles dropped: the layout, the indicator, the focus ring and the target size remain. */
export const Unstyled: Story = {
  render: () => (
    <div style={column}>
      <Select unstyled label="Page size" defaultValue="a4">
        {sizes}
      </Select>
    </div>
  ),
};
