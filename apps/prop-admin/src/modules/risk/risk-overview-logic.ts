/**
 * Pure SSR-safe domain logic for the Risk Overview (`?view=risk`).
 *
 * Zero React imports, zero DOM access, and zero `Math.random()` so every
 * calculation is deterministic and unit-testable under `node:test`.
 */

import type {
  Breach,
  Position,
  TradingAccount,
} from "@/lib/platform/mock-data";

export interface RiskAppetiteConfig {
  maxRiskLoadIndex: number;
  maxOpenCriticalBreaches: number;
  maxSingleSymbolConcentrationPct: number;
  maxGrossNotionalUsd: number;
  maxStaleBreachDays: number;
}

export const DEFAULT_RISK_APPETITE: RiskAppetiteConfig = {
  maxRiskLoadIndex: 60,
  maxOpenCriticalBreaches: 2,
  maxSingleSymbolConcentrationPct: 40,
  maxGrossNotionalUsd: 2_500_000,
  maxStaleBreachDays: 7,
};

export type KriStatus = "within_limit" | "near_limit" | "breached";

export interface KriEvaluation {
  id: string;
  label: string;
  currentDisplay: string;
  limitDisplay: string;
  ratioPct: number;
  status: KriStatus;
  targetViewId: string;
}

export interface PhaseRiskRow {
  phase: "phase-1" | "phase-2" | "funded";
  label: string;
  totalAccounts: number;
  activeAccounts: number;
  breachedAccounts: number;
  drawdownAccounts: number;
  breachRatePct: number;
  totalEquityUsd: number;
}

export interface SymbolConcentrationRow {
  symbol: string;
  positionCount: number;
  longCount: number;
  shortCount: number;
  grossNotionalUsd: number;
  netNotionalUsd: number;
  sharePct: number;
  skew: "bullish" | "bearish" | "balanced";
  floatingPnlUsd: number;
}

export interface RiskOverviewAnalytics {
  openBreachesCount: number;
  openCriticalCount: number;
  openWarningCount: number;
  unescalatedCriticalCount: number;
  resolvedCount: number;
  staleOpenBreachesCount: number;
  riskLoadIndex: number;
  drawdownAccountsCount: number;
  underBufferCount: number;
  breachedAccountsCount: number;
  breachedBookExposureUsd: number;
  grossPositionNotionalUsd: number;
  openFloatingLossUsd: number;
  topSymbol: string | null;
  topSymbolConcentrationPct: number;
  phaseBreakdown: PhaseRiskRow[];
  symbolConcentration: SymbolConcentrationRow[];
  kris: KriEvaluation[];
  breachedKriCount: number;
}

export function estimatePositionNotionalUsd(
  symbol: string,
  volume: number,
  price: number,
): number {
  const sym = symbol.toUpperCase();
  const safePrice = Number.isFinite(price) && price > 0 ? price : 1;
  const lots = Math.abs(volume);
  if (sym.includes("XAU") || sym.includes("GOLD")) return lots * 100 * safePrice;
  if (sym.includes("XAG") || sym.includes("SILVER")) return lots * 5_000 * safePrice;
  if (/(US30|NAS100|NDX|SPX|US500|GER40|DAX|UK100)/.test(sym)) return lots * 10 * safePrice;
  if (/(BTC|ETH|SOL|XRP|LTC|ADA|DOGE)/.test(sym)) return lots * safePrice;
  if (sym.includes("JPY")) return lots * 100_000;
  return lots * 100_000 * (sym.endsWith("USD") ? safePrice : 1);
}

function classifyKri(current: number, limit: number): { ratioPct: number; status: KriStatus } {
  if (limit <= 0) {
    return { ratioPct: current > 0 ? 100 : 0, status: current > 0 ? "breached" : "within_limit" };
  }
  const ratioPct = Number(((current / limit) * 100).toFixed(1));
  const status: KriStatus =
    ratioPct >= 100 ? "breached" : ratioPct >= 80 ? "near_limit" : "within_limit";
  return { ratioPct, status };
}

