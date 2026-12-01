import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Switch } from "./Switch.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Switch on the server", () => {
  it("renders a native checkbox with the switch role, inside a label with its text", () => {
    const html = renderToString(<Switch label="Snap to grid" defaultChecked name="snap" />);
    expect(html).toMatch(
      /^<div class="hm-switch"><label class="hm-switch-control"><span class="hm-switch-track"><input [^>]*\/><span class="hm-switch-thumb" aria-hidden="true"><\/span><\/span><span class="hm-switch-label">Snap to grid<\/span><\/label><\/div>$/,
    );
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('checked=""');
    expect(html).toContain('name="snap"');
    expect(html).not.toContain("aria-checked");
    expect(html).not.toContain("aria-describedby");
  });

  it("takes its label from children too", () => {
    expect(renderToString(<Switch>Wi-Fi</Switch>)).toContain(
      '<span class="hm-switch-label">Wi-Fi</span>',
    );
  });

  it("puts the description outside the label, and points at it from the input", () => {
    const html = renderToString(<Switch label="Autosave" description="Saves every minute" />);
    const [, id] = /<input [^>]*aria-describedby="([^"]+)"/.exec(html) ?? [];
    expect(id).toBeTruthy();
    expect(html).toContain(
      `</label><div id="${id}" class="hm-switch-description">Saves every minute</div></div>`,
    );
  });

  it("keeps a described-by the host passes, after its own", () => {
    const html = renderToString(
      <Switch label="Autosave" description="Every minute" aria-describedby="host" />,
    );
    expect(html).toMatch(/aria-describedby="[^"]+-description host"/);
  });

  it("needs no client JavaScript, and takes classNames per part", () => {
    const element = (
      <Switch
        label="Autosave"
        description="Every minute"
        className="app"
        unstyled
        classNames={{
          root: "r",
          control: "c",
          input: "i",
          track: "t",
          thumb: "th",
          label: "l",
          description: "d",
        }}
      />
    );
    const html = renderToString(element);
    expect(renderToStaticMarkup(element)).toBe(html);
    expect(html).toContain('<div class="hm-switch r app" data-hm-unstyled="">');
    for (const part of [
      "hm-switch-control c",
      "hm-switch-input i",
      "hm-switch-track t",
      "hm-switch-thumb th",
      "hm-switch-label l",
      "hm-switch-description d",
    ]) {
      expect(html).toContain(`class="${part}"`);
    }
  });

  it("warns in development without a label", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    renderToString(<Switch label="" />);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Switch needs a label/));
  });
});
