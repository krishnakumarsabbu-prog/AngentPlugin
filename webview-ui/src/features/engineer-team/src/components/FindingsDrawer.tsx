// Advanced Findings Refinement Drawer (B3): optional slide-over drawer with
// search, category filter, bulk actions, per-finding edit/include/exclude, and Project rules.

import { useMemo, useState } from "react";
import { Check, Eye, Pencil, Search, X } from "lucide-react";
import { formatEvidenceRef, type Finding, type FindingCategory } from "../../types";
import { Badge, Button, Drawer, EmptyState, VirtualList } from "../ui/primitives";

const CATEGORIES: ("all" | FindingCategory)[] = [
  "all",
  "tech",
  "architecture",
  "pattern",
  "convention",
  "security",
  "testing",
  "devops",
  "risk",
];

export function FindingsDrawer({
  open,
  onClose,
  findings,
  projectRules,
  onChangeProjectRules,
  onSetStatus,
  onSaveNote,
  onBulkAcceptMediumHigh,
}: {
  open: boolean;
  onClose: () => void;
  findings: Finding[];
  projectRules: string;
  onChangeProjectRules: (rules: string) => void;
  onSetStatus: (id: string, status: Finding["status"]) => void;
  onSaveNote: (id: string, note: string) => void;
  onBulkAcceptMediumHigh: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | FindingCategory>("all");
  const [showLow, setShowLow] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return findings.filter((f) => {
      if (!showLow && f.confidence === "low") return false;
      if (category !== "all" && f.category !== category) return false;
      if (!q) return true;
      return (
        f.statement.toLowerCase().includes(q) ||
        (f.userNote ?? "").toLowerCase().includes(q) ||
        f.evidence.some((e) => e.path.toLowerCase().includes(q))
      );
    });
  }, [findings, query, category, showLow]);

  return (
    <Drawer
      open={open}
      title="Refine findings (advanced)"
      subtitle="High & medium findings are used automatically; low-confidence findings stay excluded unless included here."
      onClose={onClose}
      width={500}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Project rules */}
        <div>
          <label htmlFor="et-drawer-rules" style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
            Project rules (injected into every agent's out-of-scope list)
          </label>
          <textarea
            id="et-drawer-rules"
            rows={2}
            value={projectRules}
            onChange={(e) => onChangeProjectRules(e.target.value)}
            style={{
              width: "100%",
              padding: "8px 10px",
              borderRadius: "var(--et-radius-sm)",
              border: "1px solid var(--et-border-strong)",
              background: "var(--et-surface)",
              color: "var(--et-text)",
              fontSize: 12.5,
              fontFamily: "inherit",
            }}
          />
        </div>

        {/* Search & filter controls */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 160 }}>
            <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "var(--et-text-muted)" }} />
            <input
              aria-label="Search findings"
              placeholder="Filter findings or paths…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                width: "100%",
                padding: "6px 10px 6px 28px",
                borderRadius: "var(--et-radius-sm)",
                border: "1px solid var(--et-border-strong)",
                background: "var(--et-surface)",
                color: "var(--et-text)",
                fontSize: 12,
              }}
            />
          </div>
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value as "all" | FindingCategory)}
            style={{
              padding: "6px 8px",
              borderRadius: "var(--et-radius-sm)",
              border: "1px solid var(--et-border-strong)",
              background: "var(--et-surface)",
              color: "var(--et-text)",
              fontSize: 12,
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "all" ? "All categories" : c}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Button variant="secondary" size="sm" onClick={onBulkAcceptMediumHigh}>
            <Check size={12} /> Reset high/medium to auto-included
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowLow((v) => !v)}>
            <Eye size={12} /> {showLow ? "Hide low-confidence" : "Show low-confidence"}
          </Button>
        </div>

        {/* Findings list */}
        <VirtualList
          items={filtered}
          pageSize={30}
          empty={
            <EmptyState
              icon={<Search size={20} />}
              title="No matching findings"
              description="Adjust your search filter or toggle low-confidence findings."
            />
          }
          renderItem={(f) => {
            const isEditing = editingId === f.id;
            const included = f.status === "accepted" || f.status === "edited";
            return (
              <div
                key={f.id}
                style={{
                  padding: 10,
                  borderRadius: "var(--et-radius-md)",
                  border: `1px solid ${included ? "var(--et-border)" : "var(--et-border-strong)"}`,
                  background: "var(--et-surface-subtle)",
                  opacity: f.status === "rejected" ? 0.55 : 1,
                }}
              >
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 4 }}>
                  <Badge tone="accent">{f.category}</Badge>
                  <Badge tone={f.confidence === "high" ? "success" : f.confidence === "medium" ? "warning" : "default"}>
                    {f.confidence}
                  </Badge>
                  <Badge tone={included ? "success" : f.status === "rejected" ? "error" : "default"}>
                    {included ? "included" : f.status === "rejected" ? "excluded" : "excluded (low)"}
                  </Badge>
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>{f.userNote?.trim() || f.statement}</div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
                  {f.evidence.map((ev, idx) => (
                    <Badge key={idx} mono>
                      {formatEvidenceRef(ev)}
                    </Badge>
                  ))}
                </div>
                {isEditing ? (
                  <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                    <input
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      style={{
                        flex: 1,
                        padding: "5px 8px",
                        fontSize: 12,
                        borderRadius: "var(--et-radius-sm)",
                        border: "1px solid var(--et-border-strong)",
                        background: "var(--et-surface)",
                        color: "var(--et-text)",
                      }}
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        onSaveNote(f.id, draft);
                        setEditingId(null);
                      }}
                    >
                      Save
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                    <Button
                      variant={included ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => onSetStatus(f.id, "accepted")}
                    >
                      <Check size={11} /> Include
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditingId(f.id);
                        setDraft(f.userNote ?? f.statement);
                      }}
                    >
                      <Pencil size={11} /> Edit
                    </Button>
                    <Button
                      variant={f.status === "rejected" ? "danger" : "ghost"}
                      size="sm"
                      onClick={() => onSetStatus(f.id, "rejected")}
                    >
                      <X size={11} /> Exclude
                    </Button>
                  </div>
                )}
              </div>
            );
          }}
        />
      </div>
    </Drawer>
  );
}
