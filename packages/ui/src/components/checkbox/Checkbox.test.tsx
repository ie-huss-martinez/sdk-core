import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Checkbox } from "./Checkbox.js";
import { CheckboxGroup } from "./CheckboxGroup.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Checkbox on the server", () => {
  it("renders a native checkbox in a label with its text, and a tick and a dash to show", () => {
    const html = renderToString(<Checkbox label="I agree" name="agree" required />);
    expect(html).toMatch(
      /^<div class="hm-checkbox"><label class="hm-checkbox-control"><span class="hm-checkbox-box"><input [^>]*\/><span class="hm-checkbox-indicator" aria-hidden="true"><svg [^>]*hm-checkbox-check[^>]*>.*<\/svg><svg [^>]*hm-checkbox-dash[^>]*>.*<\/svg><\/span><\/span><span class="hm-checkbox-label">I agree<\/span><\/label><\/div>$/,
    );
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('name="agree"');
    expect(html).toContain('required=""');
    expect(html).not.toContain("role=");
  });

  it("renders no mixed state, which has no attribute", () => {
    const html = renderToString(<Checkbox label="Select all" indeterminate />);
    expect(html).not.toContain("indeterminate");
    expect(html).not.toContain("aria-checked");
  });

  it("puts the description outside the label, and points at it from the input", () => {
    const html = renderToString(<Checkbox label="Notes" description="Adds a page per note" />);
    const [, id] = /<input [^>]*aria-describedby="([^"]+)"/.exec(html) ?? [];
    expect(id).toBeTruthy();
    expect(html).toContain(
      `</label><div id="${id}" class="hm-checkbox-description">Adds a page per note</div></div>`,
    );
  });

  it("takes classNames per part", () => {
    const html = renderToString(
      <Checkbox
        className="app"
        unstyled
        description="d"
        classNames={{
          root: "r",
          control: "c",
          input: "i",
          box: "b",
          indicator: "n",
          label: "l",
          description: "d",
        }}
      >
        Notes
      </Checkbox>,
    );
    expect(html).toContain('<div class="hm-checkbox r app" data-hm-unstyled="">');
    for (const part of [
      "hm-checkbox-control c",
      "hm-checkbox-input i",
      "hm-checkbox-box b",
      "hm-checkbox-indicator n",
      "hm-checkbox-label l",
      "hm-checkbox-description d",
    ]) {
      expect(html).toContain(`class="${part}"`);
    }
  });

  it("warns in development without a label", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    renderToString(<Checkbox>{null}</Checkbox>);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Checkbox needs a label/));
  });
});

describe("CheckboxGroup on the server", () => {
  it("is a fieldset named by its legend, described by its description and its error", () => {
    const html = renderToString(
      <CheckboxGroup label="Notify me by" description="Choose any" error="Choose at least one">
        <Checkbox label="Email" />
        <Checkbox label="Push" aria-invalid={false} />
      </CheckboxGroup>,
    );
    const [, described] = /<fieldset [^>]*aria-describedby="([^"]+)"/.exec(html) ?? [];
    const [descriptionId, errorId] = (described ?? "").split(" ");
    expect(html).toMatch(/^<fieldset class="hm-checkbox-group"/);
    expect(html).toMatch(/<fieldset [^>]*aria-invalid="true"/);
    expect(html).toContain('<legend class="hm-checkbox-group-legend">Notify me by</legend>');
    expect(html).toContain(
      `<div id="${descriptionId}" class="hm-checkbox-group-description">Choose any</div>`,
    );
    expect(html).toContain(
      `<div id="${errorId}" class="hm-checkbox-group-error">Choose at least one</div></fieldset>`,
    );
    // The error marks each checkbox invalid, unless it says otherwise.
    const inputs = html.match(/<input [^>]*>/g) ?? [];
    expect(inputs[0]).toContain('aria-invalid="true"');
    expect(inputs[1]).toContain('aria-invalid="false"');
  });

  it("isn't described or invalid without a description or an error", () => {
    const html = renderToString(
      <CheckboxGroup label="Notify me by" disabled>
        <Checkbox label="Email" />
      </CheckboxGroup>,
    );
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain("aria-invalid");
    expect(html).toMatch(/<fieldset [^>]*disabled=""/);
  });
});