function formatCompactUsd(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${Math.round(abs).toLocaleString()}`;
}

export function computeRiskOverviewAnalytics(input: {
  breaches: Breach[];
  accounts: TradingAccount[];
  positions: Position[];
  escalatedBreachIds: Set<string>;
  appetite: RiskAppetiteConfig;
  referenceNowMs?: number;
}): RiskOverviewAnalytics {
  const { breaches, accounts, positions, escalatedBreachIds, appetite } = input;
  const nowMs = input.referenceNowMs ?? Date.now();

  const openBreaches = breaches.filter((b) => b.status === "open");
  const openCritical = openBreaches.filter((b) => b.severity === "critical");
  const openBreachesCount = openBreaches.length;
  const openCriticalCount = openCritical.length;
  const openWarningCount = openBreachesCount - openCriticalCount;
  const unescalatedCriticalCount = openCritical.filter(
    (b) => !escalatedBreachIds.has(b.id),
  ).length;
  const resolvedCount = breaches.filter((b) => b.status === "resolved").length;

  const staleCutoffMs = nowMs - Math.max(0, appetite.maxStaleBreachDays) * 86_400_000;
  const staleOpenBreachesCount = openBreaches.filter((b) => {
    const t = Date.parse(b.triggeredAt);
    return Number.isFinite(t) && t < staleCutoffMs;
  }).length;

  const riskLoadIndex = Math.min(100, openCriticalCount * 18 + openWarningCount * 7);

  const drawdownAccounts = accounts.filter((a) => a.equity < a.balance);
  const drawdownAccountsCount = drawdownAccounts.length;
  const underBufferCount = drawdownAccounts.filter(
    (a) => (a.balance - a.equity) / Math.max(1, a.balance) >= 0.03,
  ).length;
  const breachedAccountsCount = accounts.filter((a) => a.status === "breached").length;

  const openBreachAccountIds = new Set(openBreaches.map((b) => b.accountId));
  const breachAccountEquity = accounts
    .filter((a) => openBreachAccountIds.has(a.id))
    .reduce((sum, a) => sum + a.equity, 0);
  const openFloatingLossUsd = positions.reduce(
    (sum, p) => sum + (p.pnl < 0 ? Math.abs(p.pnl) : 0),
    0,
  );
  const breachedBookExposureUsd = Math.round(breachAccountEquity + openFloatingLossUsd);

  // Phase Risk Breakdown
  const phases: Array<{ phase: "phase-1" | "phase-2" | "funded"; label: string }> = [
    { phase: "phase-1", label: "Phase 1" },
    { phase: "phase-2", label: "Phase 2" },
    { phase: "funded", label: "Funded" },
  ];
  const phaseBreakdown: PhaseRiskRow[] = phases.map(({ phase, label }) => {
    const subset = accounts.filter((a) => a.phase === phase);
    const totalAccounts = subset.length;
    const activeAccounts = subset.filter(
      (a) => a.status === "active" || a.status === "in-progress",
    ).length;
    const breachedAccounts = subset.filter((a) => a.status === "breached").length;
    const ddCount = subset.filter((a) => a.equity < a.balance).length;
    const totalEquityUsd = Math.round(subset.reduce((s, a) => s + a.equity, 0));
    const breachRatePct =
      totalAccounts > 0
        ? Number(((breachedAccounts / totalAccounts) * 100).toFixed(1))
        : 0;
    return {
      phase,
      label,
      totalAccounts,
      activeAccounts,
      breachedAccounts,
      drawdownAccounts: ddCount,
      breachRatePct,
      totalEquityUsd,
    };
  });

  // Symbol Concentration & Directional Skew
  const symMap = new Map<
    string,
    {
      positionCount: number;
      longCount: number;
      shortCount: number;
      gross: number;
      net: number;
      floatingPnl: number;
    }
  >();

  let grossPositionNotionalUsd = 0;
  for (const pos of positions) {
    const notional = estimatePositionNotionalUsd(pos.symbol, pos.volume, pos.currentPrice);
    grossPositionNotionalUsd += notional;
    const key = pos.symbol.toUpperCase();
    const cur = symMap.get(key) ?? {
      positionCount: 0,
      longCount: 0,
      shortCount: 0,
      gross: 0,
      net: 0,
      floatingPnl: 0,
    };
    cur.positionCount += 1;
    if (pos.side === "buy") {
      cur.longCount += 1;
      cur.net += notional;
    } else {
      cur.shortCount += 1;
      cur.net -= notional;
    }
    cur.gross += notional;
    cur.floatingPnl += pos.pnl;
    symMap.set(key, cur);
  }
  grossPositionNotionalUsd = Math.round(grossPositionNotionalUsd);

  const symbolConcentration: SymbolConcentrationRow[] = [...symMap.entries()]
    .map(([symbol, agg]) => {
      const grossNotionalUsd = Math.round(agg.gross);
      const netNotionalUsd = Math.round(agg.net);
      const sharePct =
        grossPositionNotionalUsd > 0
          ? Number(((agg.gross / grossPositionNotionalUsd) * 100).toFixed(1))
          : 0;
      const skewRatio = agg.gross > 0 ? agg.net / agg.gross : 0;
      const skew: SymbolConcentrationRow["skew"] =
        skewRatio >= 0.25 ? "bullish" : skewRatio <= -0.25 ? "bearish" : "balanced";
      return {
        symbol,
        positionCount: agg.positionCount,
        longCount: agg.longCount,
        shortCount: agg.shortCount,
        grossNotionalUsd,
        netNotionalUsd,
        sharePct,
        skew,
        floatingPnlUsd: Math.round(agg.floatingPnl),
      };
    })
    .sort((a, b) => b.grossNotionalUsd - a.grossNotionalUsd);

  const top = symbolConcentration[0] ?? null;
  const topSymbol = top ? top.symbol : null;
  const topSymbolConcentrationPct = top ? top.sharePct : 0;

  // 5 Key Risk Indicators (KRIs)
  const kriLoad = classifyKri(riskLoadIndex, appetite.maxRiskLoadIndex);
  const kriCrit = classifyKri(openCriticalCount, appetite.maxOpenCriticalBreaches);
  const kriConc = classifyKri(
    topSymbolConcentrationPct,
    appetite.maxSingleSymbolConcentrationPct,
  );
  const kriGross = classifyKri(grossPositionNotionalUsd, appetite.maxGrossNotionalUsd);
  const kriStale = classifyKri(staleOpenBreachesCount, 1);

  const kris: KriEvaluation[] = [
    {
      id: "risk-load",
      label: "Risk Load Index",
      currentDisplay: `${riskLoadIndex}/100`,
      limitDisplay: `${appetite.maxRiskLoadIndex}/100`,
      ratioPct: kriLoad.ratioPct,
      status: kriLoad.status,
      targetViewId: "risk-rule-engine",
    },
    {
      id: "critical-breaches",
      label: "Open Critical Breaches",
      currentDisplay: String(openCriticalCount),
      limitDisplay: String(appetite.maxOpenCriticalBreaches),
      ratioPct: kriCrit.ratioPct,
      status: kriCrit.status,
      targetViewId: "breaches",
    },
    {
      id: "symbol-concentration",
      label: `Top Symbol (${topSymbol ?? "None"})`,
      currentDisplay: `${topSymbolConcentrationPct.toFixed(1)}%`,
      limitDisplay: `${appetite.maxSingleSymbolConcentrationPct}%`,
      ratioPct: kriConc.ratioPct,
      status: kriConc.status,
      targetViewId: "firm-exposure",
    },
    {
      id: "gross-notional",
      label: "Gross Book Notional",
      currentDisplay: formatCompactUsd(grossPositionNotionalUsd),
      limitDisplay: formatCompactUsd(appetite.maxGrossNotionalUsd),
      ratioPct: kriGross.ratioPct,
      status: kriGross.status,
      targetViewId: "firm-exposure",
    },
    {
      id: "stale-breaches",
      label: `Stale Open (> ${appetite.maxStaleBreachDays}d)`,
      currentDisplay: String(staleOpenBreachesCount),
      limitDisplay: "0",
      ratioPct: staleOpenBreachesCount > 0 ? 100 : 0,
      status: kriStale.status === "within_limit" ? "within_limit" : "breached",
      targetViewId: "breaches",
    },
  ];

  const breachedKriCount = kris.filter((k) => k.status === "breached").length;

  return {
    openBreachesCount,
    openCriticalCount,
    openWarningCount,
    unescalatedCriticalCount,
    resolvedCount,
    staleOpenBreachesCount,
    riskLoadIndex,
    drawdownAccountsCount,
    underBufferCount,
    breachedAccountsCount,
    breachedBookExposureUsd,
    grossPositionNotionalUsd,
    openFloatingLossUsd: Math.round(openFloatingLossUsd),
    topSymbol,
    topSymbolConcentrationPct,
    phaseBreakdown,
    symbolConcentration,
    kris,
    breachedKriCount,
  };
}

export function buildRiskOverviewCsvRows(
  analytics: RiskOverviewAnalytics,
  breaches: Breach[],
  appetite: RiskAppetiteConfig,
): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = [
    {
      section: "Summary",
      key: "risk-load",
      label: "Risk Load Index",
      value: analytics.riskLoadIndex,
      limit: appetite.maxRiskLoadIndex,
      detail: `Open=${analytics.openBreachesCount}; Critical=${analytics.openCriticalCount}; Unescalated=${analytics.unescalatedCriticalCount}; Stale=${analytics.staleOpenBreachesCount}`,
    },
    {
      section: "Summary",
      key: "exposure",
      label: "Gross Position Notional (USD)",
      value: analytics.grossPositionNotionalUsd,
      limit: appetite.maxGrossNotionalUsd,
      detail: `BreachedBookExposure=${analytics.breachedBookExposureUsd}; FloatingLoss=${analytics.openFloatingLossUsd}; TopSymbol=${analytics.topSymbol ?? "None"} (${analytics.topSymbolConcentrationPct}%)`,
    },
  ];

  for (const k of analytics.kris) {
    rows.push({
      section: "KRI",
      key: k.id,
      label: k.label,
      value: k.currentDisplay,
      limit: k.limitDisplay,
      detail: `status=${k.status}; ratio=${k.ratioPct}%`,
    });
  }

  for (const p of analytics.phaseBreakdown) {
    rows.push({
      section: "Phase Risk",
      key: p.phase,
      label: p.label,
      value: p.breachRatePct,
      limit: 100,
      detail: `total=${p.totalAccounts}; active=${p.activeAccounts}; breached=${p.breachedAccounts}; drawdown=${p.drawdownAccounts}; equity=${p.totalEquityUsd}`,
    });
  }

  for (const s of analytics.symbolConcentration) {
    rows.push({
      section: "Symbol Concentration",
      key: s.symbol,
      label: s.symbol,
      value: s.grossNotionalUsd,
      limit: appetite.maxSingleSymbolConcentrationPct,
      detail: `share=${s.sharePct}%; net=${s.netNotionalUsd}; skew=${s.skew}; pnl=${s.floatingPnlUsd}; positions=${s.positionCount}`,
    });
  }

  for (const b of breaches.filter((x) => x.status === "open").slice(0, 25)) {
    rows.push({
      section: "Open Breach",
      key: b.id,
      label: `${b.traderName} (${b.type})`,
      value: b.severity,
      limit: b.status,
      detail: `${b.rule} · acct=${b.accountId} · ${b.triggeredAt}`,
    });
  }

  return rows;
}
