import { act, createRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanUp, loadStyles, mount } from "../../test/dom.js";
import { Switch } from "../switch/Switch.js";
import { Checkbox, type CheckboxProps } from "./Checkbox.js";
import { CheckboxGroup } from "./CheckboxGroup.js";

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

const box = (props: Partial<CheckboxProps> & { ref?: React.Ref<HTMLInputElement> } = {}) => (
  <Checkbox label="Include notes" {...(props as object)} />
);
const inputOf = (container: HTMLElement, index = 0) =>
  container.querySelectorAll("input")[index] as HTMLInputElement;
const part = (container: HTMLElement, name: string, index = 0) =>
  container.querySelectorAll<HTMLElement>(`.hm-checkbox-${name}`)[index] as HTMLElement;
const style = (element: Element | null | undefined): CSSStyleDeclaration =>
  getComputedStyle(element as Element);
const shown = (container: HTMLElement, mark: "check" | "dash") =>
  style(part(container, mark)).visibility === "visible";

/** "Select all" over two items, as a host writes it. */
function SelectAll() {
  const [items, setItems] = useState([true, false]);
  const all = items.every(Boolean);
  const some = items.some(Boolean);
  return (
    <CheckboxGroup label="Pages">
      <Checkbox
        label="Select all"
        checked={all}
        indeterminate={some && !all}
        onCheckedChange={(checked) => setItems(items.map(() => checked))}
      />
      {items.map((checked, index) => (
        <Checkbox
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
          key={index}
          label={`Page ${index + 1}`}
          checked={checked}
          onCheckedChange={(next) => setItems(items.map((c, i) => (i === index ? next : c)))}
        />
      ))}
    </CheckboxGroup>
  );
}

/** An owner that renders at once, inside the change, and clears the mixed state. */
function Synchronous() {
  const [mixed, setMixed] = useState(true);
  return box({
    indeterminate: mixed,
    onCheckedChange: () => flushSync(() => setMixed(false)),
  });
}

