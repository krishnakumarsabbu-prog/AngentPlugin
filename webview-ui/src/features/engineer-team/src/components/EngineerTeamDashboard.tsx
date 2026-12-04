// Engineer Team Studio Dashboard — modeled directly after SkillsStudioPage:
// Hero Banner (+ New Engineer Team), 4 KPI Metric Cards, Search/Filter/Sort Bar,
// Cards / Table toggle, and per-pack 1-click Install to Copilot / Claude / Cursor.

import { useMemo, useState } from "react";
import {
  ArrowUpDown,
  Bot,
  CheckCircle2,
  Copy,
  Download,
  FolderGit2,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unplug,
  Users,
  X,
} from "lucide-react";
import type { PlatformId } from "../../types";
import type { SavedTeamPack } from "../store/TeamPackStore";

type DashboardViewMode = "cards" | "table";
type DashboardSortKey = "updated" | "name" | "specialists" | "quality";
type InstallStateFilter = "all" | "installed" | "not-installed";

const PLATFORM_LABELS: Record<PlatformId, string> = {
  copilot: "GitHub Copilot",
  claude: "Claude Code",
  cursor: "Cursor",
};

const PLATFORM_SHORT: Record<PlatformId, string> = {
  copilot: "Copilot",
  claude: "Claude",
  cursor: "Cursor",
};

const ALL_PLATFORMS: PlatformId[] = ["copilot", "claude", "cursor"];

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export interface EngineerTeamDashboardProps {
  packs: SavedTeamPack[];
  existingAssetCount: number;
  onCreateNewTeam: () => void;
  onOpenPack: (packId: string) => void;
  onInstallToPlatform: (packId: string, platform: PlatformId) => void;
  onExportZip: (packId: string) => void;
  onDuplicatePack: (packId: string) => void;
  onUninstallPack: (packId: string) => void;
  onDeletePack: (packId: string) => void;
  onRefresh: () => void;
}

