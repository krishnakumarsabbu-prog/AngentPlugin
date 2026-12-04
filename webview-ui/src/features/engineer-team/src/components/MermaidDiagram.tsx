// Lazy-loaded Mermaid diagram viewer with zoom, copy, and evidence popover (A5).

import { useEffect, useId, useState } from "react";
import { Check, Copy, FileText, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import { Badge, Button, Card } from "../ui/primitives";
import type { GeneratedDiagram } from "../report/ArchitectureDiagramGenerator";

export function MermaidDiagram({
  diagram,
  theme = "light",
}: {
  diagram: GeneratedDiagram;
  theme?: "light" | "dark";
}) {
  const reactId = useId().replace(/[:]/g, "_");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);

  useEffect(() => {
    let active = true;
    setError(null);
    void (async () => {
      try {
        const mod = await import("mermaid");
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: theme === "dark" ? "dark" : "default",
          securityLevel: "strict",
        });
        const rendered = await mermaid.render(`et_mmd_${reactId}`, diagram.mermaid);
        if (active) setSvg(rendered.svg);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      active = false;
    };
  }, [diagram.mermaid, reactId, theme]);

  return (
    <Card>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--et-text)" }}>{diagram.title}</div>
          <div style={{ fontSize: 12, color: "var(--et-text-muted)", marginTop: 2 }}>{diagram.description}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Button variant="ghost" size="sm" ariaLabel="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}>
            <ZoomOut size={13} />
          </Button>
          <span style={{ fontSize: 11, fontFamily: "var(--et-mono)", minWidth: 38, textAlign: "center" }}>
            {Math.round(zoom * 100)}%
          </span>
          <Button variant="ghost" size="sm" ariaLabel="Zoom in" onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}>
            <ZoomIn size={13} />
          </Button>
          <Button variant="ghost" size="sm" ariaLabel="Reset zoom" onClick={() => setZoom(1)}>
            <RotateCcw size={13} />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void navigator.clipboard?.writeText(diagram.mermaid);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy Mermaid"}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setShowEvidence((v) => !v)}>
            <FileText size={12} /> Evidence ({diagram.evidencePaths.length})
          </Button>
        </div>
      </div>

      {showEvidence && (
        <div
          role="region"
          aria-label={`Evidence for ${diagram.title}`}
          style={{
            marginBottom: 10,
            padding: 10,
            borderRadius: "var(--et-radius-sm)",
            background: "var(--et-surface-subtle)",
            border: "1px solid var(--et-border)",
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
          }}
        >
          {diagram.evidencePaths.length === 0 ? (
            <span style={{ fontSize: 11.5, color: "var(--et-text-muted)" }}>No file paths recorded.</span>
          ) : (
            diagram.evidencePaths.map((p) => (
              <Badge key={p} mono>
                {p}
              </Badge>
            ))
          )}
        </div>
      )}

      <div
        style={{
          overflow: "auto",
          borderRadius: "var(--et-radius-md)",
          border: "1px solid var(--et-border)",
          background: "var(--et-surface-subtle)",
          padding: 14,
          minHeight: 160,
        }}
      >
        {svg ? (
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
              display: "inline-block",
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <div>
            {error && (
              <div style={{ fontSize: 11.5, color: "var(--et-warning)", marginBottom: 8 }}>
                Diagram preview fallback ({error})
              </div>
            )}
            <pre
              style={{
                margin: 0,
                fontFamily: "var(--et-mono)",
                fontSize: 11.5,
                color: "var(--et-text)",
                whiteSpace: "pre-wrap",
              }}
            >
              {diagram.mermaid}
            </pre>
          </div>
        )}
      </div>
    </Card>
  );
}
