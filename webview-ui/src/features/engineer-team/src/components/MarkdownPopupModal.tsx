// Pro VS Code-style Markdown & Pack Document Popup Modal (modeled after skills/VsCodeMarkdownEditorModal):
// Supports Split | Preview | Source modes, GFM rendering via react-markdown + remark-gfm,
// line-numbered source inspector, Copy, Download, Esc to close, and VS Code status bar footer.

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Check,
  Code2,
  Columns,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  X,
} from "lucide-react";

type PopupViewMode = "split" | "preview" | "source";

export interface MarkdownPopupModalProps {
  open: boolean;
  title: string;
  filePath: string;
  content: string;
  theme?: "light" | "dark";
  onClose: () => void;
  onCopyToast?: (message: string) => void;
}

export function MarkdownPopupModal({
  open,
  title,
  filePath,
  content,
  theme = "light",
  onClose,
  onCopyToast,
}: MarkdownPopupModalProps) {
  const isMarkdown = /\.(md|mdc|markdown)$/i.test(filePath || title);
  const isHtml = /\.(html|htm)$/i.test(filePath || title);
  const hasRichPreview = isMarkdown || isHtml;
  const [viewMode, setViewMode] = useState<PopupViewMode>(hasRichPreview ? "split" : "source");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setViewMode(isHtml ? "preview" : isMarkdown ? "split" : "source");
    setCopied(false);
  }, [filePath, title, isMarkdown, isHtml, open]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const lines = useMemo(() => content.split("\n"), [content]);
  const lineCount = lines.length;
  const charCount = content.length;

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(content).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
        onCopyToast?.(`Copied ${title}`);
      });
    }
  };

  const handleDownload = () => {
    const filename = (filePath.split("/").pop() || title || "document.md").trim();
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onCopyToast?.(`Downloaded ${filename}`);
  };

  if (!open) return null;

  const modalUi = (
    <div
      className="et-root"
      data-et-theme={theme}
      role="dialog"
      aria-modal="true"
      aria-label={`Document viewer: ${title}`}
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 99999,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        boxSizing: "border-box",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "94vw",
          maxWidth: 1320,
          height: "88vh",
          background: "var(--et-surface)",
          color: "var(--et-text)",
          border: "1px solid var(--et-border-strong)",
          borderRadius: "var(--et-radius-lg)",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.28)",
          overflow: "hidden",
        }}
      >
        {/* VS Code Tab Bar Header */}
        <div
          style={{
            height: 46,
            background: "var(--et-surface-subtle)",
            borderBottom: "1px solid var(--et-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 12px 0 0",
            gap: 10,
            userSelect: "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <div
              style={{
                height: 46,
                padding: "0 14px",
                background: "var(--et-surface)",
                borderTop: "3px solid var(--et-accent)",
                borderRight: "1px solid var(--et-border)",
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 700,
                color: "var(--et-text)",
                flexShrink: 0,
              }}
            >
              {isMarkdown ? (
                <FileText size={15} color="var(--et-accent)" />
              ) : (
                <FileCode2 size={15} color="var(--et-warning)" />
              )}
              <span style={{ whiteSpace: "nowrap" }}>{title}</span>
            </div>
            <span
              style={{
                fontSize: 11,
                color: "var(--et-accent)",
                background: "var(--et-accent-subtle)",
                border: "1px solid var(--et-border)",
                padding: "2px 8px",
                borderRadius: 4,
                fontFamily: "var(--et-mono)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: 420,
              }}
              title={filePath}
            >
              {filePath}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {hasRichPreview && (
              <div
                style={{
                  display: "flex",
                  background: "var(--et-surface)",
                  border: "1px solid var(--et-border-strong)",
                  borderRadius: "var(--et-radius-sm)",
                  overflow: "hidden",
                }}
              >
                {(
                  [
                    { id: "split", label: "Split", Icon: Columns },
                    { id: "preview", label: "Preview", Icon: Eye },
                    { id: "source", label: "Source", Icon: Code2 },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = viewMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setViewMode(id)}
                      style={{
                        padding: "5px 10px",
                        background: active ? "var(--et-accent)" : "transparent",
                        color: active ? "#ffffff" : "var(--et-text-muted)",
                        border: "none",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      <Icon size={13} /> {label}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={handleCopy}
              title="Copy content"
              style={{
                padding: "5px 10px",
                fontSize: 11.5,
                fontWeight: 600,
                background: "var(--et-surface)",
                color: "var(--et-text)",
                border: "1px solid var(--et-border-strong)",
                borderRadius: "var(--et-radius-sm)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              {copied ? <Check size={12} color="var(--et-success)" /> : <Copy size={12} />}
              {copied ? "Copied" : "Copy"}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              title="Download file"
              style={{
                padding: "5px 10px",
                fontSize: 11.5,
                fontWeight: 600,
                background: "var(--et-surface)",
                color: "var(--et-text)",
                border: "1px solid var(--et-border-strong)",
                borderRadius: "var(--et-radius-sm)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Download size={12} /> Download
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document popup"
              title="Close (Esc)"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--et-text-muted)",
                cursor: "pointer",
                padding: 6,
                display: "flex",
                alignItems: "center",
                borderRadius: "var(--et-radius-sm)",
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body: Split / Preview / Source */}
        <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>
          {(viewMode === "source" || viewMode === "split" || !hasRichPreview) && (
            <div
              style={{
                flex: 1,
                overflow: "auto",
                borderRight: viewMode === "split" && hasRichPreview ? "1px solid var(--et-border)" : "none",
                background: "var(--et-surface-subtle)",
                fontFamily: "var(--et-mono)",
                fontSize: 12,
                lineHeight: 1.65,
                padding: "14px 0",
              }}
            >
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  {lines.map((lineText, idx) => (
                    <tr key={idx}>
                      <td
                        style={{
                          width: 44,
                          padding: "0 12px 0 10px",
                          textAlign: "right",
                          color: "var(--et-text-muted)",
                          opacity: 0.55,
                          userSelect: "none",
                          verticalAlign: "top",
                          fontSize: 11,
                        }}
                      >
                        {idx + 1}
                      </td>
                      <td
                        style={{
                          padding: "0 16px 0 4px",
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                          color: "var(--et-text)",
                        }}
                      >
                        {lineText || " "}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(viewMode === "preview" || viewMode === "split") && isMarkdown && (
            <div
              className="et-markdown"
              style={{
                flex: 1,
                overflow: "auto",
                padding: "22px 28px",
                background: "var(--et-surface)",
              }}
            >
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
            </div>
          )}

          {(viewMode === "preview" || viewMode === "split") && isHtml && (
            <iframe
              title={title}
              sandbox="allow-scripts"
              srcDoc={content}
              style={{
                flex: 1,
                width: "100%",
                height: "100%",
                border: "none",
                background: "#ffffff",
              }}
            />
          )}
        </div>

        {/* Bottom VS Code Status Bar */}
        <div
          style={{
            height: 24,
            background: "var(--et-accent)",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 12px",
            fontSize: 11,
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span>Spaces: 2</span>
            <span>UTF-8</span>
            <span>
              {isMarkdown
                ? "Markdown (GFM)"
                : isHtml
                  ? "Static HTML (Sandboxed)"
                  : filePath.endsWith(".json")
                    ? "JSON Schema"
                    : "Config"}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span>{lineCount} lines</span>
            <span>{charCount} chars</span>
            <span>Engineer Team Document Viewer</span>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(modalUi, document.body);
  }
  return modalUi;
}
