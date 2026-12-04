// Modals for Engineer Team Pack: LLM Send-Preview, Dry-Run Install Diff, and Re-Analyze Sync.

import { AlertTriangle, CheckCircle2, FileDiff, ShieldCheck, Sparkles, X } from "lucide-react";
import type { SendPreviewSummary } from "../analyzer/inference/prompts/v1/SlotPrompts";
import type { DiffPlan } from "../install/DiffPlanner";
import type { ConflictAction } from "../install/Installer";
import type { SyncPlan } from "../install/SyncPlanner";
import type { RepoSummary } from "../../types";

export function SendPreviewModal({
  preview,
  repos,
  optedOutRepoIds,
  onToggleOptOut,
  onConfirm,
  onClose,
}: {
  preview: SendPreviewSummary;
  repos: RepoSummary[];
  optedOutRepoIds: Set<string>;
  onToggleOptOut: (repoId: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div className="dialog-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="LLM Send Preview" style={{ width: 720, maxWidth: "92vw", maxHeight: "82vh", display: "flex", flexDirection: "column" }}>
        <div className="dialog-header">
          <h2 className="dialog-title" style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={15} color="var(--accent)" /> What will be sent to Copilot ({preview.promptVersion})
          </h2>
          <button className="collapse-btn" aria-label="Close send preview" onClick={onClose}><X size={14} /></button>
        </div>
        <div className="dialog-body" style={{ overflow: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
            Only redacted finding statements and evidence paths leave the analyzer — raw source files and secret files are never sent.
            Redactor masked <strong>{preview.redactedMatchesCount}</strong> potential secret pattern(s). Estimated input: <strong>~{preview.estimatedTokens}</strong> tokens.
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Per-repo opt-out</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {repos.map((r) => {
                const optedOut = optedOutRepoIds.has(r.id);
                return (
                  <label key={r.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                    <input type="checkbox" checked={!optedOut} onChange={() => onToggleOptOut(r.id)} />
                    {r.name} {optedOut ? "(opted out)" : ""}
                  </label>
                );
              })}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Redacted payload sample</div>
            <pre style={{ margin: 0, maxHeight: 260, overflow: "auto", padding: 10, borderRadius: "var(--radius)", background: "var(--surface-alt)", border: "1px solid var(--border)", fontSize: 11, fontFamily: "var(--font-mono)", whiteSpace: "pre-wrap" }}>
              {preview.samplePayload}
            </pre>
          </div>
        </div>
        <div className="dialog-footer">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" onClick={onConfirm}>
            <ShieldCheck size={13} /> Run slot-fill &amp; critic pass
          </button>
        </div>
      </div>
    </div>
  );
}

export function DryRunInstallModal({
  targetLabel,
  plan,
  conflictDecisions,
  onSetDecision,
  onConfirmInstall,
  onClose,
}: {
  targetLabel: string;
  plan: DiffPlan;
  conflictDecisions: Record<string, ConflictAction>;
  onSetDecision: (path: string, action: ConflictAction) => void;
  onConfirmInstall: () => void;
  onClose: () => void;
}) {
  const unresolvedCount = plan.entries.filter(
    (e) => e.status === "conflict" && !conflictDecisions[e.path],
  ).length;

  return (
    <div className="dialog-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Dry Run Diff & Install" style={{ width: 780, maxWidth: "94vw", maxHeight: "85vh", display: "flex", flexDirection: "column" }}>
        <div className="dialog-header">
          <h2 className="dialog-title" style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
            <FileDiff size={15} color="var(--accent)" /> Dry-run diff for target: <code>{targetLabel}</code>
          </h2>
          <button className="collapse-btn" aria-label="Close dry run" onClick={onClose}><X size={14} /></button>
        </div>
        <div className="dialog-body" style={{ overflow: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12 }}>
            <span><strong>{plan.counts.create}</strong> create</span>
            <span><strong>{plan.counts.modify}</strong> modify</span>
            <span><strong>{plan.counts.identical}</strong> identical</span>
            <span style={{ color: plan.counts.conflict > 0 ? "#B91C1C" : "inherit" }}>
              <strong>{plan.counts.conflict}</strong> conflict(s)
            </span>
          </div>

          {plan.counts.conflict > 0 && (
            <div style={{ padding: "8px 10px", borderRadius: "var(--radius)", background: "#FFFBEB", border: "1px solid #FDE68A", fontSize: 12, color: "#B45309" }}>
              <AlertTriangle size={13} style={{ marginRight: 6 }} />
              Existing non-manifest or user-edited files are never overwritten silently. Choose an action per conflict (backups go to <code>.agentforge-backup/</code>).
            </div>
          )}

          {plan.entries.map((entry) => (
            <div
              key={entry.path}
              style={{
                border: `1px solid ${entry.status === "conflict" ? "#FECACA" : "var(--border)"}`,
                borderRadius: "var(--radius)",
                padding: 10,
                background: "var(--surface-alt)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 700, flex: 1 }}>{entry.path}</span>
                <span style={{ fontSize: 11, fontWeight: 600, color: entry.status === "conflict" ? "#B91C1C" : entry.status === "create" ? "#15803D" : "var(--text-secondary)" }}>
                  {entry.status}
                </span>
                {entry.status === "conflict" && (
                  <select
                    value={conflictDecisions[entry.path] ?? ""}
                    onChange={(e) => onSetDecision(entry.path, e.target.value as ConflictAction)}
                    style={{ fontSize: 11.5, padding: "2px 6px", borderRadius: "var(--radius)", border: "1px solid var(--border)" }}
                  >
                    <option value="">Choose action…</option>
                    <option value="skip">Skip (keep existing)</option>
                    <option value="backup-and-replace">Backup &amp; replace</option>
                    <option value="merge">Backup &amp; merge</option>
                  </select>
                )}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>{entry.reason}</div>
              {entry.status !== "identical" && (
                <pre style={{ margin: "6px 0 0", maxHeight: 130, overflow: "auto", padding: 8, borderRadius: "var(--radius)", background: "var(--surface)", border: "1px solid var(--border)", fontSize: 10.5, fontFamily: "var(--font-mono)", whiteSpace: "pre-wrap" }}>
                  {entry.diffPreview}
                </pre>
              )}
            </div>
          ))}
        </div>
        <div className="dialog-footer">
          <span style={{ fontSize: 11.5, color: "var(--text-secondary)", marginRight: "auto" }}>
            {unresolvedCount > 0 ? `Resolve ${unresolvedCount} conflict(s) to continue.` : "Ready to write atomically with manifest tracking."}
          </span>
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={unresolvedCount > 0} onClick={onConfirmInstall}>
            <CheckCircle2 size={13} /> Confirm &amp; write files
          </button>
        </div>
      </div>
    </div>
  );
}

export function SyncDiffModal({
  syncPlan,
  onApplyUpdates,
  onClose,
}: {
  syncPlan: SyncPlan;
  onApplyUpdates: () => void;
  onClose: () => void;
}) {
  const { findingDiff, fileDiff, conflictFiles } = syncPlan;
  return (
    <div className="dialog-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Sync Diff" style={{ width: 720, maxWidth: "92vw", maxHeight: "82vh", display: "flex", flexDirection: "column" }}>
        <div className="dialog-header">
          <h2 className="dialog-title" style={{ fontSize: 14 }}>Re-Analyze &amp; Sync Diff</h2>
          <button className="collapse-btn" aria-label="Close sync diff" onClick={onClose}><X size={14} /></button>
        </div>
        <div className="dialog-body" style={{ overflow: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12.5 }}>
            <strong>Finding-level diff:</strong>{" "}
            <span style={{ color: "#15803D" }}>+{findingDiff.added.length} added</span> ·{" "}
            <span style={{ color: "#B91C1C" }}>-{findingDiff.removed.length} removed</span> ·{" "}
            <span style={{ color: "#B45309" }}>~{findingDiff.changed.length} changed</span>
          </div>
          {findingDiff.added.slice(0, 8).map((f) => (
            <div key={f.id} style={{ fontSize: 11.5, padding: "6px 8px", borderRadius: "var(--radius)", background: "#F0FDF4", border: "1px solid #BBF7D0" }}>
              + [{f.category}] {f.statement}
            </div>
          ))}
          {findingDiff.removed.slice(0, 8).map((f) => (
            <div key={f.id} style={{ fontSize: 11.5, padding: "6px 8px", borderRadius: "var(--radius)", background: "#FEF2F2", border: "1px solid #FECACA" }}>
              - [{f.category}] {f.statement}
            </div>
          ))}
          <div style={{ fontSize: 12.5 }}>
            <strong>File-level diff:</strong> {fileDiff.counts.create} create, {fileDiff.counts.modify} modify, {fileDiff.counts.identical} identical, {conflictFiles.length} user-edited conflict(s).
          </div>
          {conflictFiles.length > 0 && (
            <div style={{ fontSize: 11.5, padding: "8px 10px", borderRadius: "var(--radius)", background: "#FFFBEB", border: "1px solid #FDE68A", color: "#B45309" }}>
              User-edited files flagged (will not be silently overwritten): {conflictFiles.join(", ")}
            </div>
          )}
        </div>
        <div className="dialog-footer">
          <button type="button" className="btn secondary" onClick={onClose}>Close</button>
          <button type="button" className="btn primary" onClick={onApplyUpdates}>
            Apply new findings to report
          </button>
        </div>
      </div>
    </div>
  );
}
