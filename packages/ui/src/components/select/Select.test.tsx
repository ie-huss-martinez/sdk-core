import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Field } from "../field/Field.js";
import { Select } from "./Select.js";

afterEach(() => {
  vi.restoreAllMocks();
});

const options = (
  <>
    <option value="a4">A4</option>
    <optgroup label="US">
      <option value="letter">Letter</option>
    </optgroup>
  </>
);

describe("Select on the server", () => {
  it("renders a named native select in a box, with a decorative indicator after it", () => {
    const html = renderToString(
      <Select label="Page size" defaultValue="letter">
        {options}
      </Select>,
    );
    expect(html).toMatch(
      /^<div class="hm-select"><select [^>]*class="hm-select-control"[^>]*>.*<\/select><span class="hm-select-indicator" aria-hidden="true"><svg [^>]*data-hm-icon="chevron-down"/,
    );
    expect(html).toContain('aria-label="Page size"');
    expect(html).toContain('<optgroup label="US">');
    expect(html).toMatch(/<option value="letter" selected="">Letter<\/option>/);
  });

  it("has a small size, and no native size or multiple", () => {
    const html = renderToString(
      <Select label="Sort" size="small">
        {options}
      </Select>,
    );
    expect(html).toContain('<div class="hm-select hm-select--small">');
    expect(html).not.toMatch(/<select [^>]*size=/);
    expect(html).not.toContain("multiple");
  });

  it("puts className on the box and native props on the select, with classNames per part", () => {
    const html = renderToString(
      <Select
        label="Page size"
        className="app"
        classNames={{ root: "root", control: "control", indicator: "indicator" }}
        unstyled
        name="size"
        required
        disabled
        indicator={<svg data-testid="own" />}
      >
        {options}
      </Select>,
    );
    expect(html).toContain('<div class="hm-select root app" data-hm-unstyled="">');
    expect(html).toMatch(/<select [^>]*name="size"/);
    expect(html).toMatch(/<select [^>]*required=""/);
    expect(html).toMatch(/<select [^>]*disabled=""/);
    expect(html).toMatch(/<select [^>]*class="hm-select-control control"/);
    expect(html).toContain(
      '<span class="hm-select-indicator indicator" aria-hidden="true"><svg data-testid="own">',
    );
  });

  it("takes its name, description and error from a Field", () => {
    const html = renderToString(
      <Field label="Page size" description="For new documents" error="Choose a size">
        <Select>{options}</Select>
      </Field>,
    );
    const [, id] = /<label [^>]*for="([^"]+)"/.exec(html) ?? [];
    expect(id).toBeTruthy();
    expect(html).toMatch(new RegExp(`<select [^>]*id="${id}"`));
    expect(html).toMatch(/<select [^>]*aria-describedby="[^"]+ [^"]+"/);
    expect(html).toMatch(/<select [^>]*aria-invalid="true"/);
    expect(html).not.toContain("aria-label=");
  });

  it("warns in development without an accessible name", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    renderToString(<Select>{options}</Select>);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Select needs an accessible name/));
  });
});
