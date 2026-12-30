/**
 * Phase Management & Progression Ladder — Pure Domain Logic
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Multi-program evaluation → verification → funded stage ladders
 *  - Live tenant challenge enrichment
 *  - Structural ladder integrity audits
 *  - End-to-end funnel conversion metrics
 *  - Safe trader migration target selection on phase deletion
 *  - Phase form & bulk-edit validation
 *  - CSV export formatting
 */

import type { Challenge } from "@/lib/platform/mock-data";

/* ═══════════════ Types ═══════════════ */

export type PhaseStageType = "evaluation" | "verification" | "funded";
export type PhaseDrawdownModel = "static" | "eod_trailing" | "intraday_trailing";
export type PhaseTransitionMode = "auto_on_target" | "manual_review" | "kyc_gated";

export interface PhaseProgramMeta {
  id: string;
  name: string;
  badge: string;
}

export interface PhaseRecord {
  id: string;
  programId: string;
  programName: string;
  order: number;
  name: string;
  stageType: PhaseStageType;
  profitTargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  drawdownModel: PhaseDrawdownModel;
  minTradingDays: number;
  maxCalendarDays: number; // 0 = unlimited
  leverage: string;
  profitSplitPct: number;
  brokerGroup: string;
  platform: string;
  transitionMode: PhaseTransitionMode;
  requireFlatPositions: boolean;
  kycRequiredOnEntry: boolean;
  consistencyCapPct: number; // 0 = none
  activeTradersBase: number;
  stagePassRatePct: number;
  avgDaysToPass: number;
  updatedAt: string;
  updatedBy: string;
}

export interface EnrichedPhaseRecord extends PhaseRecord {
  liveActiveCount: number;
  livePassedCount: number;
  liveFailedCount: number;
  totalActiveTraders: number;
  targetToDdRatio: number;
}

export interface PhaseMigrationLogEntry {
  id: string;
  deletedPhaseId: string;
  deletedPhaseName: string;
  programName: string;
  targetPhaseId: string;
  targetPhaseName: string;
  migratedTraders: number;
  reason: string;
  actor: string;
  at: string;
}

export interface LadderHealthIssue {
  id: string;
  programId: string;
  programName: string;
  severity: "error" | "warning";
  title: string;
  detail: string;
}

export interface PhaseManagementFilter {
  programId: "all" | string;
  stageType: "all" | PhaseStageType;
  drawdownModel: "all" | PhaseDrawdownModel;
  search: string;
}

export interface PhaseManagementKpis {
  totalPhases: number;
  totalPrograms: number;
  totalActiveTraders: number;
  avgEvalPassRatePct: number;
  fundedStageCount: number;
  healthIssueCount: number;
}

export interface PhaseFormInput {
  programId: string;
  programName: string;
  name: string;
  stageType: PhaseStageType;
  profitTargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  drawdownModel: PhaseDrawdownModel;
  minTradingDays: number;
  maxCalendarDays: number;
  leverage: string;
  profitSplitPct: number;
  brokerGroup: string;
  platform: string;
  transitionMode: PhaseTransitionMode;
  requireFlatPositions: boolean;
  kycRequiredOnEntry: boolean;
  consistencyCapPct: number;
}

export interface BulkPhasePatch {
  dailyDrawdownPct?: number;
  maxDrawdownPct?: number;
  minTradingDays?: number;
  leverage?: string;
  requireFlatPositions?: boolean;
}

export interface ProgramFunnelSummary {
  programId: string;
  programName: string;
  stages: EnrichedPhaseRecord[];
  endToEndPassRatePct: number;
}

/* ═══════════════ Labels & Seeds ═══════════════ */

export const STAGE_LABELS: Record<PhaseStageType, string> = {
  evaluation: "Evaluation",
  verification: "Verification",
  funded: "Funded",
};

export const DRAWDOWN_LABELS: Record<PhaseDrawdownModel, string> = {
  static: "Static",
  eod_trailing: "EOD Trailing",
  intraday_trailing: "Intraday Trailing",
};

