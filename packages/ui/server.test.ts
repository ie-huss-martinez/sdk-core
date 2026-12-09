import { mkdir, rm } from "node:fs/promises";
import { type ComponentType, createElement } from "react";
import { renderToString } from "react-dom/server";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Server safety of the built package (ADR 0007): importing either entry, and
 * rendering every component on the server, must not touch the browser. The
 * browser's globals are replaced by getters that throw, so any access fails
 * the test, rather than quietly reading undefined.
 */
const BROWSER_GLOBALS = [
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "HTMLElement",
  "customElements",
  "matchMedia",
  "requestAnimationFrame",
  "getComputedStyle",
  "ResizeObserver",
  "MutationObserver",
  "CSS",
] as const;

// Inside the package, so the built files resolve react from its dependencies.
const directory = new URL("temp/server-check/", import.meta.url);
const touched: string[] = [];
const saved = new Map<string, PropertyDescriptor | undefined>();

function trapBrowserGlobals(): void {
  for (const name of BROWSER_GLOBALS) {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get() {
        touched.push(name);
        throw new Error(`${name} was read on the server`);
      },
    });
  }
}

function restoreBrowserGlobals(): void {
  for (const [name, descriptor] of saved) {
    if (descriptor) {
      Object.defineProperty(globalThis, name, descriptor);
    } else {
      delete (globalThis as Record<string, unknown>)[name];
    }
  }
}

let ui: Record<string, unknown>;
let react: Record<string, unknown>;

beforeAll(async () => {
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  await build({
    configFile: new URL("vite.config.ts", import.meta.url).pathname,
    logLevel: "silent",
    build: { outDir: directory.pathname, emptyOutDir: true },
  });
  trapBrowserGlobals();
  ui = await import(new URL("index.js", directory).href);
  react = await import(new URL("react.js", directory).href);
});

afterAll(async () => {
  restoreBrowserGlobals();
  await rm(directory, { recursive: true, force: true });
});

const noop = (): void => undefined;
const icon = createElement("svg");

