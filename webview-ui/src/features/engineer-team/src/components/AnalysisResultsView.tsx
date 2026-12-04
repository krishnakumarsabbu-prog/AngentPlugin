// Analysis Results View (A5, B1-B4): replaces the plain "Analysis complete" box.
// Displays metrics, language share bar, tech chips, severity-filtered banners,
// 10-tab intelligence view, lazy-loaded Mermaid diagrams, react-markdown document view,
// quiet Review log + optional Refine findings drawer, and primary CTA to generate the team.

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Layers,
  ShieldAlert,
  SlidersHorizontal,
  Terminal,
} from "lucide-react";
import type { AnalysisResult } from "../analyzer/core/types";
import { detectContradictions, generateIntelligenceReportMarkdown } from "../report/ReportGenerator";
import { generateArchitecture } from "../report/ArchitectureDiagramGenerator";
import { MermaidDiagram } from "./MermaidDiagram";
import { MarkdownPopupModal } from "./MarkdownPopupModal";
import { Badge, Button, Card, CodeBlock, EmptyState, Table, Tabs, VirtualList } from "../ui/primitives";
import { formatEvidenceRef, type Finding } from "../../types";

type ResultTabId =
  | "overview"
  | "architecture"
  | "tech"
  | "api-data"
  | "patterns"
  | "security"
  | "devops"
  | "commands"
  | "notes"
  | "raw";

const LANG_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#64748b"];

