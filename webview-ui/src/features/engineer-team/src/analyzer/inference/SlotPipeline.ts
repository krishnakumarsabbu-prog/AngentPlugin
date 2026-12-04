// Slot-fill + Critic pipeline (spec 17.4).
// Enforces JSON schema validation, up to 2 retries feeding validation errors back,
// content-hash caching, and deterministic dropping of unsupported claims.

import { Redactor } from "../core/Redactor";
import type { Finding } from "../../../types";
import type { InferenceProvider } from "./InferenceProvider";
import { InferenceCache } from "./InferenceCache";
import {
  buildCriticPrompt,
  buildSlotFillPrompt,
  PROMPT_TEMPLATE_VERSION,
  type SlotFillFindingInput,
} from "./prompts/v1/SlotPrompts";

export interface SlotItem {
  text: string;
  evidenceIds: string[];
  support?: "supported" | "partly-supported";
}

export interface AgentSlotResult {
  roleId: string;
  mission?: string;
  conventions: SlotItem[];
  commonPitfalls: SlotItem[];
  verificationNotes: SlotItem[];
  droppedUnsupportedCount: number;
  flaggedPartlySupportedCount: number;
  fromCache: boolean;
  usedFallback: boolean;
}

interface RawSlotsPayload {
  mission?: unknown;
  conventions?: unknown;
  commonPitfalls?: unknown;
  verificationNotes?: unknown;
}

interface CriticVerdict {
  itemType: "mission" | "convention" | "pitfall" | "verification";
  index: number;
  verdict: "supported" | "partly-supported" | "unsupported";
  reason?: string;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fence ? fence[1].trim() : trimmed;
}

function validateSlotsJson(
  raw: string,
  validFindingIds: Set<string>,
): { ok: true; data: { mission: string; conventions: SlotItem[]; commonPitfalls: SlotItem[]; verificationNotes: SlotItem[] } } | { ok: false; error: string } {
  let parsed: RawSlotsPayload;
  try {
    parsed = JSON.parse(stripJsonFences(raw)) as RawSlotsPayload;
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "Root JSON must be an object." };
  }

  const parseList = (val: unknown, field: string): SlotItem[] | string => {
    if (val === undefined) return [];
    if (!Array.isArray(val)) return `${field} must be an array.`;
    const out: SlotItem[] = [];
    for (let i = 0; i < val.length; i++) {
      const entry = val[i] as { text?: unknown; evidenceIds?: unknown };
      if (!entry || typeof entry.text !== "string" || !entry.text.trim()) {
        return `${field}[${i}].text must be a non-empty string.`;
      }
      if (!Array.isArray(entry.evidenceIds) || entry.evidenceIds.length === 0) {
        return `${field}[${i}].evidenceIds must be a non-empty array of finding ids.`;
      }
      const ids = entry.evidenceIds.filter((id): id is string => typeof id === "string");
      const unknown = ids.filter((id) => !validFindingIds.has(id));
      if (unknown.length > 0) {
        return `${field}[${i}] references unknown evidenceIds: ${unknown.join(", ")}`;
      }
      out.push({ text: entry.text.trim(), evidenceIds: ids });
    }
    return out;
  };

  const conventions = parseList(parsed.conventions, "conventions");
  if (typeof conventions === "string") return { ok: false, error: conventions };
  const commonPitfalls = parseList(parsed.commonPitfalls, "commonPitfalls");
  if (typeof commonPitfalls === "string") return { ok: false, error: commonPitfalls };
  const verificationNotes = parseList(parsed.verificationNotes, "verificationNotes");
  if (typeof verificationNotes === "string") return { ok: false, error: verificationNotes };

  const mission = typeof parsed.mission === "string" ? parsed.mission.trim() : "";

  return {
    ok: true,
    data: { mission, conventions, commonPitfalls, verificationNotes },
  };
}

export class SlotPipeline {
  private cache: InferenceCache;
  private redactor = new Redactor();

  constructor(
    private readonly provider: InferenceProvider,
    cache = new InferenceCache(),
  ) {
    this.cache = cache;
  }

