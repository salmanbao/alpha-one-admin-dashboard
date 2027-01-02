/**
 * Pure SSR-safe business logic for the Risk & Dealing Command Hub (`?view=risk-hub`).
 *
 * Uses `import type` only, zero React imports, and zero `Math.random()` so every
 * function is deterministic and directly unit-testable under `node:test`.
 */

import type { Breach, Payout } from "@/lib/platform/mock-data";
import type { FirmExposureStore } from "@/lib/exposure-store";
import type { AmlAlert } from "./aml-store";
import type { RiskCase } from "./risk-case-store";
import type { Appeal } from "@/lib/appeals-store";
import type { ClusterCase } from "@/lib/clusters-store";

export type RiskPostureLevel = "normal" | "elevated" | "critical";
export type DealingDeskMode = "standard" | "a_book_hedge" | "close_only";

export interface RiskHubEmergencyControls {
  dealingMode: DealingDeskMode;
  newsEmbargoLock: boolean;
  payoutAutoHold: boolean;
  lastReason: string;
  updatedBy: string;
  updatedAtIso: string | null;
}

export interface RiskHubAuditItem {
  id: string;
  action: string;
  detail: string;
  actor: string;
  atIso: string;
}

export const DEFAULT_RISK_HUB_EMERGENCY: RiskHubEmergencyControls = {
  dealingMode: "standard",
  newsEmbargoLock: false,
  payoutAutoHold: false,
  lastReason: "",
  updatedBy: "system",
  updatedAtIso: null,
};

export type UrgentAlertKind =
  | "breach"
  | "aml"
  | "risk_case"
  | "cluster"
  | "appeal";

export interface UrgentRiskAlertItem {
  id: string;
  kind: UrgentAlertKind;
  severity: "critical" | "high" | "medium";
  title: string;
  subtitle: string;
  viewId: string;
  exposureUsd?: number;
  breachId?: string;
}

export interface DeskLiveBadge {
  label: string;
  count: number;
  tone: "danger" | "warning" | "info" | "muted";
}

export interface RiskHubPostureInput {
  openBreaches: Breach[];
  riskCases: RiskCase[];
  pendingAppealsCount: number;
  appeals?: Appeal[];
  openAmlAlerts: AmlAlert[];
  openClustersCount: number;
  clusters?: ClusterCase[];
  pendingPayoutsCount: number;
  pendingPayouts?: Payout[];
  exposure: FirmExposureStore;
  emergency: RiskHubEmergencyControls;
}

export interface RiskHubPostureResult {
  score: number;
  level: RiskPostureLevel;
  drivers: string[];
  criticalBreachesCount: number;
  activeRiskCasesCount: number;
  amlCriticalOrHighCount: number;
  payoutHoldExposureUsd: number;
  hedgedPairsCount: number;
  totalGrossNotional: number;
  totalNetNotional: number;
  topSymbol: string | null;
  topSymbolConcentrationPct: number;
  deskBadges: Record<string, DeskLiveBadge>;
  urgentAlerts: UrgentRiskAlertItem[];
  hasActiveEmergency: boolean;
}

export const DEALING_MODE_META: Record<
  DealingDeskMode,
  { label: string; shortLabel: string; description: string; tone: "muted" | "warning" | "danger" }
> = {
  standard: {
    label: "Standard Hybrid Execution",
    shortLabel: "Standard",
    description: "Normal B-Book simulation with rule-driven A-Book routing for graduated traders.",
    tone: "muted",
  },
  a_book_hedge: {
    label: "Force A-Book Hedge Mode",
    shortLabel: "A-Book Hedge",
    description: "Route all eligible live flow to STP liquidity providers to cap firm book variance.",
    tone: "warning",
  },
  close_only: {
    label: "Close-Only Emergency Lock",
    shortLabel: "Close-Only",
    description: "Block all new entries firm-wide while allowing traders to flatten existing risk.",
    tone: "danger",
  },
};

const ACTIVE_RISK_CASE_STATUSES = new Set([
  "open",
  "investigating",
  "escalated",
  "action-required",
]);

export function hasAnyEmergencyOverride(emergency: RiskHubEmergencyControls): boolean {
  return (
    emergency.dealingMode !== "standard" ||
    emergency.newsEmbargoLock ||
    emergency.payoutAutoHold
  );
}

/**
 * Computes a deterministic 0-100 firm risk posture score, live desk badges,
 * exposure concentration metrics, and a prioritized triage queue (max 8 items).
 */