export const TRANSITION_LABELS: Record<PhaseTransitionMode, string> = {
  auto_on_target: "Auto Promote",
  manual_review: "Manual Review",
  kyc_gated: "KYC Gated",
};

export const PHASE_PROGRAMS: PhaseProgramMeta[] = [
  { id: "prog-2step", name: "2-Step Standard", badge: "Classic" },
  { id: "prog-1step", name: "1-Step Express EOD", badge: "Fast" },
  { id: "prog-3step", name: "3-Step Bootcamp", badge: "Low Entry" },
  { id: "prog-instant", name: "Instant Funded Pro", badge: "Zero Eval" },
];

export const SEED_PHASES: PhaseRecord[] = [
  // 2-Step Standard
  {
    id: "ph-2s-1",
    programId: "prog-2step",
    programName: "2-Step Standard",
    order: 1,
    name: "Phase 1 — Evaluation",
    stageType: "evaluation",
    profitTargetPct: 8,
    dailyDrawdownPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 4,
    maxCalendarDays: 0,
    leverage: "1:100",
    profitSplitPct: 0,
    brokerGroup: "demo\\Alpha-2S-P1",
    platform: "MT5",
    transitionMode: "auto_on_target",
    requireFlatPositions: true,
    kycRequiredOnEntry: false,
    consistencyCapPct: 0,
    activeTradersBase: 1240,
    stagePassRatePct: 18.4,
    avgDaysToPass: 14,
    updatedAt: "2026-12-20T10:00:00.000Z",
    updatedBy: "Risk Committee",
  },
  {
    id: "ph-2s-2",
    programId: "prog-2step",
    programName: "2-Step Standard",
    order: 2,
    name: "Phase 2 — Verification",
    stageType: "verification",
    profitTargetPct: 5,
    dailyDrawdownPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 4,
    maxCalendarDays: 0,
    leverage: "1:100",
    profitSplitPct: 0,
    brokerGroup: "demo\\Alpha-2S-P2",
    platform: "MT5",
    transitionMode: "kyc_gated",
    requireFlatPositions: true,
    kycRequiredOnEntry: false,
    consistencyCapPct: 0,
    activeTradersBase: 512,
    stagePassRatePct: 44.2,
    avgDaysToPass: 11,
    updatedAt: "2026-12-20T10:00:00.000Z",
    updatedBy: "Risk Committee",
  },
  {
    id: "ph-2s-3",
    programId: "prog-2step",
    programName: "2-Step Standard",
    order: 3,
    name: "Funded — Live Sim",
    stageType: "funded",
    profitTargetPct: 0,
    dailyDrawdownPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 3,
    maxCalendarDays: 0,
    leverage: "1:100",
    profitSplitPct: 80,
    brokerGroup: "live\\Alpha-2S-Funded",
    platform: "MT5",
    transitionMode: "manual_review",
    requireFlatPositions: true,
    kycRequiredOnEntry: true,
    consistencyCapPct: 0,
    activeTradersBase: 318,
    stagePassRatePct: 100,
    avgDaysToPass: 0,
    updatedAt: "2026-12-20T10:00:00.000Z",
    updatedBy: "Risk Committee",
  },
  // 1-Step Express EOD
  {
    id: "ph-1s-1",
    programId: "prog-1step",
    programName: "1-Step Express EOD",
    order: 1,
    name: "Phase 1 — Express",
    stageType: "evaluation",
    profitTargetPct: 10,
    dailyDrawdownPct: 4,
    maxDrawdownPct: 6,
    drawdownModel: "eod_trailing",
    minTradingDays: 3,
    maxCalendarDays: 0,
    leverage: "1:50",
    profitSplitPct: 0,
    brokerGroup: "demo\\Alpha-1S-P1",
    platform: "cTrader",
    transitionMode: "kyc_gated",
    requireFlatPositions: true,
    kycRequiredOnEntry: false,
    consistencyCapPct: 35,
    activeTradersBase: 460,
    stagePassRatePct: 11.8,
    avgDaysToPass: 18,
    updatedAt: "2026-12-18T14:00:00.000Z",
    updatedBy: "Product Ops",
  },
  {
    id: "ph-1s-2",
    programId: "prog-1step",
    programName: "1-Step Express EOD",
    order: 2,
    name: "Funded — Express",
    stageType: "funded",
    profitTargetPct: 0,
    dailyDrawdownPct: 4,
    maxDrawdownPct: 6,
    drawdownModel: "eod_trailing",
    minTradingDays: 4,
    maxCalendarDays: 0,
    leverage: "1:50",
    profitSplitPct: 80,
    brokerGroup: "live\\Alpha-1S-Funded",
    platform: "cTrader",
    transitionMode: "manual_review",
    requireFlatPositions: true,
    kycRequiredOnEntry: true,
    consistencyCapPct: 35,
    activeTradersBase: 105,
    stagePassRatePct: 100,
    avgDaysToPass: 0,
    updatedAt: "2026-12-18T14:00:00.000Z",
    updatedBy: "Product Ops",
  },
  // 3-Step Bootcamp
  {
    id: "ph-3s-1",
    programId: "prog-3step",
    programName: "3-Step Bootcamp",
    order: 1,
    name: "Phase 1 — Stage 1",
    stageType: "evaluation",
    profitTargetPct: 6,
    dailyDrawdownPct: 4,
    maxDrawdownPct: 6,
    drawdownModel: "static",
    minTradingDays: 3,
    maxCalendarDays: 60,
    leverage: "1:50",
    profitSplitPct: 0,
    brokerGroup: "demo\\Alpha-3S-P1",
    platform: "MT5",
    transitionMode: "auto_on_target",
    requireFlatPositions: true,
    kycRequiredOnEntry: false,
    consistencyCapPct: 40,
    activeTradersBase: 310,
    stagePassRatePct: 29.5,
    avgDaysToPass: 16,
    updatedAt: "2026-12-15T11:00:00.000Z",
    updatedBy: "Growth Desk",
  },
  {
    id: "ph-3s-2",
    programId: "prog-3step",
    programName: "3-Step Bootcamp",
    order: 2,
    name: "Phase 2 — Stage 2",
    stageType: "verification",
    profitTargetPct: 6,
    dailyDrawdownPct: 4,
    maxDrawdownPct: 6,
    drawdownModel: "static",
    minTradingDays: 3,
    maxCalendarDays: 60,
    leverage: "1:50",
    profitSplitPct: 0,
    brokerGroup: "demo\\Alpha-3S-P2",
    platform: "MT5",
    transitionMode: "auto_on_target",
    requireFlatPositions: true,
    kycRequiredOnEntry: false,
    consistencyCapPct: 40,
    activeTradersBase: 145,
    stagePassRatePct: 41.0,
    avgDaysToPass: 14,
    updatedAt: "2026-12-15T11:00:00.000Z",
    updatedBy: "Growth Desk",
  },
  {
    id: "ph-3s-3",
    programId: "prog-3step",
    programName: "3-Step Bootcamp",
    order: 3,
    name: "Phase 3 — Stage 3",
    stageType: "verification",
    profitTargetPct: 6,
    dailyDrawdownPct: 4,
    maxDrawdownPct: 6,
    drawdownModel: "static",
    minTradingDays: 3,
    maxCalendarDays: 60,
    leverage: "1:50",
    profitSplitPct: 0,
    brokerGroup: "demo\\Alpha-3S-P3",
    platform: "MT5",
    transitionMode: "kyc_gated",
    requireFlatPositions: true,
    kycRequiredOnEntry: false,
    consistencyCapPct: 40,
    activeTradersBase: 78,
    stagePassRatePct: 52.0,
    avgDaysToPass: 12,
    updatedAt: "2026-12-15T11:00:00.000Z",
    updatedBy: "Growth Desk",
  },
  {
    id: "ph-3s-4",
    programId: "prog-3step",
    programName: "3-Step Bootcamp",
    order: 4,
    name: "Funded — Bootcamp",
    stageType: "funded",
    profitTargetPct: 0,
    dailyDrawdownPct: 4,
    maxDrawdownPct: 6,
    drawdownModel: "static",
    minTradingDays: 4,
    maxCalendarDays: 0,
    leverage: "1:50",
    profitSplitPct: 80,
    brokerGroup: "live\\Alpha-3S-Funded",
    platform: "MT5",
    transitionMode: "manual_review",
    requireFlatPositions: true,
    kycRequiredOnEntry: true,
    consistencyCapPct: 40,
    activeTradersBase: 44,
    stagePassRatePct: 100,
    avgDaysToPass: 0,
    updatedAt: "2026-12-15T11:00:00.000Z",
    updatedBy: "Growth Desk",
  },
  // Instant Funded Pro
  {
    id: "ph-inst-1",
    programId: "prog-instant",
    programName: "Instant Funded Pro",
    order: 1,
    name: "Funded — Instant",
    stageType: "funded",
    profitTargetPct: 0,
    dailyDrawdownPct: 3,
    maxDrawdownPct: 6,
    drawdownModel: "eod_trailing",
    minTradingDays: 5,
    maxCalendarDays: 0,
    leverage: "1:30",
    profitSplitPct: 75,
    brokerGroup: "live\\Alpha-Instant",
    platform: "TradeLocker",
    transitionMode: "manual_review",
    requireFlatPositions: true,
    kycRequiredOnEntry: true,
    consistencyCapPct: 30,
    activeTradersBase: 142,
    stagePassRatePct: 100,
    avgDaysToPass: 0,
    updatedAt: "2026-12-22T09:00:00.000Z",
    updatedBy: "Chief Risk Officer",
  },
];