export function EngineerTeamDashboard({
  packs,
  existingAssetCount,
  onCreateNewTeam,
  onOpenPack,
  onInstallToPlatform,
  onExportZip,
  onDuplicatePack,
  onUninstallPack,
  onDeletePack,
  onRefresh,
}: EngineerTeamDashboardProps) {
  const [search, setSearch] = useState("");
  const [installFilter, setInstallFilter] = useState<InstallStateFilter>("all");
  const [platformFilter, setPlatformFilter] = useState<PlatformId | "">("");
  const [sortKey, setSortKey] = useState<DashboardSortKey>("updated");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [viewMode, setViewMode] = useState<DashboardViewMode>("cards");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = packs.length;
    const installedCount = packs.filter((p) => p.installedPlatforms.length > 0).length;
    const copilotCount = packs.filter((p) => p.installedPlatforms.includes("copilot")).length;
    const claudeCount = packs.filter((p) => p.installedPlatforms.includes("claude")).length;
    const cursorCount = packs.filter((p) => p.installedPlatforms.includes("cursor")).length;
    const totalSpecialists = packs.reduce((acc, p) => acc + p.specialistCount, 0);
    const avgQuality =
      total > 0
        ? Math.round(packs.reduce((acc, p) => acc + p.qualityScore, 0) / total)
        : 100;

    return {
      total,
      installedCount,
      notInstalledCount: total - installedCount,
      copilotCount,
      claudeCount,
      cursorCount,
      totalSpecialists,
      avgQuality,
    };
  }, [packs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = packs;

    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.orchestratorName.toLowerCase().includes(q) ||
          p.repos.some((r) => r.name.toLowerCase().includes(q)) ||
          p.specialistNames.some((s) => s.toLowerCase().includes(q)),
      );
    }

    if (installFilter === "installed") {
      list = list.filter((p) => p.installedPlatforms.length > 0);
    } else if (installFilter === "not-installed") {
      list = list.filter((p) => p.installedPlatforms.length === 0);
    }

    if (platformFilter) {
      list = list.filter(
        (p) => p.installedPlatforms.includes(platformFilter) || p.preferredPlatform === platformFilter,
      );
    }

    const dir = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case "name":
          return a.name.localeCompare(b.name) * dir;
        case "specialists":
          return (a.specialistCount - b.specialistCount) * dir;
        case "quality":
          return (a.qualityScore - b.qualityScore) * dir;
        default:
          return (a.updatedAt < b.updatedAt ? -1 : a.updatedAt > b.updatedAt ? 1 : 0) * dir;
      }
    });
  }, [packs, search, installFilter, platformFilter, sortKey, sortDir]);

  const clearFilters = () => {
    setSearch("");
    setInstallFilter("all");
    setPlatformFilter("");
  };

  return (
    <div className="skills-studio-container" style={{ maxWidth: "100%", padding: 0 }}>
      {/* Hero Banner */}
      <div className="skills-hero-banner">
        <div className="skills-hero-content">
          <div className="skills-hero-main">
            <div className="skills-hero-title-row">
              <div className="skills-hero-icon-box">
                <Users size={22} />
              </div>
              <div>
                <h1 className="skills-hero-title">Engineer Team Studio</h1>
                <div className="skills-hero-meta">
                  <span className="skills-hero-badge">
                    <Sparkles size={11} /> Orchestrator + Specialist Factory
                  </span>
                  <span className="skills-hero-subtitle">
                    Build repo-aware agent teams with SDD workflow gates &amp; 1-click deploy to Copilot, Claude Code, or Cursor
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="skills-hero-actions">
            <button
              type="button"
              className="btn secondary"
              onClick={onRefresh}
              title="Refresh saved team packs"
            >
              <RefreshCw size={14} /> Refresh
            </button>
            <button
              type="button"
              className="btn btn-glowing-primary"
              onClick={onCreateNewTeam}
            >
              <Plus size={15} /> New Engineer Team
            </button>
          </div>
        </div>
      </div>

      {/* 4 Analytical KPI Metric Cards */}
      <div className="skills-metrics-grid">
        <div
          className="skills-stat-card"
          role="button"
          tabIndex={0}
          onClick={() => setInstallFilter("all")}
          onKeyDown={(e) => e.key === "Enter" && setInstallFilter("all")}
          title="Show all team packs"
        >
          <div className="skills-stat-icon blue">
            <Users size={18} />
          </div>
          <div className="skills-stat-body">
            <div className="skills-stat-label">Team Packs</div>
            <div className="kpi-value-row">
              <span className="skills-stat-value">{stats.total}</span>
              <span className="kpi-badge">{stats.totalSpecialists} specialists</span>
            </div>
          </div>
        </div>

        <div
          className="skills-stat-card"
          role="button"
          tabIndex={0}
          onClick={() => setInstallFilter(installFilter === "installed" ? "all" : "installed")}
          onKeyDown={(e) =>
            e.key === "Enter" && setInstallFilter(installFilter === "installed" ? "all" : "installed")
          }
          title="Filter installed team packs"
        >
          <div className="skills-stat-icon green">
            <CheckCircle2 size={18} />
          </div>
          <div className="skills-stat-body">
            <div className="skills-stat-label">Installed Teams</div>
            <div className="kpi-value-row">
              <span className="skills-stat-value">{stats.installedCount}</span>
              <span className="kpi-badge">
                {stats.notInstalledCount} draft/ready
              </span>
            </div>
          </div>
        </div>

        <div className="skills-stat-card">
          <div className="skills-stat-icon purple">
            <Bot size={18} />
          </div>
          <div className="skills-stat-body">
            <div className="skills-stat-label">Target Installations</div>
            <div className="kpi-value-row">
              <span className="skills-stat-value">
                {stats.copilotCount + stats.claudeCount + stats.cursorCount}
              </span>
              <span className="kpi-badge">
                {stats.copilotCount} Copilot · {stats.claudeCount} Claude · {stats.cursorCount} Cursor
              </span>
            </div>
          </div>
        </div>

        <div className="skills-stat-card">
          <div className="skills-stat-icon amber">
            <ShieldCheck size={18} />
          </div>
          <div className="skills-stat-body">
            <div className="skills-stat-label">Quality Gate &amp; Assets</div>
            <div className="kpi-value-row">
              <span className="skills-stat-value">{stats.avgQuality}%</span>
              <span className="kpi-badge">
                {existingAssetCount} workspace asset{existingAssetCount === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Control & Filter Toolbar */}
      <div className="dashboard-control-bar">
        <div className="dashboard-search-wrapper">
          <Search size={14} className="search-icon" />
          <input
            type="text"
            className="dashboard-search-input"
            placeholder="Search team packs by name, orchestrator, specialist, or repo…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="search-clear-btn"
              aria-label="Clear search"
              onClick={() => setSearch("")}
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="status-filter-pills">
          <button
            type="button"
            className={`status-pill-btn ${installFilter === "all" ? "selected" : ""}`}
            onClick={() => setInstallFilter("all")}
          >
            <span>All</span>
            <span className="status-pill-count">{packs.length}</span>
          </button>
          <button
            type="button"
            className={`status-pill-btn ${installFilter === "installed" ? "selected" : ""}`}
            onClick={() => setInstallFilter(installFilter === "installed" ? "all" : "installed")}
          >
            <span>Installed</span>
            <span className="status-pill-count">{stats.installedCount}</span>
          </button>
          <button
            type="button"
            className={`status-pill-btn ${installFilter === "not-installed" ? "selected" : ""}`}
            onClick={() => setInstallFilter(installFilter === "not-installed" ? "all" : "not-installed")}
          >
            <span>Ready</span>
            <span className="status-pill-count">{stats.notInstalledCount}</span>
          </button>
        </div>

        <div className="dashboard-sort-wrapper">
          <Bot size={13} style={{ color: "var(--et-text-muted)" }} />
          <select
            className="dashboard-sort-select"
            aria-label="Filter by target platform"
            value={platformFilter}
            onChange={(e) => setPlatformFilter((e.target.value as PlatformId) || "")}
          >
            <option value="">All Targets</option>
            <option value="copilot">GitHub Copilot</option>
            <option value="claude">Claude Code</option>
            <option value="cursor">Cursor</option>
          </select>
        </div>

        <div className="dashboard-sort-wrapper">
          <ArrowUpDown size={13} style={{ color: "var(--et-text-muted)" }} />
          <select
            className="dashboard-sort-select"
            aria-label="Sort team packs"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as DashboardSortKey)}
          >
            <option value="updated">Last Updated</option>
            <option value="name">Name</option>
            <option value="specialists">Specialists</option>
            <option value="quality">Quality Score</option>
          </select>
          <button
            type="button"
            className="btn secondary"
            style={{ padding: "4px 8px", fontSize: 11 }}
            onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            title={`Sort ${sortDir === "asc" ? "descending" : "ascending"}`}
          >
            {sortDir === "asc" ? "↑" : "↓"}
          </button>
        </div>

        <div className="status-filter-pills">
          <button
            type="button"
            className={`status-pill-btn ${viewMode === "cards" ? "selected" : ""}`}
            onClick={() => setViewMode("cards")}
            title="Card View"
            aria-label="Card View"
          >
            <LayoutGrid size={13} />
          </button>
          <button
            type="button"
            className={`status-pill-btn ${viewMode === "table" ? "selected" : ""}`}
            onClick={() => setViewMode("table")}
            title="Table View"
            aria-label="Table View"
          >
            <List size={13} />
          </button>
        </div>
      </div>

      {/* Empty or Filtered States */}
      {packs.length === 0 ? (
        <div className="et-card" style={{ padding: 36, textAlign: "center" }}>
          <Users size={32} style={{ margin: "0 auto 10px", opacity: 0.6 }} />
          <h3 style={{ margin: "0 0 6px" }}>No Engineer Team Packs yet</h3>
          <p className="et-muted" style={{ margin: "0 0 16px" }}>
            Analyze your project repositories to design an orchestrator and specialist agents, then install to GitHub Copilot, Claude Code, or Cursor.
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
            <button type="button" className="btn btn-glowing-primary" onClick={onCreateNewTeam}>
              <Plus size={14} /> New Engineer Team
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="et-card" style={{ padding: 32, textAlign: "center" }}>
          <Search size={28} style={{ margin: "0 auto 10px", opacity: 0.6 }} />
          <h3 style={{ margin: "0 0 6px" }}>No matching Engineer Teams</h3>
          <p className="et-muted" style={{ margin: "0 0 14px" }}>
            Try clearing your search query or platform/install filters.
          </p>
          <button type="button" className="btn secondary" onClick={clearFilters}>
            Clear Filters
          </button>
        </div>
      ) : viewMode === "cards" ? (
        /* Cards Grid */
        <div className="skills-grid">
          {filtered.map((pack) => {
            const isInstalled = pack.installedPlatforms.length > 0;
            const repoSlice = pack.repos.filter((r) => pack.selectedRepoIds.includes(r.id));

            return (
              <div
                key={pack.id}
                className="skill-card"
                onClick={() => onOpenPack(pack.id)}
              >
                <div style={{ minWidth: 0, width: "100%" }}>
                  <div className="skill-card-top">
                    <div className="skill-card-header-left">
                      <div className="skill-card-avatar" title={`Orchestrator: ${pack.orchestratorName}`}>
                        <Users size={18} />
                      </div>
                      <div className="skill-card-title-group">
                        <span className="skill-card-title" title={pack.name}>
                          {pack.name}
                        </span>
                        <span className="skill-card-id">
                          Orchestrator: {pack.orchestratorName}
                        </span>
                      </div>
                    </div>

                    <div className="skill-card-top-right">
                      <span className="skill-meta-pill" style={{ fontWeight: 700 }}>
                        v{pack.version}
                      </span>
                      <span
                        className={`skill-meta-pill ${pack.qualityBlocking ? "et-tone-warning" : "et-tone-success"}`}
                        style={{ fontWeight: 700 }}
                      >
                        QG {pack.qualityScore}%
                      </span>
                    </div>
                  </div>

                  <p className="skill-card-desc" title={pack.description}>
                    {pack.description}
                  </p>
                </div>

                <div style={{ minWidth: 0, width: "100%" }}>
                  {/* Repo + Specialist summary pills */}
                  <div className="skill-card-meta-row">
                    <span className="skill-meta-pill">
                      <Bot size={11} /> {pack.specialistCount} specialist{pack.specialistCount === 1 ? "" : "s"}
                    </span>
                    <span className="skill-meta-pill">
                      <FolderGit2 size={11} /> {repoSlice.length} repo{repoSlice.length === 1 ? "" : "s"}
                    </span>
                    {pack.installedPlatforms.map((pl) => (
                      <span key={pl} className={`platform-pill ${pl}`}>
                        {PLATFORM_SHORT[pl]} ✓
                      </span>
                    ))}
                    <span className="skill-meta-pill" style={{ marginLeft: "auto", fontSize: 10.5 }}>
                      {formatDate(pack.updatedAt)}
                    </span>
                  </div>

                  {/* Card Footer: Deployment Status + 1-Click Install to Copilot / Claude / Cursor */}
                  <div className="skill-card-footer">
                    <div className="skill-card-footer-top">
                      <span
                        className="skill-meta-pill"
                        style={{
                          fontWeight: 600,
                          color: isInstalled ? "var(--et-success)" : "var(--et-text-muted)",
                        }}
                      >
                        {isInstalled
                          ? `Installed (${pack.installedPlatforms.map((p) => PLATFORM_SHORT[p]).join(", ")})`
                          : "Ready to install"}
                      </span>

                      <div className="skill-card-install-actions" onClick={(e) => e.stopPropagation()}>
                        {ALL_PLATFORMS.map((pl) => {
                          const active = pack.installedPlatforms.includes(pl);
                          return (
                            <button
                              key={pl}
                              type="button"
                              className={`btn-card-install ${active ? "installed" : ""}`}
                              title={`Install ${pack.name} for ${PLATFORM_LABELS[pl]}`}
                              onClick={() => onInstallToPlatform(pack.id, pl)}
                            >
                              {active ? `✓ ${PLATFORM_SHORT[pl]}` : `+ ${PLATFORM_SHORT[pl]}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="skill-card-actions-toolbar" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="skill-card-action-btn"
                        title="Open Team Workspace & Canvas"
                        onClick={() => onOpenPack(pack.id)}
                      >
                        <Pencil size={12} /> Open &amp; Edit
                      </button>
                      <button
                        type="button"
                        className="skill-card-action-btn"
                        title="Export Pack ZIP"
                        onClick={() => onExportZip(pack.id)}
                      >
                        <Download size={12} /> ZIP
                      </button>
                      <button
                        type="button"
                        className="skill-card-action-btn"
                        title="Duplicate Team Pack"
                        onClick={() => onDuplicatePack(pack.id)}
                      >
                        <Copy size={12} />
                      </button>
                      {isInstalled && (
                        <button
                          type="button"
                          className="skill-card-action-btn"
                          title="Uninstall Pack Files"
                          onClick={() => onUninstallPack(pack.id)}
                        >
                          <Unplug size={12} />
                        </button>
                      )}
                      {confirmDeleteId === pack.id ? (
                        <button
                          type="button"
                          className="skill-card-action-btn danger"
                          title="Confirm Delete"
                          onClick={() => {
                            onDeletePack(pack.id);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Confirm?
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="skill-card-action-btn"
                          title="Delete Team Pack"
                          onClick={() => setConfirmDeleteId(pack.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="et-card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="et-table" style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th>Team Pack</th>
                <th>Orchestrator</th>
                <th>Repos &amp; Agents</th>
                <th>Installed Targets</th>
                <th>Quality</th>
                <th style={{ textAlign: "right" }}>1-Click Install &amp; Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((pack) => (
                <tr key={pack.id}>
                  <td>
                    <button
                      type="button"
                      className="et-link-btn"
                      onClick={() => onOpenPack(pack.id)}
                      style={{ fontWeight: 600, background: "none", border: "none", cursor: "pointer", padding: 0, color: "inherit", textAlign: "left" }}
                    >
                      {pack.name}
                    </button>
                    <div className="et-muted" style={{ fontSize: 11 }}>{formatDate(pack.updatedAt)}</div>
                  </td>
                  <td>{pack.orchestratorName}</td>
                  <td>
                    {pack.selectedRepoIds.length} repo(s) · {pack.specialistCount} specialist(s)
                  </td>
                  <td>
                    {pack.installedPlatforms.length === 0 ? (
                      <span className="et-muted">Not installed</span>
                    ) : (
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {pack.installedPlatforms.map((pl) => (
                          <span key={pl} className={`platform-pill ${pl}`}>
                            {PLATFORM_SHORT[pl]}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td>{pack.qualityScore}%</td>
                  <td>
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                      {ALL_PLATFORMS.map((pl) => (
                        <button
                          key={pl}
                          type="button"
                          className={`btn-card-install ${pack.installedPlatforms.includes(pl) ? "installed" : ""}`}
                          onClick={() => onInstallToPlatform(pack.id, pl)}
                        >
                          {pack.installedPlatforms.includes(pl) ? `✓ ${PLATFORM_SHORT[pl]}` : `+ ${PLATFORM_SHORT[pl]}`}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn secondary"
                        style={{ padding: "4px 8px", fontSize: 11 }}
                        onClick={() => onOpenPack(pack.id)}
                      >
                        Open
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