export function computeRiskHubPosture(
  input: RiskHubPostureInput,
): RiskHubPostureResult {
  const {
    openBreaches,
    riskCases,
    pendingAppealsCount,
    appeals = [],
    openAmlAlerts,
    openClustersCount,
    clusters = [],
    pendingPayoutsCount,
    exposure,
    emergency,
  } = input;

  const criticalBreaches = openBreaches.filter((b) => b.severity === "critical");
  const activeRiskCases = riskCases.filter((c) => ACTIVE_RISK_CASE_STATUSES.has(c.status));
  const amlCriticalOrHigh = openAmlAlerts.filter(
    (a) => a.risk === "critical" || a.risk === "high",
  );
  const amlHoldExposure = openAmlAlerts
    .filter((a) => a.payoutHold)
    .reduce((sum, a) => sum + (Number.isFinite(a.amount) ? a.amount : 0), 0);
  const caseHoldExposure = activeRiskCases
    .filter((c) => c.payoutHold)
    .reduce((sum, c) => sum + (Number.isFinite(c.payoutHoldAmount) ? c.payoutHoldAmount : 0), 0);
  const payoutHoldExposureUsd = Math.round(amlHoldExposure + caseHoldExposure);

  const hedgedPairsCount = exposure.hedgedPairs.length;
  const totalGrossNotional = Math.round(exposure.totalGrossNotional);
  const totalNetNotional = Math.round(exposure.totalNetNotional);

  const sortedSymbols = [...exposure.symbolExposures].sort(
    (a, b) => b.grossNotional - a.grossNotional,
  );
  const topSym = sortedSymbols[0] ?? null;
  const topSymbol = topSym ? topSym.symbol : null;
  const topSymbolConcentrationPct =
    topSym && totalGrossNotional > 0
      ? Math.round((topSym.grossNotional / totalGrossNotional) * 1000) / 10
      : 0;

  let rawScore = 0;
  const drivers: string[] = [];

  if (criticalBreaches.length > 0) {
    rawScore += Math.min(28, criticalBreaches.length * 10);
    drivers.push(`${criticalBreaches.length} critical open breach${criticalBreaches.length === 1 ? "" : "es"}`);
  }
  const warningBreachesCount = openBreaches.length - criticalBreaches.length;
  if (warningBreachesCount > 0) {
    rawScore += Math.min(10, warningBreachesCount * 3);
  }

  if (activeRiskCases.length > 0) {
    rawScore += Math.min(20, activeRiskCases.length * 5);
    drivers.push(`${activeRiskCases.length} active risk case${activeRiskCases.length === 1 ? "" : "s"}`);
  }

  if (amlCriticalOrHigh.length > 0) {
    rawScore += Math.min(24, amlCriticalOrHigh.length * 10);
    drivers.push(`${amlCriticalOrHigh.length} high/critical AML alert${amlCriticalOrHigh.length === 1 ? "" : "s"}`);
  } else if (openAmlAlerts.length > 0) {
    rawScore += Math.min(10, openAmlAlerts.length * 4);
  }

  if (openClustersCount > 0) {
    rawScore += Math.min(12, openClustersCount * 4);
    drivers.push(`${openClustersCount} open collusion cluster${openClustersCount === 1 ? "" : "s"}`);
  }

  if (hedgedPairsCount > 0) {
    rawScore += Math.min(15, hedgedPairsCount * 5);
    drivers.push(`${hedgedPairsCount} opposite-side hedged pair${hedgedPairsCount === 1 ? "" : "s"}`);
  }

  if (pendingAppealsCount > 0) {
    rawScore += Math.min(8, pendingAppealsCount * 2);
  }

  if (topSymbolConcentrationPct >= 45) {
    rawScore += 8;
    drivers.push(`${topSymbol} concentration at ${topSymbolConcentrationPct.toFixed(1)}%`);
  }

  if (pendingPayoutsCount >= 5) {
    rawScore += 5;
  }

  const hasActiveEmergency = hasAnyEmergencyOverride(emergency);
  if (emergency.dealingMode === "close_only") {
    rawScore += 25;
    drivers.unshift("Close-Only Emergency Lock active");
  } else if (emergency.dealingMode === "a_book_hedge") {
    rawScore += 10;
    drivers.unshift("Forced A-Book Hedge mode active");
  }
  if (emergency.newsEmbargoLock) {
    rawScore += 8;
    drivers.unshift("Global News Embargo Lock active");
  }
  if (emergency.payoutAutoHold) {
    rawScore += 8;
    drivers.unshift("Payout Auto-Hold active");
  }

  const score = Math.min(100, Math.max(0, Math.round(rawScore)));
  const level: RiskPostureLevel =
    score >= 65 || emergency.dealingMode === "close_only"
      ? "critical"
      : score >= 35
        ? "elevated"
        : "normal";

  const deskBadges: Record<string, DeskLiveBadge> = {};
  if (pendingPayoutsCount > 0) {
    deskBadges["pre-payout-audit"] = {
      label: `${pendingPayoutsCount} pending`,
      count: pendingPayoutsCount,
      tone: pendingPayoutsCount >= 5 ? "warning" : "info",
    };
  }
  if (openBreaches.length > 0) {
    deskBadges["breaches"] = {
      label: `${openBreaches.length} open`,
      count: openBreaches.length,
      tone: criticalBreaches.length > 0 ? "danger" : "warning",
    };
    deskBadges["near-breach-radar"] = {
      label: `${openBreaches.length} watch`,
      count: openBreaches.length,
      tone: criticalBreaches.length > 0 ? "warning" : "info",
    };
  }
  if (activeRiskCases.length > 0) {
    deskBadges["risk-cases"] = {
      label: `${activeRiskCases.length} active`,
      count: activeRiskCases.length,
      tone: activeRiskCases.some((c) => c.severity === "critical") ? "danger" : "warning",
    };
  }
  if (pendingAppealsCount > 0) {
    deskBadges["appeals-queue"] = {
      label: `${pendingAppealsCount} open`,
      count: pendingAppealsCount,
      tone: "warning",
    };
  }
  if (openAmlAlerts.length > 0) {
    deskBadges["aml-alerts"] = {
      label: `${openAmlAlerts.length} open`,
      count: openAmlAlerts.length,
      tone: amlCriticalOrHigh.length > 0 ? "danger" : "warning",
    };
  }
  if (openClustersCount > 0) {
    deskBadges["correlation-clusters"] = {
      label: `${openClustersCount} open`,
      count: openClustersCount,
      tone: "warning",
    };
  }
  if (hedgedPairsCount > 0) {
    deskBadges["inverse-trading-events"] = {
      label: `${hedgedPairsCount} pair${hedgedPairsCount === 1 ? "" : "s"}`,
      count: hedgedPairsCount,
      tone: "danger",
    };
  }
  if (emergency.newsEmbargoLock) {
    deskBadges["news-embargo-control"] = {
      label: "Locked",
      count: 1,
      tone: "danger",
    };
  }
  if (emergency.dealingMode !== "standard") {
    deskBadges["sim-to-live-desk"] = {
      label: DEALING_MODE_META[emergency.dealingMode].shortLabel,
      count: 1,
      tone: emergency.dealingMode === "close_only" ? "danger" : "warning",
    };
  }

  // Build prioritized urgent triage queue (max 8 items)
  const urgentCandidates: Array<UrgentRiskAlertItem & { rank: number }> = [];

  for (const b of openBreaches) {
    const isCrit = b.severity === "critical";
    urgentCandidates.push({
      id: `breach:${b.id}`,
      kind: "breach",
      severity: isCrit ? "critical" : "medium",
      title: `${b.traderName} — ${b.rule}`,
      subtitle: `${b.type} on ${b.accountId} · ${b.severity}`,
      viewId: "breaches",
      breachId: b.id,
      rank: isCrit ? 100 : 50,
    });
  }

  for (const a of openAmlAlerts) {
    const isCrit = a.risk === "critical";
    const isHigh = a.risk === "high";
    urgentCandidates.push({
      id: `aml:${a.id}`,
      kind: "aml",
      severity: isCrit ? "critical" : isHigh ? "high" : "medium",
      title: `AML: ${a.traderName} — ${a.typology}`,
      subtitle: `${a.status}${a.payoutHold ? " · payout held" : ""} · ${a.risk}`,
      viewId: "aml-alerts",
      exposureUsd: a.payoutHold ? a.amount : undefined,
      rank: isCrit ? 98 : isHigh ? 82 : 45,
    });
  }

  for (const c of activeRiskCases) {
    const isCrit = c.severity === "critical";
    const isHigh = c.severity === "high";
    urgentCandidates.push({
      id: `case:${c.id}`,
      kind: "risk_case",
      severity: isCrit ? "critical" : isHigh ? "high" : "medium",
      title: `${c.id}: ${c.traderName} — ${c.signal}`,
      subtitle: `${c.status} · assigned ${c.assignedTo}${c.payoutHold ? " · hold" : ""}`,
      viewId: "risk-cases",
      exposureUsd: c.payoutHold ? c.payoutHoldAmount : c.currentExposure || undefined,
      rank: isCrit ? 92 : c.payoutHold ? 78 : isHigh ? 70 : 40,
    });
  }

  const activeClusters = clusters.filter((cl) => cl.status !== "dismissed");
  for (const cl of activeClusters) {
    const multiSignal = cl.signals.length >= 2;
    urgentCandidates.push({
      id: `cluster:${cl.id}`,
      kind: "cluster",
      severity: multiSignal ? "high" : "medium",
      title: `Cluster ${cl.id}: ${cl.accountLogins.slice(0, 3).join(", ")}`,
      subtitle: `${cl.signals.join(", ")} · ${cl.status}`,
      viewId: "correlation-clusters",
      rank: multiSignal ? 76 : 42,
    });
  }

  const openAppeals = appeals.filter(
    (ap) => ap.status === "open" || ap.status === "under-review",
  );
  for (const ap of openAppeals) {
    urgentCandidates.push({
      id: `appeal:${ap.id}`,
      kind: "appeal",
      severity: "medium",
      title: `Appeal ${ap.id} (${ap.kind})`,
      subtitle: `Account ${ap.accountId} · ${ap.status}`,
      viewId: "appeals-queue",
      rank: 55,
    });
  }

  urgentCandidates.sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id));
  const urgentAlerts: UrgentRiskAlertItem[] = urgentCandidates
    .slice(0, 8)
    .map(({ rank: _rank, ...rest }) => rest);

  return {
    score,
    level,
    drivers: drivers.slice(0, 5),
    criticalBreachesCount: criticalBreaches.length,
    activeRiskCasesCount: activeRiskCases.length,
    amlCriticalOrHighCount: amlCriticalOrHigh.length,
    payoutHoldExposureUsd,
    hedgedPairsCount,
    totalGrossNotional,
    totalNetNotional,
    topSymbol,
    topSymbolConcentrationPct,
    deskBadges,
    urgentAlerts,
    hasActiveEmergency,
  };
}

