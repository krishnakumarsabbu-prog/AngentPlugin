// Persistent store for saved Engineer Team Packs (localStorage-backed in browser,
// in-memory fallback in SSR / Vitest environments). Deterministic ordering.

import { architectTeam } from "../../architect";
import { composePack } from "../../packComposer";
import { runQualityGate } from "../../qualityGate";
import type {
  Finding,
  InstallMode,
  PlatformId,
  RepoSummary,
  TeamPackOverrides,
} from "../../types";

export const TEAM_PACK_STORAGE_KEY = "agentforge.engineerTeam.packs.v2";

export interface SavedTeamPack {
  id: string;
  name: string;
  description: string;
  version: string;
  repos: RepoSummary[];
  selectedRepoIds: string[];
  findings: Finding[];
  projectRules: string;
  overrides: TeamPackOverrides;
  preferredPlatform: PlatformId;
  installMode: InstallMode;
  homeRepoId: string;
  installedPlatforms: PlatformId[];
  orchestratorName: string;
  specialistCount: number;
  specialistNames: string[];
  qualityScore: number;
  qualityBlocking: boolean;
  isDemoSeed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveTeamPackInput {
  id?: string;
  name: string;
  description: string;
  version?: string;
  repos: RepoSummary[];
  selectedRepoIds: string[];
  findings: Finding[];
  projectRules: string;
  overrides: TeamPackOverrides;
  preferredPlatform: PlatformId;
  installMode: InstallMode;
  homeRepoId: string;
  installedPlatforms?: PlatformId[];
  isDemoSeed?: boolean;
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors in sandboxed contexts.
  }
  return null;
}

export function slugifyPackId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "engineer-team-pack";
}

export function computePackSummaryMetrics(input: {
  repos: RepoSummary[];
  selectedRepoIds: string[];
  findings: Finding[];
  projectRules: string;
  overrides: TeamPackOverrides;
  preferredPlatform: PlatformId;
  installMode: InstallMode;
  homeRepoId: string;
}): {
  orchestratorName: string;
  specialistCount: number;
  specialistNames: string[];
  qualityScore: number;
  qualityBlocking: boolean;
} {
  const activeRepos = input.repos.filter((r) => input.selectedRepoIds.includes(r.id));
  const targetRepos = activeRepos.length > 0 ? activeRepos : input.repos.slice(0, 1);
  const team = architectTeam(input.findings, targetRepos, input.projectRules, input.overrides, []);
  const files = composePack(
    input.preferredPlatform,
    team,
    targetRepos,
    input.findings,
    input.projectRules,
    input.installMode,
    {
      useCursorRulesFallback: input.overrides.useCursorRulesFallback,
      delegationMode: input.overrides.delegationMode,
    },
  );
  const gate = runQualityGate(team, files, input.findings, input.preferredPlatform);
  const enabled = team.specialists.filter((s) => s.enabled);
  const errorCount = gate.issues.filter((i) => i.severity === "error").length;
  const warnCount = gate.issues.filter((i) => i.severity === "warning").length;
  const qualityScore = Math.max(0, Math.min(100, 100 - errorCount * 20 - warnCount * 5));

  return {
    orchestratorName: team.orchestrator?.name ?? "Direct Specialists",
    specialistCount: enabled.length,
    specialistNames: enabled.map((s) => s.name),
    qualityScore,
    qualityBlocking: gate.blocking,
  };
}