describe("Checkbox", () => {
  it("is a checkbox named by its label, checked from the label, the box and Space", async () => {
    const onCheckedChange = vi.fn();
    const ref = createRef<HTMLInputElement>();
    const container = render(box({ onCheckedChange, ref }));
    expect(ref.current).toBe(inputOf(container));
    expect(inputOf(container).labels?.[0]?.textContent).toBe("Include notes");
    expect(shown(container, "check")).toBe(false);
    await userEvent.click(part(container, "label"));
    expect(inputOf(container).checked).toBe(true);
    expect(shown(container, "check")).toBe(true);
    await userEvent.click(part(container, "box"));
    expect(inputOf(container).checked).toBe(false);
    await userEvent.keyboard("[Space]");
    expect(onCheckedChange.mock.calls).toEqual([[true], [false], [true]]);
  });

  it("sets the mixed state on the input, and shows a dash, not a tick", () => {
    const container = render(box({ indeterminate: true, defaultChecked: true }));
    expect(inputOf(container).indeterminate).toBe(true);
    expect(inputOf(container).matches(":indeterminate")).toBe(true);
    expect(shown(container, "dash")).toBe(true);
    expect(shown(container, "check")).toBe(false);
    act(() => root?.render(box({ indeterminate: false, defaultChecked: true })));
    expect(inputOf(container).indeterminate).toBe(false);
    expect(shown(container, "check")).toBe(true);
  });

  it("stays mixed after a press until its owner says otherwise", async () => {
    const onCheckedChange = vi.fn();
    const container = render(box({ indeterminate: true, onCheckedChange }));
    await userEvent.click(part(container, "box"));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(inputOf(container).indeterminate).toBe(true);
  });

  it("lets an owner that renders at once, inside the change, clear the mixed state", async () => {
    const container = render(<Synchronous />);
    expect(inputOf(container).indeterminate).toBe(true);
    await userEvent.click(part(container, "box"));
    expect(inputOf(container).indeterminate).toBe(false);
  });

  it("works a Select all: mixed over some, checked over all, and clearing all", async () => {
    const container = render(<SelectAll />);
    const all = () => inputOf(container, 0);
    expect(all().indeterminate).toBe(true);
    await userEvent.click(part(container, "box", 0));
    expect(all().indeterminate).toBe(false);
    expect(all().checked).toBe(true);
    expect(inputOf(container, 2).checked).toBe(true);
    await userEvent.click(part(container, "box", 0));
    expect(all().checked).toBe(false);
    expect([inputOf(container, 1).checked, inputOf(container, 2).checked]).toEqual([false, false]);
    await userEvent.click(part(container, "box", 2));
    expect(all().indeterminate).toBe(true);
  });

  it("hydrates without a warning, and is mixed once it runs", () => {
    const page = box({ indeterminate: true });
    const container = mount(renderToString(page));
    expect(inputOf(container).indeterminate).toBe(false);
    const consoleError = vi.spyOn(console, "error");
    act(() => {
      root = hydrateRoot(container, page);
    });
    expect(consoleError).not.toHaveBeenCalled();
    expect(inputOf(container).indeterminate).toBe(true);
  });

  it("draws the focus ring around the box from the keyboard", async () => {
    const container = render(box());
    expect(style(part(container, "box")).outlineStyle).toBe("none");
    await userEvent.tab();
    expect(document.activeElement).toBe(inputOf(container));
    expect(style(part(container, "box")).outlineStyle).toBe("solid");
  });

  it("has a target of at least the target size, which is 44 px on coarse pointers", () => {
    const container = render(
      <div style={{ "--hm-target-size": "2.75rem" } as React.CSSProperties}>{box()}</div>,
    );
    expect(part(container, "control").getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  it("caps its corners so it never reads as a radio button", () => {
    const container = render(
      <div style={{ "--hm-checkbox-radius": "999px" } as React.CSSProperties}>{box()}</div>,
    );
    const size = part(container, "box").getBoundingClientRect().width;
    expect(
      Number.parseFloat(style(part(container, "box")).borderTopLeftRadius),
    ).toBeLessThanOrEqual(size / 4);
  });

  it("shares the switch's structure: the same label height and description indent rules", () => {
    const container = render(
      <>
        {box({ description: "A" })}
        <Switch label="Include notes" description="A" />
      </>,
    );
    const switchControl = container.querySelector(".hm-switch-control") as HTMLElement;
    expect(part(container, "control").getBoundingClientRect().height).toBe(
      switchControl.getBoundingClientRect().height,
    );
    expect(style(part(container, "input")).opacity).toBe("0");
    expect(style(container.querySelector(".hm-switch-input")).opacity).toBe("0");
  });

  it("keeps its mark and its focus ring with unstyled", async () => {
    const container = render(box({ unstyled: true, defaultChecked: true }));
    // Its outline is drawn in the text's colour, so it stays visible.
    expect(style(part(container, "box")).borderTopStyle).toBe("solid");
    expect(style(part(container, "box")).borderTopColor).toBe(style(part(container, "box")).color);
    expect(shown(container, "check")).toBe(true);
    await userEvent.tab();
    expect(style(part(container, "box")).outlineStyle).toBe("solid");
  });
});

describe("CheckboxGroup", () => {
  it("disables every checkbox inside when it's disabled", async () => {
    const container = render(
      <CheckboxGroup label="Notify me by" disabled>
        {box()}
      </CheckboxGroup>,
    );
    expect(inputOf(container).matches(":disabled")).toBe(true);
    await userEvent.click(part(container, "label"), { force: true });
    expect(inputOf(container).checked).toBe(false);
  });

  it("lays the legend out above the checkboxes, with the group's gap and no fieldset border", () => {
    const container = render(
      <CheckboxGroup label="Notify me by" description="Choose any" error="Choose one">
        {box()}
      </CheckboxGroup>,
    );
    const group = container.querySelector("fieldset") as HTMLElement;
    const legend = part(container, "group-legend").getBoundingClientRect();
    const description = part(container, "group-description").getBoundingClientRect();
    expect(style(group).borderTopStyle).toBe("none");
    expect(legend.top).toBeGreaterThanOrEqual(group.getBoundingClientRect().top);
    expect(description.top - legend.bottom).toBeCloseTo(Number.parseFloat(style(group).rowGap), 0);
    expect(part(container, "group-error").getBoundingClientRect().top).toBeGreaterThan(
      part(container, "control").getBoundingClientRect().bottom,
    );
  });

  it("keeps the error's border on a checkbox that's checked or mixed", () => {
    const container = render(
      <CheckboxGroup label="Notify me by" error="Choose one">
        {box({ defaultChecked: true })}
        {box({ indeterminate: true })}
      </CheckboxGroup>,
    );
    const danger = style(part(container, "group-error")).color;
    expect(style(part(container, "box", 0)).borderTopColor).toBe(danger);
    expect(style(part(container, "box", 1)).borderTopColor).toBe(danger);
    expect(style(part(container, "box", 0)).backgroundColor).not.toBe(
      style(part(container, "box", 0)).borderTopColor,
    );
  });

  it("marks its checkboxes invalid with its error, and shows it on their boxes", () => {
    const container = render(
      <CheckboxGroup label="Notify me by" error="Choose one">
        {box()}
      </CheckboxGroup>,
    );
    expect(inputOf(container).getAttribute("aria-invalid")).toBe("true");
    const danger = style(part(container, "group-error")).color;
    expect(style(part(container, "box")).borderTopColor).toBe(danger);
  });
});