/* ═══════════════ Pure Functions ═══════════════ */

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function challengeMatchesPhase(ch: Challenge, phase: PhaseRecord): boolean {
  if (phase.stageType === "funded" && ch.phase === "funded") return true;
  if (phase.stageType === "evaluation" && phase.order === 1 && ch.phase === "phase-1") return true;
  if (phase.stageType === "verification" && phase.order === 2 && ch.phase === "phase-2") return true;
  return false;
}

export function enrichPhasesWithLiveChallenges(
  phases: PhaseRecord[],
  liveChallenges: Challenge[],
): EnrichedPhaseRecord[] {
  return phases.map((phase) => {
    const matched = liveChallenges.filter((ch) => challengeMatchesPhase(ch, phase));
    let liveActiveCount = 0;
    let livePassedCount = 0;
    let liveFailedCount = 0;
    for (const ch of matched) {
      if (ch.status === "in-progress" || ch.status === "funded") liveActiveCount++;
      else if (ch.status === "passed") livePassedCount++;
      else if (ch.status === "failed") liveFailedCount++;
    }
    const targetToDdRatio =
      phase.maxDrawdownPct > 0 ? round2(phase.profitTargetPct / phase.maxDrawdownPct) : 0;

    return {
      ...phase,
      liveActiveCount,
      livePassedCount,
      liveFailedCount,
      totalActiveTraders: phase.activeTradersBase + liveActiveCount,
      targetToDdRatio,
    };
  });
}