describe("the built package on a server", () => {
  it("imports both entries without touching the browser", () => {
    expect(Object.keys(ui)).toContain("createTheme");
    expect(Object.keys(react)).toContain("ThemeProvider");
    expect(touched).toEqual([]);
  });

  it("creates and writes themes without touching the browser", () => {
    const createTheme = ui["createTheme"] as (input: unknown) => unknown;
    const themeToCss = ui["themeToCss"] as (theme: unknown, selector?: string) => string;
    const theme = createTheme({ extends: "dark", tokens: { "color-accent": "#5b21b6" } });
    expect(themeToCss(theme, ".brand")).toContain("--hm-color-accent: #5b21b6;");
    expect(touched).toEqual([]);
  });

  it("renders every component without touching the browser", () => {
    const component = (name: string) => react[name] as ComponentType<Record<string, unknown>>;
    const rendered: Record<string, Record<string, unknown>> = {
      ThemeProvider: { mode: "dark", density: "compact" },
      UiMessagesProvider: {
        messages: { locale: "en", t: () => "", error: () => "" },
        children: createElement("p", null, "Text"),
      },
      AnnouncerProvider: {},
      Button: { children: "Save", startIcon: icon },
      IconButton: { label: "Rotate", icon },
      ButtonLink: { href: "/guides", target: "_blank", startIcon: icon, children: "Guides" },
      ToggleButton: { label: "Loop", icon, defaultPressed: true },
      TextField: { label: "File name", defaultValue: "report" },
      TextArea: { label: "Caption", defaultValue: "One\nTwo" },
      SearchField: { label: "Search guides", defaultValue: "cors", end: "3 results" },
      Select: {
        label: "Page size",
        size: "small",
        defaultValue: "a4",
        children: [
          createElement("option", { key: "a4", value: "a4" }, "A4"),
          createElement("option", { key: "letter", value: "letter" }, "Letter"),
        ],
      },
      Switch: { label: "Snap to grid", description: "Moves to the grid", defaultChecked: true },
      Checkbox: { label: "Select all", description: "Every page", indeterminate: true },
      CheckboxGroup: {
        label: "Notify me by",
        description: "Choose at least one",
        error: "Choose a channel",
        children: createElement(component("Checkbox"), { label: "Email" }),
      },
      ReorderableList: {
        label: "Layers",
        selectedId: "title",
        children: createElement(
          component("ReorderableListItem"),
          {
            id: "title",
            label: "Title",
            controls: [createElement("button", { key: "v", type: "button" }, "Visible")],
          },
          "Title",
        ),
      },
      ColorField: {
        label: "Fill",
        defaultValue: "#1570ef",
        swatches: [{ value: "#d92d20", label: "Red" }],
      },
      Tooltip: {
        content: "Rotate",
        type: "label",
        children: createElement(component("IconButton"), { label: "Rotate", icon }),
      },
      ReorderableListItem: { id: "photo", label: "Photo", children: "Photo" },
      Timeline: {
        label: "Timeline",
        length: 300,
        children: [
          createElement(component("TimelineLayer"), { key: "layer" }, "Layer"),
          createElement(component("TimelinePlayhead"), {
            key: "playhead",
            label: "Playhead",
            position: 30,
            onPositionChange: noop,
          }),
        ],
      },
      TimelineLayer: { children: "Layer" },
      TimelineLane: {
        id: "music",
        label: "Track 2, Music",
        header: createElement("button", { type: "button" }, "Mute"),
        children: "Lane",
      },
      TimelineClips: {
        label: "Clips",
        clips: [{ key: "a", length: 30, label: "Clip 1 of 1", content: "Intro" }],
        selectedKeys: ["a"],
        onSelectedKeysChange: noop,
      },
      TimelinePlayhead: { label: "Playhead", position: 0, onPositionChange: noop },
      VisuallyHidden: { children: "Hidden" },
      Toolbar: { label: "Tools", children: createElement(component("ToolbarSeparator")) },
      ToolbarGroup: { label: "Group" },
      ToolbarSeparator: {},
      SegmentedControl: {
        label: "View",
        value: "a",
        onValueChange: noop,
        options: [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ],
      },
      Field: {
        label: "Volume",
        description: "Help",
        error: "Wrong",
        children: createElement(component("Slider")),
      },
      FileDropZone: { accept: ".pdf", onFiles: noop, children: "Open a document" },
      Dialog: { open: true, onOpenChange: noop, title: "Title", children: "Body" },
      Card: {
        title: createElement("a", { href: "/notebooks/1" }, "Travel"),
        eyebrow: "Notebook",
        media: createElement("img", { src: "/cover.png", alt: "" }),
        footer: "12 notes",
        children: "Body",
      },
      Heading: { children: "Selection" },
      HeadingLevelProvider: { level: 3, children: "Selection" },
      Spinner: {},
      ProgressBar: { value: 40 },
      NumberField: { label: "Copies", locale: "de", defaultValue: 1234.5, name: "copies" },
      Slider: { label: "Volume", defaultValue: 40 },
      EditorFrame: {
        topBar: "Image editor",
        tools: "Tools",
        properties: "Properties",
        propertiesFooter: "Ad",
        bottom: "Timeline",
        children: "Stage",
      },
      ToolList: {
        label: "Tools",
        onRun: noop,
        groups: [{ id: "g", label: "Group", items: [{ id: "a", label: "A", icon }] }],
      },
      ModeSwitch: { value: "easy", onValueChange: noop },
      ThemeToggle: { value: "system", onValueChange: noop },
      TabBar: {
        label: "Tools",
        value: null,
        onValueChange: noop,
        items: [{ id: "a", label: "A", icon }],
      },
      Sheet: { open: true, onOpenChange: noop, title: "Title", children: "Body" },
      Tabs: {
        label: "Implementations",
        tabs: [
          { id: "next", label: "Next.js", icon, content: "Server Components" },
          { id: "astro", label: "Astro", content: "Islands" },
        ],
      },
      Tag: { tone: "success", icon, children: "Stable" },
      TagList: {
        "aria-label": "Stack",
        children: createElement(component("Tag"), null, "React"),
      },
      SettingsPanel: {
        open: true,
        onOpenChange: noop,
        value: react["defaultEditorPreferences"],
        onValueChange: noop,
      },
    };
    rendered["ColorPicker"] = {
      label: "Fill",
      defaultValue: "#1570ef",
      alpha: true,
      swatches: [{ value: "#d92d20", label: "Red" }],
      recentColors: ["#12b76a"],
      contrastWith: "#ffffff",
    };
    rendered["CommandPalette"] = {
      open: true,
      onOpenChange: noop,
      onRun: noop,
      items: [{ id: "a", label: "Rotate", description: "A quarter turn", shortcut: "]" }],
    };
    rendered["ToastProvider"] = { children: "Content" };
    rendered["ProgressOverlay"] = {
      open: true,
      title: "Exporting",
      value: 0.4,
      onCancel: noop,
      children: "Stage",
    };
    const emptyAlone = new Set<string>();
    // Icons take no required props, so each renders on its own (docs/adr/0005).
    const icons = Object.keys(react).filter((name) => /^[A-Z]\w*Icon$/.test(name));
    expect(icons.length).toBeGreaterThan(0);
    for (const name of icons) {
      rendered[name] = {};
    }
    const exportedComponents = Object.keys(react).filter((name) => /^[A-Z]/.test(name));
    expect(exportedComponents.sort()).toEqual(Object.keys(rendered).sort());
    for (const [name, props] of Object.entries(rendered)) {
      if (!emptyAlone.has(name)) {
        expect(renderToString(createElement(component(name), props)), name).not.toBe("");
      }
    }
    expect(touched).toEqual([]);
  });
});