export function buildSavedTeamPack(input: SaveTeamPackInput, nowIso = new Date().toISOString()): SavedTeamPack {
  const metrics = computePackSummaryMetrics({
    repos: input.repos,
    selectedRepoIds: input.selectedRepoIds,
    findings: input.findings,
    projectRules: input.projectRules,
    overrides: input.overrides,
    preferredPlatform: input.preferredPlatform,
    installMode: input.installMode,
    homeRepoId: input.homeRepoId,
  });

  return {
    id: input.id ?? `${slugifyPackId(input.name)}-${Math.abs(hashText(input.name + nowIso)).toString(36).slice(0, 6)}`,
    name: input.name.trim() || "Engineer Team Pack",
    description:
      input.description.trim() ||
      `SDD-enforced orchestrator and ${metrics.specialistCount} specialist agent(s) generated from ${input.selectedRepoIds.length} repo(s).`,
    version: input.version ?? "1.0.0",
    repos: input.repos,
    selectedRepoIds: input.selectedRepoIds,
    findings: input.findings,
    projectRules: input.projectRules,
    overrides: input.overrides,
    preferredPlatform: input.preferredPlatform,
    installMode: input.installMode,
    homeRepoId: input.homeRepoId,
    installedPlatforms: Array.from(new Set(input.installedPlatforms ?? [])),
    orchestratorName: metrics.orchestratorName,
    specialistCount: metrics.specialistCount,
    specialistNames: metrics.specialistNames,
    qualityScore: metrics.qualityScore,
    qualityBlocking: metrics.qualityBlocking,
    isDemoSeed: input.isDemoSeed,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function loadSavedTeamPacks(): SavedTeamPack[] {
  const storage = getStorage();
  if (!storage) {
    return [];
  }
  try {
    const raw = storage.getItem(TEAM_PACK_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return (parsed as SavedTeamPack[]).filter((p) => !p.isDemoSeed);
  } catch {
    return [];
  }
}

export function persistTeamPacks(packs: SavedTeamPack[]): SavedTeamPack[] {
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(TEAM_PACK_STORAGE_KEY, JSON.stringify(packs));
    } catch {
      // Ignore quota errors cleanly.
    }
  }
  return packs;
}

export function upsertSavedTeamPack(packs: SavedTeamPack[], input: SaveTeamPackInput): {
  packs: SavedTeamPack[];
  saved: SavedTeamPack;
} {
  const existing = input.id ? packs.find((p) => p.id === input.id) : undefined;
  const now = new Date().toISOString();
  const built = buildSavedTeamPack(
    {
      ...input,
      id: existing?.id ?? input.id,
      installedPlatforms: input.installedPlatforms ?? existing?.installedPlatforms ?? [],
    },
    now,
  );
  const saved: SavedTeamPack = existing
    ? { ...built, createdAt: existing.createdAt, updatedAt: now }
    : built;
  const next = existing
    ? packs.map((p) => (p.id === existing.id ? saved : p))
    : [saved, ...packs];
  persistTeamPacks(next);
  return { packs: next, saved };
}

export function markPackPlatformInstalled(
  packs: SavedTeamPack[],
  packId: string,
  platform: PlatformId,
): SavedTeamPack[] {
  const now = new Date().toISOString();
  const next = packs.map((p) => {
    if (p.id !== packId) return p;
    const platforms = p.installedPlatforms.includes(platform)
      ? p.installedPlatforms
      : [...p.installedPlatforms, platform];
    return { ...p, installedPlatforms: platforms, updatedAt: now };
  });
  return persistTeamPacks(next);
}

export function markPackPlatformUninstalled(
  packs: SavedTeamPack[],
  packId: string,
  platform?: PlatformId,
): SavedTeamPack[] {
  const now = new Date().toISOString();
  const next = packs.map((p) => {
    if (p.id !== packId) return p;
    const platforms = platform
      ? p.installedPlatforms.filter((pl) => pl !== platform)
      : [];
    return { ...p, installedPlatforms: platforms, updatedAt: now };
  });
  return persistTeamPacks(next);
}

export function duplicateSavedTeamPack(packs: SavedTeamPack[], packId: string): {
  packs: SavedTeamPack[];
  duplicated: SavedTeamPack | null;
} {
  const src = packs.find((p) => p.id === packId);
  if (!src) return { packs, duplicated: null };
  const now = new Date().toISOString();
  const copyName = `${src.name} (Copy)`;
  const duplicated: SavedTeamPack = {
    ...src,
    id: `${slugifyPackId(copyName)}-${Math.abs(hashText(copyName + now)).toString(36).slice(0, 5)}`,
    name: copyName,
    installedPlatforms: [],
    isDemoSeed: false,
    createdAt: now,
    updatedAt: now,
  };
  const next = [duplicated, ...packs];
  persistTeamPacks(next);
  return { packs: next, duplicated };
}

export function deleteSavedTeamPack(packs: SavedTeamPack[], packId: string): SavedTeamPack[] {
  const next = packs.filter((p) => p.id !== packId);
  return persistTeamPacks(next);
}