export function filterAndOrderPhases(
  phases: EnrichedPhaseRecord[],
  filter: PhaseManagementFilter,
): EnrichedPhaseRecord[] {
  const q = filter.search.trim().toLowerCase();
  const filtered = phases.filter((p) => {
    if (filter.programId !== "all" && p.programId !== filter.programId) return false;
    if (filter.stageType !== "all" && p.stageType !== filter.stageType) return false;
    if (filter.drawdownModel !== "all" && p.drawdownModel !== filter.drawdownModel) return false;
    if (q) {
      const hay = `${p.name} ${p.programName} ${p.brokerGroup} ${p.platform}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort(
    (a, b) => a.programName.localeCompare(b.programName) || a.order - b.order,
  );
}

export function auditPhaseLadders(phases: PhaseRecord[]): LadderHealthIssue[] {
  const issues: LadderHealthIssue[] = [];
  const byProgram = new Map<string, PhaseRecord[]>();

  for (const p of phases) {
    const arr = byProgram.get(p.programId) ?? [];
    arr.push(p);
    byProgram.set(p.programId, arr);
  }

  for (const [programId, list] of byProgram.entries()) {
    const sorted = [...list].sort((a, b) => a.order - b.order);
    const programName = sorted[0]?.programName ?? programId;
    const hasFunded = sorted.some((p) => p.stageType === "funded");

    if (!hasFunded) {
      issues.push({
        id: `missing-funded-${programId}`,
        programId,
        programName,
        severity: "error",
        title: `${programName}: Missing terminal funded stage`,
        detail: "Traders passing the final evaluation stage have no funded destination.",
      });
    }

    let prevEvalTarget: number | null = null;
    for (const p of sorted) {
      if (p.dailyDrawdownPct >= p.maxDrawdownPct) {
        issues.push({
          id: `dd-invalid-${p.id}`,
          programId,
          programName,
          severity: "error",
          title: `${programName} · ${p.name}: Daily DD >= Max DD`,
          detail: `Daily loss (${p.dailyDrawdownPct}%) must be strictly lower than max drawdown (${p.maxDrawdownPct}%).`,
        });
      }
      if (p.stageType !== "funded" && p.profitTargetPct <= 0) {
        issues.push({
          id: `target-missing-${p.id}`,
          programId,
          programName,
          severity: "error",
          title: `${programName} · ${p.name}: Missing profit target`,
          detail: "Evaluation and verification stages require a positive profit target %.",
        });
      }
      if (!p.brokerGroup.trim()) {
        issues.push({
          id: `group-missing-${p.id}`,
          programId,
          programName,
          severity: "warning",
          title: `${programName} · ${p.name}: Missing broker group`,
          detail: "Provisioning cannot map credentials without an MT5/cTrader/TradeLocker group.",
        });
      }
      if (p.stageType === "evaluation") {
        prevEvalTarget = p.profitTargetPct;
      } else if (
        p.stageType === "verification" &&
        prevEvalTarget !== null &&
        p.profitTargetPct > prevEvalTarget
      ) {
        issues.push({
          id: `verif-harder-${p.id}`,
          programId,
          programName,
          severity: "warning",
          title: `${programName} · ${p.name}: Verification target exceeds Phase 1`,
          detail: `Target (${p.profitTargetPct}%) is higher than prior evaluation target (${prevEvalTarget}%).`,
        });
      }
    }
  }

  return issues;
}

export function computePhaseManagementKpis(
  phases: EnrichedPhaseRecord[],
  issues: LadderHealthIssue[],
): PhaseManagementKpis {
  const programs = new Set(phases.map((p) => p.programId));
  const evalStages = phases.filter((p) => p.stageType !== "funded");
  const totalActiveTraders = phases.reduce((sum, p) => sum + p.totalActiveTraders, 0);
  const avgEvalPassRatePct =
    evalStages.length > 0
      ? round1(evalStages.reduce((sum, p) => sum + p.stagePassRatePct, 0) / evalStages.length)
      : 0;

  return {
    totalPhases: phases.length,
    totalPrograms: programs.size,
    totalActiveTraders,
    avgEvalPassRatePct,
    fundedStageCount: phases.filter((p) => p.stageType === "funded").length,
    healthIssueCount: issues.length,
  };
}

export function computeProgramFunnel(
  phases: EnrichedPhaseRecord[],
  programId: string,
): ProgramFunnelSummary {
  const stages = phases
    .filter((p) => p.programId === programId)
    .sort((a, b) => a.order - b.order);
  const programName = stages[0]?.programName ?? programId;
  const evalStages = stages.filter((s) => s.stageType !== "funded");
  const endToEndPassRatePct =
    evalStages.length === 0
      ? 100
      : round1(evalStages.reduce((acc, s) => acc * (s.stagePassRatePct / 100), 1) * 100);

  return {
    programId,
    programName,
    stages,
    endToEndPassRatePct,
  };
}

export function getEligibleMigrationTargets(
  phases: EnrichedPhaseRecord[],
  phaseToDelete: EnrichedPhaseRecord,
): { canDelete: boolean; blockReason: string | null; targets: EnrichedPhaseRecord[] } {
  const sameProgram = phases.filter(
    (p) => p.programId === phaseToDelete.programId && p.id !== phaseToDelete.id,
  );
  const hasOtherFunded = sameProgram.some((p) => p.stageType === "funded");
  const hasEvalInProgram = sameProgram.some((p) => p.stageType !== "funded");

  if (phaseToDelete.stageType === "funded" && !hasOtherFunded && hasEvalInProgram) {
    return {
      canDelete: false,
      blockReason:
        "Cannot delete the only funded stage of a program that still has evaluation stages. Add another funded stage first.",
      targets: [],
    };
  }

  return {
    canDelete: true,
    blockReason: null,
    targets: sameProgram.length > 0 ? sameProgram : phases.filter((p) => p.id !== phaseToDelete.id),
  };
}

export function validatePhaseForm(input: PhaseFormInput): string[] {
  const errors: string[] = [];
  if (!input.name.trim()) errors.push("Phase name is required.");
  if (!input.programId.trim()) errors.push("Select a challenge program.");
  if (input.stageType !== "funded" && input.profitTargetPct <= 0) {
    errors.push("Profit target % must be greater than 0 for evaluation/verification stages.");
  }
  if (input.dailyDrawdownPct <= 0 || input.maxDrawdownPct <= 0) {
    errors.push("Daily loss % and max drawdown % must be greater than 0.");
  }
  if (input.dailyDrawdownPct >= input.maxDrawdownPct) {
    errors.push("Daily drawdown % must be strictly less than max drawdown %.");
  }
  if (input.maxCalendarDays > 0 && input.maxCalendarDays < Math.max(1, input.minTradingDays)) {
    errors.push("Max calendar days must be 0 (unlimited) or at least min trading days.");
  }
  if (input.profitSplitPct < 0 || input.profitSplitPct > 100) {
    errors.push("Profit split % must be between 0% and 100%.");
  }
  if (!input.brokerGroup.trim()) {
    errors.push("Broker group mapping is required.");
  }
  return errors;
}

export function validateMigrationDelete(
  targetPhaseId: string,
  reason: string,
  activeTraders: number,
): string[] {
  const errors: string[] = [];
  if (activeTraders > 0 && !targetPhaseId.trim()) {
    errors.push("Select a destination phase to migrate active traders.");
  }
  if (reason.trim().length < 8) {
    errors.push("Enter an audit reason of at least 8 characters.");
  }
  return errors;
}

export function buildPhasesCsvRows(
  phases: EnrichedPhaseRecord[],
): Record<string, string | number>[] {
  return phases.map((p) => ({
    ID: p.id,
    Program: p.programName,
    Order: p.order,
    Name: p.name,
    StageType: STAGE_LABELS[p.stageType],
    TargetPct: p.profitTargetPct,
    DailyDDPct: p.dailyDrawdownPct,
    MaxDDPct: p.maxDrawdownPct,
    DrawdownModel: DRAWDOWN_LABELS[p.drawdownModel],
    MinDays: p.minTradingDays,
    MaxCalendarDays: p.maxCalendarDays,
    Leverage: p.leverage,
    ProfitSplitPct: p.profitSplitPct,
    BrokerGroup: p.brokerGroup,
    Platform: p.platform,
    Transition: TRANSITION_LABELS[p.transitionMode],
    ActiveTraders: p.totalActiveTraders,
    StagePassRatePct: p.stagePassRatePct,
  }));
}
