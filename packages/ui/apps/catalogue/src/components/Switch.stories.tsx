import { Switch } from "@hussmartinez/ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";

/**
 * A setting that's on or off: a native checkbox with `role="switch"`, so
 * screen readers say "on" and "off" (docs/adr/0018). Whether it applies at
 * once or on save is the page's decision. For consent, or one of several
 * choices, use `Checkbox`.
 */
const meta = {
  title: "Components/Switch",
  component: Switch,
  args: { label: "Snap to grid" },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

const column = { display: "grid", gap: "var(--hm-gap-normal)", maxInlineSize: "24rem" } as const;

/** Off and on. The thumb's place says the state, as well as the track's colour. */
export const States: Story = {
  render: () => (
    <div style={column}>
      <Switch label="Snap to grid" />
      <Switch label="Show rulers" defaultChecked />
    </div>
  ),
};

/** The description is read after the name, not as part of it. */
export const WithDescription: Story = {
  name: "With a description",
  render: () => (
    <div style={column}>
      <Switch
        label="Autosave"
        description="Saves your changes every minute while you edit."
        defaultChecked
      />
    </div>
  ),
};

export const Disabled: Story = {
  render: () => (
    <div style={column}>
      <Switch label="Snap to grid" disabled />
      <Switch label="Show rulers" defaultChecked disabled />
    </div>
  ),
};

/** Mirrored in right-to-left text: the thumb starts at the right. */
export const RightToLeft: Story = {
  name: "Right to left",
  render: () => (
    <div dir="rtl" lang="ar" style={column}>
      <Switch label="الحفظ التلقائي" />
      <Switch label="إظهار المساطر" defaultChecked />
    </div>
  ),
};

/** Visual styles dropped: the thumb's place, the focus ring and the target size remain. */
export const Unstyled: Story = {
  render: () => (
    <div style={column}>
      <Switch unstyled label="Snap to grid" />
      <Switch unstyled label="Show rulers" defaultChecked />
    </div>
  ),
};