  async fillAgentSlots(
    roleId: string,
    ownedPaths: string[],
    acceptedFindings: Finding[],
  ): Promise<AgentSlotResult> {
    const inputs: SlotFillFindingInput[] = acceptedFindings.map((f) => ({
      id: f.id,
      repoId: f.repoId,
      category: f.category,
      statement: this.redactor.redact(f.userNote?.trim() || f.statement),
      evidence: f.evidence,
      confidence: f.confidence,
    }));

    if (this.provider.isDeterministicOnly || inputs.length === 0) {
      return {
        roleId,
        conventions: [],
        commonPitfalls: [],
        verificationNotes: [],
        droppedUnsupportedCount: 0,
        flaggedPartlySupportedCount: 0,
        fromCache: false,
        usedFallback: true,
      };
    }

    const cacheKey = this.cache.keyFor(
      `${PROMPT_TEMPLATE_VERSION}:${this.provider.id}`,
      JSON.stringify({ roleId, ownedPaths, inputs }),
    );
    const cached = this.cache.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as AgentSlotResult;
      return { ...parsed, fromCache: true };
    }

    const validIds = new Set(inputs.map((i) => i.id));
    let validationError: string | undefined;
    let validated: ReturnType<typeof validateSlotsJson> | null = null;

    // Up to 2 retries (3 attempts total) feeding validation errors back.
    for (let attempt = 0; attempt < 3; attempt++) {
      const prompt = buildSlotFillPrompt(roleId, ownedPaths, inputs, validationError);
      const raw = await this.provider.complete(prompt, { temperature: 0.1 });
      if (raw === null) break;
      const res = validateSlotsJson(raw, validIds);
      if (res.ok) {
        validated = res;
        break;
      }
      validationError = res.error;
    }

    if (!validated || !validated.ok) {
      return {
        roleId,
        conventions: [],
        commonPitfalls: [],
        verificationNotes: [],
        droppedUnsupportedCount: 0,
        flaggedPartlySupportedCount: 0,
        fromCache: false,
        usedFallback: true,
      };
    }

    // Critic pass (spec 17.4 step 3)
    let droppedUnsupportedCount = 0;
    let flaggedPartlySupportedCount = 0;
    const slots = validated.data;

    try {
      const criticPrompt = buildCriticPrompt(roleId, JSON.stringify(slots, null, 2), inputs);
      const criticRaw = await this.provider.complete(criticPrompt, { temperature: 0 });
      if (criticRaw) {
        const criticJson = JSON.parse(stripJsonFences(criticRaw)) as { verdicts?: CriticVerdict[] };
        const verdicts = Array.isArray(criticJson.verdicts) ? criticJson.verdicts : [];

        const filterByVerdict = (items: SlotItem[], type: CriticVerdict["itemType"]): SlotItem[] => {
          const kept: SlotItem[] = [];
          items.forEach((item, idx) => {
            const v = verdicts.find((x) => x.itemType === type && x.index === idx);
            if (v?.verdict === "unsupported") {
              droppedUnsupportedCount++;
              return;
            }
            if (v?.verdict === "partly-supported") {
              flaggedPartlySupportedCount++;
              kept.push({ ...item, support: "partly-supported" });
              return;
            }
            kept.push({ ...item, support: "supported" });
          });
          return kept;
        };

        slots.conventions = filterByVerdict(slots.conventions, "convention");
        slots.commonPitfalls = filterByVerdict(slots.commonPitfalls, "pitfall");
        slots.verificationNotes = filterByVerdict(slots.verificationNotes, "verification");

        const missionVerdict = verdicts.find((x) => x.itemType === "mission");
        if (missionVerdict?.verdict === "unsupported") {
          slots.mission = "";
          droppedUnsupportedCount++;
        }
      }
    } catch {
      // If critic response is invalid JSON, keep schema-validated evidence-bound items as-is.
    }

    const finalResult: AgentSlotResult = {
      roleId,
      mission: slots.mission || undefined,
      conventions: slots.conventions,
      commonPitfalls: slots.commonPitfalls,
      verificationNotes: slots.verificationNotes,
      droppedUnsupportedCount,
      flaggedPartlySupportedCount,
      fromCache: false,
      usedFallback: false,
    };
    this.cache.set(cacheKey, JSON.stringify(finalResult));
    return finalResult;
  }
}
