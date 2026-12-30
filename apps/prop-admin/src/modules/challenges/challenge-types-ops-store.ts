"use client";

/**
 * Challenge Types Operational Store — persists custom quick-created types,
 * lifecycle overrides (status, featured, order, metadata), and change history
 * under `pfaas:demo:challenge-types-ops` (registered in DEMO_STORES).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  buildCustomTypeRecord,
  type ChallengeTypeHistoryEntry,
  type ChallengeTypeOverride,
  type ChallengeTypeRecord,
  type ChallengeTypeStatus,
  type EnrichedChallengeType,
  type QuickCreateTypeInput,
} from "@/modules/challenges/challenge-types-logic";

const categoryEnum = z.enum([
  "1-step",
  "2-step",
  "3-step",
  "instant",
  "free-trial",
  "competition",
]);
const statusEnum = z.enum(["published", "paused", "unlisted", "draft", "archived"]);
const drawdownEnum = z.enum(["static", "eod_trailing", "intraday_trailing"]);

const tierSchema = z.object({
  size: z.number(),
  feeUsd: z.number(),
  splitPct: z.number(),
});

const typeRecordSchema: z.ZodType<ChallengeTypeRecord> = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  category: categoryEnum,
  status: statusEnum,
  drawdownModel: drawdownEnum,
  drawdownBasis: z.enum(["balance", "equity"]),
  phasesCount: z.number(),
  phaseSummary: z.string(),
  sizes: z.array(tierSchema),
  fundedSplitPct: z.number(),
  feeRefundable: z.boolean(),
  scalingEnabled: z.boolean(),
  featured: z.boolean(),
  displayOrder: z.number(),
  platforms: z.array(z.string()),
  sold30d: z.number(),
  revenue30dUsd: z.number(),
  activeEvalsBase: z.number(),
  passRatePct: z.number(),
  source: z.enum(["seeded", "wizard", "custom"]),
  updatedAt: z.string(),
  updatedBy: z.string(),
  lastActionReason: z.string().optional(),
  archivedAt: z.string().optional(),
});

const overrideSchema: z.ZodType<ChallengeTypeOverride> = z.object({
  status: statusEnum.optional(),
  featured: z.boolean().optional(),
  displayOrder: z.number().optional(),
  name: z.string().optional(),
  tagline: z.string().optional(),
  fundedSplitPct: z.number().optional(),
  feeRefundable: z.boolean().optional(),
  scalingEnabled: z.boolean().optional(),
  lastActionReason: z.string().optional(),
  updatedAt: z.string().optional(),
  updatedBy: z.string().optional(),
  archivedAt: z.string().optional(),
});

const historySchema: z.ZodType<ChallengeTypeHistoryEntry> = z.object({
  id: z.string(),
  typeId: z.string(),
  typeName: z.string(),
  action: z.string(),
  fromStatus: statusEnum.optional(),
  toStatus: statusEnum.optional(),
  reason: z.string().optional(),
  actor: z.string(),
  at: z.string(),
});

const storeSchema = z.object({
  customTypes: z.array(typeRecordSchema),
  overridesById: z.record(z.string(), overrideSchema),
  history: z.array(historySchema),
});

export interface ChallengeTypesOpsState {
  customTypes: ChallengeTypeRecord[];
  overridesById: Record<string, ChallengeTypeOverride>;
  history: ChallengeTypeHistoryEntry[];
}

const SLOT = "challenge-types-ops";
const DEFAULT_STATE: ChallengeTypesOpsState = {
  customTypes: [],
  overridesById: {},
  history: [],
};

let state: ChallengeTypesOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function makeHistory(
  entry: Omit<ChallengeTypeHistoryEntry, "id" | "at">,
): ChallengeTypeHistoryEntry {
  return {
    ...entry,
    id: `cth-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
  };
}

export function createCustomChallengeType(
  input: QuickCreateTypeInput,
  actor: string,
  nextOrder: number,
): ChallengeTypeRecord {
  const record = buildCustomTypeRecord(input, actor, nextOrder);
  const hist = makeHistory({
    typeId: record.id,
    typeName: record.name,
    action: "Created challenge type",
    toStatus: record.status,
    actor: actor || "Admin",
  });
  state = {
    ...state,
    customTypes: [record, ...state.customTypes],
    history: [hist, ...state.history].slice(0, 120),
  };
  recordAudit({
    action: "Created challenge type",
    entity: "challenge-type",
    entityId: record.id,
    summary: `${record.name} (${record.category}, ${record.status})`,
    severity: "info",
    module: "challenges",
  });
  emit();
  return record;
}

export function duplicateChallengeType(
  source: EnrichedChallengeType,
  actor: string,
  nextOrder: number,
): ChallengeTypeRecord {
  const nowIso = new Date().toISOString();
  const copy: ChallengeTypeRecord = {
    id: `ct-copy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    slug: `${source.slug}-copy`,
    name: `${source.name} (Copy)`,
    tagline: source.tagline,
    category: source.category,
    status: "draft",
    drawdownModel: source.drawdownModel,
    drawdownBasis: source.drawdownBasis,
    phasesCount: source.phasesCount,
    phaseSummary: source.phaseSummary,
    sizes: source.sizes.map((s) => ({ ...s })),
    fundedSplitPct: source.fundedSplitPct,
    feeRefundable: source.feeRefundable,
    scalingEnabled: source.scalingEnabled,
    featured: false,
    displayOrder: nextOrder,
    platforms: [...source.platforms],
    sold30d: 0,
    revenue30dUsd: 0,
    activeEvalsBase: 0,
    passRatePct: source.passRatePct,
    source: "custom",
    updatedAt: nowIso,
    updatedBy: actor || "Admin",
  };
  const hist = makeHistory({
    typeId: copy.id,
    typeName: copy.name,
    action: `Duplicated from ${source.name}`,
    toStatus: "draft",
    actor: actor || "Admin",
  });
  state = {
    ...state,
    customTypes: [copy, ...state.customTypes],
    history: [hist, ...state.history].slice(0, 120),
  };
  recordAudit({
    action: "Duplicated challenge type",
    entity: "challenge-type",
    entityId: copy.id,
    summary: `${copy.name} cloned from ${source.name} as draft`,
    severity: "info",
    module: "challenges",
  });
  emit();
  return copy;
}

export function transitionChallengeTypeStatus(
  id: string,
  typeName: string,
  fromStatus: ChallengeTypeStatus,
  toStatus: ChallengeTypeStatus,
  reason: string,
  actor: string,
): void {
  const nowIso = new Date().toISOString();
  const prev = state.overridesById[id] ?? {};
  const nextOv: ChallengeTypeOverride = {
    ...prev,
    status: toStatus,
    lastActionReason: reason || prev.lastActionReason,
    updatedAt: nowIso,
    updatedBy: actor || "Admin",
    archivedAt: toStatus === "archived" ? nowIso : undefined,
  };
  const actionLabel =
    toStatus === "published"
      ? "Published challenge type"
      : toStatus === "paused"
        ? "Paused challenge type"
        : toStatus === "unlisted"
          ? "Unlisted challenge type"
          : toStatus === "archived"
            ? "Archived challenge type"
            : "Moved challenge type to draft";
  const hist = makeHistory({
    typeId: id,
    typeName,
    action: actionLabel,
    fromStatus,
    toStatus,
    reason: reason || undefined,
    actor: actor || "Admin",
  });
  state = {
    ...state,
    overridesById: { ...state.overridesById, [id]: nextOv },
    history: [hist, ...state.history].slice(0, 120),
  };
  recordAudit({
    action: actionLabel,
    entity: "challenge-type",
    entityId: id,
    summary: `${typeName}: ${fromStatus} → ${toStatus}${reason ? ` (${reason})` : ""}`,
    severity: toStatus === "archived" || toStatus === "paused" ? "warning" : "info",
    module: "challenges",
  });
  emit();
}

export function bulkTransitionChallengeTypeStatus(
  items: { id: string; name: string; status: ChallengeTypeStatus }[],
  toStatus: ChallengeTypeStatus,
  reason: string,
  actor: string,
): void {
  if (items.length === 0) return;
  const nowIso = new Date().toISOString();
  const nextOverrides = { ...state.overridesById };
  const newHistory: ChallengeTypeHistoryEntry[] = [];
  for (const item of items) {
    const prev = nextOverrides[item.id] ?? {};
    nextOverrides[item.id] = {
      ...prev,
      status: toStatus,
      lastActionReason: reason || prev.lastActionReason,
      updatedAt: nowIso,
      updatedBy: actor || "Admin",
      archivedAt: toStatus === "archived" ? nowIso : undefined,
    };
    newHistory.push(
      makeHistory({
        typeId: item.id,
        typeName: item.name,
        action: `Bulk status → ${toStatus}`,
        fromStatus: item.status,
        toStatus,
        reason: reason || undefined,
        actor: actor || "Admin",
      }),
    );
  }
  state = {
    ...state,
    overridesById: nextOverrides,
    history: [...newHistory, ...state.history].slice(0, 120),
  };
  recordAudit({
    action: `Bulk ${toStatus} challenge types`,
    entity: "challenge-type",
    entityId: items.map((i) => i.id).join(","),
    summary: `${items.length} program(s) transitioned to ${toStatus}${reason ? ` (${reason})` : ""}`,
    severity: toStatus === "archived" || toStatus === "paused" ? "warning" : "info",
    module: "challenges",
  });
  emit();
}

export function toggleFeaturedChallengeType(
  id: string,
  typeName: string,
  nextFeatured: boolean,
  actor: string,
): void {
  const prev = state.overridesById[id] ?? {};
  state = {
    ...state,
    overridesById: {
      ...state.overridesById,
      [id]: {
        ...prev,
        featured: nextFeatured,
        updatedAt: new Date().toISOString(),
        updatedBy: actor || "Admin",
      },
    },
    history: [
      makeHistory({
        typeId: id,
        typeName,
        action: nextFeatured ? "Pinned as featured" : "Removed featured badge",
        actor: actor || "Admin",
      }),
      ...state.history,
    ].slice(0, 120),
  };
  emit();
}

export function swapChallengeTypeOrder(
  idA: string,
  orderA: number,
  idB: string,
  orderB: number,
  actor: string,
): void {
  const nowIso = new Date().toISOString();
  const prevA = state.overridesById[idA] ?? {};
  const prevB = state.overridesById[idB] ?? {};
  state = {
    ...state,
    overridesById: {
      ...state.overridesById,
      [idA]: { ...prevA, displayOrder: orderB, updatedAt: nowIso, updatedBy: actor || "Admin" },
      [idB]: { ...prevB, displayOrder: orderA, updatedAt: nowIso, updatedBy: actor || "Admin" },
    },
  };
  emit();
}

export function updateChallengeTypeMeta(
  id: string,
  typeName: string,
  patch: Pick<ChallengeTypeOverride, "name" | "tagline" | "fundedSplitPct" | "feeRefundable" | "scalingEnabled">,
  actor: string,
): void {
  const prev = state.overridesById[id] ?? {};
  state = {
    ...state,
    overridesById: {
      ...state.overridesById,
      [id]: {
        ...prev,
        ...patch,
        updatedAt: new Date().toISOString(),
        updatedBy: actor || "Admin",
      },
    },
    history: [
      makeHistory({
        typeId: id,
        typeName: patch.name ?? typeName,
        action: "Updated program metadata",
        actor: actor || "Admin",
      }),
      ...state.history,
    ].slice(0, 120),
  };
  recordAudit({
    action: "Updated challenge type metadata",
    entity: "challenge-type",
    entityId: id,
    summary: `Updated ${patch.name ?? typeName}`,
    severity: "info",
    module: "challenges",
  });
  emit();
}

export function useChallengeTypesOpsState(): ChallengeTypesOpsState {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => JSON.stringify(DEFAULT_STATE),
  );
  return JSON.parse(raw) as ChallengeTypesOpsState;
}
