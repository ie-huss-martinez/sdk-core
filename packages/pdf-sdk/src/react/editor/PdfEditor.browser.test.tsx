import { useUiMessages } from "@hussmartinez/ui/react";
import { act, createRef, type ReactNode, type RefObject, useState } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { createFakeEngine } from "../../../test/fakes/fake-engine.js";
import { encodeFakePdf } from "../../../test/fakes/fake-pdf.js";
import { createFakeProcessor } from "../../../test/fakes/fake-processor.js";
import { jpxPdf } from "../../../test/fixtures/pdfs.js";
import { cleanUp, loadStyles, mount, type StyleOptions, waitFor } from "../../../test/react.js";
import { PdfError } from "../../core/errors/pdf-error.js";
import type { PdfEngine } from "../../core/ports/pdf-engine.js";
import type { PdfProcessor } from "../../core/ports/pdf-processor.js";
import { PdfEditor } from "./PdfEditor.js";
import type { PdfEditorChange, PdfEditorHandle, PdfEditorProps } from "./types.js";

afterEach(cleanUp);

const fakePdf = (pageCount: number) =>
  encodeFakePdf({
    pages: Array.from({ length: pageCount }, () => ({ width: 600, height: 800 })),
  });

const pdfFile = (pageCount: number, name = "report.pdf") =>
  new File([fakePdf(pageCount)], name, { type: "application/pdf" });

const notAPdf = () => new File(["just some text"], "notes.pdf", { type: "application/pdf" });

/** An engine whose opens wait until the test lets them through. */
function gatedEngine() {
  const engine = createFakeEngine();
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gated: PdfEngine = {
    ...engine,
    open: async (source, options) => {
      await gate;
      return engine.open(source, options);
    },
  };
  return { engine: gated, release };
}

interface HostProps {
  readonly props: Partial<PdfEditorProps>;
  readonly handle: RefObject<PdfEditorHandle | null>;
  readonly changes: PdfEditorChange[];
  readonly control: { setFile: (file: PdfEditorProps["file"]) => void };
}

/** Renders the editor with fakes, and lets a test change its `file` prop. */
function Host({ props, handle, changes, control }: HostProps): ReactNode {
  const [file, setFile] = useState<PdfEditorProps["file"]>(props.file);
  control.setFile = setFile;
  return (
    <PdfEditor
      ref={handle}
      engine={createFakeEngine()}
      processor={createFakeProcessor()}
      onChange={(change) => changes.push(change)}
      {...props}
      {...(file !== undefined ? { file } : {})}
    />
  );
}

/**
 * The host's box: wide enough for the frame's desktop layout, where the tools
 * panel sits beside the document rather than over it (sdk-core ADR 0067).
 */
const HOST = "width: 1000px; height: 600px; display: grid; grid-template-rows: minmax(0, 1fr);";

function setUp(props: Partial<PdfEditorProps> = {}, css = HOST, styles: StyleOptions = {}) {
  const changes: PdfEditorChange[] = [];
  const handle = createRef<PdfEditorHandle>();
  const control = { setFile: (_: PdfEditorProps["file"]) => {} };
  return {
    changes,
    handle,
    setFile: (file: PdfEditorProps["file"]) => act(async () => control.setFile(file)),
    mounted: mount(
      <Host props={props} handle={handle} changes={changes} control={control} />,
      css,
      styles,
    ),
  };
}

/**
 * Waits until the editor reaches a status. Engines read files
 * asynchronously, and some browsers take several tasks to do it.
 */
const settle = async (container: HTMLElement, status: string, timeout?: number) => {
  await waitFor(() => expect(editor(container)?.dataset["hmStatus"]).toBe(status), {
    ...(timeout === undefined ? {} : { timeout }),
  });
};

/**
 * How long the wait for the file's first open may take, in milliseconds. It's
 * the slowest open in the file: on a loaded machine WebKit has taken more
 * than fifteen seconds there. It stays under the test's own limit, sdk-config's
 * browserTimeouts (sdk-core ADR 0057). Later opens use the default wait.
 */
const FIRST_OPEN = 30_000;

const editor = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('section[aria-label="PDF editor"]');
const button = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(".hm-pdf-editor-start button");
const input = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
/** Waits for a number of animation frames, and for React to apply what they changed. */
const frames = async (count: number) => {
  for (let index = 0; index < count; index += 1) {
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  }
};

/**
 * Checks that `text` is what ui's polite live region said last. ui clears
 * the region, then sets the text in an animation frame, so screen readers
 * notice a repeat. Frames run in the order they're asked for, so two more
 * frames guarantee it has run, however slowly a busy browser schedules them.
 *
 * Since ui 0.14.2, messages announced in the same frame are said together,
 * separated by a space. A test's steps can fall in one frame in a busy
 * browser, so the region may hold an earlier step's message too: `text`
 * must be its last sentence, not all of it.
 */
const announced = async (container: HTMLElement, text: string) => {
  await frames(2);
  // The editor's own announcer, a child of its root: the password dialog has
  // one of its own, inside the dialog (docs/adr/0013).
  const said =
    container.querySelector('.hm-pdf-editor > .hm-announcer [aria-live="polite"]')?.textContent ??
    "";
  // A whole sentence: the start, or the end of the previous one, comes first.
  const last =
    said === text ||
    ([".", "!", "?", "\u2026"] as const).some((end) => said.endsWith(`${end} ${text}`));
  expect(last, `"${text}" is the last sentence of "${said}"`).toBe(true);
};

/** A host's icon, for the icons prop. */
function Star() {
  return <svg data-testid="star" />;
}

/** A host's icon that shows ui's text, as ui's components read it. */
function Labelled() {
  return <svg data-testid="labelled" aria-label={useUiMessages().t("spinner.label")} />;
}

