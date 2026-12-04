// Engineer Team Pack Design System Primitives (C4).
// Zero `any`, accessible ARIA roles, keyboard navigation, light & dark token support.

import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";

export function Button({
  variant = "secondary",
  size = "md",
  children,
  onClick,
  disabled,
  title,
  type = "button",
  style,
  ariaLabel,
}: {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
  style?: React.CSSProperties;
  ariaLabel?: string;
}) {
  return (
    <button
      type={type}
      className={`et-btn et-btn-${variant} et-btn-${size}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      style={style}
    >
      {children}
    </button>
  );
}

export function Card({
  children,
  style,
  padding,
}: {
  children: ReactNode;
  style?: React.CSSProperties;
  padding?: string | number;
}) {
  return (
    <div className="et-card" style={{ ...(padding !== undefined ? { padding } : {}), ...style }}>
      {children}
    </div>
  );
}

export function Badge({
  tone = "default",
  children,
  title,
  mono,
}: {
  tone?: "default" | "accent" | "success" | "warning" | "error" | "info";
  children: ReactNode;
  title?: string;
  mono?: boolean;
}) {
  const palette: Record<string, { bg: string; fg: string; border: string }> = {
    default: { bg: "var(--et-surface-subtle)", fg: "var(--et-text-muted)", border: "var(--et-border)" },
    accent: { bg: "var(--et-accent-subtle)", fg: "var(--et-accent)", border: "transparent" },
    success: { bg: "var(--et-success-bg)", fg: "var(--et-success)", border: "var(--et-success-border)" },
    warning: { bg: "var(--et-warning-bg)", fg: "var(--et-warning)", border: "var(--et-warning-border)" },
    error: { bg: "var(--et-error-bg)", fg: "var(--et-error)", border: "var(--et-error-border)" },
    info: { bg: "var(--et-info-bg)", fg: "var(--et-info)", border: "var(--et-info-border)" },
  };
  const c = palette[tone];
  return (
    <span
      title={title}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 600,
        lineHeight: 1.4,
        background: c.bg,
        color: c.fg,
        border: `1px solid ${c.border}`,
        fontFamily: mono ? "var(--et-mono)" : "inherit",
      }}
    >
      {children}
    </span>
  );
}

export interface TabDef {
  id: string;
  label: string;
  count?: number;
  icon?: ReactNode;
}

export function Tabs({
  tabs,
  activeId,
  onChange,
  ariaLabel = "Section tabs",
}: {
  tabs: TabDef[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 4,
        borderBottom: "1px solid var(--et-border)",
        paddingBottom: 8,
      }}
    >
      {tabs.map((t) => {
        const active = t.id === activeId;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`et-btn et-btn-sm ${active ? "et-btn-primary" : "et-btn-ghost"}`}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.count !== undefined && (
              <span
                style={{
                  fontSize: 10.5,
                  padding: "0 5px",
                  borderRadius: 999,
                  background: active ? "rgba(255,255,255,0.2)" : "var(--et-surface-subtle)",
                }}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  width = 450,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="et-drawer-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="et-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width: `min(${width}px, 94vw)` }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: "14px 16px",
            borderBottom: "1px solid var(--et-border)",
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--et-text)" }}>{title}</div>
            {subtitle && (
              <div style={{ fontSize: 11.5, fontFamily: "var(--et-mono)", color: "var(--et-text-muted)", marginTop: 2 }}>
                {subtitle}
              </div>
            )}
          </div>
          <Button variant="ghost" size="sm" ariaLabel={`Close ${title}`} onClick={onClose}>
            <X size={15} />
          </Button>
        </div>
        <div style={{ flex: 1, overflow: "auto", padding: 16 }}>{children}</div>
      </aside>
    </div>
  );
}

export interface StepItem {
  id: string;
  label: string;
  blurb: string;
}

export function Stepper({
  steps,
  activeId,
  onSelect,
}: {
  steps: StepItem[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  const activeIdx = steps.findIndex((s) => s.id === activeId);
  return (
    <nav aria-label="Pipeline steps" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      {steps.map((s, idx) => {
        const done = idx < activeIdx;
        const active = idx === activeIdx;
        const clickable = idx <= activeIdx;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => clickable && onSelect(s.id)}
            disabled={!clickable}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "5px 11px",
              borderRadius: 999,
              border: `1px solid ${active ? "var(--et-accent)" : done ? "var(--et-success-border)" : "var(--et-border)"}`,
              background: active ? "var(--et-accent-subtle)" : done ? "var(--et-success-bg)" : "var(--et-surface-subtle)",
              color: active ? "var(--et-accent)" : done ? "var(--et-success)" : "var(--et-text-muted)",
              fontSize: 12,
              fontWeight: active ? 700 : 600,
              cursor: clickable ? "pointer" : "default",
            }}
            title={s.blurb}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10.5,
                fontWeight: 700,
                background: active ? "var(--et-accent)" : done ? "var(--et-success)" : "var(--et-surface)",
                color: active || done ? "#fff" : "var(--et-text-muted)",
              }}
            >
              {done ? <Check size={11} /> : idx + 1}
            </span>
            <span>{s.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span title={text} style={{ display: "inline-flex", alignItems: "center" }}>
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        padding: "28px 20px",
        textAlign: "center",
        borderRadius: "var(--et-radius-md)",
        border: "1px dashed var(--et-border-strong)",
        background: "var(--et-surface-subtle)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
      }}
    >
      <div style={{ color: "var(--et-text-muted)" }}>{icon}</div>
      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)" }}>{title}</div>
      <div style={{ fontSize: 12.5, color: "var(--et-text-muted)", maxWidth: 420 }}>{description}</div>
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

export function Skeleton({ height = 16, width = "100%" }: { height?: number; width?: string | number }) {
  return (
    <div
      aria-hidden="true"
      style={{
        height,
        width,
        borderRadius: 6,
        background: "var(--et-surface-subtle)",
        opacity: 0.75,
      }}
    />
  );
}

export function ToastBanner({
  tone = "info",
  message,
}: {
  tone?: "info" | "success" | "warning" | "error";
  message: string;
}) {
  return (
    <div
      role="status"
      style={{
        padding: "8px 12px",
        borderRadius: "var(--et-radius-sm)",
        fontSize: 12,
        background: `var(--et-${tone}-bg)`,
        color: `var(--et-${tone})`,
        border: `1px solid var(--et-${tone}-border)`,
      }}
    >
      {message}
    </div>
  );
}

export function Table({
  headers,
  rows,
}: {
  headers: string[];
  rows: ReactNode[][];
}) {
  return (
    <div style={{ overflowX: "auto", border: "1px solid var(--et-border)", borderRadius: "var(--et-radius-md)" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ background: "var(--et-surface-subtle)" }}>
            {headers.map((h) => (
              <th
                key={h}
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  fontWeight: 700,
                  color: "var(--et-text-muted)",
                  borderBottom: "1px solid var(--et-border)",
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, ri) => (
            <tr key={ri} style={{ borderBottom: ri < rows.length - 1 ? "1px solid var(--et-border)" : "none" }}>
              {cells.map((cell, ci) => (
                <td key={ci} style={{ padding: "8px 10px", color: "var(--et-text)", verticalAlign: "top" }}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CodeBlock({
  code,
  filename,
  maxHeight = 380,
}: {
  code: string;
  filename?: string;
  maxHeight?: number;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ border: "1px solid var(--et-border)", borderRadius: "var(--et-radius-md)", overflow: "hidden", background: "var(--et-surface-subtle)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid var(--et-border)", background: "var(--et-surface)" }}>
        <span style={{ fontSize: 11.5, fontFamily: "var(--et-mono)", color: "var(--et-text-muted)" }}>{filename ?? "snippet"}</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            void navigator.clipboard?.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre
        style={{
          margin: 0,
          padding: 12,
          maxHeight,
          overflow: "auto",
          fontFamily: "var(--et-mono)",
          fontSize: 11.5,
          lineHeight: 1.55,
          color: "var(--et-text)",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}
      >
        {code}
      </pre>
    </div>
  );
}

/**
 * Lightweight windowed/chunked list for long finding or file collections (C4).
 */
export function VirtualList<T>({
  items,
  pageSize = 40,
  renderItem,
  empty,
}: {
  items: T[];
  pageSize?: number;
  renderItem: (item: T, index: number) => ReactNode;
  empty?: ReactNode;
}) {
  const [limit, setLimit] = useState(pageSize);
  if (items.length === 0 && empty) return <>{empty}</>;
  const visible = items.slice(0, limit);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {visible.map((item, idx) => renderItem(item, idx))}
      {items.length > visible.length && (
        <div style={{ display: "flex", justifyContent: "center", paddingTop: 4 }}>
          <Button variant="secondary" size="sm" onClick={() => setLimit((n) => n + pageSize)}>
            Show more ({items.length - visible.length} remaining)
          </Button>
        </div>
      )}
    </div>
  );
}