/**
 * Returns recommended archetype/domain desk viewIds for a tenant's firmType.
 */
export function getRecommendedArchetypeViewIds(firmType?: string): string[] {
  switch (firmType) {
    case "futures":
      return ["futures-risk-flatten", "drawdown-model", "near-breach-radar"];
    case "equities_options":
      return ["equity-margin-rules", "options-risk-guard", "pre-trade-restrictions"];
    case "crypto":
      return ["crypto-funding-wash-audit", "crypto-risk-breaker", "aml-alerts"];
    case "fx_cfd":
    default:
      return ["news-embargo-control", "execution-forensics", "inverse-trading-events"];
  }
}

/**
 * Validates operator rationale for emergency dealing-desk circuit breakers.
 */
export function validateEmergencyRationale(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return "An audit rationale is required before updating emergency controls.";
  }
  if (trimmed.length < 8) {
    return "Audit rationale must be at least 8 characters.";
  }
  return null;
}

/**
 * Builds RFC-4180 CSV rows for the Risk & Dealing Command Hub executive brief.
 */
export function buildRiskHubBriefCsvRows(
  posture: RiskHubPostureResult,
  exposure: FirmExposureStore,
  emergency: RiskHubEmergencyControls,
): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = [
    {
      section: "Posture Summary",
      item_id: "risk-posture",
      label: `Posture Level: ${posture.level.toUpperCase()}`,
      severity: posture.level,
      metric: posture.score,
      detail: posture.drivers.join(" | ") || "No elevated drivers detected",
    },
    {
      section: "Emergency Controls",
      item_id: "dealing-mode",
      label: DEALING_MODE_META[emergency.dealingMode].label,
      severity: emergency.dealingMode === "close_only" ? "critical" : emergency.dealingMode === "a_book_hedge" ? "warning" : "normal",
      metric: emergency.newsEmbargoLock || emergency.payoutAutoHold ? 1 : 0,
      detail: `NewsLock=${emergency.newsEmbargoLock ? "ON" : "OFF"}; PayoutAutoHold=${emergency.payoutAutoHold ? "ON" : "OFF"}; UpdatedBy=${emergency.updatedBy}; Reason=${emergency.lastReason || "n/a"}`,
    },
    {
      section: "Book Exposure",
      item_id: "gross-net",
      label: `Top Symbol: ${posture.topSymbol ?? "None"}`,
      severity: posture.topSymbolConcentrationPct >= 45 ? "warning" : "normal",
      metric: posture.totalGrossNotional,
      detail: `NetNotional=${posture.totalNetNotional}; TopConcentrationPct=${posture.topSymbolConcentrationPct}; HedgedPairs=${posture.hedgedPairsCount}; PayoutHoldUSD=${posture.payoutHoldExposureUsd}`,
    },
  ];

  for (const sym of exposure.symbolExposures.slice(0, 8)) {
    rows.push({
      section: "Symbol Exposure",
      item_id: sym.symbol,
      label: `${sym.symbol} (${sym.direction})`,
      severity: Math.abs(sym.netNotional) > 100000 ? "warning" : "normal",
      metric: Math.round(sym.grossNotional),
      detail: `Net=${Math.round(sym.netNotional)}; Positions=${sym.positionCount}; Long=${sym.longCount}; Short=${sym.shortCount}`,
    });
  }

  for (const alert of posture.urgentAlerts) {
    rows.push({
      section: "Urgent Triage",
      item_id: alert.id,
      label: alert.title,
      severity: alert.severity,
      metric: alert.exposureUsd ?? 0,
      detail: `${alert.subtitle} [route=${alert.viewId}]`,
    });
  }

  return rows;
}
