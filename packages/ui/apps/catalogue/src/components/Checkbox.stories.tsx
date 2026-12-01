import { Checkbox, CheckboxGroup } from "@hussmartinez/ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

/**
 * A native checkbox with its label, for consent or one of several choices
 * (docs/adr/0018). `indeterminate` shows a mixed state. A `CheckboxGroup`
 * names a set of them with a legend, and its description and error are read
 * with that name.
 */
const meta = {
  title: "Components/Checkbox",
  component: Checkbox,
  args: { label: "Include notes" },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

const column = { display: "grid", gap: "var(--hm-gap-loose)", maxInlineSize: "24rem" } as const;

/** Unchecked, checked and mixed. A mixed checkbox shows a dash. */
export const States: Story = {
  render: () => (
    <div style={{ display: "grid", maxInlineSize: "24rem" }}>
      <Checkbox label="Include notes" />
      <Checkbox label="Include comments" defaultChecked />
      <Checkbox label="Include pages" indeterminate />
    </div>
  ),
};

/** For consent: the description is read after the name, not as part of it. */
export const WithDescription: Story = {
  name: "With a description",
  render: () => (
    <div style={column}>
      <Checkbox
        label="I agree to the terms of service"
        description="You can withdraw your consent at any time in Settings."
        required
      />
    </div>
  ),
};

/** "Select all" over a partial selection is mixed, and the page decides what pressing it does. */
export const SelectAll: Story = {
  name: "Select all",
  render: function SelectAll() {
    const pages = ["Cover", "Contents", "Chapter 1"];
    const [selected, setSelected] = useState<readonly string[]>(["Cover"]);
    const all = selected.length === pages.length;
    return (
      <div style={column}>
        <CheckboxGroup label="Pages to export">
          <Checkbox
            label="Select all"
            checked={all}
            indeterminate={selected.length > 0 && !all}
            onCheckedChange={(checked) => setSelected(checked ? pages : [])}
          />
          {pages.map((page) => (
            <Checkbox
              key={page}
              label={page}
              checked={selected.includes(page)}
              onCheckedChange={(checked) =>
                setSelected(
                  checked ? [...selected, page] : selected.filter((other) => other !== page),
                )
              }
            />
          ))}
        </CheckboxGroup>
      </div>
    );
  },
};

/**
 * A group with a description and an error, both read with its legend when
 * focus enters it. The error marks the group and its checkboxes invalid.
 */
export const GroupWithError: Story = {
  name: "Group with an error",
  render: function GroupWithError() {
    const [channels, setChannels] = useState<readonly string[]>([]);
    const toggle = (channel: string) => (checked: boolean) =>
      setChannels(checked ? [...channels, channel] : channels.filter((other) => other !== channel));
    return (
      <div style={column}>
        <CheckboxGroup
          label="Notify me by"
          description="We only send what you ask for."
          error={channels.length === 0 ? "Choose at least one channel." : undefined}
        >
          <Checkbox
            label="Email"
            checked={channels.includes("email")}
            onCheckedChange={toggle("email")}
          />
          <Checkbox
            label="Push"
            checked={channels.includes("push")}
            onCheckedChange={toggle("push")}
          />
        </CheckboxGroup>
      </div>
    );
  },
};

/** A disabled group disables every checkbox inside. */
export const Disabled: Story = {
  render: () => (
    <div style={column}>
      <CheckboxGroup label="Notify me by" description="Managed by your organisation." disabled>
        <Checkbox label="Email" defaultChecked />
        <Checkbox label="Push" />
      </CheckboxGroup>
    </div>
  ),
};

/** Visual styles dropped: the marks, the focus ring and the target size remain. */
export const Unstyled: Story = {
  render: () => (
    <div style={column}>
      <CheckboxGroup unstyled label="Notify me by" description="We only send what you ask for.">
        <Checkbox unstyled label="Email" defaultChecked />
        <Checkbox unstyled label="Push" />
        <Checkbox unstyled label="Text message" indeterminate />
      </CheckboxGroup>
    </div>
  ),
};