describe("PdfEditor", () => {
  it("starts with a labelled region, one large button to select a PDF, a drop hint and a privacy line", async () => {
    const { mounted } = setUp();
    const container = await mounted;
    expect(editor(container)?.dataset["hmStatus"]).toBe("empty");
    const choose = button(container) as HTMLButtonElement;
    expect(choose.textContent).toBe("Select PDF file");
    // The button is described by the drop hint and the privacy line.
    const described = (choose.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["or drop a PDF here", "Files never leave this device."]);
    // The file input is only the picker behind the button.
    expect(input(container).tabIndex).toBe(-1);
    expect(input(container).accept).toBe("application/pdf,.pdf");
    // The tools panel is there from the start; only opening is possible yet.
    expect(container.querySelector('nav [role="toolbar"]')?.getAttribute("aria-label")).toBe(
      "PDF tools",
    );
  });

  it("opens a chosen file, announces it and moves focus to the document", async () => {
    const { mounted, changes } = setUp();
    const container = await mounted;
    (button(container) as HTMLButtonElement).focus();
    await act(() => userEvent.upload(input(container), pdfFile(3)));
    // The file's first open (FIRST_OPEN).
    await settle(container, "ready", FIRST_OPEN);

    expect(editor(container)?.dataset["hmStatus"]).toBe("ready");
    expect(changes).toEqual([{ reason: "open", pageCount: 3, fileName: "report.pdf" }]);
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(3);
    expect(container.querySelectorAll(".hm-pdf-page")).toHaveLength(3);
    await announced(container, "Opened a PDF with 3 pages.");
    expect(document.activeElement).toBe(container.querySelector(".hm-pdf-viewer"));
    expect(input(container)?.value ?? "").toBe("");
  });

  it("shows a loading state while the file opens", async () => {
    const { engine, release } = gatedEngine();
    const { mounted } = setUp({ engine });
    const container = await mounted;
    await act(() => userEvent.upload(input(container), pdfFile(1)));
    await settle(container, "opening");

    expect(editor(container)?.dataset["hmStatus"]).toBe("opening");
    expect(editor(container)?.getAttribute("aria-busy")).toBe("true");
    const status = container.querySelector(".hm-pdf-editor-loading");
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.textContent).toBe("Opening the PDF…");

    release();
    await settle(container, "ready");
    expect(editor(container)?.dataset["hmStatus"]).toBe("ready");
  });

  it("explains a failed open by its code, and lets the user try another file", async () => {
    const { mounted, changes } = setUp();
    const container = await mounted;
    (button(container) as HTMLButtonElement).focus();
    await act(() => userEvent.upload(input(container), notAPdf()));
    await settle(container, "error");

    expect(editor(container)?.dataset["hmStatus"]).toBe("error");
    expect(container.querySelector('.hm-pdf-editor-alert[role="alert"]')?.textContent).toBe(
      "This file isn't a PDF, or it's too damaged to open.",
    );
    const retry = button(container) as HTMLButtonElement;
    expect(retry.textContent).toBe("Select another PDF file");
    expect(document.activeElement).toBe(retry);
    expect(changes).toEqual([]);

    await act(() => userEvent.upload(input(container), pdfFile(2)));
    await settle(container, "ready");
    expect(editor(container)?.dataset["hmStatus"]).toBe("ready");
    expect(container.querySelector(".hm-pdf-editor-alert")).toBeNull();
  });

  it("keeps the open document when a replacement fails, and says why", async () => {
    const { mounted, handle } = setUp();
    const container = await mounted;
    await act(() => handle.current?.open(fakePdf(2)));
    await act(() => handle.current?.open(notAPdf()).catch(() => {}));

    expect(editor(container)?.dataset["hmStatus"]).toBe("ready");
    expect(container.querySelectorAll(".hm-pdf-page")).toHaveLength(2);
    expect(container.querySelector('.hm-pdf-editor-alert[role="alert"]')?.textContent).toMatch(
      /isn't a PDF/,
    );
  });

  it("opens a file dropped on the start area", async () => {
    const { mounted, changes } = setUp();
    const container = await mounted;
    const zone = container.querySelector(".hm-pdf-editor-start") as HTMLElement;
    const data = new DataTransfer();
    data.items.add(pdfFile(2));

    await act(async () => {
      zone.dispatchEvent(
        new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data }),
      );
    });
    expect(zone.hasAttribute("data-hm-dragging")).toBe(true);
    await act(async () => {
      zone.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }),
      );
    });
    await settle(container, "ready");
    expect(changes).toEqual([{ reason: "open", pageCount: 2, fileName: "report.pdf" }]);
  });

  it("takes a dropped file anywhere on the stage, not just on its button", async () => {
    const { mounted } = setUp();
    const container = await mounted;
    const zone = container.querySelector(".hm-pdf-editor-start") as HTMLElement;
    const body = container.querySelector(".hm-pdf-editor-body") as HTMLElement;
    // The zone is the whole stage, with no margin outside it for a drop to miss.
    const inner = zone.getBoundingClientRect();
    const outer = body.getBoundingClientRect();
    expect(inner.width).toBeCloseTo(outer.width, 0);
    expect(inner.height).toBeCloseTo(outer.height, 0);
    // Only the properties column's footer and the tools sit outside it: no panel without a document.
    expect(container.querySelector(".hm-editor-frame-properties")).toBeNull();
  });

  it("opens the host's file, a new one when it changes, and closes on null", async () => {
    const { mounted, changes, setFile } = setUp({ file: fakePdf(1) });
    const container = await mounted;
    await settle(container, "ready");
    expect(changes).toEqual([{ reason: "open", pageCount: 1 }]);

    await setFile(pdfFile(4));
    await waitFor(() => expect(container.querySelectorAll(".hm-pdf-page")).toHaveLength(4));
    await settle(container, "ready");

    await setFile(null);
    await settle(container, "empty");
    expect(changes.map((change) => change.reason)).toEqual(["open", "open", "close"]);
    // Bytes have no name; a File has its own.
    expect(changes[0]).not.toHaveProperty("fileName");
    expect(changes[1]?.fileName).toBe("report.pdf");
    expect(editor(container)?.dataset["hmStatus"]).toBe("empty");
    await announced(container, "The PDF was closed.");
  });

  it("names the file the host opens through the handle, cleaned (docs/adr/0009)", async () => {
    const { mounted, changes, handle } = setUp();
    await mounted;
    await act(() => handle.current?.open(fakePdf(1), { name: "../../scans/in\u202Evoice.pdf" }));
    expect(changes).toEqual([{ reason: "open", pageCount: 1, fileName: "invoice.pdf" }]);
    expect(handle.current?.session.getSnapshot().sources[0]?.name).toBe("invoice.pdf");
  });

  it("gives the host a handle to edit, undo, redo and export", async () => {
    const { mounted, changes, handle } = setUp();
    await mounted;
    const editorHandle = handle.current as PdfEditorHandle;
    await act(() => editorHandle.open(fakePdf(2)));
    const [first] = editorHandle.session.getSnapshot().plan.pages;

    await act(async () =>
      editorHandle.session.execute({
        type: "pdf.rotatePages",
        pages: [first?.key ?? ""],
        angle: 90,
      }),
    );
    await act(async () => editorHandle.undo());
    await act(async () => editorHandle.redo());
    expect(changes.map((change) => change.reason)).toEqual(["open", "edit", "edit", "edit"]);

    const bytes = await act(() => editorHandle.export());
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBeGreaterThan(0);

    await act(() => editorHandle.close());
    expect(changes.at(-1)).toEqual({ reason: "close", pageCount: 0 });
  });

  it("puts the thumbnails beside the document on wider screens", async () => {
    const { mounted, handle } = setUp();
    const container = await mounted;
    await act(() => handle.current?.open(fakePdf(2)));
    const sidebar = container.querySelector(".hm-pdf-editor-sidebar") as HTMLElement;
    const viewer = container.querySelector(".hm-pdf-viewer") as HTMLElement;
    // Five control heights wide, from ui's tokens: the top bar's buttons are one.
    const control = container.querySelector('[data-tool="pdf.open"]') as HTMLElement;
    expect(sidebar.getBoundingClientRect().width).toBeCloseTo(
      control.getBoundingClientRect().height * 5,
      0,
    );
    expect(viewer.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      sidebar.getBoundingClientRect().right,
    );
    // The editor keeps the height it's given; its parts scroll within it.
    expect(editor(container)?.getBoundingClientRect().height).toBeCloseTo(600, 0);
  });

  it("sets its own text in ui's type, whatever the host page sets around it", async () => {
    const { mounted } = setUp(
      {},
      "width: 1000px; height: 600px; display: grid; grid-template-rows: minmax(0, 1fr); font: 30px/3 serif;",
    );
    const container = await mounted;
    // The tokens' computed values, read from an element that uses them.
    const probe = document.createElement("span");
    probe.style.cssText =
      "font-family: var(--hm-font-family); font-size: var(--hm-font-size-body); line-height: var(--hm-line-height-body);";
    document.body.append(probe);
    const expected = getComputedStyle(probe);
    // The start area's privacy hint: plain text of the editor's own.
    const choose = button(container) as HTMLButtonElement;
    const hint = getComputedStyle(
      document.getElementById(
        (choose.getAttribute("aria-describedby") ?? "").split(" ")[0] ?? "",
      ) as HTMLElement,
    );
    const root = getComputedStyle(editor(container) as HTMLElement);
    try {
      // ui's text root (ui ADR 0010) gives it, not rules of the editor's own.
      expect(editor(container)?.classList.contains("hm-text")).toBe(true);
      expect(expected.fontFamily).not.toMatch(/^serif$/);
      expect(root.fontFamily).toBe(expected.fontFamily);
      expect(root.fontSize).toBe(expected.fontSize);
      expect(root.lineHeight).toBe(expected.lineHeight);
      expect(hint.fontFamily).toBe(expected.fontFamily);
    } finally {
      probe.remove();
    }
  });

  it("leaves an unstyled editor's text to the host", async () => {
    const { mounted } = setUp(
      { unstyled: true },
      "width: 1000px; height: 600px; display: grid; grid-template-rows: minmax(0, 1fr); font: 30px/3 serif;",
    );
    const container = await mounted;
    const root = editor(container) as HTMLElement;
    expect(root.classList.contains("hm-text")).toBe(false);
    expect(getComputedStyle(root).fontSize).toBe("30px");
  });

  describe("with scrollbars that take space, as on Windows or with 'always show scrollbars'", () => {
    // Headless engines use overlay scrollbars, which take no space. A styled
    // ::-webkit-scrollbar takes 15 px in WebKit; Chromium's headless mode
    // hides it and Firefox ignores it, so there these tests can't run.
    const SCROLLBARS = "::-webkit-scrollbar { width: 15px; height: 15px; background: #ccc; }";
    const scrollbarWidth = () => {
      const probe = document.createElement("div");
      probe.style.cssText = "width: 100px; height: 100px; overflow: scroll;";
      document.body.append(probe);
      const width = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      return width;
    };
    /** The widths of `element` over ten frames, which must not change. */
    const widthsOver = async (element: HTMLElement) => {
      const widths: number[] = [];
      for (let index = 0; index < 10; index += 1) {
        await frames(1);
        widths.push(element.clientWidth);
      }
      return widths;
    };

    /**
     * Sizes the editor, in 3 px steps, from where `scroller`'s content
     * fits it with room to spare to where it overflows by a little: the
     * band where a scrollbar that takes space makes the pages narrower and
     * shorter. At each height, `scroller`'s width must hold still over ten
     * frames. Measuring the edge exactly isn't needed: the band is about as
     * tall as the scrollbar is wide, and the steps cross it either way.
     */
    async function acrossTheEdge(
      host: HTMLElement,
      scroller: HTMLElement,
      content: () => number,
    ): Promise<string[]> {
      await waitFor(() => expect(content()).toBeGreaterThan(0));
      await frames(5);
      const edge = host.getBoundingClientRect().height + content() - scroller.clientHeight;
      const unsteady: string[] = [];
      for (let height = edge - 30; height <= edge + 6; height += 3) {
        host.style.height = `${height}px`;
        await frames(3);
        const widths = new Set(await widthsOver(scroller));
        if (widths.size > 1) unsteady.push(`${height}px: ${[...widths].join(" and ")}`);
      }
      return unsteady;
    }

    it("keeps the viewer's width still when its page only just overflows", async (context) => {
      const { mounted, handle } = setUp(
        {},
        "width: 1000px; height: 1400px; display: grid; grid-template-rows: minmax(0, 1fr);",
      );
      const host = await mounted;
      const style = document.createElement("style");
      style.textContent = SCROLLBARS;
      document.head.append(style);
      try {
        if (scrollbarWidth() === 0) context.skip();
        await act(() => handle.current?.open(fakePdf(1)));
        const viewer = host.querySelector(".hm-pdf-viewer") as HTMLElement;
        const pages = host.querySelector(".hm-pdf-viewer-pages") as HTMLElement;
        const unsteady = await acrossTheEdge(
          host,
          viewer,
          () => pages.getBoundingClientRect().height,
        );
        expect(unsteady).toEqual([]);
      } finally {
        style.remove();
      }
    });

    it("keeps the thumbnails' width still when they only just overflow", async (context) => {
      const { mounted, handle } = setUp(
        {},
        "width: 1000px; height: 1400px; display: grid; grid-template-rows: minmax(0, 1fr);",
      );
      const host = await mounted;
      const style = document.createElement("style");
      style.textContent = SCROLLBARS;
      document.head.append(style);
      try {
        if (scrollbarWidth() === 0) context.skip();
        await act(() => handle.current?.open(fakePdf(6)));
        const list = await waitFor(() => {
          const found = host.querySelector<HTMLElement>(".hm-pdf-thumbnails");
          expect(found).not.toBeNull();
          return found as HTMLElement;
        });
        // The list's own content height: to its last thumbnail, and its padding.
        const content = () => {
          const last = list.querySelector<HTMLElement>('[role="option"]:last-of-type');
          if (!last) return 0;
          const bottom = last.getBoundingClientRect().bottom - list.getBoundingClientRect().top;
          return bottom + list.scrollTop + Number.parseFloat(getComputedStyle(list).paddingBottom);
        };
        expect(await acrossTheEdge(host, list, content)).toEqual([]);
      } finally {
        style.remove();
      }
    });
  });

  describe("without ui's tokens", () => {
    // ui's stylesheet is required (sdk-core ADR 0036), but if a host leaves it
    // out the editor still keeps its layout. These tests load only the SDK's
    // styles.
    const unset = () =>
      expect(getComputedStyle(document.documentElement).getPropertyValue("--hm-target-size")).toBe(
        "",
      );

    it("keeps the thumbnails beside the document, and sizes the pages to the viewer", async () => {
      // Without ui's stylesheet the frame has no layout of its own, so its
      // top bar and tools sit above the document, which keeps the full width.
      const { mounted, handle } = setUp(
        {},
        "width: 800px; height: 600px; display: grid; grid-template-rows: minmax(0, 1fr);",
        { ui: false },
      );
      const container = await mounted;
      unset();
      await act(() => handle.current?.open(fakePdf(2)));
      const sidebar = (
        container.querySelector(".hm-pdf-editor-sidebar") as HTMLElement
      ).getBoundingClientRect();
      const viewer = container.querySelector(".hm-pdf-viewer") as HTMLElement;
      const area = viewer.getBoundingClientRect();
      const body = (
        container.querySelector(".hm-pdf-editor-body") as HTMLElement
      ).getBoundingClientRect();
      expect(editor(container)?.getBoundingClientRect().height).toBeCloseTo(600, 0);
      expect(sidebar.width).toBeCloseTo(160, 0);
      expect(sidebar.height).toBeCloseTo(body.height, 0);
      expect(area.left).toBeGreaterThanOrEqual(sidebar.right);
      expect(area.width).toBeCloseTo(640, 0);
      expect(area.height).toBeCloseTo(body.height, 0);
      await waitFor(() => {
        const page = (
          container.querySelector(".hm-pdf-page") as HTMLElement
        ).getBoundingClientRect();
        expect(page.width).toBeGreaterThan(area.width / 2);
        // clientWidth rounds to whole pixels.
        expect(page.width).toBeLessThanOrEqual(viewer.clientWidth + 1);
      });
    });

    it("gives the document the width on narrow screens", async () => {
      const { mounted, handle } = setUp(
        {},
        "width: 360px; height: 600px; display: grid; grid-template-rows: minmax(0, 1fr);",
        { ui: false },
      );
      const container = await mounted;
      unset();
      await act(() => handle.current?.open(fakePdf(2)));
      const sidebar = container.querySelector(".hm-pdf-editor-sidebar") as HTMLElement;
      expect(getComputedStyle(sidebar).display).toBe("none");
      const viewer = container.querySelector(".hm-pdf-viewer") as HTMLElement;
      expect(viewer.getBoundingClientRect().width).toBeCloseTo(360, 0);
    });
  });

  describe("the tools", () => {
    /** The tools panel's list (docs/adr/0012). */
    const toolbar = (container: HTMLElement) =>
      container.querySelector<HTMLElement>('nav [role="toolbar"]') as HTMLElement;
    /** A tool's row in the tools panel, or its button in the top bar. */
    const tool = (container: HTMLElement, id: string) =>
      container.querySelector<HTMLButtonElement>(
        `[data-hm-tool-id="${id}"], [data-tool="${id}"]`,
      ) as HTMLButtonElement;
    /** The top bar's tools. */
    const bar = (container: HTMLElement) => [
      ...container.querySelectorAll<HTMLButtonElement>("header [data-tool]"),
    ];
    /** ui's tool buttons stay focusable when disabled, with aria-disabled (docs/adr/0008). */
    const disabled = (button: HTMLButtonElement) =>
      button.disabled || button.getAttribute("aria-disabled") === "true";
    const rotations = (handle: { current: PdfEditorHandle | null }) =>
      handle.current?.session.getSnapshot().plan.pages.map((page) => page.rotation);

    it("puts the page tools in the panel's labelled groups, and the rest in the top bar, with only what can run enabled", async () => {
      const { mounted, handle } = setUp();
      const container = await mounted;
      const groups = [...toolbar(container).querySelectorAll('[role="group"]')];
      expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual([
        "Rotate",
        "Remove and add",
        "Reorder",
      ]);
      // Embedded with no preferences, the editor is in Advanced mode: every
      // page tool is listed, as in the toolbar before the frame.
      const rows = [...toolbar(container).querySelectorAll("button")];
      expect(rows.map((row) => row.textContent)).toEqual([
        "Rotate left",
        "Rotate right",
        "Delete pages",
        "Insert pages",
        "Move earlier",
        "Move later",
      ]);
      expect(rows.map(disabled)).toEqual([true, true, true, true, true, true]);
      expect(
        bar(container).map((button) => button.getAttribute("aria-label") ?? button.textContent),
      ).toEqual(["Open a PDF", "Undo", "Redo", "Download"]);
      expect(bar(container).map(disabled)).toEqual([false, true, true, true]);
      // Disabled buttons keep focus, rather than the disabled attribute.
      expect([...rows, ...bar(container)].some((button) => button.disabled)).toBe(false);
      expect(tool(container, "pdf.undo").getAttribute("aria-keyshortcuts")).toBe("Control+Z");
      expect(tool(container, "pdf.rotate-right").getAttribute("aria-keyshortcuts")).toBe("]");
      // The delete keys work in the thumbnails, and the row says so.
      expect(tool(container, "pdf.delete-pages").getAttribute("aria-keyshortcuts")).toBe(
        "Delete Backspace",
      );
      expect(tool(container, "pdf.move-earlier").getAttribute("aria-keyshortcuts")).toBe(
        "Alt+ArrowUp",
      );
      expect(tool(container, "pdf.move-later").getAttribute("aria-keyshortcuts")).toBe(
        "Alt+ArrowDown",
      );

      await act(() => handle.current?.open(fakePdf(2)));
      expect(disabled(tool(container, "pdf.rotate-left"))).toBe(false);
      expect(disabled(tool(container, "pdf.delete-pages"))).toBe(false);
      expect(disabled(tool(container, "pdf.download"))).toBe(false);
      expect(disabled(tool(container, "pdf.undo"))).toBe(true);
    });

    it("rotates the current page, then undoes and redoes, announcing each", async () => {
      const { mounted, handle, changes } = setUp();
      const container = await mounted;
      await act(() => handle.current?.open(fakePdf(2)));

      await act(() => userEvent.click(tool(container, "pdf.rotate-right")));
      expect(rotations(handle)).toEqual([90, 0]);
      expect(changes.at(-1)).toEqual({ reason: "edit", pageCount: 2 });
      await announced(container, "Rotated 1 page.");

      await act(() => userEvent.click(tool(container, "pdf.undo")));
      expect(rotations(handle)).toEqual([0, 0]);
      await announced(container, "Undone.");

      await act(() => userEvent.click(tool(container, "pdf.redo")));
      expect(rotations(handle)).toEqual([90, 0]);
      await announced(container, "Redone.");
    });

    it("rotates every selected page", async () => {
      const { mounted, handle } = setUp();
      const container = await mounted;
      await act(() => handle.current?.open(fakePdf(3)));
      await act(async () => handle.current?.session.select(["p1", "p3"]));
      await act(() => userEvent.click(tool(container, "pdf.rotate-left")));
      expect(rotations(handle)).toEqual([270, 0, 270]);
      await announced(container, "Rotated 2 pages.");
    });

    describe("moving pages (docs/adr/0008)", () => {
      const option = (container: HTMLElement, key: string) =>
        container.querySelector<HTMLElement>(
          `[role="option"][data-hm-page-key="${key}"]`,
        ) as HTMLElement;
      const pageKeys = (handle: { current: PdfEditorHandle | null }) =>
        handle.current?.session.getSnapshot().plan.pages.map((page) => page.key);

      it("moves the selection with Alt+arrows in the thumbnails, says where, and keeps focus on it", async () => {
        const { mounted, handle, changes } = setUp();
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(4)));
        await act(() => userEvent.click(option(container, "p3")));

        await act(() => userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}"));
        expect(pageKeys(handle)).toEqual(["p1", "p3", "p2", "p4"]);
        expect(changes.at(-1)).toEqual({ reason: "edit", pageCount: 4 });
        await announced(container, "Moved 1 page to position 2.");
        expect(document.activeElement).toBe(option(container, "p3"));
        expect(handle.current?.session.getSnapshot()).toMatchObject({
          selection: ["p3"],
          currentPage: "p3",
        });

        await act(() => userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}"));
        expect(pageKeys(handle)).toEqual(["p3", "p1", "p2", "p4"]);
        expect(document.activeElement).toBe(option(container, "p3"));
        expect(disabled(tool(container, "pdf.move-earlier"))).toBe(true);
        // At the start, Alt+↑ does nothing, and focus doesn't move either.
        await act(() => userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}"));
        expect(pageKeys(handle)).toEqual(["p3", "p1", "p2", "p4"]);
        expect(document.activeElement).toBe(option(container, "p3"));

        await act(() => userEvent.keyboard("{Alt>}{ArrowDown}{ArrowDown}{/Alt}"));
        expect(pageKeys(handle)).toEqual(["p1", "p2", "p3", "p4"]);
        await announced(container, "Moved 1 page to position 3.");
        expect(document.activeElement).toBe(option(container, "p3"));
      });

      it("gathers a scattered selection, and undo brings back the order and the selection", async () => {
        const { mounted, handle } = setUp();
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(5)));
        await act(async () => handle.current?.session.select(["p2", "p4"]));
        await act(() => userEvent.click(tool(container, "pdf.move-later")));
        expect(pageKeys(handle)).toEqual(["p1", "p3", "p5", "p2", "p4"]);
        await announced(container, "Moved 2 pages to position 4.");
        // The button keeps focus, now that the block is at the end and it's disabled.
        expect(disabled(tool(container, "pdf.move-later"))).toBe(true);
        expect(document.activeElement).toBe(tool(container, "pdf.move-later"));

        await act(() => userEvent.click(tool(container, "pdf.undo")));
        expect(pageKeys(handle)).toEqual(["p1", "p2", "p3", "p4", "p5"]);
        expect(handle.current?.session.getSnapshot().selection).toEqual(["p2", "p4"]);
      });

      it("prevents Alt+arrows' defaults in the thumbnails, so the page neither scrolls nor navigates, and leaves a host's field alone", async () => {
        const spacer = document.createElement("div");
        spacer.style.height = "4000px";
        const field = document.createElement("textarea");
        field.setAttribute("aria-label", "Host's own field");
        document.body.prepend(field);
        const seen: { key: string; prevented: boolean; inField: boolean }[] = [];
        const record = (event: KeyboardEvent) => {
          if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            seen.push({
              key: event.key,
              prevented: event.defaultPrevented,
              inField: event.target === field,
            });
          }
        };
        // Bubbling to the window, so it runs after the editor's handlers.
        window.addEventListener("keydown", record);
        const url = location.href;
        history.pushState({ test: "move keys" }, "", "#move-keys");
        try {
          const { mounted, handle } = setUp();
          const container = await mounted;
          await act(() => handle.current?.open(fakePdf(4)));
          document.body.append(spacer);
          await act(() => userEvent.click(option(container, "p2")));
          window.scrollTo(0, 40);
          const scrolled = window.scrollY;
          expect(scrolled).toBeGreaterThan(0);

          await act(() => userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}"));
          await act(() => userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}"));
          expect(pageKeys(handle)).toEqual(["p1", "p2", "p3", "p4"]);
          expect(seen).toEqual([
            { key: "ArrowDown", prevented: true, inField: false },
            { key: "ArrowUp", prevented: true, inField: false },
          ]);
          expect(location.hash).toBe("#move-keys");
          expect(window.scrollY).toBe(scrolled);
          expect(handle.current?.session.getSnapshot().canUndo).toBe(true);

          // In the host's field, the keys are the field's, and the pages stay.
          seen.length = 0;
          const undoable = handle.current?.session.getSnapshot().plan;
          await act(() => userEvent.click(field));
          await act(() => userEvent.keyboard("one{Enter}two{Alt>}{ArrowUp}{ArrowDown}{/Alt}"));
          expect(seen).toEqual([
            { key: "ArrowUp", prevented: false, inField: true },
            { key: "ArrowDown", prevented: false, inField: true },
          ]);
          expect(handle.current?.session.getSnapshot().plan).toBe(undoable);
          expect(location.hash).toBe("#move-keys");
        } finally {
          window.removeEventListener("keydown", record);
          history.replaceState(null, "", url);
          window.scrollTo(0, 0);
          spacer.remove();
          field.remove();
        }
      });

      it("never takes focus back from where the user moved it, such as the host's own button", async () => {
        const hostButton = document.createElement("button");
        hostButton.textContent = "Host's own button";
        document.body.prepend(hostButton);
        try {
          const { mounted, handle } = setUp();
          const container = await mounted;
          await act(() => handle.current?.open(fakePdf(4)));
          await act(() => userEvent.click(option(container, "p2")));
          await act(() => userEvent.keyboard("{Delete}"));
          await act(() => userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}"));
          expect(document.activeElement).toBe(option(container, "p3"));

          // The user moves on to the host's page; the editor's thumbnails then
          // move and come back, but focus stays where the user put it.
          await act(() => userEvent.click(hostButton));
          await act(async () => handle.current?.undo());
          await act(async () => handle.current?.undo());
          expect(pageKeys(handle)).toEqual(["p1", "p2", "p3", "p4"]);
          expect(document.activeElement).toBe(hostButton);
          await act(async () => handle.current?.redo());
          expect(document.activeElement).toBe(hostButton);
        } finally {
          hostButton.remove();
        }
      });

      it("ignores Alt+arrows with other modifiers, outside the thumbnails, and without the tools", async () => {
        const first = setUp();
        const container = await first.mounted;
        await act(() => first.handle.current?.open(fakePdf(3)));
        await act(() => userEvent.click(option(container, "p2")));
        await act(() =>
          userEvent.keyboard(
            "{Alt>}{Shift>}{ArrowUp}{/Shift}{Control>}{ArrowUp}{/Control}{Meta>}{ArrowUp}{/Meta}{/Alt}",
          ),
        );
        (container.querySelector(".hm-pdf-viewer") as HTMLElement).focus();
        await act(() => userEvent.keyboard("{Alt>}{ArrowUp}{ArrowDown}{/Alt}"));
        expect(pageKeys(first.handle)).toEqual(["p1", "p2", "p3"]);
        await cleanUp();

        const second = setUp({ tools: ["pdf.open", "pdf.undo", "pdf.redo"] });
        const other = await second.mounted;
        await act(() => second.handle.current?.open(fakePdf(3)));
        await act(() => userEvent.click(option(other, "p2")));
        await act(() => userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}"));
        expect(pageKeys(second.handle)).toEqual(["p1", "p2", "p3"]);
        // Without the tools, Alt+↑ doesn't move focus either.
        expect(document.activeElement).toBe(option(other, "p2"));
      });
    });

    describe("inserting pages (docs/adr/0008)", () => {
      const insertInput = (container: HTMLElement) =>
        container.querySelector<HTMLInputElement>("input[data-hm-insert]") as HTMLInputElement;
      const pageKeys = (handle: { current: PdfEditorHandle | null }) =>
        handle.current?.session.getSnapshot().plan.pages.map((page) => page.key);
      const alertText = (container: HTMLElement) =>
        container.querySelector(".hm-pdf-editor-header > [role='alert']")?.textContent ?? null;
      /** A fake PDF of exactly `size` bytes, for the session's memory limit. */
      const sized = (size: number) => {
        const base = encodeFakePdf({ pages: [{ width: 600, height: 800, text: "" }] });
        return encodeFakePdf({
          pages: [{ width: 600, height: 800, text: "x".repeat(size - base.length) }],
        });
      };

      it("inserts another file's pages after the current page, selects them and says so", async () => {
        const { mounted, handle, changes } = setUp();
        const container = await mounted;
        await act(() => handle.current?.open(pdfFile(2, "report.pdf")));
        const clicked = vi.fn();
        insertInput(container).addEventListener("click", (event) => {
          // The test chooses the file itself, so no system picker opens.
          event.preventDefault();
          clicked();
        });
        const button = tool(container, "pdf.insert-pages");
        expect(button.textContent).toBe("Insert pages");
        await act(() => userEvent.click(button));
        expect(clicked).toHaveBeenCalledOnce();

        await act(() => userEvent.upload(insertInput(container), pdfFile(2, "appendix.pdf")));
        await waitFor(() => expect(pageKeys(handle)).toEqual(["p1", "p3", "p4", "p2"]));
        expect(handle.current?.session.getSnapshot()).toMatchObject({
          selection: ["p3", "p4"],
          currentPage: "p3",
        });
        expect(handle.current?.session.getSnapshot().navigation?.page).toBe("p3");
        await announced(container, "Inserted 2 pages after page 1.");
        expect(changes.at(-1)).toEqual({ reason: "edit", pageCount: 4 });
        // Inserting isn't opening: the document keeps its name.
        expect(handle.current?.session.getSnapshot().sources.map((s) => s.name)).toEqual([
          "report.pdf",
          "appendix.pdf",
        ]);

        // One undo step, which brings back the pages and the selection.
        await act(() => userEvent.click(tool(container, "pdf.undo")));
        expect(pageKeys(handle)).toEqual(["p1", "p2"]);
        expect(handle.current?.session.getSnapshot().selection).toEqual([]);
      });

      it("explains a failed insert, and leaves the document untouched", async () => {
        const { mounted, handle } = setUp();
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(2)));
        await act(() => userEvent.upload(insertInput(container), notAPdf()));
        await waitFor(() =>
          expect(alertText(container)).toBe("This file isn't a PDF, or it's too damaged to open."),
        );
        expect(pageKeys(handle)).toEqual(["p1", "p2"]);
        expect(handle.current?.session.getSnapshot().canUndo).toBe(false);
        expect(disabled(tool(container, "pdf.insert-pages"))).toBe(false);
      });

      it("applies the page limit to the combined document", async () => {
        const { mounted, handle } = setUp({ filePolicy: { maxPages: 3 } });
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(2)));
        await act(() => userEvent.upload(insertInput(container), pdfFile(2, "appendix.pdf")));
        await waitFor(() =>
          expect(alertText(container)).toBe(
            "This document has 4 pages, which is over the 3-page limit.",
          ),
        );
        expect(pageKeys(handle)).toEqual(["p1", "p2"]);
      });

      it("says so when earlier edits were dropped to make room", async () => {
        const { mounted, handle } = setUp({ filePolicy: { maxSessionSize: 750 } });
        const container = await mounted;
        await act(() => handle.current?.open(sized(300)));
        await act(() => handle.current?.session.insert(sized(200)));
        // Only the history refers to the inserted document now.
        await act(async () =>
          handle.current?.session.execute({ type: "pdf.deletePages", pages: ["p2"] }),
        );
        expect(container.querySelector(".hm-pdf-editor-warnings")).toBeNull();
        const file = new File([sized(400)], "large.pdf", { type: "application/pdf" });
        await act(() => userEvent.upload(insertInput(container), file));
        await waitFor(() =>
          expect(container.querySelector(".hm-pdf-editor-warnings")?.textContent).toContain(
            "your earliest edits can no longer be undone",
          ),
        );
      });

      it("is disabled while an insert runs, and keeps focus", async () => {
        const engine = createFakeEngine();
        let release = () => {};
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        let opens = 0;
        const slow: PdfEngine = {
          ...engine,
          // The first open is the document; later ones are inserts, held.
          open: async (source, options) => {
            opens += 1;
            if (opens > 1) await gate;
            return engine.open(source, options);
          },
        };
        const { mounted, handle } = setUp({ engine: slow });
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(1)));
        const button = tool(container, "pdf.insert-pages");
        button.focus();
        await act(() => userEvent.upload(insertInput(container), pdfFile(1, "appendix.pdf")));
        expect(disabled(button)).toBe(true);
        expect(document.activeElement).toBe(button);
        release();
        await waitFor(() => expect(pageKeys(handle)).toHaveLength(2));
        expect(disabled(button)).toBe(false);
      });
    });

    describe("downloading (docs/adr/0009)", () => {
      /** Records browser downloads instead of making them. */
      function catchDownloads() {
        const downloads: { name: string; type: string; size: number }[] = [];
        const blobs = new Map<string, Blob>();
        const create = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
          const url = `blob:test/${blobs.size}`;
          blobs.set(url, blob as Blob);
          return url;
        });
        const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
          this: HTMLAnchorElement,
        ) {
          const blob = blobs.get(this.href) as Blob;
          downloads.push({ name: this.download, type: blob.type, size: blob.size });
        });
        return {
          downloads,
          restore: () => {
            create.mockRestore();
            revoke.mockRestore();
            click.mockRestore();
          },
        };
      }

      /** A processor whose builds wait until released, and stop when aborted. */
      function heldProcessor(fail?: PdfError) {
        const inner = createFakeProcessor();
        let release = () => {};
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const builds = { started: 0 };
        const processor: PdfProcessor = {
          async build(job, options = {}) {
            builds.started += 1;
            await new Promise<void>((resolve, reject) => {
              // A signal that has already aborted never fires "abort".
              if (options.signal?.aborted) {
                reject(options.signal.reason);
                return;
              }
              void gate.then(resolve);
              options.signal?.addEventListener("abort", () => reject(options.signal?.reason));
            });
            if (fail) throw fail;
            return inner.build(job, options);
          },
          destroy: () => inner.destroy(),
        };
        return { processor, release, builds };
      }

      const statusText = (container: HTMLElement) =>
        container.querySelector(".hm-pdf-editor-saving [role='status']")?.textContent ?? null;
      const alertText = (container: HTMLElement) =>
        container.querySelector(".hm-pdf-editor-header > [role='alert']")?.textContent ?? null;

      it("downloads the document under the opened file's name, and says so", async () => {
        const caught = catchDownloads();
        try {
          const { mounted, handle } = setUp();
          const container = await mounted;
          await act(() => handle.current?.open(pdfFile(2, "C:\\scans\\report.pdf")));
          const button = tool(container, "pdf.download");
          expect(button.textContent).toBe("Download");
          expect(button.hasAttribute("aria-keyshortcuts")).toBe(false);
          await act(() => userEvent.click(button));
          await waitFor(() => expect(caught.downloads).toHaveLength(1));
          expect(caught.downloads[0]).toMatchObject({
            name: "report.pdf",
            type: "application/pdf",
          });
          expect(caught.downloads[0]?.size).toBeGreaterThan(0);
          await announced(container, "Saved report.pdf.");
          expect(document.activeElement).toBe(button);
          expect(statusText(container)).toBeNull();
        } finally {
          caught.restore();
        }
      });

      it("shows the document, what was saved and a large Download PDF in the properties column (docs/adr/0014)", async () => {
        const caught = catchDownloads();
        try {
          const { mounted, handle } = setUp({ propertiesFooter: <div className="host-footer" /> });
          const container = await mounted;
          await act(() => handle.current?.open(pdfFile(3, "report.pdf")));
          const panel = container.querySelector(".hm-pdf-editor-panel") as HTMLElement;
          // A named complementary region, with the host's footer under it in the same column.
          const aside = panel.closest("aside") as HTMLElement;
          expect(aside.getAttribute("aria-label")).toBe("Your PDF");
          expect(
            aside.parentElement?.querySelector(".hm-editor-frame-properties-footer .host-footer"),
          ).not.toBeNull();
          // The panel is as tall as its content, so the frame's measure finds room for the footer.
          expect(
            aside.parentElement
              ?.querySelector(".hm-editor-frame-properties-footer")
              ?.hasAttribute("data-hm-no-room"),
          ).toBe(false);
          expect(panel.textContent).toContain("report.pdf");
          expect(panel.textContent).toContain("3 pages");
          expect(panel.textContent).toContain("No changes yet");
          const download = panel.querySelector("[data-hm-panel-download]") as HTMLButtonElement;
          expect(download.textContent).toBe("Download PDF");
          // The primary action ends the column's content, above the host's footer.
          expect(panel.lastElementChild?.contains(download)).toBe(true);
          expect(panel.querySelector(".hm-pdf-editor-panel-foot .hm-button--secondary")).toBeNull();

          await act(() =>
            userEvent.click(container.querySelector('[data-hm-page-key="p2"]') as HTMLElement),
          );
          expect(panel.textContent).toContain("1 page selected");
          await act(() => userEvent.click(tool(container, "pdf.rotate-right")));
          expect(panel.textContent).toContain("Edited · not saved yet");

          await act(() => userEvent.click(download));
          await waitFor(() => expect(caught.downloads).toHaveLength(1));
          await waitFor(() => expect(panel.textContent).toContain("Downloaded · safe to leave"));
          // It stays, to download again, and offers another document.
          expect(download.textContent).toBe("Download PDF");
          expect(panel.querySelector(".hm-pdf-editor-panel-foot")?.textContent).toContain(
            "Edit another PDF",
          );
          // The next edit makes the saved copy out of date, and so does an
          // undo that goes back past it, to the plan the file opened with.
          await act(() => userEvent.click(tool(container, "pdf.rotate-right")));
          expect(panel.textContent).toContain("Edited · not saved yet");
          expect(panel.textContent).not.toContain("Edit another PDF");
          await act(() => userEvent.click(tool(container, "pdf.undo")));
          await act(() => userEvent.click(tool(container, "pdf.undo")));
          expect(panel.textContent).toContain("Edited · not saved yet");
        } finally {
          caught.restore();
        }
      });

      it("keeps the document's facts when the host leaves out the tools", async () => {
        const { mounted, handle } = setUp({ toolbar: [] });
        const container = await mounted;
        await act(() => handle.current?.open(pdfFile(2, "report.pdf")));
        const panel = container.querySelector(".hm-pdf-editor-panel") as HTMLElement;
        expect(panel.textContent).toContain("report.pdf");
        expect(panel.textContent).toContain("2 pages");
        expect(panel.querySelector("button")).toBeNull();
      });

      it("says Exported once the host's onExport has the bytes", async () => {
        const onExport = vi.fn();
        const { mounted, handle } = setUp({ onExport });
        const container = await mounted;
        await act(() => handle.current?.open(pdfFile(2)));
        const panel = container.querySelector(".hm-pdf-editor-panel") as HTMLElement;
        await act(() =>
          userEvent.click(panel.querySelector("[data-hm-panel-download]") as HTMLElement),
        );
        await waitFor(() => expect(onExport).toHaveBeenCalledOnce());
        await waitFor(() => expect(panel.textContent).toContain("Exported · safe to leave"));
      });

      it("names bytes document.pdf, and follows the host's downloadName", async () => {
        const caught = catchDownloads();
        try {
          const first = setUp();
          const container = await first.mounted;
          await act(() => first.handle.current?.open(fakePdf(1)));
          await act(() => userEvent.click(tool(container, "pdf.download")));
          await waitFor(() =>
            expect(caught.downloads.map((d) => d.name)).toEqual(["document.pdf"]),
          );
          await cleanUp();

          const downloadName = vi.fn(() => "../Q3 summary");
          const second = setUp({ downloadName });
          const other = await second.mounted;
          await act(() => second.handle.current?.open(pdfFile(3, "report.pdf")));
          await act(() => userEvent.click(tool(other, "pdf.download")));
          await waitFor(() => expect(caught.downloads).toHaveLength(2));
          expect(caught.downloads[1]?.name).toBe("Q3 summary.pdf");
          expect(downloadName).toHaveBeenCalledWith({ sourceName: "report.pdf", pageCount: 3 });
        } finally {
          caught.restore();
        }
      });

      it("hands the bytes to onExport instead of downloading", async () => {
        const caught = catchDownloads();
        try {
          const onExport = vi.fn();
          const { mounted, handle } = setUp({ onExport });
          const container = await mounted;
          await act(() => handle.current?.open(pdfFile(2, "report.pdf")));
          await act(() => userEvent.click(tool(container, "pdf.download")));
          await waitFor(() => expect(onExport).toHaveBeenCalledOnce());
          const [bytes, info] = onExport.mock.calls[0] as [Uint8Array, unknown];
          expect(bytes).toBeInstanceOf(Uint8Array);
          expect(bytes.byteLength).toBeGreaterThan(0);
          expect(info).toEqual({ fileName: "report.pdf", pageCount: 2 });
          expect(caught.downloads).toEqual([]);
          await announced(container, "The PDF is ready.");
        } finally {
          caught.restore();
        }
      });

      it("is busy while it builds: it can't run twice, and offers Cancel after a second", async () => {
        const caught = catchDownloads();
        const held = heldProcessor();
        try {
          const { mounted, handle } = setUp({ processor: held.processor });
          const container = await mounted;
          await act(() => handle.current?.open(fakePdf(2)));
          // An edit, so the processor builds the document.
          await act(async () =>
            handle.current?.session.execute({ type: "pdf.rotatePages", pages: ["p1"], angle: 90 }),
          );
          const button = tool(container, "pdf.download");
          await act(() => userEvent.click(button));
          expect(statusText(container)).toBe("Preparing the PDF…");
          expect(editor(container)?.getAttribute("aria-busy")).toBe("true");
          expect(disabled(button)).toBe(true);
          expect(document.activeElement).toBe(button);
          // Playwright won't click an aria-disabled button, so the click is
          // dispatched directly: ui's button must ignore it.
          await act(async () => button.click());
          await act(() => userEvent.keyboard("{Enter}"));
          expect(held.builds.started).toBe(1);
          expect(container.querySelector(".hm-pdf-editor-saving button")).toBeNull();

          // It appears once the save has taken a second.
          await waitFor(
            () => expect(container.querySelector(".hm-pdf-editor-saving button")).not.toBeNull(),
            { timeout: 3_000 },
          );
          const cancel = container.querySelector(
            ".hm-pdf-editor-saving button",
          ) as HTMLButtonElement;
          expect(cancel.textContent).toBe("Cancel");
          await act(() => userEvent.click(cancel));
          await waitFor(() => expect(statusText(container)).toBeNull());
          // Cancelling ends quietly: no alert, nothing saved.
          expect(alertText(container)).toBeNull();
          expect(caught.downloads).toEqual([]);
          expect(disabled(button)).toBe(false);
          expect(editor(container)?.getAttribute("aria-busy")).toBe("false");
        } finally {
          held.release();
          caught.restore();
        }
      });

      it("says why when the build fails, and saves nothing", async () => {
        const caught = catchDownloads();
        const held = heldProcessor(new PdfError("PROCESSING_FAILED", "<b>from the worker</b>"));
        try {
          const { mounted, handle } = setUp({ processor: held.processor });
          const container = await mounted;
          await act(() => handle.current?.open(fakePdf(2)));
          await act(async () =>
            handle.current?.session.execute({ type: "pdf.rotatePages", pages: ["p1"], angle: 90 }),
          );
          const button = tool(container, "pdf.download");
          await act(() => userEvent.click(button));
          held.release();
          await waitFor(() =>
            expect(alertText(container)).toBe(
              "Something went wrong while processing this PDF. Please try again.",
            ),
          );
          expect(caught.downloads).toEqual([]);
          expect(document.activeElement).toBe(button);
        } finally {
          caught.restore();
        }
      });

      it("says the PDF couldn't be saved when onExport fails, until the next document opens", async () => {
        const onExport = vi.fn(async () => {
          throw new Error("The host's storage is full.");
        });
        const { mounted, handle } = setUp({ onExport });
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(2)));
        await act(() => userEvent.click(tool(container, "pdf.download")));
        await waitFor(() =>
          expect(alertText(container)).toBe("The PDF couldn't be saved. Please try again."),
        );
        await act(() => handle.current?.open(fakePdf(1)));
        expect(alertText(container)).toBeNull();
      });

      it("cancels a running save when another document opens", async () => {
        const caught = catchDownloads();
        const held = heldProcessor();
        try {
          const { mounted, handle } = setUp({ processor: held.processor });
          const container = await mounted;
          await act(() => handle.current?.open(fakePdf(2)));
          await act(async () =>
            handle.current?.session.execute({ type: "pdf.rotatePages", pages: ["p1"], angle: 90 }),
          );
          await act(() => userEvent.click(tool(container, "pdf.download")));
          expect(statusText(container)).toBe("Preparing the PDF…");
          await act(() => handle.current?.open(fakePdf(1)));
          await waitFor(() => expect(statusText(container)).toBeNull());
          held.release();
          expect(alertText(container)).toBeNull();
          expect(caught.downloads).toEqual([]);
        } finally {
          caught.restore();
        }
      });

      it("leaves Ctrl+S and \u2318S to the browser", async () => {
        const caught = catchDownloads();
        const seen: boolean[] = [];
        const record = (event: KeyboardEvent) => {
          if (event.key.toLowerCase() === "s") seen.push(event.defaultPrevented);
        };
        window.addEventListener("keydown", record);
        try {
          const { mounted, handle } = setUp();
          const container = await mounted;
          await act(() => handle.current?.open(fakePdf(2)));
          (container.querySelector(".hm-pdf-viewer") as HTMLElement).focus();
          await act(() => userEvent.keyboard("{Control>}s{/Control}{Meta>}s{/Meta}"));
          expect(seen).toEqual([false, false]);
          expect(statusText(container)).toBeNull();
          expect(caught.downloads).toEqual([]);
        } finally {
          window.removeEventListener("keydown", record);
          caught.restore();
        }
      });
    });

    describe("deleting pages (docs/adr/0008)", () => {
      const option = (container: HTMLElement, key: string) =>
        container.querySelector<HTMLElement>(
          `[role="option"][data-hm-page-key="${key}"]`,
        ) as HTMLElement;
      const pageKeys = (handle: { current: PdfEditorHandle | null }) =>
        handle.current?.session.getSnapshot().plan.pages.map((page) => page.key);

      it("deletes the selection with Delete in the thumbnails, says so, and keeps focus in the list", async () => {
        const { mounted, handle, changes } = setUp();
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(4)));
        await act(() => userEvent.click(option(container, "p2")));
        await act(() => userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}"));
        expect(handle.current?.session.getSnapshot().selection).toEqual(["p2", "p3"]);

        await act(() => userEvent.keyboard("{Delete}"));
        expect(pageKeys(handle)).toEqual(["p1", "p4"]);
        expect(changes.at(-1)).toEqual({ reason: "edit", pageCount: 2 });
        await announced(container, "Deleted 2 pages.");
        // The page that took the first deleted page's place is chosen, and
        // focus moved to it, rather than falling to the page's body.
        expect(handle.current?.session.getSnapshot()).toMatchObject({
          selection: ["p4"],
          currentPage: "p4",
        });
        expect(document.activeElement).toBe(option(container, "p4"));
      });

      it("deletes with Backspace too, and undo brings back the pages and the selection", async () => {
        const { mounted, handle } = setUp();
        const container = await mounted;
        // A page that isn't the last, so the viewer can always scroll it to
        // where it reports the current page, however narrow its column is.
        await act(() => handle.current?.open(fakePdf(4)));
        await act(() => userEvent.click(option(container, "p3")));
        await act(() => userEvent.keyboard("{Backspace}"));
        expect(pageKeys(handle)).toEqual(["p1", "p2", "p4"]);
        expect(document.activeElement).toBe(option(container, "p4"));

        await act(() => userEvent.keyboard("{Control>}z{/Control}"));
        expect(pageKeys(handle)).toEqual(["p1", "p2", "p3", "p4"]);
        expect(handle.current?.session.getSnapshot()).toMatchObject({
          selection: ["p3"],
          currentPage: "p3",
        });
        await announced(container, "Undone.");
      });

      it("ignores the delete keys outside the thumbnails, and with modifiers", async () => {
        const { mounted, handle } = setUp();
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(3)));
        (container.querySelector(".hm-pdf-viewer") as HTMLElement).focus();
        await act(() => userEvent.keyboard("{Delete}{Backspace}"));
        await act(() => userEvent.click(option(container, "p2")));
        await act(() => userEvent.keyboard("{Alt>}{Delete}{/Alt}{Shift>}{Backspace}{/Shift}"));
        expect(pageKeys(handle)).toEqual(["p1", "p2", "p3"]);
      });

      it("never deletes the last page, and its button keeps focus once disabled", async () => {
        const { mounted, handle } = setUp();
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(2)));
        const button = tool(container, "pdf.delete-pages");
        await act(() => userEvent.click(button));
        expect(pageKeys(handle)).toEqual(["p2"]);
        await announced(container, "Deleted 1 page.");
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(document.activeElement).toBe(button);

        await act(() => userEvent.keyboard("{Enter}"));
        await act(() => userEvent.click(option(container, "p2")));
        await act(() => userEvent.keyboard("{Delete}"));
        expect(pageKeys(handle)).toEqual(["p2"]);
      });

      it("prevents the keys' defaults in the thumbnails, so the page neither scrolls nor navigates, and leaves a host's field alone", async () => {
        // A host page that can scroll, with a history entry to go back to,
        // so a Backspace that went back or scrolled would show (docs/adr/0008).
        const spacer = document.createElement("div");
        spacer.style.height = "4000px";
        const field = document.createElement("input");
        field.type = "text";
        field.setAttribute("aria-label", "Host's own field");
        document.body.prepend(field);
        const seen: { key: string; prevented: boolean; inField: boolean }[] = [];
        const record = (event: KeyboardEvent) => {
          if (event.key === "Delete" || event.key === "Backspace") {
            seen.push({
              key: event.key,
              prevented: event.defaultPrevented,
              inField: event.target === field,
            });
          }
        };
        // Bubbling to the window, so it runs after the editor's handlers.
        window.addEventListener("keydown", record);
        const url = location.href;
        history.pushState({ test: "delete keys" }, "", "#delete-keys");
        try {
          const { mounted, handle } = setUp();
          const container = await mounted;
          await act(() => handle.current?.open(fakePdf(4)));
          // Below the editor, so the page scrolls; the editor stays in view.
          document.body.append(spacer);
          // Chosen with the pointer, so p2 is selected and focused; the page
          // is scrolled afterwards, so only the keys could move it.
          await act(() => userEvent.click(option(container, "p2")));
          window.scrollTo(0, 40);
          const scrolled = window.scrollY;
          expect(scrolled).toBeGreaterThan(0);
          await act(() => userEvent.keyboard("{Delete}"));
          await act(() => userEvent.keyboard("{Backspace}"));
          expect(pageKeys(handle)).toEqual(["p1", "p4"]);
          expect(seen).toEqual([
            { key: "Delete", prevented: true, inField: false },
            { key: "Backspace", prevented: true, inField: false },
          ]);
          expect(location.hash).toBe("#delete-keys");
          expect(window.scrollY).toBe(scrolled);

          // In the host's field, the keys edit the text and nothing else.
          seen.length = 0;
          await act(() => userEvent.click(field));
          await act(() => userEvent.keyboard("abc{ArrowLeft}{Backspace}{Delete}"));
          expect(field.value).toBe("a");
          expect(seen).toEqual([
            { key: "Backspace", prevented: false, inField: true },
            { key: "Delete", prevented: false, inField: true },
          ]);
          expect(pageKeys(handle)).toEqual(["p1", "p4"]);
          expect(location.hash).toBe("#delete-keys");
        } finally {
          window.removeEventListener("keydown", record);
          history.replaceState(null, "", url);
          window.scrollTo(0, 0);
          spacer.remove();
          field.remove();
        }
      });

      it("leaves the keys alone when the host leaves the tool out", async () => {
        const { mounted, handle } = setUp({ tools: ["pdf.open", "pdf.undo", "pdf.redo"] });
        const container = await mounted;
        await act(() => handle.current?.open(fakePdf(3)));
        expect(tool(container, "pdf.delete-pages")).toBeNull();
        await act(() => userEvent.click(option(container, "p2")));
        await act(() => userEvent.keyboard("{Delete}"));
        expect(pageKeys(handle)).toEqual(["p1", "p2", "p3"]);
      });
    });

    it("takes its shortcuts while focus is in the editor, and only then", async () => {
      const { mounted, handle } = setUp();
      const container = await mounted;
      const outside = document.createElement("button");
      document.body.append(outside);
      try {
        await act(() => handle.current?.open(fakePdf(2)));
        (container.querySelector(".hm-pdf-viewer") as HTMLElement).focus();
        await act(() => userEvent.keyboard("]"));
        expect(rotations(handle)).toEqual([90, 0]);
        await act(() => userEvent.keyboard("{Control>}z{/Control}"));
        expect(rotations(handle)).toEqual([0, 0]);
        // "[[" types "[": a single one starts a key descriptor.
        await act(() => userEvent.keyboard("[["));
        expect(rotations(handle)).toEqual([270, 0]);

        outside.focus();
        await act(() => userEvent.keyboard("]"));
        expect(rotations(handle)).toEqual([270, 0]);
      } finally {
        outside.remove();
      }
    });

    it("opens a PDF from the open tool", async () => {
      const { mounted, changes } = setUp();
      const container = await mounted;
      const picker = container.querySelector<HTMLInputElement>(
        ':scope > .hm-pdf-editor > input[type="file"]',
      ) as HTMLInputElement;
      const clicked = vi.fn();
      picker.addEventListener("click", (event) => {
        // The test chooses the file itself, so no system picker opens.
        event.preventDefault();
        clicked();
      });
      await act(() => userEvent.click(tool(container, "pdf.open")));
      expect(clicked).toHaveBeenCalledOnce();
      await act(() => userEvent.upload(picker, pdfFile(2)));
      await settle(container, "ready");
      expect(changes).toEqual([{ reason: "open", pageCount: 2, fileName: "report.pdf" }]);
    });

    it("shows the chosen tools in the chosen groups, and hides them with an empty toolbar", async () => {
      const ids = (container: HTMLElement) =>
        [...container.querySelectorAll<HTMLElement>("[data-tool], [data-hm-tool-id]")].map(
          (button) => button.dataset["tool"] ?? button.dataset["hmToolId"],
        );
      const chosen = setUp({ tools: ["pdf.undo", "pdf.redo"] });
      const container = await chosen.mounted;
      expect(ids(container)).toEqual(["pdf.undo", "pdf.redo"]);
      // No page tool, so no tools panel.
      expect(container.querySelector("nav")).toBeNull();
      await cleanUp();

      const grouped = setUp({ toolbar: [["pdf.rotate-right", "pdf.rotate-left"], ["pdf.undo"]] });
      const regrouped = await grouped.mounted;
      expect(ids(regrouped)).toEqual(["pdf.undo", "pdf.rotate-right", "pdf.rotate-left"]);
      await cleanUp();

      const hidden = setUp({ toolbar: [] });
      const bare = await hidden.mounted;
      expect(ids(bare)).toEqual([]);
      expect(bare.querySelector("nav")).toBeNull();
      // The shortcuts stay.
      await act(() => hidden.handle.current?.open(fakePdf(1)));
      (bare.querySelector(".hm-pdf-viewer") as HTMLElement).focus();
      await act(() => userEvent.keyboard("]"));
      expect(rotations(hidden.handle)).toEqual([90]);
    });

    it("throws for a tool it doesn't know", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        await expect(setUp({ tools: ["pdf.nothing"] }).mounted).rejects.toThrow(TypeError);
      } finally {
        errors.mockRestore();
      }
    });

    it("takes the host's icons over its own", async () => {
      const { mounted } = setUp({ icons: { undo: Star } });
      const container = await mounted;
      expect(tool(container, "pdf.undo").querySelector('[data-testid="star"]')).not.toBeNull();
    });
  });

  it("gives its own components and ui's one set of text, with the host's overrides (sdk-core ADR 0046)", async () => {
    const { mounted } = setUp({
      icons: { undo: Labelled },
      locale: "de",
      messages: { "editor.start.choose": "PDF auswählen", "spinner.label": "Wird geladen" },
    });
    const container = await mounted;
    expect(button(container)?.textContent).toBe("PDF auswählen");
    expect(container.querySelector('[data-testid="labelled"]')?.getAttribute("aria-label")).toBe(
      "Wird geladen",
    );
  });

  it("opens and exports with a relative assetsUrl, served by this origin", async () => {
    const handle = createRef<PdfEditorHandle>();
    const container = await mount(<PdfEditor ref={handle} assetsUrl="/hm-test-assets/" />);
    await act(() => handle.current?.open(fakePdf(1)).catch(() => {}));
    // A fake PDF isn't a real one: pdf.js, loaded from /hm-test-assets/,
    // says so, which proves the relative URL resolved in the browser.
    expect(editor(container)?.dataset["hmStatus"]).toBe("error");
    await act(() => handle.current?.open(jpxPdf()));
    await settle(container, "ready");
    const [first] = handle.current?.session.getSnapshot().plan.pages ?? [];
    await act(async () =>
      handle.current?.session.execute({
        type: "pdf.rotatePages",
        pages: [first?.key ?? ""],
        angle: 90,
      }),
    );
    const bytes = await act(() => handle.current?.export());
    expect(new TextDecoder().decode(bytes?.slice(0, 5))).toBe("%PDF-");
  });

  it("refuses an assetsUrl with a query as soon as it renders in the browser", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(mount(<PdfEditor assetsUrl="/hm-test-assets/?v=2" />)).rejects.toThrow(
        TypeError,
      );
    } finally {
      errors.mockRestore();
    }
  });

  it("renders on a server and hydrates without warnings (ADR 0007)", async () => {
    await loadStyles();
    const tree = <PdfEditor engine={createFakeEngine()} processor={createFakeProcessor()} />;
    const html = renderToString(tree);
    expect(html).toContain("Select PDF file");
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree);
    });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    act(() => root?.unmount());
    container.remove();
  });
});
