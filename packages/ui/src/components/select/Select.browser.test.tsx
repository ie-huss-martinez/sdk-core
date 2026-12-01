import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanUp, loadStyles, mount } from "../../test/dom.js";
import { Button } from "../button/Button.js";
import { Field } from "../field/Field.js";
import { TextField } from "../text-field/TextField.js";
import { Select, type SelectProps } from "./Select.js";

let root: Root | undefined;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await loadStyles();
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  cleanUp();
  vi.restoreAllMocks();
});

function render(element: React.ReactElement): HTMLElement {
  const container = mount("");
  act(() => {
    root = createRoot(container);
    root.render(element);
  });
  return container;
}

const select = (props: Partial<SelectProps> & { ref?: React.Ref<HTMLSelectElement> } = {}) => (
  <Select label="Page size" defaultValue="a4" {...props}>
    <option value="a4">A4</option>
    <option value="letter">Letter</option>
  </Select>
);
const controlOf = (container: HTMLElement) =>
  container.querySelector("select") as HTMLSelectElement;
const boxOf = (container: HTMLElement) => container.querySelector(".hm-select") as HTMLElement;
const indicatorOf = (container: HTMLElement) =>
  container.querySelector(".hm-select-indicator") as HTMLElement;
const style = (element: Element | null | undefined): CSSStyleDeclaration =>
  getComputedStyle(element as Element);

describe("Select", () => {
  it("looks like a text field: the same height, border, background and text", () => {
    const container = render(
      <>
        <TextField label="Name" />
        {select()}
      </>,
    );
    const text = style(container.querySelector(".hm-text-field"));
    const box = style(boxOf(container));
    for (const property of [
      "height",
      "backgroundColor",
      "borderTopColor",
      "borderTopWidth",
      "borderTopLeftRadius",
    ] as const) {
      expect(box[property], property).toBe(text[property]);
    }
    expect(style(controlOf(container)).fontSize).toBe(text.fontSize);
    expect(style(controlOf(container)).color).toBe(text.color);
    expect(style(controlOf(container)).appearance).toBe("none");
  });

  it("fills its box, border included, so a press anywhere in the field opens it", () => {
    const container = render(<div style={{ inlineSize: "16rem" }}>{select()}</div>);
    const box = boxOf(container).getBoundingClientRect();
    const control = controlOf(container).getBoundingClientRect();
    expect(control.width).toBeCloseTo(box.width, 0);
    expect(control.height).toBeCloseTo(box.height, 0);
    expect(control.top).toBeCloseTo(box.top, 0);
  });

  it("is as tall as a small button when it's small", () => {
    const container = render(
      <>
        <Button size="small">Sort</Button>
        {select({ size: "small" })}
      </>,
    );
    expect(style(boxOf(container)).height).toBe(
      style(container.querySelector(".hm-button")).height,
    );
  });

  it("keeps the target size, which is 44 px on coarse pointers", () => {
    const container = render(
      <div style={{ "--hm-target-size": "2.75rem" } as React.CSSProperties}>
        {select({ size: "small" })}
      </div>,
    );
    expect(boxOf(container).getBoundingClientRect().height).toBe(44);
    // The select is the target, so it's the one that must be 44 px tall.
    expect(controlOf(container).getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  it("puts the indicator over the end of the select, leaving its text room, and lets presses through", () => {
    const container = render(<div style={{ inlineSize: "16rem" }}>{select()}</div>);
    const control = controlOf(container).getBoundingClientRect();
    const indicator = indicatorOf(container).getBoundingClientRect();
    expect(indicator.right).toBeLessThan(control.right);
    expect(indicator.left).toBeGreaterThan(control.left + control.width / 2);
    expect(indicator.top).toBeGreaterThan(control.top);
    expect(indicator.bottom).toBeLessThan(control.bottom);
    expect(style(indicatorOf(container)).pointerEvents).toBe("none");
    expect(Number.parseFloat(style(controlOf(container)).paddingRight)).toBeGreaterThanOrEqual(
      control.right - indicator.left,
    );
  });

  it("mirrors in right-to-left text", () => {
    const container = render(<div dir="rtl">{select()}</div>);
    const control = controlOf(container).getBoundingClientRect();
    const indicator = indicatorOf(container).getBoundingClientRect();
    expect(indicator.left).toBeGreaterThan(control.left);
    expect(indicator.right).toBeLessThan(control.left + control.width / 2);
  });

  it("changes with the keyboard and reports the value, with the ref on the select", async () => {
    const ref = createRef<HTMLSelectElement>();
    const onValueChange = vi.fn();
    const onChange = vi.fn();
    const container = render(select({ ref, onValueChange, onChange }));
    expect(ref.current).toBe(controlOf(container));
    await userEvent.selectOptions(controlOf(container), "letter");
    expect(onValueChange).toHaveBeenCalledWith("letter");
    expect(onChange).toHaveBeenCalledOnce();
    expect(controlOf(container).value).toBe("letter");
  });

  it("draws the focus ring around the box from the keyboard", async () => {
    const container = render(select());
    expect(style(boxOf(container)).outlineStyle).toBe("none");
    await userEvent.tab();
    expect(document.activeElement).toBe(controlOf(container));
    expect(style(boxOf(container)).outlineStyle).toBe("solid");
    expect(style(controlOf(container)).outlineStyle).toBe("none");
  });

  it("shows a Field's error with its border, as a text field does", () => {
    const container = render(
      <Field label="Page size" error="Choose a size">
        <TextField />
      </Field>,
    );
    const invalid = style(container.querySelector(".hm-text-field")).borderTopColor;
    act(() => {
      root?.render(
        <Field label="Page size" error="Choose a size">
          {select({ label: undefined })}
        </Field>,
      );
    });
    expect(controlOf(container).getAttribute("aria-invalid")).toBe("true");
    expect(style(boxOf(container)).borderTopColor).toBe(invalid);
  });

  it("drops visual styles but keeps layout, the indicator and focus with unstyled", async () => {
    const container = render(select({ unstyled: true }));
    expect(style(boxOf(container)).borderTopStyle).toBe("none");
    // A grid item, so its inline-flex is laid out as flex.
    expect(style(indicatorOf(container)).display).toBe("flex");
    await userEvent.tab();
    expect(style(boxOf(container)).outlineStyle).toBe("solid");
  });
});