export function AnalysisResultsView({
  result,
  findings,
  projectRules,
  theme = "light",
  onOpenRefineDrawer,
  onContinueToTeam,
  onCopyToast,
}: {
  result: AnalysisResult;
  findings: Finding[];
  projectRules: string;
  theme?: "light" | "dark";
  onOpenRefineDrawer: () => void;
  onContinueToTeam: () => void;
  onCopyToast?: (msg: string) => void;
}) {
  const [tab, setTab] = useState<ResultTabId>("overview");
  const [viewAsDoc, setViewAsDoc] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState<Record<number, boolean>>({});
  const [popupDoc, setPopupDoc] = useState<{ title: string; filePath: string; content: string } | null>(null);

  const reportMd = useMemo(
    () => generateIntelligenceReportMarkdown(result, { projectRules, findingsOverride: findings }),
    [result, projectRules, findings],
  );
  const arch = useMemo(() => generateArchitecture(result), [result]);

  const errorAndWarn = useMemo(
    () => result.warnings.filter((w) => w.severity === "error" || w.severity === "warning"),
    [result.warnings],
  );
  const infoNotes = useMemo(() => result.warnings.filter((w) => w.severity === "info"), [result.warnings]);

  const contradictions = useMemo(() => detectContradictions(findings), [findings]);
  const hasScanError = result.warnings.some((w) => w.severity === "error");
  const usedFindings = findings.filter((f) => f.status === "accepted" || f.status === "edited");
  const excludedLow = findings.filter((f) => f.confidence === "low" && f.status !== "accepted" && f.status !== "edited");

  const needsQuickLook =
    hasScanError ||
    contradictions.length > 0 ||
    (result.repos.some((r) => r.frameworks.length > 0) && usedFindings.length === 0);

  // Aggregate language share across repos
  const languageShares = useMemo(() => {
    const totals = new Map<string, number>();
    let sum = 0;
    for (const r of result.repos) {
      for (const l of r.languages) {
        const weight = l.lines > 0 ? l.lines : l.share;
        totals.set(l.name, (totals.get(l.name) ?? 0) + weight);
        sum += weight;
      }
    }
    if (sum === 0) return [];
    return [...totals.entries()]
      .map(([name, val]) => ({ name, pct: Math.round((val / sum) * 100) }))
      .filter((x) => x.pct > 0)
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 6);
  }, [result.repos]);

  const allFrameworks = useMemo(
    () => [...new Set(result.repos.flatMap((r) => r.frameworks.map((f) => (f.version ? `${f.name} ${f.version}` : f.name))))],
    [result.repos],
  );

  const totalEndpoints = result.repos.reduce((n, r) => n + r.serverRoutes.length, 0);
  const totalEntities = result.repos.reduce((n, r) => n + r.entities.length, 0);
  const totalTests = result.repos.reduce((n, r) => n + r.tests.testFiles, 0);
  const totalWorkflows = result.repos.reduce((n, r) => n + r.ci.length, 0);

  const tabDefs = [
    { id: "overview", label: "Overview" },
    { id: "architecture", label: "Architecture", count: arch.diagrams.length },
    { id: "tech", label: "Tech stack", count: allFrameworks.length },
    { id: "api-data", label: "API and data", count: totalEndpoints + totalEntities },
    { id: "patterns", label: "Patterns and conventions" },
    { id: "security", label: "Quality and security" },
    { id: "devops", label: "DevOps", count: totalWorkflows },
    { id: "commands", label: "Commands" },
    { id: "notes", label: "Notes", count: infoNotes.length },
    { id: "raw", label: "Raw JSON" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Summary Header Card */}
      <Card>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {result.repos.map((r) => r.label).join(" · ")}
              </h3>
              <Badge tone="success">{result.stats.filesScanned} files scanned</Badge>
              <Badge tone="default">{(result.stats.durationMs / 1000).toFixed(2)}s</Badge>
            </div>
            <div style={{ fontSize: 12, color: "var(--et-text-muted)", marginTop: 4 }}>
              Automatic intelligence extraction complete · {usedFindings.length} findings used automatically, {excludedLow.length} low-confidence excluded
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <Button variant={viewAsDoc ? "primary" : "secondary"} size="sm" onClick={() => setViewAsDoc((v) => !v)}>
              <BookOpen size={13} /> {viewAsDoc ? "Tabbed view" : "View as document"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setPopupDoc({
                  title: "PROJECT_INTELLIGENCE_REPORT.md",
                  filePath: "PROJECT_INTELLIGENCE_REPORT.md",
                  content: reportMd,
                })
              }
            >
              <FileText size={13} /> Open Report (.md)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setPopupDoc({
                  title: "ARCHITECTURE.md",
                  filePath: "ARCHITECTURE.md",
                  content: arch.markdown,
                })
              }
            >
              <Layers size={13} /> Open Architecture (.md)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(JSON.stringify(result, null, 2));
                onCopyToast?.("Analysis JSON copied to clipboard.");
              }}
            >
              <Copy size={13} /> Copy JSON
            </Button>
            <Button variant="primary" size="md" onClick={onContinueToTeam}>
              Generate engineering team <ArrowRight size={14} />
            </Button>
          </div>
        </div>

        {/* Language share bar */}
        {languageShares.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ display: "flex", height: 8, borderRadius: 999, overflow: "hidden", background: "var(--et-surface-subtle)" }}>
              {languageShares.map((l, i) => (
                <div
                  key={l.name}
                  title={`${l.name} ${l.pct}%`}
                  style={{ width: `${l.pct}%`, background: LANG_COLORS[i % LANG_COLORS.length] }}
                />
              ))}
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6, fontSize: 11.5, color: "var(--et-text-muted)" }}>
              {languageShares.map((l, i) => (
                <span key={l.name} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: LANG_COLORS[i % LANG_COLORS.length] }} />
                  {l.name} {l.pct}%
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Framework chips + Counts */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
          {allFrameworks.slice(0, 14).map((fw) => (
            <Badge key={fw} tone="accent">
              {fw}
            </Badge>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 10,
            marginTop: 14,
          }}
        >
          {[
            { label: "Server endpoints", value: totalEndpoints },
            { label: "Data entities", value: totalEntities },
            { label: "Test files", value: totalTests },
            { label: "CI workflows", value: totalWorkflows },
            { label: "Dependency links", value: result.crossRepoLinks.length },
          ].map((m) => (
            <div
              key={m.label}
              style={{
                padding: "10px 12px",
                borderRadius: "var(--et-radius-md)",
                background: "var(--et-surface-subtle)",
                border: "1px solid var(--et-border)",
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--et-text)" }}>{m.value}</div>
              <div style={{ fontSize: 11.5, color: "var(--et-text-muted)" }}>{m.label}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Only real errors & warnings show in the main banner (A1) */}
      {errorAndWarn.length > 0 && (
        <Card style={{ background: "var(--et-warning-bg)", borderColor: "var(--et-warning-border)", padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 13, color: "var(--et-warning)", marginBottom: 6 }}>
            <AlertTriangle size={15} /> Scan alerts ({errorAndWarn.length})
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--et-text)" }}>
            {errorAndWarn.map((w, i) => (
              <li key={i}>
                <strong>[{w.severity}]</strong> {w.message}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* B4: "Needs a quick look" banner ONLY when error / contradiction / zero findings for detected role */}
      {needsQuickLook && (
        <Card style={{ background: "var(--et-error-bg)", borderColor: "var(--et-error-border)", padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 700, color: "var(--et-error)" }}>
              <ShieldAlert size={15} />
              <span>
                Needs a quick look:{" "}
                {hasScanError
                  ? "a repository scan failed."
                  : contradictions.length > 0
                    ? contradictions.join(" ")
                    : "no usable findings remain for the detected stacks."}
              </span>
            </div>
            <Button variant="secondary" size="sm" onClick={onOpenRefineDrawer}>
              Open Refine findings
            </Button>
          </div>
        </Card>
      )}

      {/* B3: Quiet Review log line */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "8px 14px",
          borderRadius: "var(--et-radius-md)",
          border: "1px solid var(--et-border)",
          background: "var(--et-surface)",
          fontSize: 12,
          color: "var(--et-text-muted)",
          flexWrap: "wrap",
        }}
      >
        <span>
          <strong>Review log:</strong> {usedFindings.length} findings used automatically, {excludedLow.length} low-confidence excluded
          {infoNotes.length > 0 ? ` · ${infoNotes.length} analysis note(s) in Notes tab` : ""}
        </span>
        <Button variant="ghost" size="sm" onClick={onOpenRefineDrawer}>
          <SlidersHorizontal size={12} /> Refine findings (advanced)
        </Button>
      </div>

      {/* Document mode (react-markdown) OR 10-tab results view */}
      {viewAsDoc ? (
        <Card>
          <div className="et-markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{reportMd}</ReactMarkdown>
          </div>
        </Card>
      ) : (
        <Card>
          <Tabs tabs={tabDefs} activeId={tab} onChange={(id) => setTab(id as ResultTabId)} ariaLabel="Analysis results tabs" />
          <div style={{ marginTop: 14 }}>
            {tab === "overview" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <Table
                  headers={["Repository", "Frameworks", "Server Routes", "Client Calls", "Entities", "Tests"]}
                  rows={result.repos.map((r) => [
                    <strong key="n">{r.label}</strong>,
                    r.frameworks.map((f) => f.name).join(", ") || "-",
                    String(r.serverRoutes.length),
                    String(r.clientCalls.length),
                    String(r.entities.length),
                    `${r.tests.testFiles} (${r.tests.frameworks.join(", ") || "none"})`,
                  ])}
                />
                {result.crossRepoLinks.length > 0 && (
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Detected API &amp; Service Links</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {result.crossRepoLinks.map((l) => (
                        <div key={l.id} style={{ fontSize: 12, padding: "8px 10px", borderRadius: "var(--et-radius-sm)", background: "var(--et-surface-subtle)", border: "1px solid var(--et-border)", display: "flex", alignItems: "center", gap: 8 }}>
                          <Badge tone={l.kind === "external" ? "info" : "accent"}>{l.kind}</Badge>
                          <span style={{ flex: 1 }}>{l.detail}</span>
                          <Badge tone={l.confidence === "high" ? "success" : "warning"}>{l.confidence}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "architecture" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {arch.diagrams.length === 0 ? (
                  <EmptyState
                    icon={<Layers size={22} />}
                    title="No architecture diagrams available"
                    description="Not enough structural facts were detected to generate Mermaid diagrams."
                  />
                ) : (
                  arch.diagrams.map((d) => <MermaidDiagram key={d.id} diagram={d} theme={theme} />)
                )}
                {arch.omittedNotes.length > 0 && (
                  <div style={{ fontSize: 12, color: "var(--et-text-muted)" }}>
                    <strong>Omitted diagrams:</strong> {arch.omittedNotes.join(" · ")}
                  </div>
                )}
              </div>
            )}

            {tab === "tech" && (
              <Table
                headers={["Repository", "Technology / Manifest", "Kind", "Confidence", "Source"]}
                rows={result.repos.flatMap((r) => [
                  ...r.manifests.map((m) => [r.label, `${m.kind}${m.name ? ` (${m.name})` : ""}`, "manifest", "high", <code>{m.path}</code>]),
                  ...r.frameworks.map((f) => [r.label, `${f.name}${f.version ? ` ${f.version}` : ""}`, f.kind, f.confidence, <code>{f.evidencePath}</code>]),
                ])}
              />
            )}

            {tab === "api-data" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>Server Endpoints ({totalEndpoints})</div>
                {totalEndpoints === 0 ? (
                  <EmptyState icon={<FileText size={18} />} title="No server endpoints detected" description="Add a backend repository or check server route definitions." />
                ) : (
                  <Table
                    headers={["Repo", "Method", "Path", "Framework", "Source"]}
                    rows={result.repos.flatMap((r) =>
                      r.serverRoutes.slice(0, 60).map((sr) => [
                        r.label,
                        <Badge key="m" tone="accent">{sr.method ?? "ANY"}</Badge>,
                        <code key="p">{sr.pathTemplate}</code>,
                        sr.framework,
                        <code key="s">{formatEvidenceRef({ path: sr.sourcePath, lines: sr.lines })}</code>,
                      ]),
                    )}
                  />
                )}
                <div style={{ fontSize: 13, fontWeight: 700 }}>Data Stores &amp; Entities ({totalEntities})</div>
                <Table
                  headers={["Repo", "Name", "Fields / Kind", "Source"]}
                  rows={result.repos.flatMap((r) => [
                    ...r.dataStores.map((ds) => [r.label, ds.name, ds.kind, <code>{ds.evidencePath}</code>]),
                    ...r.entities.map((e) => [r.label, e.name, e.fields.slice(0, 6).join(", ") || "entity", <code>{formatEvidenceRef({ path: e.sourcePath, lines: e.lines })}</code>]),
                  ])}
                />
              </div>
            )}

            {tab === "patterns" && (
              <VirtualList
                items={usedFindings.filter((f) => f.category === "pattern" || f.category === "convention")}
                empty={<EmptyState icon={<FileText size={18} />} title="No pattern findings" description="No convention or pattern findings were recorded." />}
                renderItem={(f) => (
                  <div key={f.id} style={{ padding: 10, borderRadius: "var(--et-radius-sm)", background: "var(--et-surface-subtle)", border: "1px solid var(--et-border)" }}>
                    <div style={{ fontSize: 12.5 }}>{f.userNote || f.statement}</div>
                    <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                      <Badge tone={f.confidence === "high" ? "success" : "warning"}>{f.confidence}</Badge>
                      {f.evidence.map((ev, i) => <Badge key={i} mono>{formatEvidenceRef(ev)}</Badge>)}
                    </div>
                  </div>
                )}
              />
            )}

            {tab === "security" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <Table
                  headers={["Repository", "Test Frameworks", "Test / Source Files", "Env Vars (names only)", "Secret Files (unread)"]}
                  rows={result.repos.map((r) => [
                    r.label,
                    r.tests.frameworks.join(", ") || "none",
                    `${r.tests.testFiles} / ${r.tests.sourceFiles} (${r.tests.ratio})`,
                    r.envVarNames.slice(0, 8).join(", ") || "-",
                    r.secretFileNames.join(", ") || "none",
                  ])}
                />
                <VirtualList
                  items={usedFindings.filter((f) => f.category === "security" || f.category === "testing")}
                  renderItem={(f) => (
                    <div key={f.id} style={{ padding: 10, borderRadius: "var(--et-radius-sm)", background: "var(--et-surface-subtle)", border: "1px solid var(--et-border)", fontSize: 12.5 }}>
                      {f.statement} <span style={{ color: "var(--et-text-muted)" }}>({f.evidence.map(formatEvidenceRef).join(", ")})</span>
                    </div>
                  )}
                />
              </div>
            )}

            {tab === "devops" && (
              <Table
                headers={["Repository", "Platform / Kind", "Jobs / Detail", "Source"]}
                rows={result.repos.flatMap((r) => [
                  ...r.ci.map((c) => [r.label, c.platform, c.jobs.join(", ") || c.triggers.join(", "), <code>{c.path}</code>]),
                  ...r.containers.map((ct) => [r.label, ct.kind, ct.detail, <code>{ct.path}</code>]),
                ])}
              />
            )}

            {tab === "commands" && (
              <Table
                headers={["Repository", "Kind", "Command", "Source"]}
                rows={result.repos.flatMap((r) => {
                  const cmd = result.commands[r.repoId];
                  if (!cmd) return [];
                  return (["build", "test", "lint", "run", "dev"] as const)
                    .filter((k) => Boolean(cmd[k]))
                    .map((k) => [
                      r.label,
                      <Badge key="k" tone="accent">{k}</Badge>,
                      <code key="c">{cmd[k]!.command}</code>,
                      <code key="s">{cmd[k]!.evidence[0]?.path ?? "manifest"}</code>,
                    ]);
                })}
              />
            )}

            {tab === "notes" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {infoNotes.length === 0 ? (
                  <EmptyState icon={<Terminal size={18} />} title="No open notes" description="All client calls and routes resolved cleanly." />
                ) : (
                  infoNotes.map((note, idx) => {
                    const expanded = Boolean(notesExpanded[idx]);
                    return (
                      <div key={idx} style={{ border: "1px solid var(--et-info-border)", background: "var(--et-info-bg)", borderRadius: "var(--et-radius-md)", padding: 10 }}>
                        <button
                          type="button"
                          onClick={() => setNotesExpanded((p) => ({ ...p, [idx]: !expanded }))}
                          style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", background: "none", border: "none", color: "var(--et-text)", fontWeight: 600, fontSize: 12.5, cursor: "pointer", textAlign: "left" }}
                        >
                          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          <span style={{ flex: 1 }}>{note.message}</span>
                          {note.details && <Badge tone="info">{note.details.length} group(s)</Badge>}
                        </button>
                        {note.hint && <div style={{ fontSize: 11.5, color: "var(--et-text-muted)", marginLeft: 22, marginTop: 2 }}>{note.hint}</div>}
                        {expanded && note.details && (
                          <ul style={{ margin: "8px 0 0 22px", paddingLeft: 14, fontSize: 11.5, fontFamily: "var(--et-mono)", color: "var(--et-text)" }}>
                            {note.details.map((d, di) => <li key={di}>{d}</li>)}
                          </ul>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {tab === "raw" && <CodeBlock code={JSON.stringify(result, null, 2)} filename="analysis-result.json" maxHeight={460} />}
          </div>
        </Card>
      )}

      <MarkdownPopupModal
        open={popupDoc !== null}
        title={popupDoc?.title ?? ""}
        filePath={popupDoc?.filePath ?? ""}
        content={popupDoc?.content ?? ""}
        theme={theme}
        onClose={() => setPopupDoc(null)}
        onCopyToast={onCopyToast}
      />
    </div>
  );
}
