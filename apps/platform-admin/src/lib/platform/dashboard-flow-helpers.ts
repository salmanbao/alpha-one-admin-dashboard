/**
 * Pure dashboard & operational flow helpers for Platform Admin.
 * Decoupled from React/stores so they can be verified with unit tests.
 */

export function formatAgeHours(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours) || hours < 0) return "—";
  const rounded = Math.floor(hours);
  if (rounded < 1) return "<1h";
  if (rounded < 48) return `${rounded}h`;
  const days = Math.floor(rounded / 24);
  if (days < 60) return `${days}d`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

export function computeOldestQueueAgeHours(
  timestamps: Array<string | null | undefined>,
  nowMs: number = Date.now(),
): number | null {
  let oldest: number | null = null;
  for (const ts of timestamps) {
    if (!ts) continue;
    const ms = new Date(ts).getTime();
    if (!Number.isFinite(ms)) continue;
    const ageHours = Math.max(0, Math.floor((nowMs - ms) / 3_600_000));
    if (oldest === null || ageHours > oldest) {
      oldest = ageHours;
    }
  }
  return oldest;
}

export function formatControlKeyLabel(controlKey: string): string {
  return controlKey
    .replaceAll("_", " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export interface FleetTraderCountInput {
  id: string;
  traderCount?: number;
}

export function computeFleetTraderCount(
  tenants: FleetTraderCountInput[],
  getTradersForTenant: (tenantId: string) => unknown[],
): number {
  return tenants
    .filter((t) => t.id !== "platform")
    .reduce((sum, t) => {
      const resolved = getTradersForTenant(t.id).length;
      return sum + (resolved > 0 ? resolved : t.traderCount ?? 0);
    }, 0);
}

export interface ChurnRowLike {
  tenantId: string;
  stage: string;
  mrr: number;
}

export function computeChurnSummary(
  rows: ChurnRowLike[],
  intervenedTenantIds: string[],
  enabledRulesCount: number,
): {
  atRiskCount: number;
  mrrAtRisk: number;
  savedRevenue: number;
  activeRules: number;
} {
  const intervened = new Set(intervenedTenantIds);
  let atRiskCount = 0;
  let mrrAtRisk = 0;
  let savedRevenue = 0;

  for (const row of rows) {
    if (row.tenantId === "platform") continue;
    const effectiveStage =
      intervened.has(row.tenantId) && row.stage !== "recovered"
        ? "intervention-sent"
        : row.stage;

    if (effectiveStage === "intervention-sent") {
      savedRevenue += row.mrr;
    }
    if (effectiveStage !== "recovered") {
      atRiskCount += 1;
      mrrAtRisk += row.mrr;
    }
  }

  return {
    atRiskCount,
    mrrAtRisk,
    savedRevenue,
    activeRules: enabledRulesCount,
  };
}
