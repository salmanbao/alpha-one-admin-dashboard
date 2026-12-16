"use client";

/**
 * Challenge Templates Store — persists challenge templates published from
 * ChallengeWizardStitchPage under `pfaas:demo:challenge-templates` (registered
 * in DEMO_STORES).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { publishSharedChallengeTemplate } from "@pfaas/platform-core";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";

export interface ChallengeTemplateSize {
  id: string;
  size: number;
  price: number;
  split: number;
}

export interface ChallengeTemplatePhase {
  id: string;
  label: string;
  target: number;
  daily: number;
  overall: number;
  minDays: number;
  timeLimited: boolean;
}

export interface ChallengeTemplateAddOn {
  id: string;
  name: string;
  price: number;
}

export interface ChallengeTemplateRecord {
  id: string;
  name: string;
  description: string;
  type: "1-step" | "2-step" | "3-step" | "instant";
  drawdownModel: "static" | "eod_trailing" | "intraday_trailing";
  sizes: ChallengeTemplateSize[];
  phases: ChallengeTemplatePhase[];
  fundedStage: {
    profitSplitPct: number;
    payoutFrequency: string;
    firstWithdrawalDelay: string;
    minPayoutUsd: number;
    leverage: string;
    maxLotSize: number;
    allowWeekendHolding: boolean;
    allowNewsTrading: boolean;
    allowEaCopy: boolean;
    consistencyRule: boolean;
  };
  scalingPlan: {
    enabled: boolean;
    increaseSplitOnScale: boolean;
    triggerPayouts: number;
    scalePctPerStep: number;
    maxScaleAmount: number;
    maxProfitSplitPct: number;
  };
  addOns: ChallengeTemplateAddOn[];
  publishedAt: string;
  publishedBy: string;
}

const templateSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    type: z.enum(["1-step", "2-step", "3-step", "instant"]),
    drawdownModel: z.enum(["static", "eod_trailing", "intraday_trailing"]),
    sizes: z.array(
      z.object({
        id: z.string(),
        size: z.number(),
        price: z.number(),
        split: z.number(),
      }),
    ),
    phases: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        target: z.number(),
        daily: z.number(),
        overall: z.number(),
        minDays: z.number(),
        timeLimited: z.boolean(),
      }),
    ),
    fundedStage: z.object({
      profitSplitPct: z.number(),
      payoutFrequency: z.string(),
      firstWithdrawalDelay: z.string(),
      minPayoutUsd: z.number(),
      leverage: z.string(),
      maxLotSize: z.number(),
      allowWeekendHolding: z.boolean(),
      allowNewsTrading: z.boolean(),
      allowEaCopy: z.boolean(),
      consistencyRule: z.boolean(),
    }),
    scalingPlan: z.object({
      enabled: z.boolean(),
      increaseSplitOnScale: z.boolean(),
      triggerPayouts: z.number(),
      scalePctPerStep: z.number(),
      maxScaleAmount: z.number(),
      maxProfitSplitPct: z.number(),
    }),
    addOns: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        price: z.number(),
      }),
    ),
    publishedAt: z.string(),
    publishedBy: z.string(),
  }),
);

const SLOT = "challenge-templates";
const listeners = new Set<() => void>();

let state: ChallengeTemplateRecord[] = loadDemoState(SLOT, templateSchema, []);

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function getPublishedChallengeTemplates(): ChallengeTemplateRecord[] {
  return [...state];
}

export function publishChallengeTemplate(
  tpl: Omit<ChallengeTemplateRecord, "id" | "publishedAt">,
): ChallengeTemplateRecord {
  const record: ChallengeTemplateRecord = {
    ...tpl,
    id: `tpl-${Date.now().toString(36)}`,
    publishedAt: new Date().toISOString(),
  };
  state = [record, ...state];
  // Sync published challenge template(s) into the cross-app shared catalog so
  // Trader Portal /challenges-catalog sees newly launched programs immediately.
  const mappedType =
    record.type === "1-step"
      ? "1-Step Express"
      : record.type === "instant"
        ? "Instant Funded"
        : "2-Step Evaluation";
  const primaryPhase = record.phases[0];
  const primarySizes = record.sizes.length > 0 ? record.sizes : [{ id: "default", size: 100000, price: 549, split: record.fundedStage.profitSplitPct }];
  for (const sz of primarySizes) {
    publishSharedChallengeTemplate({
      id: `${record.id}-${sz.size}`,
      name: primarySizes.length > 1 ? `${record.name} ($${(sz.size / 1000).toFixed(0)}K)` : record.name,
      type: mappedType,
      accountSize: sz.size,
      feeUsd: sz.price,
      profitTargetPct: primaryPhase?.target ?? 8,
      dailyLossPct: primaryPhase?.daily ?? 5,
      maxDrawdownPct: primaryPhase?.overall ?? 10,
      profitSplitPct: sz.split || record.fundedStage.profitSplitPct,
      minTradingDays: primaryPhase?.minDays ?? 4,
      trailingDrawdown: record.drawdownModel !== "static",
    });
  }
  recordAudit({
    action: "Published challenge template",
    entity: "challenge-template",
    entityId: record.id,
    summary: `${record.name} (${record.type}, ${record.drawdownModel}, ${record.sizes.length} sizes, ${record.phases.length} phases)`,
    severity: "info",
    module: "challenges",
  });
  emit();
  return record;
}

export function usePublishedChallengeTemplates(): ChallengeTemplateRecord[] {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => "[]",
  );
  return JSON.parse(raw) as ChallengeTemplateRecord[];
}
