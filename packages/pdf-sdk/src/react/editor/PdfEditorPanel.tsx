import { Button, type IconComponent } from "@hussmartinez/ui/react";
import type { ReactNode } from "react";
import { usePdfMessages } from "../hooks.js";

/** Where the open document is, as far as saving goes. */
export type PdfPanelStatus = "unchanged" | "edited" | "downloaded" | "exported";

interface PanelProps {
  readonly fileName: string | undefined;
  readonly pageCount: number;
  readonly selectedCount: number;
  readonly status: PdfPanelStatus;
  /** The primary action. Given only where the download tool is kept: the facts show without it. */
  readonly download:
    | {
        readonly icon: IconComponent | undefined;
        readonly disabled: boolean;
        readonly onClick: () => void;
      }
    | undefined;
  /** Opens another document. Given only where the open tool is kept and it can run. */
  readonly onAnother: (() => void) | undefined;
  readonly className: string;
}

/**
 * The properties column's content (docs/adr/0014): what the open document is
 * (its file, pages and selection), where saving is, and after them the one
 * big primary action, "Download PDF", which stays after a save so it can be
 * done again. A host that leaves out the tools keeps the facts, and loses
 * only the actions. The tools themselves act at once and have no options, so
 * they stay in the tools panel (docs/adr/0012). It states what changed and
 * what was saved; the toasts already speak those, so none of it is a live
 * region.
 */
export function PdfEditorPanel(props: PanelProps): ReactNode {
  const { fileName, pageCount, selectedCount, status, download, onAnother, className } = props;
  const messages = usePdfMessages();
  const Icon = download?.icon;
  const saved = status === "downloaded" || status === "exported";
  return (
    <div className={className} data-hm-save={status}>
      <div className="hm-pdf-editor-panel-body">
        <p className="hm-pdf-editor-panel-title">{messages.t("panel.title")}</p>
        <dl className="hm-pdf-editor-panel-facts">
          {fileName ? (
            <div>
              <dt>{messages.t("panel.file")}</dt>
              <dd className="hm-pdf-editor-panel-file">{fileName}</dd>
            </div>
          ) : null}
          <div>
            <dt>{messages.t("thumbnails.label")}</dt>
            <dd>
              {messages.t("panel.pages", { count: pageCount })}
              {selectedCount > 0 ? (
                <span className="hm-pdf-editor-panel-selected">
                  {messages.t("panel.selected", { count: selectedCount })}
                </span>
              ) : null}
            </dd>
          </div>
        </dl>
        <p className="hm-pdf-editor-panel-status">{messages.t(`panel.status.${status}`)}</p>
      </div>
      {download || (saved && onAnother) ? (
        <div className="hm-pdf-editor-panel-foot">
          {download ? (
            <Button
              variant="primary"
              classNames={{ root: "hm-pdf-editor-panel-download" }}
              data-hm-panel-download=""
              startIcon={Icon ? <Icon /> : null}
              disabled={download.disabled}
              // It keeps focus while it saves (docs/adr/0009).
              focusableWhenDisabled
              onClick={download.onClick}
            >
              {messages.t("panel.download")}
            </Button>
          ) : null}
          {saved && onAnother ? (
            <Button variant="secondary" onClick={onAnother}>
              {messages.t("panel.another")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
