import { act, createRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanUp, loadStyles, mount } from "../../test/dom.js";
import { Switch, type SwitchProps } from "./Switch.js";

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

const toggle = (props: Partial<SwitchProps> & { ref?: React.Ref<HTMLInputElement> } = {}) => (
  <Switch label="Snap to grid" {...(props as object)} />
);
const inputOf = (container: HTMLElement) => container.querySelector("input") as HTMLInputElement;
const part = (container: HTMLElement, name: string) =>
  container.querySelector(`.hm-switch-${name}`) as HTMLElement;
const style = (element: Element | null | undefined): CSSStyleDeclaration =>
  getComputedStyle(element as Element);

/** Which side of its track the thumb is on, with the same gap to the edge either way. */
async function thumbSide(container: HTMLElement): Promise<"left" | "right"> {
  // After the thumb's move, which is animated unless motion is reduced.
  await Promise.all(document.getAnimations().map((animation) => animation.finished));
  const track = part(container, "track").getBoundingClientRect();
  const thumb = part(container, "thumb").getBoundingClientRect();
  const left = thumb.left - track.left;
  const right = track.right - thumb.right;
  expect(Math.min(left, right)).toBeGreaterThan(0);
  expect(Math.max(left, right)).toBeGreaterThan(thumb.width / 2);
  return left < right ? "left" : "right";
}

/** A switch whose owner holds the state, and can turn it off. */
function Controlled() {
  const [on, setOn] = useState(true);
  return (
    <>
      {toggle({ checked: on, onCheckedChange: () => undefined })}
      <button type="button" onClick={() => setOn(false)}>
        Off
      </button>
    </>
  );
}

describe("Switch", () => {
  it("is a switch named by its label, and turns on and off from the label, the track and Space", async () => {
    const onCheckedChange = vi.fn();
    const ref = createRef<HTMLInputElement>();
    const container = render(toggle({ onCheckedChange, ref }));
    expect(ref.current).toBe(inputOf(container));
    expect(inputOf(container).getAttribute("role")).toBe("switch");
    expect(inputOf(container).labels?.[0]?.textContent).toBe("Snap to grid");
    await userEvent.click(part(container, "label"));
    expect(inputOf(container).checked).toBe(true);
    await userEvent.click(part(container, "track"));
    expect(inputOf(container).checked).toBe(false);
    await userEvent.keyboard("[Space]");
    expect(inputOf(container).checked).toBe(true);
    expect(onCheckedChange.mock.calls).toEqual([[true], [false], [true]]);
  });

  it("follows checked when it's controlled", async () => {
    const container = render(<Controlled />);
    await userEvent.click(part(container, "track"));
    // The owner didn't follow, so it stays on.
    expect(inputOf(container).checked).toBe(true);
    await userEvent.click(container.querySelector("button") as HTMLElement);
    expect(inputOf(container).checked).toBe(false);
  });

  it("moves its thumb to the end when on, mirrored in right-to-left text", async () => {
    const container = render(toggle());
    expect(await thumbSide(container)).toBe("left");
    await userEvent.click(part(container, "track"));
    expect(await thumbSide(container)).toBe("right");
    act(() => root?.render(<div dir="rtl">{toggle({ defaultChecked: true })}</div>));
    expect(await thumbSide(container)).toBe("left");
  });

  it("colours its track when on", async () => {
    const container = render(toggle());
    const off = style(part(container, "track")).backgroundColor;
    await userEvent.click(part(container, "track"));
    expect(style(part(container, "track")).backgroundColor).not.toBe(off);
  });

  it("draws the focus ring around the track from the keyboard", async () => {
    const container = render(toggle());
    expect(style(part(container, "track")).outlineStyle).toBe("none");
    await userEvent.tab();
    expect(document.activeElement).toBe(inputOf(container));
    expect(style(part(container, "track")).outlineStyle).toBe("solid");
  });

  it("has a target of at least the target size, which is 44 px on coarse pointers", () => {
    const container = render(
      <div style={{ "--hm-target-size": "2.75rem" } as React.CSSProperties}>{toggle()}</div>,
    );
    expect(part(container, "control").getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  it("is described by its description, which isn't part of its name", () => {
    const container = render(toggle({ description: "Moves objects to the grid" }));
    const id = inputOf(container).getAttribute("aria-describedby") as string;
    expect(document.getElementById(id)?.textContent).toBe("Moves objects to the grid");
    expect(inputOf(container).labels?.[0]?.contains(document.getElementById(id))).toBe(false);
  });

  it("doesn't change while disabled", async () => {
    const container = render(toggle({ disabled: true }));
    await userEvent.click(part(container, "label"), { force: true });
    expect(inputOf(container).checked).toBe(false);
    expect(style(part(container, "control")).cursor).toBe("not-allowed");
  });

  it("keeps its thumb's place and its focus ring with unstyled", async () => {
    const container = render(toggle({ unstyled: true, defaultChecked: true }));
    expect(style(part(container, "track")).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    // The track's outline and the thumb are drawn in the text's colour.
    const color = style(part(container, "track")).color;
    expect(style(part(container, "track")).borderTopColor).toBe(color);
    expect(style(part(container, "thumb")).backgroundColor).toBe(color);
    expect(await thumbSide(container)).toBe("right");
    await userEvent.tab();
    expect(style(part(container, "track")).outlineStyle).toBe("solid");
  });
});
